'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useHousehold } from '@/components/AuthProvider'
import { supabase } from '@/lib/supabaseClient'
import { calendarNameLimit, normalizeCalendarName } from '@/supabase/functions/_shared/calendar'

const providers = { google: 'Google Calendar', outlook: 'Outlook', icloud: 'iCloud' }
type Feed = { provider: keyof typeof providers; display_name: string | null; last_synced_at: string; sync_failed_at: string | null }
type Action = 'save' | 'refresh' | 'disconnect'

export default function CalendarSync() {
  const { householdId, user } = useHousehold()
  const [feed, setFeed] = useState<Feed | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [calendarUrl, setCalendarUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState<Action | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [message, setMessage] = useState('')
  const nameChanged = !!feed && normalizeCalendarName(displayName) !== feed.display_name

  const fetchFeed = useCallback(async () => supabase.from('calendar_feeds').select('provider, display_name, last_synced_at, sync_failed_at')
    .eq('household_id', householdId).eq('user_id', user.id).maybeSingle<Feed>(), [householdId, user.id])

  useEffect(() => {
    let active = true
    void fetchFeed().then(({ data, error }) => {
      if (!active) return
      if (error) setMessage('Could not load calendar sync settings. Refresh to try again.')
      else {
        setFeed(data)
        setDisplayName(data?.display_name ?? '')
        setLoading(false)
      }
    })
    return () => { active = false }
  }, [fetchFeed])

  async function submit(action: Action) {
    if (working) return
    setWorking(action)
    setMessage('')
    try {
      const { error } = await supabase.functions.invoke('calendar-sync', {
        body: action === 'save' ? { action, householdId, displayName, calendarUrl } : { action, householdId },
      })
      if (error) {
        const details = error.context instanceof Response ? await error.context.json().catch(() => null) : null
        setMessage(typeof details?.error === 'string' ? details.error : 'Could not sync the calendar. Try again shortly.')
        if (action === 'refresh') {
          const latest = await fetchFeed()
          if (!latest.error) setFeed(latest.data)
        }
        return
      }
      if (action === 'disconnect') setConfirmDisconnect(false)
      if (action !== 'refresh') setCalendarUrl('')
      const latest = await fetchFeed()
      if (latest.error) {
        setMessage('Calendar settings were saved. Refresh this page to see them.')
        return
      }
      setFeed(latest.data)
      if (action !== 'refresh') setDisplayName(latest.data?.display_name ?? '')
      setMessage(action === 'disconnect' ? 'Calendar disconnected.'
        : action === 'save' && !calendarUrl.trim() ? 'Calendar name saved.' : 'Calendar synced to Our Day.')
    } catch {
      setMessage('Could not sync the calendar. Try again shortly.')
    } finally {
      setWorking(null)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit('save')
  }

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm">
      <h2 className="text-2xl font-semibold">Sync a personal calendar</h2>
      <p className="mt-2 text-slate-600">Events you sync are visible to your household in Our Day and its reminders. Family Hub checks the provider about every 15 minutes.</p>
      <details className="mt-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold">Find your subscription link</summary>
        <ul className="mt-2 grid gap-1">
          <li>Copy the secret iCal address from your calendar settings. <a className="underline" href="https://support.google.com/calendar/answer/37648" target="_blank" rel="noreferrer">Google Calendar</a></li>
          <li>Use the ICS link for a published calendar. <a className="underline" href="https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web" target="_blank" rel="noreferrer">Outlook</a></li>
          <li>Use the link for a calendar you have chosen to share publicly. <a className="underline" href="https://support.apple.com/en-gb/guide/iphone/iph7613c4fb/27/ios/27" target="_blank" rel="noreferrer">iCloud</a></li>
        </ul>
      </details>
      {feed && <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        <p className="font-semibold">{feed.display_name || providers[feed.provider]}{feed.display_name && ` · ${providers[feed.provider]}`}</p>
        <p>Last synced {new Date(feed.last_synced_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>
        {feed.sync_failed_at && <p className="mt-1 text-amber-800">The last refresh failed. Your last synced events are still available.</p>}
      </div>}
      <form onSubmit={save} className="mt-4 grid gap-3">
        <fieldset disabled={loading || !!working} className="grid gap-3">
          <label className="grid gap-1 text-sm font-medium">
            Calendar name (optional)
            <input type="text" value={displayName} maxLength={calendarNameLimit} placeholder="Personal"
              onChange={(event) => setDisplayName(event.target.value)} className="rounded-xl border border-slate-300 px-3 py-2.5" />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {feed ? 'New subscription link (optional)' : 'Calendar subscription link'}
            <input type="password" autoComplete="off" maxLength={2048} value={calendarUrl} required={!feed}
              onChange={(event) => setCalendarUrl(event.target.value)} className="rounded-xl border border-slate-300 px-3 py-2.5" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={!calendarUrl.trim() && !nameChanged} className="rounded-xl bg-slate-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              {working === 'save' ? 'Saving…' : !feed ? 'Connect calendar' : calendarUrl.trim() ? 'Replace connection' : 'Save calendar name'}
            </button>
            {feed && <button type="button" onClick={() => void submit('refresh')} className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold">
              {working === 'refresh' ? 'Syncing…' : 'Sync now'}
            </button>}
          </div>
        </fieldset>
      </form>
      {feed && (confirmDisconnect ? <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <span>Disconnect this calendar and remove its synced events from Our Day?</span>
        <button type="button" disabled={!!working} onClick={() => void submit('disconnect')} className="font-semibold text-red-700 underline">Disconnect</button>
        <button type="button" disabled={!!working} onClick={() => setConfirmDisconnect(false)} className="font-semibold underline">Cancel</button>
      </div> : <button type="button" disabled={!!working} onClick={() => setConfirmDisconnect(true)}
        className="mt-4 text-sm font-semibold text-red-700 underline">Disconnect calendar</button>)}
      {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
    </section>
  )
}
