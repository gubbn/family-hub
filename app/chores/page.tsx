'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import NavBar from '../../components/NavBar'
import MobileMemberPicker from '@/components/MobileMemberPicker'
import { calculatePointBalances } from '../../lib/points'

type FamilyMember = {
  id: string
  name: string
  avatar_emoji: string | null
}

type ChoreFrequency = 'daily' | 'weekly' | 'adhoc'

type Chore = {
  id: string
  title: string
  points: number
  frequency: ChoreFrequency | null
  shared_completion: boolean | null
}

type ChoreCompletion = {
  chore_id: string
  completed_by: string | null
  completed_at: string
  points_awarded: number
}

type ChoreAssignment = {
  chores: Chore | Chore[] | null
}

function getTodayDate() {
  return new Date().toISOString().split('T')[0]
}

function getWeekStartDate() {
  const now = new Date()
  const day = now.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const monday = new Date(now)
  monday.setDate(now.getDate() + diff)
  return monday.toISOString().split('T')[0]
}

function formatPoints(value: number) {
  return `${value} ${value === 1 ? 'point' : 'points'}`
}

export default function ChoresPage() {
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([])
  const [chores, setChores] = useState<Chore[]>([])
  const [completions, setCompletions] = useState<ChoreCompletion[]>([])
  const [points, setPoints] = useState<Record<string, number>>({})
  const [selectedMember, setSelectedMember] = useState('')
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)

    try {
      const membersResponse = await supabase
        .from('family_members')
        .select('id, name, avatar_emoji')
        .eq('profile_state', 'active')
        .or('role.is.null,role.neq.pet')
        .order('display_order')

      const safeMembers = membersResponse.data || []
      const activeMember = safeMembers.find((member) => member.id === selectedMember)?.id || safeMembers[0]?.id || ''

      if (selectedMember !== activeMember) {
        setSelectedMember(activeMember)
      }
      if (!activeMember) {
        setFamilyMembers([])
        setChores([])
        return
      }

      const [assignmentsResponse, completionsResponse, spendingResponse] =
        await Promise.all([
        supabase
          .from('chore_assignments')
          .select(`
            chores!chore_assignments_chore_household_fkey (
              id,
              title,
              points,
              frequency,
              shared_completion
            )
          `)
          .eq('family_member_id', activeMember),

        supabase
          .from('chore_completions')
          .select(`
            chore_id,
            completed_by,
            completed_at,
            points_awarded
          `),
        supabase
          .from('reward_requests')
          .select('family_member_id, points_cost')
          .eq('status', 'approved'),
      ])

      if (assignmentsResponse.error) {
        console.error('Load chore assignments error:', assignmentsResponse.error)
      }

      if (completionsResponse.error) {
        console.error('Load chore completions error:', completionsResponse.error)
      }
      if (spendingResponse.error) {
        console.error('Load reward spending error:', spendingResponse.error)
      }

      const safeChores: Chore[] =
        assignmentsResponse.data?.flatMap((assignment: ChoreAssignment) => {
          if (!assignment.chores) return []

          return Array.isArray(assignment.chores)
            ? assignment.chores
            : [assignment.chores]
        }) || []

      const safeCompletions =
        (completionsResponse.data as ChoreCompletion[]) || []

      setFamilyMembers(safeMembers)
      setChores(safeChores)
      setCompletions(safeCompletions)

      setPoints(
        calculatePointBalances(
          safeCompletions,
          spendingResponse.data || []
        )
      )
    } catch (error) {
      console.error('Load chores failed:', error)
    } finally {
      setLoading(false)
    }
  }, [selectedMember])

  useEffect(() => {
    loadData()
  }, [loadData])

  const dueChores = useMemo(() => {
    const today = getTodayDate()
    const weekStart = getWeekStartDate()

    return chores.filter((chore) => {
      const frequency = chore.frequency || 'daily'

      const relevantCompletions = completions.filter((completion) => {
        if (completion.chore_id !== chore.id) return false

        if (chore.shared_completion) {
          return true
        }

        return completion.completed_by === selectedMember
      })

      if (frequency === 'daily') {
        return !relevantCompletions.some(
          (completion) => completion.completed_at >= today
        )
      }

      if (frequency === 'weekly') {
        return !relevantCompletions.some(
          (completion) => completion.completed_at >= weekStart
        )
      }

      if (frequency === 'adhoc') {
        return relevantCompletions.length === 0
      }

      return true
    })
  }, [chores, completions, selectedMember])

  function getCompletionPeriodStart(chore: Chore) {
    const frequency = chore.frequency || 'daily'

    if (frequency === 'weekly') {
      return getWeekStartDate()
    }

    if (frequency === 'adhoc') {
      return null
    }

    return getTodayDate()
  }

  function isChoreComplete(chore: Chore) {
    const periodStart = getCompletionPeriodStart(chore)

    return completions.some((completion) => {
      if (completion.chore_id !== chore.id) return false

      if (!chore.shared_completion && completion.completed_by !== selectedMember) {
        return false
      }

      if (!periodStart) return true

      return completion.completed_at >= periodStart
    })
  }

  async function completeChore(chore: Chore) {
    if (!selectedMember) return

    const periodStart = getCompletionPeriodStart(chore)
    const alreadyComplete = isChoreComplete(chore)

    if (alreadyComplete) {
      let deleteQuery = supabase
        .from('chore_completions')
        .delete()
        .eq('chore_id', chore.id)

      if (!chore.shared_completion) {
        deleteQuery = deleteQuery.eq('completed_by', selectedMember)
      }

      if (periodStart) {
        deleteQuery = deleteQuery.gte('completed_at', periodStart)
      }

      const { error } = await deleteQuery

      if (error) {
        console.error('Untick chore error:', error)
        return
      }

      await loadData()
      return
    }

    const { error } = await supabase.from('chore_completions').insert({
      chore_id: chore.id,
      completed_by: selectedMember,
    })

    if (error) {
      console.error('Complete chore error:', error)
      return
    }

    await loadData()
  }

  async function resetTodayChores() {
    if (!selectedMember) return

    const today = getTodayDate()

    const { error } = await supabase
      .from('chore_completions')
      .delete()
      .eq('completed_by', selectedMember)
      .gte('completed_at', today)

    if (error) {
      console.error('Reset chores error:', error)
      return
    }

    await loadData()
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-6xl">
        <NavBar />

        <h1 className="mb-3 text-5xl font-bold tracking-tight md:mb-6">Chores</h1>

        <section className="mb-3 rounded-2xl bg-white p-3 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
          <MobileMemberPicker label="Doing chores" members={familyMembers} selected={selectedMember} onSelect={setSelectedMember} />
          {selectedMember && <p className="mt-1.5 text-sm font-medium text-blue-700 md:hidden">{points[selectedMember] || 0} points available</p>}
          <h2 className="mb-5 hidden text-2xl font-semibold md:block">
            Who&apos;s doing chores?
          </h2>

          <div className="hidden gap-4 md:grid md:grid-cols-4">
            {familyMembers.map((member) => (
              <button
                key={member.id}
                onClick={() => setSelectedMember(member.id)}
                className={`rounded-2xl border p-5 transition-all ${
                  selectedMember === member.id
                    ? 'border-blue-500 bg-blue-100 shadow-sm'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="text-4xl">
                    {member.avatar_emoji || '🙂'}
                  </div>

                  <div className="text-left">
                    <div className="text-lg font-semibold">{member.name}</div>

                    <div className="text-sm text-slate-500">
                      {points[member.id] || 0} points available
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 md:mb-5">
            <h2 className="text-xl font-semibold md:text-3xl">Due Chores</h2>
            <button
              type="button" onClick={resetTodayChores} disabled={!selectedMember}
              className="min-h-11 rounded-xl px-2 text-sm font-medium text-slate-600 underline underline-offset-2 hover:bg-slate-50 disabled:opacity-50"
            >
              Reset today&apos;s chores
            </button>
          </div>

          {loading && <p className="text-slate-500">Loading chores...</p>}

          {!loading && dueChores.length === 0 && (
            <p className="text-slate-500">
              No chores due for this person 🎉
            </p>
          )}

          <div className="space-y-2 md:space-y-3">
            {dueChores.map((chore) => {
              const complete = isChoreComplete(chore)

              return (
                <button
                  key={chore.id}
                  onClick={() => completeChore(chore)}
                  className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition-all md:rounded-2xl md:p-5 ${
                    complete
                      ? 'border-green-300 bg-green-100'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2 md:gap-4">
                    <div className="shrink-0 text-xl md:text-3xl">
                      {complete ? '✅' : '⬜'}
                    </div>

                    <div className="min-w-0">
                      <div className="break-words text-base font-medium md:text-xl">{chore.title}</div>

                      <div className="mt-1 flex flex-wrap gap-2 text-sm text-slate-500">
                        <span className="rounded-full bg-yellow-100 px-2 py-1 font-semibold text-yellow-800">
                          ⭐ {formatPoints(chore.points)}
                        </span>
                        <span>•</span>
                        <span>{chore.frequency || 'daily'}</span>
                        {chore.shared_completion && (
                          <>
                            <span>•</span>
                            <span>shared</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
