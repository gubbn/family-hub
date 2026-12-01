'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import NavBar from '../../../components/NavBar'
import ParentGate from '../../../components/ParentGate'
import ParentBackButton from '../../../components/ParentBackButton'
import MobileSections from '@/components/MobileSections'
import MobileDisclosure from '@/components/MobileDisclosure'
import { useHousehold } from '@/components/AuthProvider'
const emojiOptions = [
  '🙂',
  '😀',
  '😎',
  '🤩',
  '👩',
  '👨',
  '👧',
  '👦',
  '🧒',
  '👶',
  '🦄',
  '🦖',
  '🐶',
  '🐱',
  '🐻',
  '🦊',
  '⚽',
  '🎨',
  '🎮',
  '📚',
]


type FamilyMember = {
  id: string
  name: string
  role: string | null
  avatar_emoji: string | null
  favourite_colour: string | null
  pet_type: 'dog' | 'cat' | 'other' | null
  profile_state: 'active' | 'paused' | 'removed'
}

export default function ParentFamilyPage() {
  const { householdId } = useHousehold()
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([])
  const [newName, setNewName] = useState('')
  const [newEmoji, setNewEmoji] = useState('🙂')
  const [newRole, setNewRole] = useState('child')
  const [newPetIsDog, setNewPetIsDog] = useState(false)
  const [status, setStatus] = useState('')
  const [mobileSection, setMobileSection] = useState<'profiles' | 'add'>('profiles')
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)

  const loadFamilyMembers = useCallback(async () => {
    const { data, error } = await supabase
      .from('family_members')
      .select('id, name, role, avatar_emoji, favourite_colour, pet_type, profile_state')
      .eq('household_id', householdId)
      .neq('profile_state', 'removed')
      .order('display_order')

    if (error) {
      console.error('Load family members error:', error)
      setStatus('Could not load family members')
      return
    }

    setFamilyMembers(data || [])
  }, [householdId])

  async function addFamilyMember() {
    const trimmedName = newName.trim()

    if (!trimmedName) {
      setStatus('Enter a name first')
      return
    }

    const { error } = await supabase
      .from('family_members')
      .insert({
        household_id: householdId,
        name: trimmedName,
        avatar_emoji: newEmoji.trim() || '🙂',
        role: newRole,
        pet_type: newRole === 'pet' ? (newPetIsDog ? 'dog' : 'other') : null,
      })

    if (error) {
      console.error('Add family member error:', error)
      setStatus('Could not add family member')
      return
    }

    setNewName('')
    setNewEmoji('🙂')
    setNewRole('child')
    setNewPetIsDog(false)
    setStatus('Family member added')
    await loadFamilyMembers()
  }

  async function updateFamilyMember(
    memberId: string,
    updates: Partial<FamilyMember>
  ) {
    const { error } = await supabase
      .from('family_members')
      .update(updates)
      .eq('id', memberId)
      .eq('household_id', householdId)
      .neq('profile_state', 'removed')

    if (error) {
      console.error('Update family member error:', error)
      setStatus('Could not update family member')
      return
    }

    setStatus('Family member updated')
    await loadFamilyMembers()
  }

  async function changeProfileState(member: FamilyMember, state: FamilyMember['profile_state']) {
    if (savingProfile) return
    setSavingProfile(true)
    const { data, error } = await supabase.from('family_members').update({ profile_state: state })
      .eq('id', member.id).eq('household_id', householdId).eq('profile_state', member.profile_state)
      .select('id').maybeSingle()
    setSavingProfile(false)
    if (error || !data) {
      setStatus('Could not update this profile. Unlock the Parent Zone and try again.')
      await loadFamilyMembers()
      return
    }
    setConfirmRemoval(null)
    setFamilyMembers((members) => state === 'removed' ? members.filter(({ id }) => id !== member.id)
      : members.map((item) => item.id === member.id ? { ...item, profile_state: state } : item))
    const action = state === 'active' ? 'resumed' : state
    setStatus(`${member.name} ${action}.`)
  }

  useEffect(() => {
    loadFamilyMembers()
  }, [loadFamilyMembers])

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-5xl">
        <NavBar />

        <ParentBackButton />

        <h1 className="mb-6 text-4xl font-bold tracking-tight">
          Parent Zone: Family
        </h1>

        <ParentGate>
          <MobileSections label="Family tools" selected={mobileSection} onSelect={setMobileSection}
            sections={[{ id: 'profiles', label: 'Family profiles' }, { id: 'add', label: 'Add a profile' }]} />
          {status && (
            <section role="status" className="mb-6 rounded-2xl bg-white p-4 text-sm text-slate-700 shadow-sm">
              {status}
            </section>
          )}

          <section data-mobile-hidden={mobileSection !== 'add'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-5 text-2xl font-semibold">
              Add Family Member
            </h2>

            <div className="grid gap-4 md:grid-cols-[1fr_100px_140px]">
              <input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                className="rounded-2xl border border-slate-200 p-4 text-lg"
                placeholder="Name"
              />

              <select
  value={newEmoji}
  onChange={(event) => setNewEmoji(event.target.value)}
  className="rounded-2xl border border-slate-200 p-4 text-lg"
>
  {emojiOptions.map((emoji) => (
    <option key={emoji} value={emoji}>
      {emoji}
    </option>
  ))}
</select>

              <select
                value={newRole}
                onChange={(event) => {
                  const role = event.target.value
                  setNewRole(role)
                  if (role === 'pet') {
                    setNewPetIsDog(false)
                    setNewEmoji('🐾')
                  }
                }}
                className="rounded-2xl border border-slate-200 p-4"
              >
                <option value="parent">Parent</option>
                <option value="child">Child</option>
                <option value="pet">Pet</option>
              </select>

            </div>

            {newRole === 'pet' && (
              <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <input
                  type="checkbox"
                  checked={newPetIsDog}
                onChange={(event) => {
                    const isDog = event.target.checked
                    setNewPetIsDog(isDog)
                    setNewEmoji(isDog ? '🐶' : '🐾')
                }}
                  className="h-5 w-5 rounded border-slate-300 accent-blue-600"
                />
                <span>
                  <span className="block font-semibold">This pet is a dog</span>
                  <span className="block text-sm text-slate-500">
                    Used to show dog-walk suggestions on the dashboard.
                  </span>
                </span>
              </label>
            )}

            <button
              onClick={addFamilyMember}
              className="mt-4 rounded-2xl bg-blue-600 px-6 py-4 text-lg font-semibold text-white hover:bg-blue-700"
            >
              Add family member
            </button>
          </section>

          <section data-mobile-hidden={mobileSection !== 'profiles'} className="rounded-2xl bg-white p-4 shadow-sm md:rounded-3xl md:p-6">
            <h2 className="mb-5 text-2xl font-semibold">
              Existing Family Members
            </h2>

            <div className="space-y-2 md:space-y-4">
              {familyMembers.map((member) => (
                <MobileDisclosure key={member.id} summary={`${member.avatar_emoji || '🙂'} ${member.name}${member.profile_state === 'paused' ? ' · Paused' : ''}`}
                  className="rounded-xl border border-slate-200 bg-slate-50 md:rounded-2xl"
                >
                  <div className="grid grid-cols-2 gap-2 p-3 md:grid-cols-[minmax(0,1fr)_100px_140px] md:gap-3 md:p-4">
                  <input
                    key={member.name}
                    aria-label={`${member.name} name`}
                    defaultValue={member.name}
                    onBlur={(event) => {
                      const name = event.target.value.trim()
                      if (!name) event.target.value = member.name
                      else if (name !== member.name) void updateFamilyMember(member.id, { name })
                    }}
                    className="col-span-2 min-w-0 rounded-xl border border-slate-200 bg-white p-3 md:col-span-1"
                  />

                  <select
  value={member.avatar_emoji || '🙂'}
  onChange={(event) =>
    updateFamilyMember(member.id, {
      avatar_emoji: event.target.value,
    })
  }
  aria-label={`${member.name} avatar`} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"
>
  {emojiOptions.map((emoji) => (
    <option key={emoji} value={emoji}>
      {emoji}
    </option>
  ))}
</select>

                  <select
                    value={member.role || 'child'}
                    onChange={(event) =>
                      updateFamilyMember(member.id, {
                        role: event.target.value,
                        pet_type:
                          event.target.value === 'pet'
                            ? member.pet_type || 'other'
                            : null,
                      })
                    }
                    aria-label={`${member.name} role`} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <option value="parent">Parent</option>
                    <option value="child">Child</option>
                    <option value="pet">Pet</option>
                  </select>

                  {member.role === 'pet' && (
                    <label className="col-span-2 flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 md:col-span-1 md:col-start-3">
                      <input
                        type="checkbox"
                        checked={member.pet_type === 'dog'}
                      onChange={(event) =>
                        updateFamilyMember(member.id, {
                            pet_type: event.target.checked ? 'dog' : 'other',
                        })
                      }
                        className="h-5 w-5 rounded border-slate-300 accent-blue-600"
                      />
                      <span className="text-sm font-medium">
                        This pet is a dog
                      </span>
                    </label>
                  )}
                  <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-3 md:gap-3">
                    {member.profile_state === 'paused' && <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">Paused</span>}
                    {confirmRemoval === member.id ? (
                      <>
                        <p className="text-sm">Remove {member.name}&apos;s profile? Their activity history will be kept.</p>
                        <button type="button" disabled={savingProfile} onClick={() => changeProfileState(member, 'removed')}
                          className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Remove profile</button>
                        <button type="button" disabled={savingProfile} onClick={() => setConfirmRemoval(null)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" disabled={savingProfile} onClick={() => changeProfileState(member, member.profile_state === 'paused' ? 'active' : 'paused')}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50">
                          {member.profile_state === 'paused' ? 'Resume' : 'Pause'}
                        </button>
                        <button type="button" disabled={savingProfile} onClick={() => setConfirmRemoval(member.id)}
                          className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Remove</button>
                      </>
                    )}
                  </div>
                  </div>
                </MobileDisclosure>
              ))}
            </div>
          </section>
        </ParentGate>
      </div>
    </main>
  )
}
