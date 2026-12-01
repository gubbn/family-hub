'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import NavBar from '../components/NavBar'
import WeatherCard from '../components/WeatherCard'
import DogWalkSuggestion from '../components/DogWalkSuggestion'
import { useHousehold } from '../components/AuthProvider'
import { supabase } from '../lib/supabaseClient'
import { calculatePointBalances } from '../lib/points'
import { joinMealsToPlan } from '../lib/mealPlan'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { loadCalendarSources } from '@/lib/calendarSources'
import MobileSections from '@/components/MobileSections'
import {
  addDays, appointmentFields, datedCalendarEvents, eventTimeLabel, nextEventForDay, weekday,
  type CalendarAppointment, type ImportedCalendarSource, type WeeklyEvent,
} from '@/supabase/functions/_shared/calendar'

type MealPlanItem = {
  day_of_week: number
  meal_id: string | null
  notes: string | null
  meals: { id: string; title: string } | null
}

type Completion = {
  completed_by: string | null
  chore_id?: string
  completed_at?: string
  points_awarded: number
}

type RewardSpend = {
  family_member_id: string
  points_cost: number
}

type FamilyMember = {
  id: string
  name: string
  avatar_emoji: string | null
  role: string | null
  pet_type: string | null
}

type DashboardChore = {
  id: string
  title: string
  points: number
  frequency: 'daily' | 'weekly' | 'adhoc' | null
  shared_completion: boolean | null
}

type ChoreAssignment = {
  chore_id: string
  family_member_id: string
  chores: DashboardChore | DashboardChore[] | null
}

type RoutineStreak = {
  member_id: string
  item_id: string
  streak_count: number
}

type RoutineStreakLeader = {
  id: string
  name: string
  streakTotal: number
}

function getTodayBounds() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)

  const end = new Date(start)
  end.setDate(start.getDate() + 1)

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  }
}

function getWeekStartDate() {
  const now = new Date()
  const day = now.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const monday = new Date(now)

  monday.setDate(now.getDate() + diff)

  return monday.toISOString().split('T')[0]
}

