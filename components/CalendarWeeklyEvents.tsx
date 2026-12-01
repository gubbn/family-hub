'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useHousehold } from '@/components/AuthProvider'
import { supabase } from '@/lib/supabaseClient'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { weekday, type WeeklyEvent } from '@/supabase/functions/_shared/calendar'

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const eventFields = 'id, title, day_of_week, start_time, end_time, location, notes'
const inputStyle = 'min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal'
const buttonStyle = 'min-h-10 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white enabled:hover:bg-blue-700 disabled:opacity-50'

type Draft = Omit<WeeklyEvent, 'id'> & { id?: string }

function timeLabel(event: WeeklyEvent) {
  const start = event.start_time?.slice(0, 5)
  const end = event.end_time?.slice(0, 5)
  if (!start) return end ? `Until ${end}` : 'All day'
  return end ? `${start}–${end}` : start
}

export default function CalendarWeeklyEvents() {
  const { householdId } = useHousehold()
  const { today } = useCalendarClock()
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const day = selectedDay ?? weekday(today)
  const [events, setEvents] = useState<WeeklyEvent[]>()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [extraDays, setExtraDays] = useState<number[]>([])
  const [removal, setRemoval] = useState<WeeklyEvent | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('weekly_events').select(eventFields)
      .eq('household_id', householdId).eq('active', true).order('start_time').order('title')
    if (error) setStatus('Could not load weekly events. Refresh to try again.')
    setEvents(data ?? [])
  }, [householdId])

  useEffect(() => { void load() }, [load])

  function chooseDay(nextDay: number) {
    setSelectedDay(nextDay)
    setRemoval(null)
    setStatus('')
    if (draft && !draft.id) {
      changeDraft({ day_of_week: nextDay })
      setExtraDays([])
    }
  }

  function edit(event?: WeeklyEvent) {
    setDraft(event ?? { day_of_week: day, title: '', start_time: null, end_time: null, location: null, notes: null })
    setExtraDays([])
    setRemoval(null)
    setStatus('')
  }

  function changeDraft(change: Partial<Draft>) {
    setDraft((current) => current ? { ...current, ...change } : current)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !draft.title.trim() || busy) return
    setBusy(true)
    setStatus('')
    const fields = {
      title: draft.title.trim(), start_time: draft.start_time || null, end_time: draft.end_time || null,
      location: draft.location?.trim() || null, notes: draft.notes?.trim() || null,
    }
    const table = supabase.from('weekly_events')
    const targets = [draft.day_of_week, ...extraDays]
    const result = draft.id ? await table.update(fields).eq('id', draft.id).eq('household_id', householdId).select('id')
      : await table.insert(targets.map((target) => ({ ...fields, household_id: householdId, day_of_week: target, active: true }))).select('id')
    setBusy(false)
    if (result.error || !result.data?.length) {
      setStatus('Could not save the event. Unlock the Parent Zone and try again.')
      return
    }
    setSelectedDay(draft.day_of_week)
    setStatus(draft.id ? 'Changes saved.' : targets.length > 1 ? `Event added to ${targets.length} days.` : `Event added to ${days[draft.day_of_week - 1]}.`)
    setDraft(null)
    setExtraDays([])
    await load()
  }

  async function remove() {
    if (!removal || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('weekly_events').delete()
      .eq('id', removal.id).eq('household_id', householdId).select('id').maybeSingle()
    setBusy(false)
    if (error || !data) {
      setStatus('Could not remove the event. Unlock the Parent Zone and try again.')
      return
    }
    if (draft?.id === removal.id) setDraft(null)
    setRemoval(null)
    setStatus('Weekly event removed.')
    await load()
  }

  const dayEvents = events?.filter((event) => event.day_of_week === day)

  return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="weekly-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="weekly-heading" className="text-xl font-semibold">Weekly events</h2>
      {!draft && <button type="button" onClick={() => edit()} className={buttonStyle}>Add weekly event</button>}
    </div>
    <div className="mt-3 grid grid-cols-7 gap-1" aria-label="Choose a weekday" role="group">
      {days.map((label, index) => <button type="button" key={label} aria-label={label} aria-pressed={day === index + 1}
        onClick={() => chooseDay(index + 1)} disabled={busy || !!draft?.id}
        className={`min-h-10 rounded-lg border text-sm font-semibold ${day === index + 1
          ? 'border-blue-300 bg-blue-50 text-blue-900' : 'border-transparent bg-slate-50 text-slate-700 hover:bg-slate-100'}`}>
        <span className="sm:hidden">{label.slice(0, 3)}</span><span className="hidden sm:inline">{label}</span>
      </button>)}
    </div>

    {draft && <form onSubmit={save} className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <fieldset disabled={busy} className="grid grid-cols-2 gap-3">
        <legend className="sr-only">{draft.id ? 'Edit weekly event' : 'Add weekly event'}</legend>
        <label className="col-span-2 grid gap-1 text-sm font-medium">
          Title
          <input className={inputStyle} required value={draft.title} onChange={(event) => changeDraft({ title: event.target.value })} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          Starts (optional)
          <input className={inputStyle} type="time" step="any" value={draft.start_time ?? ''} onChange={(event) => changeDraft({ start_time: event.target.value })} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          Ends (optional)
          <input className={inputStyle} type="time" step="any" value={draft.end_time ?? ''} onChange={(event) => changeDraft({ end_time: event.target.value })} />
        </label>
        {!draft.id && <fieldset className="col-span-2">
          <legend className="mb-1 text-sm font-medium">Repeats on</legend>
          <div className="flex flex-wrap gap-1.5">
            {days.map((label, index) => {
              const target = index + 1
              const primary = target === draft.day_of_week
              return <label key={label} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <input type="checkbox" className="accent-blue-600" aria-label={label} checked={primary || extraDays.includes(target)}
                  disabled={primary} onChange={(event) => setExtraDays((current) => event.target.checked ? [...current, target] : current.filter((value) => target !== value))} />
                {label.slice(0, 3)}
              </label>
            })}
          </div>
        </fieldset>}
        <details className="col-span-2">
          <summary className="w-fit cursor-pointer py-1 text-sm font-semibold text-slate-700">Location and notes</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium">
              Location
              <input className={inputStyle} value={draft.location ?? ''} onChange={(event) => changeDraft({ location: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Notes
              <input className={inputStyle} value={draft.notes ?? ''} onChange={(event) => changeDraft({ notes: event.target.value })} />
            </label>
          </div>
        </details>
        <div className="col-span-2 flex flex-wrap gap-2">
          <button type="submit" className={buttonStyle} disabled={!draft.title.trim()}>
            {draft.id ? 'Save changes' : extraDays.length ? `Add to ${extraDays.length + 1} days` : `Add to ${days[draft.day_of_week - 1]}`}
          </button>
          <button type="button" onClick={() => { setDraft(null); setStatus('') }} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold">Cancel</button>
        </div>
      </fieldset>
    </form>}

    {status && <p role="status" className="mt-3 text-sm text-slate-700">{status}</p>}
    {!dayEvents && <p className="mt-4 text-sm text-slate-600">Loading weekly events…</p>}
    {dayEvents?.length === 0 && <p className="mt-4 text-sm text-slate-600">No weekly events on {days[day - 1]}.</p>}
    {!!dayEvents?.length && <ul className="mt-3 divide-y divide-slate-200 border-t border-slate-200">
      {dayEvents.map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
        <div className="min-w-0 flex-1 basis-40 break-words">
          <p className="font-semibold">{event.title}</p>
          <p className="text-sm text-slate-600">{timeLabel(event)}{event.location && ` · ${event.location}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
          {removal?.id === event.id ? <>
            <span className="font-normal">Remove this event?</span>
            <button type="button" onClick={() => void remove()} disabled={busy} className="min-h-9 text-red-700 underline">Remove</button>
            <button type="button" onClick={() => setRemoval(null)} disabled={busy} className="min-h-9 underline">Cancel</button>
          </> : <>
            <button type="button" onClick={() => edit(event)} disabled={busy} className="min-h-9 underline">Edit</button>
            <button type="button" onClick={() => setRemoval(event)} disabled={busy} className="min-h-9 text-red-700 underline">Remove</button>
          </>}
        </div>
      </li>)}
    </ul>}
  </section>
}
