import { buildPushPayload } from '@block65/webcrypto-web-push'
import { createClient } from '@supabase/supabase-js'
import {
  appointmentFields, calendarDay, datedCalendarEvents, reminderMessage, reminderRange,
  type CalendarAppointment, type ImportedCalendarSource, type ReminderScope, type WeeklyEvent,
} from '../_shared/calendar.ts'

type Subscription = {
  endpoint: string
  p256dh: string
  auth_secret: string
  household_id: string
  scope: ReminderScope
  time_zone: string
  last_attempt_at: string
}

type PushConfig = { public_key: string; private_key: string }

function allowedEndpoint(value: string) {
  try {
    const endpoint = new URL(value)
    return endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password && !endpoint.port && !endpoint.hash
      && /^(?:fcm\.googleapis\.com|android\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)$/i.test(endpoint.hostname)
  } catch {
    return false
  }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1]
  if (!token) return new Response(null, { status: 401 })

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const supabase = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const configResult = await supabase.rpc('calendar_push_config', { dispatch_token: token }).maybeSingle<PushConfig>()
    if (configResult.error) throw new Error('Could not load push configuration')
    if (!configResult.data) return new Response(null, { status: 401 })
    const config = configResult.data
    const { data, error } = await supabase.rpc('claim_calendar_reminders')
    if (error) throw new Error('Could not claim reminders')
    const subscriptions = (data || []) as Subscription[]

    const calendars = new Map<string, Promise<{ weekly: WeeklyEvent[]; sources: ImportedCalendarSource[] }>>()
    async function loadCalendar(householdId: string) {
      const [weekly, imported, synced] = await Promise.all([
        supabase.from('weekly_events').select('id, title, day_of_week, start_time, end_time, location, notes')
          .eq('active', true).eq('household_id', householdId),
        supabase.from('calendar_imports').select('contents, display_name').eq('household_id', householdId)
          .maybeSingle<ImportedCalendarSource>(),
        supabase.from('calendar_feeds').select('contents, display_name').eq('household_id', householdId)
          .order('id').returns<ImportedCalendarSource[]>(),
      ])
      if (weekly.error || imported.error || synced.error) throw new Error('Could not load a household schedule')
      return { weekly: weekly.data || [], sources: [...(synced.data ?? []), ...(imported.data ? [imported.data] : [])] }
    }

    async function send(subscription: Subscription) {
      const claimed = supabase.from('calendar_reminders')
      if (!allowedEndpoint(subscription.endpoint)) {
        const { error } = await claimed.delete().eq('endpoint', subscription.endpoint).eq('last_attempt_at', subscription.last_attempt_at)
        if (error) throw new Error('Could not remove an unsupported subscription')
        return 'expired'
      }

      let calendar = calendars.get(subscription.household_id)
      if (!calendar) {
        calendar = loadCalendar(subscription.household_id)
        calendars.set(subscription.household_id, calendar)
      }
      const today = calendarDay(new Date(subscription.last_attempt_at), subscription.time_zone)
      const { from, until } = reminderRange(subscription.scope, today)
      const [{ weekly, sources }, appointments] = await Promise.all([
        calendar,
        supabase.from('calendar_appointments').select(appointmentFields).eq('household_id', subscription.household_id)
          .gte('event_date', from).lt('event_date', until).returns<CalendarAppointment[]>(),
      ])
      if (appointments.error) throw new Error('Could not load appointments')
      const dated = datedCalendarEvents(sources, appointments.data ?? [], from, until, subscription.time_zone)
      if (dated.error) console.error('Could not expand some calendar events for a reminder')
      const payload = reminderMessage(subscription.scope, today, weekly, dated.events)
      const details = await buildPushPayload({ data: payload, options: { ttl: 900 } }, {
        endpoint: subscription.endpoint,
        expirationTime: null,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret },
      }, {
        subject: url, publicKey: config.public_key, privateKey: config.private_key,
      })
      const response = await fetch(subscription.endpoint, {
        ...details,
        body: new Uint8Array(details.body),
        signal: AbortSignal.timeout(6_000),
        redirect: 'error',
      })
      await response.body?.cancel()
      if (response.status === 404 || response.status === 410) {
        const { error } = await claimed.delete().eq('endpoint', subscription.endpoint).eq('last_attempt_at', subscription.last_attempt_at)
        if (error) throw new Error('Could not remove an expired subscription')
        return 'expired'
      }
      if (!response.ok) throw new Error(`Push service returned HTTP ${response.status}`)

      const { error } = await claimed.update({ last_sent_on: today }).eq('endpoint', subscription.endpoint)
        .eq('last_attempt_at', subscription.last_attempt_at)
      if (error) throw new Error('Could not record reminder delivery')
      return 'sent'
    }

    const totals = { sent: 0, expired: 0, failed: 0 }
    for (let index = 0; index < subscriptions.length; index += 8) {
      const batch = await Promise.allSettled(subscriptions.slice(index, index + 8).map(send))
      for (const result of batch) {
        if (result.status === 'fulfilled') totals[result.value]++
        else {
          totals.failed++
          console.error('Calendar reminder delivery failed')
        }
      }
    }
    return Response.json(totals, { status: totals.failed ? 502 : 200 })
  } catch {
    console.error('Calendar reminder worker failed')
    return new Response(null, { status: 500 })
  }
})
