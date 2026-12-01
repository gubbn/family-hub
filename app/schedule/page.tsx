'use client'

import { useEffect, useMemo, useState } from 'react'
import NavBar from '@/components/NavBar'
import { useHousehold } from '@/components/AuthProvider'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { supabase } from '@/lib/supabaseClient'
import { joinMealsToPlan } from '@/lib/mealPlan'
import { loadCalendarSources } from '@/lib/calendarSources'
import { useMobileLayout } from '@/lib/useMobileLayout'
import {
  addDays, appointmentFields, datedCalendarEvents, eventsForDay, eventTimeLabel, formatCalendarDay, nextEventForDay,
  weekday, weekStart, type CalendarAppointment, type CalendarEvent, type ImportedCalendarSource, type WeeklyEvent,
} from '@/supabase/functions/_shared/calendar'

type MealPlanItem = {
  day_of_week: number
  meal_id: string | null
  notes: string | null
  meals: { id: string; title: string } | null
}

function EventDetails({ event, day }: { event: CalendarEvent; day: string }) {
  return <>
    <p className="mt-1 text-sm text-slate-700">{eventTimeLabel(event, day)}</p>
    {event.location && <p className="mt-1 break-words text-sm text-slate-600">{event.location}</p>}
    {event.notes && <p className="mt-2 whitespace-pre-line break-words text-sm text-slate-600">{event.notes}</p>}
  </>
}

