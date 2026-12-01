'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import NavBar from '../../../components/NavBar'
import ParentGate from '../../../components/ParentGate'
import ParentBackButton from '../../../components/ParentBackButton'
import MobileSections from '@/components/MobileSections'
import { useHousehold } from '../../../components/AuthProvider'

type Routine = {
  id: string
  title: string
  time_of_day: string | null
}

type RoutineStep = {
  id: string
  routine_id: string
  title: string
  step_order: number
  assigned_to: string | null
}

type FamilyMember = {
  id: string
  name: string
  role: string | null
  avatar_emoji: string | null
}

const routineOrder = ['morning', 'afternoon', 'evening']

export default function ParentRoutinesPage() {
  const { householdId } = useHousehold()
  const [routines, setRoutines] = useState<Routine[]>([])
  const [steps, setSteps] = useState<RoutineStep[]>([])
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([])
  const [selectedRoutine, setSelectedRoutine] = useState('')
  const [newRoutineTitle, setNewRoutineTitle] = useState('')
  const [newRoutineTime, setNewRoutineTime] = useState('morning')
  const [newStepTitle, setNewStepTitle] = useState('')
  const [newStepAssignee, setNewStepAssignee] = useState('')
  const [addingRoutine, setAddingRoutine] = useState(false)
  const [status, setStatus] = useState('')
  const [mobileSection, setMobileSection] = useState<'steps' | 'add' | 'new'>('steps')

  const loadData = useCallback(async () => {
    if (!householdId) return

    const { data: routinesData, error: routinesError } = await supabase
      .from('routines')
      .select('id, title, time_of_day')
      .eq('household_id', householdId)

    const { data: stepsData, error: stepsError } = await supabase
      .from('routine_steps')
      .select('id, routine_id, title, step_order, assigned_to')
      .eq('household_id', householdId)
      .order('step_order')

    const { data: membersData, error: membersError } = await supabase
      .from('family_members')
      .select('id, name, role, avatar_emoji')
      .eq('household_id', householdId)
      .eq('profile_state', 'active')
      .order('display_order')

    if (routinesError) {
      console.error('Load routines error:', routinesError)
      setStatus('Could not load routines')
    }

    if (stepsError) {
      console.error('Load routine steps error:', stepsError)
      setStatus('Could not load routine steps')
    }

    if (membersError) {
      console.error('Load family members error:', membersError)
      setStatus('Could not load family members')
    }

    const safeRoutines = (routinesData || []).sort((a, b) => {
      const aIndex = routineOrder.indexOf(a.time_of_day || '')
      const bIndex = routineOrder.indexOf(b.time_of_day || '')

      return (aIndex === -1 ? 99 : aIndex) - (bIndex === -1 ? 99 : bIndex)
    })

    setRoutines(safeRoutines)
    setSteps((stepsData as RoutineStep[]) || [])
    setFamilyMembers((membersData as FamilyMember[]) || [])
    setSelectedRoutine((current) => current || safeRoutines[0]?.id || '')
  }, [householdId])

  function handleMutationError(
    error: { code?: string },
    fallbackMessage: string
  ) {
    if (error.code === '42501') {
      window.dispatchEvent(new Event('parent-zone-expired'))
      setStatus('Parent Zone timed out. Enter your PIN and try again.')
      return
    }

    setStatus(fallbackMessage)
  }

  async function addRoutine() {
    const trimmedTitle = newRoutineTitle.trim()

    if (!householdId) {
      setStatus('Could not identify your household')
      return
    }

    if (!trimmedTitle) {
      setStatus('Enter a routine name first')
      return
    }

    setAddingRoutine(true)

    const { data, error } = await supabase
      .from('routines')
      .insert({
        household_id: householdId,
        title: trimmedTitle,
        time_of_day: newRoutineTime,
        active: true,
      })
      .select('id, title, time_of_day')
      .single()

    if (error) {
      console.error('Add routine error:', error)
      handleMutationError(error, 'Could not add routine')
      setAddingRoutine(false)
      return
    }

    const newRoutine = data as Routine
    setRoutines((current) =>
      [...current, newRoutine].sort((a, b) => {
        const aIndex = routineOrder.indexOf(a.time_of_day || '')
        const bIndex = routineOrder.indexOf(b.time_of_day || '')

        return (aIndex === -1 ? 99 : aIndex) - (bIndex === -1 ? 99 : bIndex)
      })
    )
    setSelectedRoutine(newRoutine.id)
    setNewRoutineTitle('')
    setStatus(`${newRoutine.title} added. You can add its first step below.`)
    setAddingRoutine(false)
  }

  async function addRoutineStep() {
    const trimmedTitle = newStepTitle.trim()

    if (!householdId) {
      setStatus('Could not identify your household')
      return
    }

    if (!selectedRoutine) {
      setStatus('Choose a routine first')
      return
    }

    if (!trimmedTitle) {
      setStatus('Enter a routine step first')
      return
    }

    const nextStepOrder =
      Math.max(
        0,
        ...steps
          .filter((step) => step.routine_id === selectedRoutine)
          .map((step) => step.step_order)
      ) + 1

    const { error } = await supabase
      .from('routine_steps')
      .insert({
        household_id: householdId,
        routine_id: selectedRoutine,
        title: trimmedTitle,
        step_order: nextStepOrder,
        assigned_to: newStepAssignee || null,
      })

    if (error) {
      console.error('Add routine step error:', error)
      handleMutationError(error, 'Could not add routine step')
      return
    }

    setNewStepTitle('')
    setStatus('Routine step added')
    await loadData()
  }

  async function updateRoutineStep(
    stepId: string,
    updates: Partial<RoutineStep>
  ) {
    const { error } = await supabase
      .from('routine_steps')
      .update(updates)
      .eq('id', stepId)
      .eq('household_id', householdId)

    if (error) {
      console.error('Update routine step error:', error)
      setStatus('Could not update routine step')
      return
    }

    setSteps((current) =>
      current.map((step) =>
        step.id === stepId ? { ...step, ...updates } : step
      )
    )
  }

  async function moveStep(
    currentStep: RoutineStep,
    swapWithStep: RoutineStep | undefined
  ) {
    if (!swapWithStep) return

    const { error: firstError } = await supabase
      .from('routine_steps')
      .update({ step_order: swapWithStep.step_order })
      .eq('id', currentStep.id)
      .eq('household_id', householdId)

    const { error: secondError } = await supabase
      .from('routine_steps')
      .update({ step_order: currentStep.step_order })
      .eq('id', swapWithStep.id)
      .eq('household_id', householdId)

    if (firstError || secondError) {
      console.error('Move routine step error:', firstError || secondError)
      setStatus('Could not move routine step')
      return
    }

    setStatus('Routine order updated')
    await loadData()
  }

  async function deleteRoutineStep(stepId: string) {
    const { error } = await supabase
      .from('routine_steps')
      .delete()
      .eq('id', stepId)
      .eq('household_id', householdId)

    if (error) {
      console.error('Delete routine step error:', error)
      setStatus('Could not delete routine step')
      return
    }

    setStatus('Routine step deleted')
    await loadData()
  }

  useEffect(() => {
    loadData()
  }, [loadData])

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-6xl">
        <NavBar />

        <ParentBackButton />

        <h1 className="mb-6 text-4xl font-bold tracking-tight">
          Parent Zone: Routines
        </h1>

        <ParentGate>
          <MobileSections label="Routine tools" selected={mobileSection} onSelect={setMobileSection}
            sections={[{ id: 'steps', label: 'Routine steps' }, { id: 'add', label: 'Add a step' }, { id: 'new', label: 'New routine' }]} />
          {status && (
            <section className="mb-6 rounded-2xl bg-white p-4 text-sm text-slate-500 shadow-sm">
              {status}
            </section>
          )}

          <section data-mobile-hidden={mobileSection !== 'new'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-2 text-2xl font-semibold">
              Create a Routine
            </h2>

            <p className="mb-5 text-sm text-slate-500">
              Start with a routine such as Morning, After School or Bedtime,
              then add its individual steps below.
            </p>

            <div className="grid gap-4 md:grid-cols-[1fr_220px_auto]">
              <input
                value={newRoutineTitle}
                onChange={(event) => setNewRoutineTitle(event.target.value)}
                className="rounded-2xl border border-slate-200 p-4 text-lg"
                placeholder="e.g. Morning routine"
              />

              <select
                value={newRoutineTime}
                onChange={(event) => setNewRoutineTime(event.target.value)}
                className="rounded-2xl border border-slate-200 p-4"
              >
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
                <option value="evening">Evening</option>
              </select>

              <button
                type="button"
                onClick={addRoutine}
                disabled={addingRoutine}
                className="rounded-2xl bg-slate-900 px-6 py-4 text-lg font-semibold text-white hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60"
              >
                {addingRoutine ? 'Adding...' : 'Create routine'}
              </button>
            </div>
          </section>

          <section data-mobile-hidden={mobileSection !== 'add'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-2 text-2xl font-semibold">
              Add Routine Step
            </h2>

            <p className="mb-5 text-sm text-slate-500">
              Shared steps appear for people only. To build a pet routine,
              choose that pet for each step you add.
            </p>

            <div className="grid gap-4">
              <select
                value={selectedRoutine}
                onChange={(event) => setSelectedRoutine(event.target.value)}
                disabled={routines.length === 0}
                className="rounded-2xl border border-slate-200 p-4"
              >
                <option value="">
                  {routines.length === 0
                    ? 'Create a routine above first'
                    : 'Choose a routine'}
                </option>
                {routines.map((routine) => (
                  <option key={routine.id} value={routine.id}>
                    {routine.title}
                  </option>
                ))}
              </select>

              <input
                value={newStepTitle}
                onChange={(event) => setNewStepTitle(event.target.value)}
                className="rounded-2xl border border-slate-200 p-4 text-lg"
                placeholder="Step title"
              />

              <label className="grid gap-2">
                <span className="text-sm font-semibold text-slate-600">
                  Who is this step for?
                </span>
                <select
                  value={newStepAssignee}
                  onChange={(event) =>
                    setNewStepAssignee(event.target.value)
                  }
                  className="rounded-2xl border border-slate-200 p-4"
                >
                  <option value="">Everyone except pets</option>
                  {familyMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.avatar_emoji || (member.role === 'pet' ? '🐾' : '🙂')}{' '}
                      {member.name}
                      {member.role === 'pet' ? ' (pet)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <button
                onClick={addRoutineStep}
                disabled={routines.length === 0}
                className="rounded-2xl bg-blue-600 p-4 text-lg font-semibold text-white hover:bg-blue-700"
              >
                Add routine step
              </button>
            </div>
          </section>

          <section data-mobile-hidden={mobileSection !== 'steps'} className="rounded-2xl bg-white p-4 shadow-sm md:rounded-3xl md:p-6">
            <h2 className="mb-3 text-2xl font-semibold md:mb-5">
              Existing Routine Steps
            </h2>

            {routines.length > 1 && <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700 md:hidden">
              Show routine
              <select value={selectedRoutine || routines[0].id} onChange={(event) => setSelectedRoutine(event.target.value)}
                className="min-h-11 min-w-0 grow rounded-xl border border-slate-300 bg-white px-3 text-base">
                {routines.map((routine) => <option key={routine.id} value={routine.id}>{routine.title}</option>)}
              </select>
            </label>}
            {!routines.length && <p className="text-sm text-slate-600">Create a routine to add steps.</p>}
            <div className="rounded-2xl md:bg-slate-50 md:p-3">
              <div className="grid gap-2 md:grid-cols-2 md:gap-3 xl:grid-cols-3">
                {routines.map((routine) => {
                  const routineSteps = steps
                    .filter((step) => step.routine_id === routine.id)
                    .sort((a, b) => a.step_order - b.step_order)

                  return (
                    <section
                      key={routine.id} data-mobile-hidden={routine.id !== (selectedRoutine || routines[0]?.id)}
                      className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 md:rounded-2xl md:p-4"
                    >
                      <h3 className="mb-3 break-words text-lg font-bold md:text-center">
                        {routine.title}
                      </h3>

                      {routineSteps.length === 0 && (
                        <p className="text-center text-xs text-slate-400">
                          No steps
                        </p>
                      )}

                      <div className="space-y-2">
                        {routineSteps.map((step, index) => (
                          <div
                            key={step.id}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                          >
                            <div className="mb-2 text-xs text-slate-500">
                              Step {step.step_order}
                            </div>

                            <input
                              value={step.title}
                              onChange={(event) =>
                                updateRoutineStep(step.id, {
                                  title: event.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm font-semibold"
                            />

                            <select
                              value={step.assigned_to || ''}
                              onChange={(event) =>
                                updateRoutineStep(step.id, {
                                  assigned_to: event.target.value || null,
                                })
                              }
                              className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"
                              aria-label={`Who ${step.title} is for`}
                            >
                              <option value="">Everyone except pets</option>
                              {familyMembers.map((member) => (
                                <option key={member.id} value={member.id}>
                                  {member.avatar_emoji ||
                                    (member.role === 'pet' ? '🐾' : '🙂')}{' '}
                                  {member.name}
                                  {member.role === 'pet' ? ' (pet)' : ''}
                                </option>
                              ))}
                            </select>

                            <div className="mt-3 grid grid-cols-3 gap-2">
                              <button
                                onClick={() =>
                                  moveStep(step, routineSteps[index - 1])
                                }
                                disabled={index === 0}
                                aria-label={`Move ${step.title} up`} className="min-h-11 rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-600 disabled:opacity-30"
                              >
                                ↑
                              </button>

                              <button
                                onClick={() =>
                                  moveStep(step, routineSteps[index + 1])
                                }
                                disabled={index === routineSteps.length - 1}
                                aria-label={`Move ${step.title} down`} className="min-h-11 rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-600 disabled:opacity-30"
                              >
                                ↓
                              </button>

                              <button
                                onClick={() => deleteRoutineStep(step.id)}
                                className="min-h-11 rounded-lg border border-red-200 px-2 py-2 text-sm text-red-700 hover:bg-red-50"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )
                })}
              </div>
            </div>
          </section>
        </ParentGate>
      </div>
    </main>
  )
}
