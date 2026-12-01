'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useHousehold } from './AuthProvider'
import { removeDeviceReminder, supportsCalendarPush } from '@/lib/calendarPush'
import { supabase } from '@/lib/supabaseClient'
import { reminderLabels, type ReminderScope } from '@/supabase/functions/_shared/calendar'

type Preference = { scope: ReminderScope; reminder_time: string; time_zone: string }

function applicationKey(value: string) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

export default function CalendarReminders() {
  const { householdId, user } = useHousehold()
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null)
  const [publicKey, setPublicKey] = useState('')
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [scope, setScope] = useState<ReminderScope>('today')
  const [time, setTime] = useState('08:00')
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [availability, setAvailability] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      if (!supportsCalendarPush()) {
        setAvailability(/iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
          ? 'On iPhone or iPad, add Family Hub to your Home Screen and open it from there to enable reminders.'
          : 'Push reminders are unavailable in this browser.')
        return
      }
      try {
        const { data: settings, error: settingsError } = await supabase.from('calendar_push_settings')
          .select('public_key').maybeSingle<{ public_key: string }>()
        if (!active) return
        if (settingsError) throw settingsError
        if (!settings) {
          setAvailability('Push reminders are temporarily unavailable.')
          return
        }
        await navigator.serviceWorker.register('/calendar-worker.js', { scope: '/', updateViaCache: 'none' })
        const ready = await navigator.serviceWorker.ready
        const device = await ready.pushManager.getSubscription()
        if (!active) return
        if (device) {
          const { data, error } = await supabase.from('calendar_reminders').select('scope, reminder_time, time_zone')
            .eq('endpoint', device.endpoint).eq('user_id', user.id).eq('household_id', householdId).maybeSingle<Preference>()
          if (!active) return
          if (error) throw error
          if (data) {
            setScope(data.scope)
            setTime(data.reminder_time.slice(0, 5))
            setSaved(true)
            if (data.time_zone !== timeZone) setMessage(`Save your settings to switch reminders to ${timeZone}.`)
          }
          setSubscription(device)
        }
        setPublicKey(settings.public_key)
        setRegistration(ready)
      } catch {
        if (active) setAvailability('Could not load push reminders. Refresh to try again.')
      }
    }
    void load()
    return () => { active = false }
  }, [householdId, timeZone, user.id])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!registration || busy) return
    setBusy(true)
    setMessage('')
    let device = subscription
    let created = false
    try {
      if (Notification.permission === 'denied') {
        setMessage('Allow notifications for Family Hub in your browser settings to enable reminders.')
        return
      }
      const key = applicationKey(publicKey)
      const previousKey = device?.options.applicationServerKey
      const priorBytes = previousKey ? new Uint8Array(previousKey) : null
      const matchesKey = priorBytes?.length === key.length && key.every((byte, index) => byte === priorBytes[index])
      if (device && (!saved || !matchesKey)) {
        if (saved) await removeDeviceReminder(user.id, device)
        else await device.unsubscribe()
        device = null
        setSubscription(null)
        setSaved(false)
      }
      if (!device) {
        device = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
        created = true
      }
      const { endpoint, keys } = device.toJSON()
      if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('Missing subscription keys')

      const { error } = await supabase.from('calendar_reminders').upsert({
        user_id: user.id,
        household_id: householdId,
        endpoint,
        p256dh: keys.p256dh,
        auth_secret: keys.auth,
        scope,
        reminder_time: time,
        time_zone: timeZone,
      }, { onConflict: 'endpoint' })
      if (error) {
        setMessage(error.code === '42501'
          ? 'Unlock the Parent Zone again to save reminders.'
          : 'Could not save your reminder. Please try again.')
        if (created) await device.unsubscribe()
        return
      }
      setSubscription(device)
      setSaved(true)
      setMessage('Daily reminder saved for this device.')
    } catch {
      if (created) await device?.unsubscribe().catch(() => {})
      setMessage(Notification.permission === 'denied'
        ? 'Allow notifications for Family Hub in your browser settings to enable reminders.'
        : 'Could not enable reminders on this device. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function turnOff() {
    if (!subscription || busy) return
    setBusy(true)
    try {
      await removeDeviceReminder(user.id, subscription)
      setSubscription(null)
      setSaved(false)
      setMessage('Daily reminder turned off for this device.')
    } catch {
      setMessage('Could not turn off reminders. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-xl font-semibold">Daily push reminder</h2>
      <p className="mt-2 text-slate-600">Choose which events to see and when to get the reminder on this device.</p>
      {availability && <p role="status" className="mt-3 text-sm text-slate-700">{availability}</p>}
      {registration && <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Include events for
          <select value={scope} onChange={(event) => setScope(event.target.value as ReminderScope)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5">
            {Object.entries(reminderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Local time ({timeZone})
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} step={900} required
            className="rounded-xl border border-slate-300 px-3 py-2.5" />
        </label>
        <button type="submit" disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2.5 font-semibold text-white enabled:hover:bg-blue-700 disabled:opacity-50">
          {saved ? 'Save reminder' : 'Enable reminders'}
        </button>
        {saved && <button type="button" disabled={busy} onClick={turnOff}
          className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 disabled:opacity-50">Turn off</button>}
      </form>}
      {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
    </section>
  )
}