export default function SchedulePage() {
  const { householdId } = useHousehold()
  const { today, time, timeZone } = useCalendarClock()
  const mobileLayout = useMobileLayout()
  const [events, setEvents] = useState<WeeklyEvent[]>([])
  const [calendarSources, setCalendarSources] = useState<ImportedCalendarSource[]>([])
  const [appointments, setAppointments] = useState<{ range: string; data: CalendarAppointment[]; error: boolean }>()
  const [mealPlan, setMealPlan] = useState<MealPlanItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [selectedView, setView] = useState<'day' | 'week' | null>(null)
  const view = selectedView ?? (mobileLayout ? 'day' : 'week')
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    async function load() {
      const [weekly, calendars, plan, meals] = await Promise.all([
        supabase.from('weekly_events').select('id, title, day_of_week, start_time, end_time, location, notes')
          .eq('household_id', householdId).eq('active', true),
        loadCalendarSources(householdId),
        supabase.from('meal_plan').select('day_of_week, meal_id, notes').eq('household_id', householdId).eq('active', true),
        supabase.from('meals').select('id, title').eq('household_id', householdId),
      ])
      if (!active) return
      setEvents(weekly.data || [])
      setCalendarSources(calendars.sources)
      setMealPlan(joinMealsToPlan(plan.data || [], meals.data || []))
      setLoadError(!!(weekly.error || calendars.error || plan.error || meals.error))
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [householdId])

  const selected = selectedDate ?? today
  const dateStart = view === 'week' ? weekStart(selected) : selected
  const numberOfDays = view === 'week' ? 7 : 1
  const dateEnd = addDays(dateStart, numberOfDays)
  const upcomingEnd = addDays(today, 7)
  const range = `and(event_date.gte.${dateStart},event_date.lt.${dateEnd}),and(event_date.gte.${today},event_date.lt.${upcomingEnd})`
  const lastDate = addDays(dateStart, numberOfDays - 1)
  const dateRange = Array.from({ length: numberOfDays }, (_, index) => addDays(dateStart, index))

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.from('calendar_appointments').select(appointmentFields)
        .eq('household_id', householdId).or(range)
      if (active) setAppointments({ range, data: data ?? [], error: !!error })
    }
    void load()
    return () => { active = false }
  }, [householdId, range])

  const dated = appointments?.range === range ? appointments : undefined
  const scheduleLoading = loading || !dated
  const expanded = useMemo(() => {
    const displayed = datedCalendarEvents(calendarSources, dated?.data ?? [], dateStart, dateEnd, timeZone)
    const upcoming = datedCalendarEvents(calendarSources, dated?.data ?? [], today, upcomingEnd, timeZone)
    return { displayed: displayed.events, upcoming: upcoming.events, error: displayed.error || upcoming.error }
  }, [calendarSources, dated, dateStart, dateEnd, timeZone, today, upcomingEnd])

  const mealForDay = (day: string) => mealPlan.find((item) => item.day_of_week === weekday(day) && item.meals)
  const todaysMeal = mealForDay(today)
  const upcoming = Array.from({ length: 7 }, (_, offset) => {
    const day = addDays(today, offset)
    const event = offset === 0
      ? nextEventForDay(day, time, events, expanded.upcoming)
      : eventsForDay(day, events, expanded.upcoming)[0]
    return { day, event }
  }).find((item) => item.event)

  return (
    <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6">
      <div className="mx-auto flex max-w-[1600px] flex-col">
        <NavBar />
        <h1 className="mb-3 text-4xl font-bold tracking-tight sm:text-5xl md:mb-6">Our Day</h1>

        <details open={!mobileLayout} className="order-last mt-3 rounded-2xl bg-white p-3 shadow-sm md:order-none md:mb-6 md:mt-0 md:rounded-3xl md:p-6">
          <summary className="cursor-pointer font-semibold text-slate-800 md:hidden">Coming Up</summary>
          <h2 className="mb-4 hidden text-2xl font-semibold md:block">Coming Up</h2>
          <div className="mt-3 grid gap-2 md:mt-0 md:grid-cols-2 md:gap-4">
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-3 md:p-5">
              <h3 className="text-sm font-medium text-orange-700">Tonight&apos;s Dinner</h3>
              {todaysMeal?.meals ? <>
                <p className="mt-1 text-2xl font-bold">{todaysMeal.meals.title}</p>
                {todaysMeal.notes && <p className="mt-2 text-sm text-slate-600">{todaysMeal.notes}</p>}
              </> : !loading && <p className="mt-1 text-sm text-slate-600">No meal planned.</p>}
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3 md:p-5">
              <h3 className="text-sm font-medium text-blue-700">Next Event</h3>
              {upcoming?.event ? <>
                <p className="mt-1 break-words text-2xl font-bold">{upcoming.event.title}</p>
                <p className="mt-2 text-sm font-medium text-blue-700">
                  {upcoming.day === today ? 'Today' : formatCalendarDay(upcoming.day, { weekday: 'long', day: 'numeric', month: 'short' })}
                </p>
                <EventDetails event={upcoming.event} day={upcoming.day} />
              </> : !scheduleLoading && <p className="mt-1 text-sm text-slate-600">Nothing else scheduled in the next seven days.</p>}
            </div>
          </div>
        </details>

        <section className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6" aria-label="Calendar">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-4 md:gap-3">
            <h2 className="text-xl font-bold" aria-live="polite">
              {view === 'day'
                ? formatCalendarDay(dateStart, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
                : `${formatCalendarDay(dateStart, { day: 'numeric', month: 'short', ...(dateStart.slice(0, 4) !== lastDate.slice(0, 4) && { year: 'numeric' }) })} – ${formatCalendarDay(lastDate, { day: 'numeric', month: 'short', year: 'numeric' })}`}
            </h2>
            <div className="flex flex-wrap gap-1 text-sm font-semibold md:gap-2">
              {(['day', 'week'] as const).map((option) => <button key={option} type="button" aria-pressed={view === option}
                onClick={() => setView(option)} className={`min-h-11 rounded-lg border px-2.5 py-2 md:px-3 ${view === option ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                {option === 'day' ? 'Day' : 'Week'}
              </button>)}
              <button type="button" onClick={() => setSelectedDate(addDays(dateStart, -numberOfDays))}
                aria-label={`Previous ${view}`} className="min-h-11 rounded-lg border border-slate-300 px-2.5 py-2 md:px-3">Previous</button>
              <button type="button" onClick={() => setSelectedDate(null)} className="min-h-11 rounded-lg border border-slate-300 px-2.5 py-2 md:px-3">Today</button>
              <button type="button" onClick={() => setSelectedDate(addDays(dateStart, numberOfDays))}
                aria-label={`Next ${view}`} className="min-h-11 rounded-lg border border-slate-300 px-2.5 py-2 md:px-3">Next</button>
            </div>
          </div>
          {scheduleLoading && <p role="status" className="mb-3 text-sm text-slate-600">Loading schedule…</p>}
          {(loadError || dated?.error || expanded.error) && <p role="status" className="mb-3 text-sm text-red-700">
            {loadError || dated?.error ? 'Some schedule items could not load. Refresh to try again.' : 'Could not display some calendar events for these dates.'}
          </p>}
          <div className={view === 'week' ? 'grid gap-2 sm:grid-cols-2 md:gap-3 lg:grid-cols-4 2xl:grid-cols-7' : 'grid gap-3'}>
            {dateRange.map((day) => {
              const meal = mealForDay(day)
              const dayEvents = eventsForDay(day, events, expanded.displayed)
              return <section key={day} aria-current={day === today ? 'date' : undefined}
                className={`min-w-0 rounded-xl border p-2.5 md:rounded-2xl md:p-4 ${day === today ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-slate-50'}`}>
                <h3 className={`mb-1 text-base font-bold md:mb-3 md:text-lg ${view === 'day' ? 'sr-only md:not-sr-only' : ''}`}>{formatCalendarDay(day, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
                <div className="space-y-2 md:space-y-3">
                  {meal?.meals && <div className="rounded-xl border border-orange-200 bg-orange-50 p-3">
                    <p className="text-sm font-medium text-orange-700">Dinner</p>
                    <p className="break-words font-semibold">{meal.meals.title}</p>
                    {meal.notes && <p className="mt-1 text-sm text-slate-600">{meal.notes}</p>}
                  </div>}
                  {dayEvents.map((event) => <div key={event.id} className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="break-words font-semibold">{event.title}</p>
                    <EventDetails event={event} day={day} />
                  </div>)}
                  {!scheduleLoading && dayEvents.length === 0 && !meal && <p className="text-sm text-slate-600">Nothing scheduled</p>}
                </div>
              </section>
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
