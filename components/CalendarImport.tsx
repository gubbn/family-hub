'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useHousehold } from './AuthProvider'
import { supabase } from '@/lib/supabaseClient'
import {
  calendarDay, calendarNameLimit, calendarUploadLimit, normalizeCalendarName, prepareCalendar,
} from '@/supabase/functions/_shared/calendar'

type ImportedCalendar = { file_name: string; imported_at: string; display_name: string | null }

const importDetails = 'file_name, imported_at, display_name'

export default function CalendarImport() {
  const { householdId } = useHousehold()
  const [calendar, setCalendar] = useState<ImportedCalendar | null>(null)
  const [calendarName, setCalendarName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const displayName = normalizeCalendarName(calendarName)
  const nameChanged = !!calendar && displayName !== calendar.display_name

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.from('calendar_imports')
        .select(importDetails).eq('household_id', householdId).maybeSingle<ImportedCalendar>()
      if (!active) return
      if (error) setMessage('Could not load the imported calendar. Refresh to try again.')
      else {
        setCalendar(data)
        setCalendarName(data?.display_name ?? '')
      }
      setLoading(!!error)
    }
    void load()
    return () => { active = false }
  }, [householdId])

  async function saveCalendar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working || !file && !nameChanged) return
    if (file && (!/\.ics$/i.test(file.name) || file.size > calendarUploadLimit)) {
      setMessage('Choose an iCalendar (.ics) file under 2 MB.')
      return
    }

    setWorking(true)
    setMessage('')
    try {
      if (!file && calendar) {
        const { data, error } = await supabase.from('calendar_imports').update({ display_name: displayName })
          .eq('household_id', householdId).eq('imported_at', calendar.imported_at).select(importDetails)
          .maybeSingle<ImportedCalendar>()
        if (error || !data) {
          setMessage('Could not save the calendar name. Unlock the Parent Zone and refresh before trying again.')
          return
        }
        setCalendar(data)
        setCalendarName(data.display_name ?? '')
        setMessage(data.display_name ? 'Calendar name saved.' : 'Calendar name removed.')
        return
      }
      if (!file) return

      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
      let prepared: ReturnType<typeof prepareCalendar>
      try {
        prepared = prepareCalendar(await file.text(), calendarDay(new Date(), timeZone), timeZone)
      } catch (error) {
        const details = error instanceof Error ? error.message : ''
        setMessage(details.startsWith('The calendar uses') || details.startsWith('This calendar') || details.startsWith('This file')
          ? details : 'Could not read this calendar. Export a new .ics file and try again.')
        return
      }

      const { data, error } = await supabase.from('calendar_imports').upsert({
        household_id: householdId,
        file_name: file.name.slice(0, 255),
        display_name: displayName,
        contents: prepared.contents,
        imported_at: new Date().toISOString(),
      }).select(importDetails).single<ImportedCalendar>()
      if (error) {
        setMessage(error.code === '42501'
          ? 'Unlock the Parent Zone again to import the calendar.'
          : 'Could not save the calendar. Please try again.')
        return
      }
      setCalendar(data)
      setCalendarName(data.display_name ?? '')
      setFile(null)
      if (input.current) input.current.value = ''
      setMessage(prepared.count ? 'Calendar imported. View it in Our Day.' : 'This calendar file has no events.')
    } finally {
      setWorking(false)
    }
  }

  async function removeCalendar() {
    setWorking(true)
    const { data, error } = await supabase.from('calendar_imports').delete()
      .eq('household_id', householdId).select('household_id').maybeSingle()
    setWorking(false)
    if (error || !data) {
      setMessage('Could not remove the calendar. Unlock the Parent Zone and try again.')
      return
    }
    setCalendar(null)
    setCalendarName('')
    setConfirmRemoval(false)
    setMessage('Imported calendar removed.')
  }

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm">
      <h2 className="text-2xl font-semibold">Import a calendar</h2>
      <p className="mt-2 text-slate-600">Upload an .ics export to show its events in Our Day. Upload a fresh export when your calendar changes.</p>
      {calendar && <p className="mt-3 break-words text-sm text-slate-700">
        <strong>{calendar.file_name}</strong> · Imported {new Date(calendar.imported_at).toLocaleDateString('en-GB')}
      </p>}
      <form onSubmit={saveCalendar} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid w-full max-w-sm gap-1 text-sm font-medium">
          Calendar name (optional)
          <input type="text" value={calendarName} placeholder="School" maxLength={calendarNameLimit}
            disabled={loading || working} aria-describedby="calendar-name-example"
            onChange={(event) => { setCalendarName(event.target.value); setMessage('') }}
            className="rounded-xl border border-slate-300 px-3 py-2.5" />
          <span id="calendar-name-example" className="break-words font-normal text-slate-600">
            With a name, event titles appear as <strong>{displayName ?? 'School'}: Sports day</strong>.
          </span>
        </label>
        <label className="grid max-w-full gap-1 text-sm font-medium">
          Calendar file
          <input ref={input} type="file" accept=".ics,text/calendar" required={!calendar} disabled={loading || working}
            onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage('') }}
            className="max-w-full rounded-xl border border-slate-300 p-2 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-2 file:py-1" />
        </label>
        <button type="submit" disabled={(!file && !nameChanged) || loading || working}
          className="rounded-xl bg-slate-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50">
          {!calendar ? 'Import calendar' : file ? 'Replace calendar' : 'Save calendar name'}
        </button>
      </form>
      {calendar && (confirmRemoval ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>Remove the imported calendar from Our Day?</span>
          <button type="button" disabled={working} onClick={removeCalendar} className="font-semibold text-red-700 underline">Remove</button>
          <button type="button" onClick={() => setConfirmRemoval(false)} className="font-semibold text-slate-700 underline">Cancel</button>
        </div>
      ) : (
        <button type="button" disabled={working} onClick={() => setConfirmRemoval(true)}
          className="mt-3 text-sm font-semibold text-red-700 underline">Remove imported calendar</button>
      ))}
      {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
    </section>
  )
}
