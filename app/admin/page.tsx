'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useMemo, useState } from 'react'
import SupportAccessManager from '../../components/SupportAccessManager'
import SupportTicketInbox from '../../components/SupportTicketInbox'
import { calculatePointBalances } from '../../lib/points'
import { supabase } from '../../lib/supabaseClient'

type AdminPermissions = {
  approved: boolean
  tickets: boolean
  simulator: boolean
  admins: boolean
}

type ConsoleTool = 'tickets' | 'simulator' | 'access'

type FamilyMember = {
  id: string
  name: string
  avatar_emoji: string | null
  role: string | null
  pet_type: string | null
}

type Chore = {
  id: string
  title: string
  points: number
  frequency: string | null
  active: boolean
}

type Assignment = {
  chore_id: string
  family_member_id: string
}

type Completion = {
  chore_id: string
  completed_by: string | null
  completed_at: string
  points_awarded: number
}

type Routine = {
  id: string
  title: string
  time_of_day: string | null
  active: boolean
}

type RoutineStep = {
  id: string
  routine_id: string
  title: string
  step_order: number
  assigned_to: string | null
}

type RoutineCompletion = {
  routine_step_id: string
  family_member_id: string
  completed_at: string
}

type WeeklyEvent = {
  id: string
  title: string
  day_of_week: number
  start_time: string | null
  end_time: string | null
  location: string | null
  notes: string | null
  active: boolean
}

type Meal = {
  id: string
  title: string
  ingredients: string | null
  staple: string | null
}

type MealPlan = {
  id: string
  day_of_week: number
  meal_id: string | null
  notes: string | null
  active: boolean
}

type Activity = {
  id: string
  title: string
  energy_level: string
  location_type: string
  activity_type: string
}

type Reward = {
  id: string
  name: string
  description: string | null
  emoji: string
  points_cost: number
  active: boolean
}

type RewardRequest = {
  id: string
  reward_id: string
  family_member_id: string
  points_cost: number
  status: 'pending' | 'approved' | 'declined'
  requested_at: string
}

type ShoppingItem = {
  id: string
  category: string
  item: string
  completed: boolean
}

type Snapshot = {
  found: boolean
  message?: string
  generatedAt: string
  household: {
    id: string
    name: string
    createdAt: string
    claimedAt: string | null
  }
  parentAccessCount: number
  familyMembers: FamilyMember[]
  chores: Chore[]
  choreAssignments: Assignment[]
  choreCompletions: Completion[]
  routines: Routine[]
  routineSteps: RoutineStep[]
  routineCompletions: RoutineCompletion[]
  weeklyEvents: WeeklyEvent[]
  meals: Meal[]
  mealPlan: MealPlan[]
  mealRatings: unknown[]
  activities: Activity[]
  rewards: Reward[]
  rewardRequests: RewardRequest[]
  shoppingItems: ShoppingItem[]
}

const tabs = [
  'Dashboard',
  'Routine',
  'Chores',
  'Bored',
  'Our Day',
  'Meals',
  'Rewards',
  'Shopping',
] as const

type Tab = (typeof tabs)[number]

const dayNames = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-600">
      {children}
    </p>
  )
}

function SectionTitle({
  children,
  detail,
}: {
  children: React.ReactNode
  detail?: string
}) {
  return (
    <div className="mb-4">
      <h2 className="text-2xl font-bold">{children}</h2>
      {detail ? <p className="mt-1 text-sm text-slate-500">{detail}</p> : null}
    </div>
  )
}

