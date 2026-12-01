'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useHousehold } from '@/components/AuthProvider'
import { supabase } from '@/lib/supabaseClient'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { appointmentEvent, appointmentFields, eventTimeLabel, formatCalendarDay, type CalendarAppointment } from '@/supabase/functions/_shared/calendar'

const emptyDetails = { title: '', start_time: '', end_time: '', location: '', notes: '' }
const inputStyle = 'min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal'
const primaryButton = 'min-h-10 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white enabled:hover:bg-blue-700 disabled:opacity-50'

export default function CalendarAppointments() {
  const { householdId } = useHousehold()
  const { today } = useCalendarClock()
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const date = selectedDate ?? today
  const [appointments, setAppointments] = useState<{ date: string; items: CalendarAppointment[]; error: boolean }>()
  const [details, setDetails] = useState(emptyDetails)
  const [editing, setEditing] = useState<CalendarAppointment | null>(null)
  const [draftDate, setDraftDate] = useState<string | null>(null)
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!date) return
    let active = true
    async function load() {
      const { data, error } = await supabase.from('calendar_appointments').select(appointmentFields)
        .eq('household_id', householdId).eq('event_date', date).order('start_time', { nullsFirst: true }).order('title')
      if (active) setAppointments({ date, items: data ?? [], error: !!error })
    }
    void load()
    return () => { active = false }
  }, [date, householdId, revision])

  function updateDetail(key: keyof typeof details, value: string) {
    setDetails((current) => ({ ...current, [key]: value, ...(key === 'start_time' && !value && { end_time: '' }) }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = details.title.trim()
    if (working || !draftDate || !title) return
    if (details.end_time && (!details.start_time || details.end_time <= details.start_time)) {
      setMessage('Choose an end time after the start time.')
      return
    }
    setWorking(true)
    setMessage('')
    const values = {
      event_date: draftDate, title, start_time: details.start_time || null, end_time: details.end_time || null,
      location: details.location.trim() || null, notes: details.notes.trim() || null,
    }
    const table = supabase.from('calendar_appointments')
    const query = editing ? table.update(values).eq('id', editing.id).eq('household_id', householdId)
      : table.insert({ ...values, household_id: householdId })
    const { data, error } = await query.select('id').maybeSingle()
    setWorking(false)
    if (error || !data) {
      setMessage('Could not save the appointment. Unlock the Parent Zone and try again.')
      return
    }
    setMessage(editing ? 'Appointment updated.' : 'Appointment added to Our Day.')
    setSelectedDate(draftDate)
    setEditing(null)
    setDraftDate(null)
    setRevision((current) => current + 1)
  }

  function edit(appointment?: CalendarAppointment) {
    setEditing(appointment ?? null)
    setDraftDate(appointment?.event_date ?? date)
    setDetails(appointment ? {
      title: appointment.title, start_time: appointment.start_time?.slice(0, 5) ?? '',
      end_time: appointment.end_time?.slice(0, 5) ?? '', location: appointment.location ?? '', notes: appointment.notes ?? '',
    } : emptyDetails)
    setMessage('')
    setConfirmRemoval(null)
  }

  async function remove(id: string) {
    setWorking(true)
    const { data, error } = await supabase.from('calendar_appointments').delete()
      .eq('household_id', householdId).eq('id', id).select('id').maybeSingle()
    setWorking(false)
    if (error || !data) {
      setMessage('Could not remove the appointment. Unlock the Parent Zone and try again.')
      return
    }
    setConfirmRemoval(null)
    if (editing?.id === id) {
      setEditing(null)
      setDraftDate(null)
    }
    setRevision((current) => current + 1)
    setMessage('Appointment removed.')
  }

  const dayAppointments = appointments?.date === date ? appointments : undefined

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="appointment-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="appointment-heading" className="text-xl font-semibold">One-off appointments</h2>
        {draftDate === null && <button type="button" onClick={() => edit()} disabled={working} className={primaryButton}>Add appointment</button>}
      </div>
      <label className="mt-3 flex w-fit flex-wrap items-center gap-2 text-sm font-medium">
        Show date
        <input className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2" type="date" value={date}
          min="0001-01-01" max="9999-12-31" disabled={working} onChange={(event) => {
            if (event.target.validity.valid) setSelectedDate(event.target.value || null)
            setConfirmRemoval(null)
          }} />
      </label>
      {draftDate !== null && <form onSubmit={save} className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <fieldset disabled={working} className="grid grid-cols-2 gap-3">
          <legend className="sr-only">{editing ? 'Edit appointment' : 'Add appointment'}</legend>
          <label className="col-span-2 grid gap-1 text-sm font-medium sm:col-span-1">
            Title
            <input className={inputStyle} value={details.title} maxLength={120} required onChange={(event) => updateDetail('title', event.target.value)} />
          </label>
          <label className="col-span-2 grid gap-1 text-sm font-medium sm:col-span-1">
            Appointment date
            <input className={inputStyle} type="date" value={draftDate} required min="0001-01-01" max="9999-12-31"
              onChange={(event) => setDraftDate(event.target.value)} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Start time (optional)
            <input className={inputStyle} type="time" value={details.start_time} onChange={(event) => updateDetail('start_time', event.target.value)} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            End time (optional)
            <input className={inputStyle} type="time" value={details.end_time} disabled={!details.start_time}
              onChange={(event) => updateDetail('end_time', event.target.value)} />
          </label>
          <details className="col-span-2">
            <summary className="w-fit cursor-pointer py-1 text-sm font-semibold text-slate-700">Location and notes</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Location
                <input className={inputStyle} value={details.location} maxLength={255} onChange={(event) => updateDetail('location', event.target.value)} />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Notes
                <textarea className={inputStyle} value={details.notes} rows={2} maxLength={2000} onChange={(event) => updateDetail('notes', event.target.value)} />
              </label>
            </div>
          </details>
          <div className="col-span-2 flex flex-wrap gap-2">
            <button type="submit" disabled={!details.title.trim() || !draftDate} className={primaryButton}>
              {editing ? 'Save appointment' : 'Add appointment'}
            </button>
            <button type="button" onClick={() => { setEditing(null); setDraftDate(null); setMessage('') }}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold">Cancel</button>
          </div>
        </fieldset>
      </form>}
      {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
      {date && <div className="mt-3 border-t border-slate-200 pt-3">
        <h3 className="font-semibold">{formatCalendarDay(date, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</h3>
        {!dayAppointments && <p className="mt-2 text-sm text-slate-600">Loading appointments…</p>}
        {dayAppointments?.error && <p className="mt-2 text-sm text-red-700">Could not load appointments.</p>}
        {dayAppointments && !dayAppointments.error && !dayAppointments.items.length && <p className="mt-2 text-sm text-slate-600">No one-off appointments.</p>}
        {!!dayAppointments?.items.length && <ul className="mt-2 grid gap-2">
          {dayAppointments.items.map((appointment) => (
            <li key={appointment.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-slate-50 p-3">
              <div className="min-w-0 break-words">
                <p className="font-semibold">{appointment.title}</p>
                <p className="text-sm text-slate-600">{eventTimeLabel(appointmentEvent(appointment), date)}{appointment.location && ` · ${appointment.location}`}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                {confirmRemoval === appointment.id ? <>
                  <p>Remove {appointment.title}?</p>
                  <button type="button" disabled={working} onClick={() => remove(appointment.id)} className="font-semibold text-red-700 underline">Remove</button>
                  <button type="button" disabled={working} onClick={() => setConfirmRemoval(null)} className="font-semibold underline">Cancel</button>
                </> : <>
                  <button type="button" disabled={working} onClick={() => edit(appointment)} className="font-semibold underline">Edit</button>
                  <button type="button" disabled={working} onClick={() => setConfirmRemoval(appointment.id)} className="font-semibold text-red-700 underline">Remove</button>
                </>}
              </div>
            </li>
          ))}
        </ul>}
      </div>}
    </section>
  )
}
