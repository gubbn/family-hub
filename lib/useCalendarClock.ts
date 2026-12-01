import { useEffect, useMemo, useState } from 'react'
import { calendarDay, calendarTime } from '@/supabase/functions/_shared/calendar'

export function useCalendarClock() {
  const [now, setNow] = useState(() => new Date())
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 30_000)
    window.addEventListener('focus', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])

  return useMemo(() => ({ today: calendarDay(now, timeZone), time: calendarTime(now, timeZone), timeZone }), [now, timeZone])
}
