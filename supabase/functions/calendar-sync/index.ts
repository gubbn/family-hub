import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { calendarNameLimit, normalizeCalendarName } from '../_shared/calendar.ts'
import { CalendarFeedError, calendarFeedLink, fetchCalendarFeed } from './feed.ts'

type FeedClaim = { id: string; feed_url: string; revision: string }

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: cors })
}

function nextSync() {
  return new Date(Date.now() + 14 * 60_000).toISOString()
}

async function refresh(supabase: SupabaseClient, claim: FeedClaim) {
  let contents: string
  try {
    contents = await fetchCalendarFeed(calendarFeedLink(claim.feed_url))
  } catch {
    const { error } = await supabase.from('calendar_feeds').update({ sync_failed_at: new Date().toISOString(), next_sync_at: nextSync() })
      .eq('id', claim.id).eq('revision', claim.revision)
    if (error) throw new Error('Could not record sync failure')
    return false
  }
  const { data, error } = await supabase.from('calendar_feeds').update({
    contents, last_synced_at: new Date().toISOString(), next_sync_at: nextSync(), sync_failed_at: null,
  }).eq('id', claim.id).eq('revision', claim.revision).select('id').maybeSingle()
  if (error) throw new Error('Could not save the calendar snapshot')
  return !!data
}

async function dispatch(supabase: SupabaseClient, token: string) {
  const auth = await supabase.rpc('calendar_sync_token_matches', { dispatch_token: token })
  if (auth.error) throw new Error('Could not check dispatcher')
  if (!auth.data) return reply({ error: 'Sign in to manage a calendar.' }, 401)
  const due = await supabase.rpc('claim_calendar_feeds')
  if (due.error) throw new Error('Could not claim calendar feeds')
  const claims = (due.data ?? []) as FeedClaim[]
  let synced = 0
  for (let i = 0; i < claims.length; i += 6) {
    const batch = await Promise.allSettled(claims.slice(i, i + 6).map((claim) => refresh(supabase, claim)))
    synced += batch.filter((result) => result.status === 'fulfilled' && result.value).length
  }
  return reply({ synced, failed: claims.length - synced })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return reply({ error: 'Use POST to manage a calendar.' }, 405)
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Sign in to manage a calendar.' }, 401)
  const token = authorization.slice(7)

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const authOptions = { auth: { persistSession: false, autoRefreshToken: false } }
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, authOptions)
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) return await dispatch(admin, token)
    const viewer = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      ...authOptions, global: { headers: { Authorization: authorization } },
    })
    const auth = await viewer.auth.getUser(token)
    if (auth.error || !auth.data.user) return reply({ error: 'Sign in to manage a calendar.' }, 401)

    const text = await request.text()
    if (text.length > 4096) return reply({ error: 'The calendar link is too long.' }, 400)
    let input: { action?: unknown; householdId?: unknown; calendarUrl?: unknown; displayName?: unknown }
    try {
      input = JSON.parse(text)
      if (!input || typeof input !== 'object') throw new Error()
    } catch {
      return reply({ error: 'Invalid calendar request.' }, 400)
    }
    const { action, householdId } = input
    if (typeof householdId !== 'string' || !/^[0-9a-f-]{36}$/i.test(householdId)) return reply({ error: 'Choose your household.' }, 400)
    const allowed = await viewer.rpc('can_manage_calendar_feed', { target_household_id: householdId })
    if (allowed.error || !allowed.data) return reply({ error: 'Unlock the Parent Zone and try again.' }, 403)
    const userId = auth.data.user.id
    const table = admin.from('calendar_feeds')

    if (action === 'disconnect') {
      const { error } = await table.delete().eq('household_id', householdId).eq('user_id', userId)
      if (error) throw new Error('Could not disconnect calendar')
      return reply({ ok: true })
    }

    if (action === 'refresh') {
      const { data, error } = await table.update({ revision: crypto.randomUUID(), next_sync_at: nextSync() })
        .eq('household_id', householdId).eq('user_id', userId).select('id, feed_url, revision').maybeSingle<FeedClaim>()
      if (error) throw new Error('Could not claim the calendar')
      if (!data) return reply({ error: 'Connect a calendar first.' }, 404)
      const refreshed = await refresh(admin, data)
      return refreshed ? reply({ ok: true }) : reply({ error: 'Could not refresh the calendar. The last synced events are still available.' }, 422)
    }

    if (action !== 'save' || typeof input.displayName !== 'string' || input.displayName.length > calendarNameLimit
      || typeof input.calendarUrl !== 'string') return reply({ error: 'Check the calendar name and subscription link.' }, 400)
    const displayName = normalizeCalendarName(input.displayName)
    if (!input.calendarUrl.trim()) {
      const { data, error } = await table.update({ display_name: displayName }).eq('household_id', householdId)
        .eq('user_id', userId).select('id').maybeSingle()
      if (error) throw new Error('Could not rename the calendar')
      return data ? reply({ ok: true }) : reply({ error: 'Paste a calendar subscription link.' }, 400)
    }

    const link = calendarFeedLink(input.calendarUrl)
    const contents = await fetchCalendarFeed(link)
    const { error } = await table.upsert({
      household_id: householdId, user_id: userId, display_name: displayName, provider: link.provider, feed_url: link.url.href,
      contents, last_synced_at: new Date().toISOString(), next_sync_at: nextSync(), sync_failed_at: null, revision: crypto.randomUUID(),
    }, { onConflict: 'household_id,user_id' })
    if (error) throw new Error('Could not save the calendar')
    return reply({ ok: true })
  } catch (error) {
    if (error instanceof CalendarFeedError) return reply({ error: error.message }, 422)
    if (error instanceof DOMException && error.name === 'TimeoutError') return reply({ error: 'The calendar provider took too long to respond.' }, 504)
    console.error('Calendar sync request failed')
    return reply({ error: 'Could not sync the calendar. Try again shortly.' }, 500)
  }
})
