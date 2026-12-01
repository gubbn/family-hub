import ICAL from 'ical.js'

export type WeeklyEvent = {
  id: string
  title: string
  day_of_week: number
  start_time: string | null
  end_time: string | null
  location: string | null
  notes: string | null
}

export type CalendarEvent = {
  id: string
  title: string
  startDay: string
  lastDay: string
  startTime: string | null
  endTime: string | null
  location: string | null
  notes: string | null
}

export type ImportedCalendarSource = { contents: string; display_name: string | null }

export type CalendarAppointment = {
  id: string
  event_date: string
  title: string
  start_time: string | null
  end_time: string | null
  location: string | null
  notes: string | null
}

export const appointmentFields = 'id, event_date, title, start_time, end_time, location, notes'

export const calendarUploadLimit = 2 * 1024 * 1024
export const calendarNameLimit = 60
export const reminderLabels = { today: 'Today', tomorrow: 'Tomorrow', week: 'This week' }
export type ReminderScope = keyof typeof reminderLabels

const calendarFields = new Set([
  'uid', 'sequence', 'dtstamp', 'dtstart', 'dtend', 'duration', 'summary',
  'location', 'description', 'status', 'rrule', 'rdate', 'exdate', 'recurrence-id',
])

export function normalizeCalendarName(name: string) {
  return name.trim().replace(/[\s:]+$/, '') || null
}

export function calendarDay(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' }).format(date)
}

export function calendarTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date)
}

export function addDays(day: string, amount: number) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function weekday(day: string) {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7
}

export function weekStart(day: string) {
  return addDays(day, 1 - weekday(day))
}

