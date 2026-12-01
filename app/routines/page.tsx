'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import NavBar from '../../components/NavBar'
import RoutineSection from '../../components/RoutineSection'
import MobileMemberPicker from '@/components/MobileMemberPicker'

type FamilyMember = {
  id: string
  name: string
  avatar_emoji: string | null
  role: string | null
}

export default function RoutinesPage() {
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([])
  const [selectedMember, setSelectedMember] = useState('')
  const [resetKey, setResetKey] = useState(0)
  const selectedProfile = familyMembers.find(
    (member) => member.id === selectedMember
  )

  async function loadMembers() {
    const { data, error } = await supabase
      .from('family_members')
      .select('id, name, avatar_emoji, role')
      .eq('profile_state', 'active')
      .order('display_order')

    if (error) {
      console.error('Load members error:', error)
      return
    }

    const orderedMembers = (data as FamilyMember[]) || []
    const safeMembers = [
      ...orderedMembers.filter((member) => member.role !== 'pet'),
      ...orderedMembers.filter((member) => member.role === 'pet'),
    ]
    setFamilyMembers(safeMembers)

    setSelectedMember((current) => safeMembers.some((member) => member.id === current) ? current : safeMembers[0]?.id || '')
  }

  async function resetTodayRoutines() {
    if (!selectedMember) return

    const today = new Date().toISOString().split('T')[0]

    const { error } = await supabase
      .from('routine_step_completions')
      .delete()
      .eq('family_member_id', selectedMember)
      .gte('completed_at', today)

    if (error) {
      console.error('Reset routines error:', error)
      return
    }

    setResetKey((current) => current + 1)
  }

  useEffect(() => {
    loadMembers()
  }, [])

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-5xl">
        <NavBar />

        <h1 className="mb-3 text-5xl font-bold tracking-tight md:mb-6">
          Routines
        </h1>

        <section className="mb-3 rounded-2xl bg-white p-3 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
          <MobileMemberPicker label="Doing routines" members={familyMembers} selected={selectedMember} onSelect={setSelectedMember} />
          <h2 className="mb-5 hidden text-2xl font-semibold md:block">
            Who&apos;s doing routines?
          </h2>

          <div className="hidden gap-4 md:grid md:grid-cols-4">
            {familyMembers.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => setSelectedMember(member.id)}
                className={`rounded-2xl border p-5 text-center transition-all ${
                  selectedMember === member.id
                    ? 'border-blue-500 bg-blue-100 shadow-sm'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="mb-2 text-5xl">
                  {member.avatar_emoji || '🙂'}
                </div>

                <div className="text-xl font-medium">
                  {member.name}
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 md:mb-4">
            <h2 className="text-xl font-semibold">Routine steps</h2>
            <button
              type="button"
              onClick={resetTodayRoutines}
              disabled={!selectedMember}
              className="min-h-11 rounded-xl px-2 text-sm font-medium text-slate-600 underline underline-offset-2 hover:bg-slate-50 disabled:opacity-50"
            >
              Reset today&apos;s routines
            </button>
          </div>
          <RoutineSection
            selectedMember={selectedMember}
            selectedMemberRole={selectedProfile?.role || null}
            resetKey={resetKey}
          />
        </section>
      </div>
    </main>
  )
}