function formatNames(names: string[]) {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} and ${names[1]}`

  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export default function Home() {
  const { householdId, householdName } = useHousehold()
  const [mobileSection, setMobileSection] = useState<'today' | 'progress'>('today')
  const [mealPlan, setMealPlan] = useState<MealPlanItem[]>([])
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([])
  const [points, setPoints] = useState<Record<string, number>>({})
  const [events, setEvents] = useState<WeeklyEvent[]>([])
  const [calendarSources, setCalendarSources] = useState<ImportedCalendarSource[]>([])
  const [appointments, setAppointments] = useState<CalendarAppointment[]>([])
  const [choreAssignments, setChoreAssignments] = useState<ChoreAssignment[]>([])
  const [choreCompletions, setChoreCompletions] = useState<Completion[]>([])
  const [routineStreaks, setRoutineStreaks] = useState<RoutineStreak[]>([])
  const [loading, setLoading] = useState(true)
  const [hasDog, setHasDog] = useState(false)

  const { today, time, timeZone } = useCalendarClock()
  const todayNumber = weekday(today)

  const loadDashboardData = useCallback(async () => {
    if (!householdId) {
      setLoading(false)
      return
    }

    setLoading(true)

    const { data: planData, error: planError } = await supabase
      .from('meal_plan')
      .select('day_of_week, meal_id, notes')
      .eq('household_id', householdId)
      .eq('active', true)

    const { data: mealsData, error: mealsError } = await supabase
      .from('meals')
      .select('id, title')
      .eq('household_id', householdId)

    const { data: membersData, error: membersError } = await supabase
      .from('family_members')
      .select('id, name, avatar_emoji, role, pet_type')
      .eq('household_id', householdId)
      .eq('profile_state', 'active')
      .order('display_order')

    const { data: completedData, error: completedError } = await supabase
      .from('chore_completions')
      .select(`
        chore_id,
        completed_by,
        completed_at,
        points_awarded
      `)
      .eq('household_id', householdId)

    const { data: assignmentData, error: assignmentError } = await supabase
      .from('chore_assignments')
      .select(`
        chore_id,
        family_member_id,
        chores!chore_assignments_chore_household_fkey (
          id,
          title,
          points,
          frequency,
          shared_completion
        )
      `)
      .eq('household_id', householdId)

    const [weekly, calendars, dated] = await Promise.all([
      supabase.from('weekly_events').select('id, title, day_of_week, start_time, end_time, location, notes')
        .eq('household_id', householdId).eq('active', true),
      loadCalendarSources(householdId),
      supabase.from('calendar_appointments').select(appointmentFields).eq('household_id', householdId).eq('event_date', today),
    ])

    const { data: streakData, error: streakError } = await supabase
      .from('completion_streaks')
      .select('member_id, item_id, streak_count')
      .eq('household_id', householdId)
      .eq('item_type', 'routine_step')
      .gt('streak_count', 0)

    const { data: spendingData, error: spendingError } = await supabase
      .from('reward_requests')
      .select('family_member_id, points_cost')
      .eq('household_id', householdId)
      .eq('status', 'approved')

    if (planError) console.error('Meal plan error:', planError)
    if (mealsError) console.error('Meals error:', mealsError)
    if (membersError) console.error('Members error:', membersError)
    if (completedError) console.error('Completed chores error:', completedError)
    if (assignmentError) console.error('Chore assignments error:', assignmentError)
    if (weekly.error) console.error('Weekly events error:', weekly.error)
    if (calendars.error) console.error('Calendar could not load:', calendars.error.code)
    if (dated.error) console.error('Appointments could not load:', dated.error.code)
    if (streakError) console.error('Routine streaks error:', streakError)
    if (spendingError) console.error('Reward spending error:', spendingError)

    setMealPlan(
      joinMealsToPlan(planData || [], mealsData || []) as MealPlanItem[]
    )
    const allMembers = (membersData as FamilyMember[]) || []
    setFamilyMembers(allMembers.filter((member) => member.role !== 'pet'))
    setHasDog(
      allMembers.some(
        (member) => member.role === 'pet' && member.pet_type === 'dog'
      )
    )
    setChoreCompletions((completedData as Completion[]) || [])
    setChoreAssignments((assignmentData as ChoreAssignment[]) || [])
    setEvents(weekly.data || [])
    setCalendarSources(calendars.sources)
    setAppointments(dated.data ?? [])
    setRoutineStreaks((streakData as RoutineStreak[]) || [])

    setPoints(
      calculatePointBalances(
        (completedData as Completion[]) || [],
        (spendingData as RewardSpend[]) || []
      )
    )
    setLoading(false)
  }, [householdId, today])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  const todaysMeal = useMemo(() => {
    return mealPlan.find((item) => item.day_of_week === todayNumber)
  }, [mealPlan, todayNumber])

  const mealTitle = useMemo(() => {
    return todaysMeal?.meals?.title || null
  }, [todaysMeal])

  const currentDate = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  const todaysCalendar = useMemo(() => datedCalendarEvents(calendarSources, appointments, today, addDays(today, 1), timeZone).events,
    [calendarSources, appointments, today, timeZone])
  const upcomingEvent = nextEventForDay(today, time, events, todaysCalendar)

  const leaderboard = useMemo(() => {
    return familyMembers
      .map((member) => ({
        ...member,
        total: points[member.id] || 0,
      }))
      .sort((a, b) => b.total - a.total)
  }, [familyMembers, points])

  const dailyLeaderboard = useMemo(() => {
    const { start, end } = getTodayBounds()
    const totals = new Map<string, number>()

    choreCompletions.forEach((completion) => {
      if (
        !completion.completed_by ||
        !completion.completed_at ||
        completion.completed_at < start ||
        completion.completed_at >= end
      ) {
        return
      }

      totals.set(
        completion.completed_by,
        (totals.get(completion.completed_by) || 0) +
          completion.points_awarded
      )
    })

    return familyMembers
      .map((member) => ({
        ...member,
        total: totals.get(member.id) || 0,
      }))
      .sort((a, b) => b.total - a.total)
  }, [choreCompletions, familyMembers])

  const routineStreakLeaders = useMemo(() => {
    const totals = new Map<string, number>()

    routineStreaks.forEach((streak) => {
      totals.set(streak.member_id, (totals.get(streak.member_id) || 0) + 1)
    })

    const leaders: RoutineStreakLeader[] = familyMembers
      .map((member) => ({
        id: member.id,
        name: member.name,
        streakTotal: totals.get(member.id) || 0,
      }))
      .filter((member) => member.streakTotal > 0)
      .sort((a, b) => b.streakTotal - a.streakTotal)

    if (leaders.length === 0) return []

    const highest = leaders[0].streakTotal

    return leaders.filter((leader) => leader.streakTotal === highest)
  }, [familyMembers, routineStreaks])

  const routineStreakText = useMemo(() => {
    if (routineStreakLeaders.length === 0) {
      return 'No routine streaks yet'
    }

    const names = formatNames(routineStreakLeaders.map((person) => person.name))
    const total = routineStreakLeaders[0].streakTotal
    const verb = routineStreakLeaders.length === 1 ? 'has' : 'have'

    return `${names} ${verb} ${total} routine streaks`
  }, [routineStreakLeaders])

  const choreSummary = useMemo(() => {
    const { start: today, end: tomorrow } = getTodayBounds()
    const weekStart = getWeekStartDate()
    const uniqueChores = new Map<string, DashboardChore>()

    choreAssignments.forEach((assignment) => {
      if (!assignment.chores) return

      const chores = Array.isArray(assignment.chores)
        ? assignment.chores
        : [assignment.chores]

      chores.forEach((chore) => {
        uniqueChores.set(chore.id, chore)
      })
    })

    const chores = Array.from(uniqueChores.values())

    const completedToday = choreCompletions.filter(
      (completion) =>
        completion.completed_at &&
        completion.completed_at >= today &&
        completion.completed_at < tomorrow
    )

    const pointsToday = completedToday.reduce((total, completion) => {
      return total + completion.points_awarded
    }, 0)

    const dueToday = chores.filter((chore) => {
      const frequency = chore.frequency || 'daily'

      const relevantCompletions = choreCompletions.filter(
        (completion) => completion.chore_id === chore.id
      )

      if (frequency === 'daily') {
        return !relevantCompletions.some(
          (completion) =>
            completion.completed_at &&
            completion.completed_at >= today &&
            completion.completed_at < tomorrow
        )
      }

      if (frequency === 'weekly') {
        return !relevantCompletions.some(
          (completion) => completion.completed_at && completion.completed_at >= weekStart
        )
      }

      if (frequency === 'adhoc') {
        return relevantCompletions.length === 0
      }

      return true
    })

    return {
      dueToday: dueToday.length,
      completedToday: completedToday.length,
      pointsToday,
    }
  }, [choreAssignments, choreCompletions])

  return (
    <main className="min-h-screen bg-slate-100 p-4 text-slate-900">
      <div className="mx-auto max-w-6xl">
        <NavBar />

        <section className="mb-3 md:mb-4 md:rounded-2xl md:bg-white md:p-5 md:shadow-sm">
          <h1 className="mb-2 text-3xl font-bold tracking-tight">
            {householdName}
          </h1>

          <p className="hidden text-sm text-slate-600 md:block">
            Chores, routines, meals and family plans in one place.
          </p>
        </section>

        <MobileSections label="Dashboard sections" selected={mobileSection} onSelect={setMobileSection}
          sections={[{ id: 'today', label: 'Today' }, { id: 'progress', label: 'Family progress' }]} />

        <section className="mb-3 grid gap-3 md:mb-4 md:gap-4 lg:grid-cols-2">
          <div data-mobile-hidden={mobileSection !== 'today'} className="rounded-2xl bg-white p-3 shadow-sm md:p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 md:mb-3">
              <h2 className="text-xl font-semibold">{currentDate}</h2>
              <WeatherCard />
            </div>

            <div className="grid gap-2 md:gap-3">
              <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 md:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-orange-800">
                  <span>Meal of the day</span>
                  <Link href="/meals" className="rounded-md font-semibold underline underline-offset-2 md:hidden">View menu</Link>
                </div>

                {loading && (
                  <p className="mt-1 text-sm text-slate-500">
                    Loading meal plan...
                  </p>
                )}

                {!loading && !mealTitle && (
                  <p className="mt-1 text-sm text-slate-500">
                    No meal planned.
                  </p>
                )}

                {!loading && mealTitle && (
                  <>
                    <div className="mt-1 break-words text-lg font-bold md:text-2xl">
                      {mealTitle}
                    </div>

                    {todaysMeal?.notes && (
                      <div className="mt-2 text-sm text-slate-600">
                        {todaysMeal.notes}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 md:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-blue-800">
                  <span>Coming up next</span>
                  <Link href="/schedule" className="rounded-md font-semibold underline underline-offset-2 md:hidden">View calendar</Link>
                </div>

                {!upcomingEvent && (
                  <p className="mt-1 text-sm text-slate-500">
                    Nothing else scheduled today 🎉
                  </p>
                )}

                {upcomingEvent && (
                  <>
                    <div className="mt-1 break-words text-lg font-bold md:text-2xl">
                      {upcomingEvent.title}
                    </div>

                    <div className="mt-1 text-sm text-slate-600">
                      {eventTimeLabel(upcomingEvent, today)}
                    </div>

                    {upcomingEvent.location && (
                      <div className="mt-1 text-sm text-slate-500">
                        📍 {upcomingEvent.location}
                      </div>
                    )}

                    {upcomingEvent.notes && (
                      <div className="mt-2 text-sm text-slate-500">
                        {upcomingEvent.notes}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <div data-mobile-hidden={mobileSection !== 'progress'} className="rounded-2xl bg-white p-3 shadow-sm md:p-5">
            <h2 className="mb-1 text-xl font-semibold">Points &amp; Rewards</h2>
            <p className="mb-3 text-sm text-slate-500">
              Available points after approved rewards.
            </p>

            <div className="space-y-2">
              {leaderboard.map((member, index) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 md:p-3"
                >
                  <div className="flex min-w-0 items-center gap-2 md:gap-3">
                    <div className="w-6 text-sm font-bold text-slate-500">
                      #{index + 1}
                    </div>

                    <div className="text-2xl">
                      {member.avatar_emoji || '🙂'}
                    </div>

                    <div className="break-words font-medium">{member.name}</div>
                  </div>

                  <div className="shrink-0 text-sm font-bold text-blue-700 md:text-lg">
                    {member.total} pts
                  </div>
                </div>
              ))}
            </div>

            <Link
              href="/rewards"
              className="mt-4 block rounded-xl bg-purple-600 px-4 py-3 text-center font-semibold text-white hover:bg-purple-700"
            >
              Spend points on rewards
            </Link>
          </div>
        </section>

        <section data-mobile-hidden={mobileSection !== 'progress'} className="mb-3 rounded-2xl bg-white p-3 shadow-sm md:mb-4 md:p-5">
          <h2 className="mb-4 text-xl font-semibold">🎉 Family Wins</h2>

          <div className="grid gap-3 md:grid-cols-2">
            {(dailyLeaderboard[0]?.total || 0) > 0 && (
              <div className="rounded-xl bg-yellow-50 p-4">
                <div className="text-sm font-medium text-yellow-700">
                  Today&apos;s points leader
                </div>

                <div className="mt-1 text-lg font-bold">
                  {`${dailyLeaderboard[0].avatar_emoji || '🙂'} ${dailyLeaderboard[0].name} with ${dailyLeaderboard[0].total} points today`}
                </div>
              </div>
            )}

            <div className="rounded-xl bg-orange-50 p-4">
              <div className="text-sm font-medium text-orange-700">
                Routine streaks
              </div>

              <div className="mt-1 text-lg font-bold">
                🔥 {routineStreakText}
              </div>
            </div>

            <div className="rounded-xl bg-green-50 p-4">
              <div className="text-sm font-medium text-green-700">
                Chore progress
              </div>

              <div className="mt-1 text-lg font-bold">
                {choreSummary.completedToday} completed today
              </div>
            </div>

            {hasDog && (
              <div className="rounded-xl bg-blue-50 p-4">
                <div className="text-sm font-medium text-blue-700">
                  Dog walk
                </div>

                <div className="mt-1 text-lg font-bold">
                  <DogWalkSuggestion />
                </div>
              </div>
            )}
          </div>
        </section>

        <section data-mobile-hidden={mobileSection !== 'today'} className="mb-4 grid grid-cols-3 gap-2 md:gap-4">
          <div className="rounded-2xl bg-white p-2 shadow-sm md:p-5">
            <div className="hidden text-3xl md:block">🧹</div>

            <div className="mt-2 text-sm font-medium text-slate-500">
              Chores due
            </div>

            <div className="text-3xl font-bold text-slate-900">
              {choreSummary.dueToday}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-2 shadow-sm md:p-5">
            <div className="hidden text-3xl md:block">✅</div>

            <div className="mt-2 text-sm font-medium text-slate-500">
              Completed today
            </div>

            <div className="text-3xl font-bold text-slate-900">
              {choreSummary.completedToday}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-2 shadow-sm md:p-5">
            <div className="hidden text-3xl md:block">⭐</div>

            <div className="mt-2 text-sm font-medium text-slate-500">
              Points earned today
            </div>

            <div className="text-3xl font-bold text-slate-900">
              {choreSummary.pointsToday}
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
