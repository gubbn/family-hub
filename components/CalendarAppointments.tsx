'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useHousehold } from '@/components/AuthProvider'
import { supabase } from '@/lib/supabaseClient'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { appointmentEvent, appointmentFields, eventTimeLabel, formatCalendarDay, type CalendarAppointment } from '@/supabase/functions/_shared/calendar'

const emptyDetails = { title: '', start_time: '', end_time: '', location: '', notes: '' }
const inputStyle = 'min-w-0 rounded-xl border border-slate-300 px-3 py-2.5 font-normal'

export default function CalendarAppointments() {
  const { householdId } = useHousehold()
  const { today } = useCalendarClock()
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const date = selectedDate ?? today
  const [appointments, setAppointments] = useState<{ date: string; items: CalendarAppointment[]; error: boolean }>()
  const [details, setDetails] = useState(emptyDetails)
  const [editing, setEditing] = useState<CalendarAppointment | null>(null)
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
    if (working || !date || !title) return
    if (details.end_time && (!details.start_time || details.end_time <= details.start_time)) {
      setMessage('Choose an end time after the start time.')
      return
    }
    setWorking(true)
    setMessage('')
    const values = {
      event_date: date, title, start_time: details.start_time || null, end_time: details.end_time || null,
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
    setSelectedDate(date)
    setEditing(null)
    setDetails(emptyDetails)
    setRevision((current) => current + 1)
  }

  function edit(appointment: CalendarAppointment) {
    setEditing(appointment)
    setSelectedDate(appointment.event_date)
    setDetails({
      title: appointment.title, start_time: appointment.start_time?.slice(0, 5) ?? '',
      end_time: appointment.end_time?.slice(0, 5) ?? '', location: appointment.location ?? '', notes: appointment.notes ?? '',
    })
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
      setDetails(emptyDetails)
    }
    setRevision((current) => current + 1)
    setMessage('Appointment removed.')
  }

  const dayAppointments = appointments?.date === date ? appointments : undefined

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm" aria-labelledby="appointment-heading">
      <h2 id="appointment-heading" className="text-2xl font-semibold">One-off appointments</h2>
      <p className="mt-2 text-slate-600">Add an appointment to Our Day for a specific date.</p>
      <form onSubmit={save} className="mt-4">
        <fieldset disabled={working} className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">
            Date
            <input className={inputStyle} type="date" value={date} required min="0001-01-01" max="9999-12-31"
              onChange={(event) => { setSelectedDate(event.target.value); setConfirmRemoval(null) }} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Title
            <input className={inputStyle} value={details.title} maxLength={120} required onChange={(event) => updateDetail('title', event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Start time (optional)
            <input className={inputStyle} type="time" value={details.start_time} onChange={(event) => updateDetail('start_time', event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            End time (optional)
            <input className={inputStyle} type="time" value={details.end_time} disabled={!details.start_time}
              onChange={(event) => updateDetail('end_time', event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium sm:col-span-2">
            Location (optional)
            <input className={inputStyle} value={details.location} maxLength={255} onChange={(event) => updateDetail('location', event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium sm:col-span-2">
            Notes (optional)
            <textarea className={inputStyle} value={details.notes} rows={2} maxLength={2000} onChange={(event) => updateDetail('notes', event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" disabled={!details.title.trim() || !date}
              className="rounded-xl bg-slate-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              {editing ? 'Save appointment' : 'Add appointment'}
            </button>
            {editing && <button type="button" onClick={() => { setEditing(null); setDetails(emptyDetails); setMessage('') }}
              className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold">Cancel edit</button>}
          </div>
        </fieldset>
      </form>
      {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
      {date && <div className="mt-5 border-t border-slate-200 pt-4">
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