export default function AdminPage() {
  const [accessLoading, setAccessLoading] = useState(true)
  const [permissions, setPermissions] = useState<AdminPermissions>({
    approved: false,
    tickets: false,
    simulator: false,
    admins: false,
  })
  const [activeTool, setActiveTool] = useState<ConsoleTool>('tickets')
  const [supportCode, setSupportCode] = useState('')
  const [reason, setReason] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [activeTab, setActiveTab] = useState<Tab>('Dashboard')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function checkAccess() {
      const { data, error: accessError } =
        await supabase.rpc('support_admin_permissions')

      if (!cancelled) {
        const nextPermissions = !accessError
          ? (data as AdminPermissions)
          : {
              approved: false,
              tickets: false,
              simulator: false,
              admins: false,
            }

        setPermissions(nextPermissions)
        setActiveTool(
          nextPermissions.tickets
            ? 'tickets'
            : nextPermissions.simulator
              ? 'simulator'
              : 'access',
        )
        setAccessLoading(false)
      }
    }

    void checkAccess()

    return () => {
      cancelled = true
    }
  }, [])

  function openSimulatorForTicket(householdId: string, ticketReason: string) {
    setSupportCode(householdId)
    setReason(ticketReason.slice(0, 500))
    setSnapshot(null)
    setError('')
    setActiveTool('simulator')
  }

  function closeSimulation() {
    setSnapshot(null)
    setSelectedMemberId('')
    setSupportCode('')
    setReason('')
    setError('')
    setActiveTab('Dashboard')
  }

  async function loadHousehold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setSnapshot(null)

    const { data, error: lookupError } = await supabase.rpc(
      'admin_household_snapshot',
      {
        target_support_code: supportCode.trim(),
        support_reason: reason.trim(),
      }
    )

    if (lookupError) {
      setError(lookupError.message)
      setLoading(false)
      return
    }

    const nextSnapshot = data as Snapshot

    if (!nextSnapshot.found) {
      setError(nextSnapshot.message || 'No household matched that code.')
      setLoading(false)
      return
    }

    const orderedMembers = [
      ...nextSnapshot.familyMembers.filter((member) => member.role !== 'pet'),
      ...nextSnapshot.familyMembers.filter((member) => member.role === 'pet'),
    ]

    nextSnapshot.familyMembers = orderedMembers
    setSnapshot(nextSnapshot)
    setSelectedMemberId(orderedMembers[0]?.id || '')
    setActiveTab('Dashboard')
    setLoading(false)
  }

  const selectedMember = snapshot?.familyMembers.find(
    (member) => member.id === selectedMemberId
  )

  const pointBalances = useMemo(() => {
    if (!snapshot) return {}

    return calculatePointBalances(
      snapshot.choreCompletions,
      snapshot.rewardRequests.filter((request) => request.status === 'approved')
    )
  }, [snapshot])

  const selectedChores = useMemo(() => {
    if (!snapshot || !selectedMemberId) return []
    const ids = new Set(
      snapshot.choreAssignments
        .filter((item) => item.family_member_id === selectedMemberId)
        .map((item) => item.chore_id)
    )
    return snapshot.chores.filter((chore) => ids.has(chore.id) && chore.active)
  }, [selectedMemberId, snapshot])

  const selectedRoutineSteps = useMemo(() => {
    if (!snapshot || !selectedMember) return []

    return snapshot.routineSteps.filter((step) =>
      selectedMember.role === 'pet'
        ? step.assigned_to === selectedMember.id
        : step.assigned_to === null || step.assigned_to === selectedMember.id
    )
  }, [selectedMember, snapshot])

  if (accessLoading) {
    return (
      <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6">
        <div className="mx-auto max-w-6xl">
          <p>Checking support access…</p>
        </div>
      </main>
    )
  }

  if (!permissions.approved) {
    return (
      <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6">
        <div className="mx-auto max-w-3xl">
          <section className="rounded-2xl bg-white p-4 shadow-sm sm:rounded-3xl sm:p-8">
            <div className="mb-4 text-5xl">🔒</div>
            <h1 className="text-3xl font-bold">
              Support access isn&apos;t enabled
            </h1>
            <p className="mt-3 text-slate-600">
              This signed-in account is not on the private platform support
              allowlist. A household code alone never grants access.
            </p>
            <Link
              href="/parent"
              className="mt-6 inline-block rounded-2xl bg-slate-900 px-5 py-3 font-semibold text-white"
            >
              Return to Parent Zone
            </Link>
          </section>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 sm:mb-6 sm:gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-violet-700">
              Approved users only
            </p>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Support portal</h1>
            <p className="mt-2 hidden max-w-3xl text-slate-600 sm:block">
              Manage family support requests and use the read-only household
              simulator when troubleshooting requires it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void supabase.auth.signOut()}
            className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-600 shadow-sm hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>

        <nav
          aria-label="Support portal sections"
          className="mb-3 flex flex-wrap gap-1 rounded-2xl bg-white p-1 shadow-sm sm:mb-6 sm:gap-2 sm:p-2"
        >
          {[
            permissions.tickets
              ? { id: 'tickets' as const, label: '🎫 Support tickets' }
              : null,
            permissions.simulator
              ? { id: 'simulator' as const, label: '👀 Household simulator' }
              : null,
            permissions.admins
              ? { id: 'access' as const, label: '🔑 Access' }
              : null,
          ]
            .filter((item): item is { id: ConsoleTool; label: string } => Boolean(item))
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTool(item.id)}
                aria-pressed={activeTool === item.id} className={`min-h-11 flex-auto rounded-xl px-2 py-2 text-sm font-semibold transition sm:px-4 sm:py-3 sm:text-base ${
                  activeTool === item.id
                    ? 'bg-violet-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
        </nav>

        {activeTool === 'tickets' && permissions.tickets ? (
          <SupportTicketInbox
            onSimulateHousehold={
              permissions.simulator ? openSimulatorForTicket : undefined
            }
          />
        ) : null}

        {activeTool === 'access' && permissions.admins ? (
          <SupportAccessManager />
        ) : null}

        {activeTool === 'simulator' && permissions.simulator ? (
          <>
            <section className="mb-5 rounded-3xl border-2 border-amber-300 bg-amber-50 p-5">
              <h2 className="text-xl font-bold text-amber-950">
                Read-only household simulator
              </h2>
              <p className="mt-1 text-sm text-amber-900">
                Every lookup is recorded with your reason. This tool cannot
                join a household or change customer data.
              </p>
            </section>

            <form
          onSubmit={loadHousehold}
          className="mb-6 grid gap-4 rounded-3xl bg-white p-6 shadow-sm md:grid-cols-2"
        >
          <label className="block">
            <span className="mb-2 block font-semibold">
              Family support code
            </span>
            <input
              value={supportCode}
              onChange={(event) => setSupportCode(event.target.value)}
              required
              autoComplete="off"
              placeholder="Paste the code from the Parent Zone footer"
              className="w-full rounded-2xl border border-slate-300 px-4 py-3"
            />
          </label>

          <label className="block">
            <span className="mb-2 block font-semibold">
              Troubleshooting reason
            </span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              minLength={10}
              maxLength={500}
              placeholder="For example: Meals missing after weekly setup"
              className="w-full rounded-2xl border border-slate-300 px-4 py-3"
            />
          </label>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="rounded-2xl bg-violet-700 px-6 py-3 font-semibold text-white disabled:opacity-50"
            >
              {loading ? 'Opening preview…' : 'Open read-only preview'}
            </button>
            {error ? (
              <p role="alert" className="mt-3 text-sm font-medium text-red-700">
                {error}
              </p>
            ) : null}
          </div>
            </form>

            {snapshot ? (
          <>
            <section className="mb-6 flex flex-col justify-between gap-4 rounded-3xl border-2 border-amber-300 bg-amber-50 p-5 sm:flex-row sm:items-center">
              <div>
                <p className="font-bold uppercase tracking-wide text-amber-900">
                  👀 Read-only support view
                </p>
                <p className="mt-1 text-sm text-amber-900">
                  This preview does not unlock Parent Zone, join the household
                  or change customer data.
                </p>
              </div>
              <button
                type="button"
                onClick={closeSimulation}
                className="shrink-0 rounded-2xl border-2 border-amber-800 bg-white px-5 py-3 font-bold text-amber-950 transition hover:bg-amber-100"
              >
                Close simulation
              </button>
            </section>

            <section className="mb-3 rounded-2xl bg-white p-4 shadow-sm sm:mb-6 sm:rounded-3xl sm:p-6">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                <div>
                  <p className="text-sm text-slate-500">Household</p>
                  <h2 className="break-words text-xl font-bold sm:text-3xl">
                    {snapshot.household.name}
                  </h2>
                  <p className="mt-1 break-all font-mono text-xs text-slate-500">
                    {snapshot.household.id}
                  </p>
                </div>

                <label className="block min-w-0 sm:min-w-64">
                  <span className="mb-2 block text-sm font-semibold">
                    Simulate family member
                  </span>
                  <select
                    value={selectedMemberId}
                    onChange={(event) => setSelectedMemberId(event.target.value)}
                    className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3"
                  >
                    {snapshot.familyMembers.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.avatar_emoji || '🙂'} {member.name}
                        {member.role === 'pet' ? ' (pet)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <div className="mb-6 grid grid-cols-4 gap-2 lg:grid-cols-8">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-xl px-2 py-3 text-xs font-semibold sm:text-sm ${
                    activeTab === tab
                      ? 'bg-violet-700 text-white'
                      : 'bg-white text-slate-700'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <section className="rounded-3xl bg-white p-6 shadow-sm">
              {activeTab === 'Dashboard' ? (
                <>
                  <SectionTitle detail="A quick check of what this household has configured.">
                    Dashboard
                  </SectionTitle>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ['Family profiles', snapshot.familyMembers.length],
                      ['Parent accounts', snapshot.parentAccessCount],
                      ['Events', snapshot.weeklyEvents.filter((item) => item.active).length],
                      ['Meals planned', snapshot.mealPlan.filter((item) => item.active && item.meal_id).length],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-2xl bg-slate-50 p-5">
                        <p className="text-sm text-slate-500">{label}</p>
                        <p className="mt-1 text-3xl font-bold">{value}</p>
                      </div>
                    ))}
                  </div>
                  {selectedMember ? (
                    <div className="mt-5 rounded-2xl bg-blue-50 p-5">
                      <p className="text-sm text-blue-700">
                        {selectedMember.name}&apos;s available reward points
                      </p>
                      <p className="text-3xl font-bold text-blue-950">
                        {pointBalances[selectedMember.id] || 0} points
                      </p>
                    </div>
                  ) : (
                    <EmptyState>No family profiles have been added.</EmptyState>
                  )}
                </>
              ) : null}

              {activeTab === 'Routine' ? (
                <>
                  <SectionTitle detail={`Steps visible to ${selectedMember?.name || 'this profile'}.`}>
                    Routine
                  </SectionTitle>
                  {snapshot.routines
                    .filter((routine) => routine.active)
                    .map((routine) => {
                      const steps = selectedRoutineSteps.filter(
                        (step) => step.routine_id === routine.id
                      )
                      return (
                        <div key={routine.id} className="mb-4 rounded-2xl bg-slate-50 p-5">
                          <h3 className="font-bold">{routine.title}</h3>
                          <p className="mb-3 text-xs uppercase text-slate-500">
                            {routine.time_of_day || 'Any time'}
                          </p>
                          {steps.length ? (
                            <ol className="space-y-2">
                              {steps.map((step) => (
                                <li key={step.id}>
                                  {step.step_order}. {step.title}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="text-sm text-slate-500">
                              No steps are visible to this profile.
                            </p>
                          )}
                        </div>
                      )
                    })}
                  {!snapshot.routines.some((routine) => routine.active) ? (
                    <EmptyState>No active routines have been set up.</EmptyState>
                  ) : null}
                </>
              ) : null}

              {activeTab === 'Chores' ? (
                <>
                  <SectionTitle detail={`Chores assigned to ${selectedMember?.name || 'this profile'}.`}>
                    Chores
                  </SectionTitle>
                  {selectedChores.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {selectedChores.map((chore) => (
                        <div key={chore.id} className="rounded-2xl bg-slate-50 p-5">
                          <h3 className="font-semibold">{chore.title}</h3>
                          <p className="mt-1 text-sm text-slate-600">
                            {chore.points} points · {chore.frequency || 'Any time'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState>No active chores are assigned to this profile.</EmptyState>
                  )}
                </>
              ) : null}

              {activeTab === 'Bored' ? (
                <>
                  <SectionTitle>Boredom busters</SectionTitle>
                  {snapshot.activities.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {snapshot.activities.map((activity) => (
                        <div key={activity.id} className="rounded-2xl bg-slate-50 p-5">
                          <h3 className="font-semibold">{activity.title}</h3>
                          <p className="mt-1 text-sm text-slate-500">
                            {activity.energy_level} · {activity.location_type} ·{' '}
                            {activity.activity_type}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState>No boredom busters have been added.</EmptyState>
                  )}
                </>
              ) : null}

              {activeTab === 'Our Day' ? (
                <>
                  <SectionTitle>Our Day / week</SectionTitle>
                  <div className="space-y-4">
                    {dayNames.slice(1).map((day, index) => {
                      const dayNumber = index + 1
                      const events = snapshot.weeklyEvents.filter(
                        (item) => item.day_of_week === dayNumber && item.active
                      )
                      const plan = snapshot.mealPlan.find(
                        (item) => item.day_of_week === dayNumber && item.active
                      )
                      const meal = snapshot.meals.find(
                        (item) => item.id === plan?.meal_id
                      )
                      return (
                        <div key={day} className="rounded-2xl bg-slate-50 p-5">
                          <h3 className="font-bold">{day}</h3>
                          {events.map((item) => (
                            <p key={item.id} className="mt-2 text-sm">
                              {item.start_time ? `${item.start_time.slice(0, 5)} · ` : ''}
                              {item.title}
                              {item.location ? ` · ${item.location}` : ''}
                            </p>
                          ))}
                          <p className="mt-2 text-sm text-orange-800">
                            🍽️ {meal?.title || plan?.notes || 'No meal planned'}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </>
              ) : null}

              {activeTab === 'Meals' ? (
                <>
                  <SectionTitle>Meals</SectionTitle>
                  {snapshot.meals.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {snapshot.meals.map((meal) => (
                        <div key={meal.id} className="rounded-2xl bg-slate-50 p-5">
                          <h3 className="font-semibold">{meal.title}</h3>
                          {meal.ingredients ? (
                            <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
                              {meal.ingredients}
                            </p>
                          ) : (
                            <p className="mt-2 text-sm text-slate-400">
                              No ingredients listed.
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState>No meals have been added.</EmptyState>
                  )}
                </>
              ) : null}

              {activeTab === 'Rewards' ? (
                <>
                  <SectionTitle detail={`${selectedMember?.name || 'This profile'} has ${selectedMember ? pointBalances[selectedMember.id] || 0 : 0} available points.`}>
                    Rewards
                  </SectionTitle>
                  {snapshot.rewards.filter((reward) => reward.active).length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {snapshot.rewards
                        .filter((reward) => reward.active)
                        .map((reward) => (
                          <div key={reward.id} className="rounded-2xl bg-slate-50 p-5">
                            <h3 className="font-semibold">
                              {reward.emoji} {reward.name}
                            </h3>
                            <p className="mt-1 text-sm text-slate-600">
                              {reward.points_cost} points
                            </p>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <EmptyState>No active rewards have been added.</EmptyState>
                  )}
                </>
              ) : null}

              {activeTab === 'Shopping' ? (
                <>
                  <SectionTitle>Manually added shopping items</SectionTitle>
                  {snapshot.shoppingItems.length ? (
                    <div className="space-y-2">
                      {snapshot.shoppingItems.map((item) => (
                        <p
                          key={item.id}
                          className={`rounded-xl bg-slate-50 px-4 py-3 ${
                            item.completed ? 'text-slate-400 line-through' : ''
                          }`}
                        >
                          {item.item}
                          <span className="ml-2 text-xs text-slate-500">
                            {item.category}
                          </span>
                        </p>
                      ))}
                    </div>
                  ) : (
                    <EmptyState>No manual shopping items have been added.</EmptyState>
                  )}
                </>
              ) : null}
            </section>
          </>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  )
}