export function formatCalendarDay(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`))
}

function readCalendar(source: string) {
  const calendar = new ICAL.Component(ICAL.parse(source.replace(/^\uFEFF/, '')))
  if (calendar.name !== 'vcalendar') throw new Error('Choose an iCalendar (.ics) file.')
  return calendar
}

export function prepareCalendar(source: string, today: string, timeZone: string) {
  const calendar = readCalendar(source)
  const events = calendar.getAllSubcomponents('vevent')
  if (events.length > 5_000) throw new Error('This file contains more than 5,000 calendar entries.')

  for (const component of [...calendar.getAllSubcomponents()]) {
    if (component.name !== 'vevent' && component.name !== 'vtimezone') calendar.removeSubcomponent(component)
  }
  for (const event of events) {
    for (const property of [...event.getAllProperties()]) {
      if (!calendarFields.has(property.name)) event.removeProperty(property)
    }
    event.removeAllSubcomponents()
  }

  const contents = calendar.toString()
  if (new TextEncoder().encode(contents).length > calendarUploadLimit) {
    throw new Error('Choose a calendar file under 2 MB.')
  }
  calendarOccurrences(contents, today, addDays(today, 7), timeZone)
  return { contents, count: events.length }
}

class IntlTimezone extends ICAL.Timezone {
  readonly formatter: Intl.DateTimeFormat

  constructor(formatter: Intl.DateTimeFormat, name: string) {
    super({ tzid: name })
    this.formatter = formatter
  }

  override utcOffset(time: ICAL.Time) {
    const wallTime = Date.parse(`${time.toString().slice(0, 19)}Z`)
    const offsetAt = (timestamp: number) => {
      const zone = this.formatter.formatToParts(timestamp).find((part) => part.type === 'timeZoneName')?.value
      const match = zone?.match(/^GMT([+-])(\d\d):(\d\d)(?::(\d\d))?$/)
      if (!match) return 0
      return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0))
    }
    const first = offsetAt(wallTime - 86_400_000)
    const second = offsetAt(wallTime - 1000 * first)
    return offsetAt(wallTime - 1000 * second) === second ? second : first
  }
}

function addMissingTimeZones(calendar: ICAL.Component, components: ICAL.Component[], registered: Set<string>) {
  for (const component of components) {
    for (const property of component.getAllProperties()) {
      const zone = property.getParameter('tzid')
      if (typeof zone !== 'string' || ICAL.TimezoneService.has(zone) || calendar.getTimeZoneByID(zone)) continue
      let formatter: Intl.DateTimeFormat
      try {
        formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'longOffset' })
      } catch {
        throw new Error(`The calendar uses an unrecognised time zone (${zone.slice(0, 80)}). Export it with time-zone definitions or in UTC.`)
      }
      ICAL.TimezoneService.register(new IntlTimezone(formatter, zone))
      registered.add(zone)
    }
  }
}

function cancelled(event: ICAL.Event) {
  return event.component.getFirstPropertyValue('status') === 'CANCELLED'
}

function localTime(time: ICAL.Time, timeZone: string) {
  if (time.isDate || time.zone === ICAL.Timezone.localTimezone) {
    const value = time.toString()
    return { day: value.slice(0, 10), clock: value.slice(11, 19) }
  }
  const date = time.toJSDate()
  return { day: calendarDay(date, timeZone), clock: calendarTime(date, timeZone) + date.toISOString().slice(16, 19) }
}

export function calendarOccurrences(
  source: string | undefined, from: string, until: string, timeZone: string, displayName?: string | null,
) {
  if (!source) return []
  const calendar = readCalendar(source)
  const name = normalizeCalendarName(displayName ?? '')
  const components = calendar.getAllSubcomponents('vevent')
  const registered = new Set<string>()
  const occurrences = new Map<string, CalendarEvent>()
  const earliestTime = Date.parse(`${addDays(from, -1)}T00:00:00Z`) / 1000
  const latestTime = Date.parse(`${addDays(until, 1)}T00:00:00Z`) / 1000

  function record(event: ICAL.Event, start: ICAL.Time, end: ICAL.Time, recurrence?: ICAL.Time) {
    // Allow a day on either side for the target zone before converting to local dates.
    if (start.toUnixTime() >= latestTime || end.toUnixTime() < earliestTime) return
    const localStart = localTime(start, timeZone)
    const localEnd = localTime(end, timeZone)
    const lastDay = localEnd.day > localStart.day && (start.isDate || localEnd.clock === '00:00:00')
      ? addDays(localEnd.day, -1)
      : localEnd.day
    if (localStart.day >= until || lastDay < from) return

    const id = JSON.stringify([event.uid, recurrence?.toUnixTime() ?? start.toUnixTime()])
    const title = event.summary || 'Untitled event'
    occurrences.set(id, {
      id,
      title: name ? `${name}: ${title}` : title,
      startDay: localStart.day,
      lastDay,
      startTime: start.isDate ? null : localStart.clock.slice(0, 5),
      endTime: start.isDate || !event.component.hasProperty('dtend') && !event.component.hasProperty('duration')
        ? null : localEnd.clock.slice(0, 5),
      location: event.location || null,
      notes: event.description || null,
    })
    if (occurrences.size > 2_000) throw new Error('This calendar has too many occurrences in the selected dates.')
  }

  try {
    addMissingTimeZones(calendar, components, registered)
    const series = new Map<string, { master?: ICAL.Event; exceptions: Map<number, ICAL.Event> }>()
    for (const component of components) {
      const event = new ICAL.Event(component, { exceptions: [], strictExceptions: true })
      if (!event.uid || !event.startDate && !cancelled(event)) throw new Error('An event is missing its calendar ID or start date.')
      const group = series.get(event.uid) ?? { exceptions: new Map<number, ICAL.Event>() }
      if (event.isRecurrenceException()) {
        const key = event.recurrenceId.toUnixTime()
        const previous = group.exceptions.get(key)
        if (!previous || event.sequence >= previous.sequence) group.exceptions.set(key, event)
      } else if (!group.master || event.sequence >= group.master.sequence) {
        group.master = event
      }
      series.set(event.uid, group)
    }

    let remainingIterations = 1_000_000
    for (const { master, exceptions } of series.values()) {
      if (master && cancelled(master)) continue
      let rangePadding = 0
      let cancelledFrom: number | undefined

      for (const [key, exception] of exceptions) {
        if (!cancelled(exception)) record(exception, exception.startDate, exception.endDate, exception.recurrenceId)
        if (!master?.isRecurring() || !exception.modifiesFuture()) continue
        if (cancelled(exception)) {
          cancelledFrom = Math.min(cancelledFrom ?? key, key)
        } else {
          master.relateException(exception)
          rangePadding = Math.max(rangePadding, key - exception.startDate.toUnixTime())
        }
      }

      if (!master) continue
      if (!master.isRecurring()) {
        if (!exceptions.has(master.startDate.toUnixTime())) record(master, master.startDate, master.endDate)
        continue
      }

      const limit = Date.parse(`${addDays(until, 2)}T00:00:00Z`) / 1000 + rangePadding
      const iterator = master.iterator()
      for (let occurrence = iterator.next(); occurrence; occurrence = iterator.next()) {
        const key = occurrence.toUnixTime()
        if (key >= limit || cancelledFrom !== undefined && key >= cancelledFrom) break
        if (remainingIterations-- <= 0) throw new Error('This calendar has too many recurring events to expand.')
        if (exceptions.has(key)) continue
        const { item, startDate, endDate } = master.getOccurrenceDetails(occurrence)
        record(item, startDate, endDate, occurrence)
      }
    }
    return [...occurrences.values()]
  } finally {
    for (const zone of registered) ICAL.TimezoneService.remove(zone)
  }
}

export function eventsForDay(day: string, weekly: WeeklyEvent[], imported: CalendarEvent[]) {
  const recurring = weekly.filter((event) => event.day_of_week === weekday(day)).map((event): CalendarEvent => ({
    id: `weekly-${event.id}`,
    title: event.title,
    startDay: day,
    lastDay: day,
    startTime: event.start_time?.slice(0, 5) || null,
    endTime: event.end_time?.slice(0, 5) || null,
    location: event.location,
    notes: event.notes,
  }))
  return [...recurring, ...imported.filter((event) => event.startDay <= day && event.lastDay >= day)]
    .sort((a, b) => (a.startDay < day ? '' : a.startTime || '').localeCompare(b.startDay < day ? '' : b.startTime || '')
      || a.title.localeCompare(b.title))
}

export function appointmentEvent(appointment: CalendarAppointment): CalendarEvent {
  return {
    id: `appointment-${appointment.id}`,
    title: appointment.title,
    startDay: appointment.event_date,
    lastDay: appointment.event_date,
    startTime: appointment.start_time?.slice(0, 5) ?? null,
    endTime: appointment.end_time?.slice(0, 5) ?? null,
    location: appointment.location,
    notes: appointment.notes,
  }
}

export function datedCalendarEvents(sources: ImportedCalendarSource[], appointments: CalendarAppointment[], from: string, until: string, timeZone: string) {
  const events = new Map<string, CalendarEvent>()
  let error = false
  for (const source of sources) {
    try {
      for (const event of calendarOccurrences(source.contents, from, until, timeZone, source.display_name)) {
        if (!events.has(event.id)) events.set(event.id, event)
      }
    } catch {
      error = true
    }
  }
  for (const appointment of appointments) {
    if (appointment.event_date >= from && appointment.event_date < until) {
      const event = appointmentEvent(appointment)
      events.set(event.id, event)
    }
  }
  return { events: [...events.values()], error }
}

export function eventTimeLabel(event: CalendarEvent, day: string) {
  if (!event.startTime) return 'All day'
  if (event.startDay < day) return event.lastDay === day && event.endTime && event.endTime !== '00:00'
    ? `Until ${event.endTime}` : 'Continues'
  if (event.lastDay > day || !event.endTime) return event.startTime
  return `${event.startTime}–${event.endTime}`
}

export function nextEventForDay(day: string, time: string, weekly: WeeklyEvent[], imported: CalendarEvent[]) {
  const events = eventsForDay(day, weekly, imported)
  return events.find((event) => event.startDay === day && !!event.startTime && event.startTime >= time)
    ?? events.find((event) => !event.startTime || event.lastDay > day
      || event.endTime === '00:00' || !!event.endTime && event.endTime >= time)
}

export function reminderRange(scope: ReminderScope, today: string) {
  if (scope === 'tomorrow') return { from: addDays(today, 1), until: addDays(today, 2) }
  return { from: today, until: scope === 'week' ? addDays(weekStart(today), 7) : addDays(today, 1) }
}

export function reminderMessage(scope: ReminderScope, today: string, weekly: WeeklyEvent[], imported: CalendarEvent[]) {
  const { from, until } = reminderRange(scope, today)
  const entries = new Map<string, string>()
  for (let day = from; day < until; day = addDays(day, 1)) {
    for (const event of eventsForDay(day, weekly, imported)) {
      if (entries.has(event.id)) continue
      const prefix = scope === 'week' ? `${formatCalendarDay(day, { weekday: 'short' })} · ` : ''
      const time = eventTimeLabel(event, day)
      const summary = event.title.replace(/\s+/g, ' ').trim().slice(0, 80)
      entries.set(event.id, `${prefix}${time} · ${summary}`)
    }
  }
  const remaining = entries.size - 3
  const body = entries.size ? [...entries.values()].slice(0, 3).concat(remaining > 0 ? [`+${remaining} more in Our Day`] : []).join('\n')
    : 'Nothing scheduled.'
  return { title: `Family Hub · ${reminderLabels[scope]}`, body, tag: `family-hub-calendar-${today}` }
}
