'use client'

import { useState } from 'react'
import Link from 'next/link'
import ParentGate from '@/components/ParentGate'
import CalendarAppointments from '@/components/CalendarAppointments'
import CalendarImport from '@/components/CalendarImport'
import CalendarReminders from '@/components/CalendarReminders'
import CalendarSync from '@/components/CalendarSync'
import CalendarWeeklyEvents from '@/components/CalendarWeeklyEvents'

const sections = [
  { id: 'appointments', label: 'Appointments' },
  { id: 'weekly', label: 'Weekly events' },
  { id: 'calendars', label: 'Calendars' },
  { id: 'reminders', label: 'Reminders' },
] as const

type Section = typeof sections[number]['id']

function ScheduleSections() {
  const [active, setActive] = useState<Section>('appointments')
  const [visited, setVisited] = useState<Section[]>(['appointments'])

  function open(section: Section) {
    setActive(section)
    setVisited((current) => current.includes(section) ? current : [...current, section])
  }

  return <>
    <nav aria-label="Our Week sections" className="mb-3 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1 min-[420px]:grid-cols-4">
      {sections.map((section) => <button key={section.id} type="button" aria-pressed={active === section.id}
        aria-controls={`week-${section.id}`} onClick={() => open(section.id)}
        className={`min-h-11 rounded-xl px-2 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
          active === section.id ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'
        }`}>
        {section.label}
      </button>)}
    </nav>
    <div id="week-appointments" hidden={active !== 'appointments'}>
      <CalendarAppointments />
    </div>
    <div id="week-weekly" hidden={active !== 'weekly'}>
      {visited.includes('weekly') && <CalendarWeeklyEvents />}
    </div>
    <div id="week-calendars" hidden={active !== 'calendars'} className="space-y-3">
      {visited.includes('calendars') && <>
        <details name="our-week-calendars" className="group rounded-2xl border border-slate-200 bg-white open:border-blue-200">
          <summary className="cursor-pointer px-4 py-3 font-semibold group-open:text-blue-700 sm:px-5">Sync a personal calendar</summary>
          <CalendarSync />
        </details>
        <details name="our-week-calendars" className="group rounded-2xl border border-slate-200 bg-white open:border-blue-200">
          <summary className="cursor-pointer px-4 py-3 font-semibold group-open:text-blue-700 sm:px-5">Import a calendar file</summary>
          <CalendarImport />
        </details>
      </>}
    </div>
    <div id="week-reminders" hidden={active !== 'reminders'}>
      {visited.includes('reminders') && <CalendarReminders />}
    </div>
  </>
}

export default function ParentSchedulePage() {
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-4 text-slate-900 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-4xl">
        <header className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/parent" className="inline-flex min-h-10 items-center text-sm font-semibold text-slate-700 hover:underline">Parent Zone</Link>
            <Link href="/schedule" className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">View Our Day</Link>
          </div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Our Week</h1>
        </header>
        <ParentGate><ScheduleSections /></ParentGate>
      </div>
    </main>
  )
}
