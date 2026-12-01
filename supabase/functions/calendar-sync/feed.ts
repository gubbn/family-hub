import { calendarDay, calendarUploadLimit, prepareCalendar } from '../_shared/calendar.ts'

export class CalendarFeedError extends Error {}

type Provider = 'google' | 'outlook' | 'icloud'

export function calendarFeedLink(value: string): { url: URL; provider: Provider } {
  let url: URL
  try {
    url = new URL(value.trim().replace(/^webcal:/i, 'https:'))
  } catch {
    throw new CalendarFeedError('Paste the subscription link from your calendar.')
  }
  const { hostname, pathname } = url
  if (url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.port && url.href.length <= 2048) {
    if (hostname === 'calendar.google.com' && /^\/calendar\/ical\/.+\.ics$/i.test(pathname)) return { url, provider: 'google' }
    if (/^outlook\.(?:live|office|office365)\.com$/.test(hostname)
      && /^\/(?:owa\/calendar|calendar\/published)\/.+\.ics$/i.test(pathname)) return { url, provider: 'outlook' }
    if (/^p\d+-caldav\.icloud\.com$/.test(hostname) && /^\/published\/2\/[a-z0-9_%+\-=/]+$/i.test(pathname)) return { url, provider: 'icloud' }
  }
  throw new CalendarFeedError('Use a Google Calendar, Outlook, or iCloud subscription link.')
}

async function readCalendarBody(response: Response) {
  if (!response.body || Number(response.headers.get('content-length')) > calendarUploadLimit) {
    await response.body?.cancel()
    throw new CalendarFeedError('The calendar feed must be under 2 MB.')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let source = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) return source + decoder.decode()
    bytes += value.byteLength
    if (bytes > calendarUploadLimit) {
      await reader.cancel()
      throw new CalendarFeedError('The calendar feed must be under 2 MB.')
    }
    source += decoder.decode(value, { stream: true })
  }
}

export async function fetchCalendarFeed(link: ReturnType<typeof calendarFeedLink>, fetcher = fetch) {
  const signal = AbortSignal.timeout(8000)
  let url = link.url
  for (let step = 0; step < 3; step++) {
    const response = await fetcher(url, { redirect: 'manual', signal, headers: { Accept: 'text/calendar' } })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) break
      const next = calendarFeedLink(new URL(location, url).href)
      if (next.provider !== link.provider) break
      url = next.url
      continue
    }
    if (!response.ok) {
      await response.body?.cancel()
      break
    }
    const source = await readCalendarBody(response)
    try {
      return prepareCalendar(source, calendarDay(new Date(), 'UTC'), 'UTC').contents
    } catch {
      throw new CalendarFeedError('The link did not return a readable iCalendar feed.')
    }
  }
  throw new CalendarFeedError('Could not reach the calendar. Check that its subscription link is still enabled.')
}
