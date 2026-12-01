'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import NavBar from '../../../components/NavBar'
import ParentGate from '../../../components/ParentGate'
import ParentBackButton from '../../../components/ParentBackButton'
import MobileSections from '@/components/MobileSections'
import MobileDisclosure from '@/components/MobileDisclosure'

type Activity = {
  id: string
  title: string
  energy_level: string
  location_type: string
  activity_type: string
}

export default function ParentActivitiesPage() {
  const [activities, setActivities] = useState<Activity[]>([])
  const [title, setTitle] = useState('')
  const [energyLevel, setEnergyLevel] = useState('medium')
  const [locationType, setLocationType] = useState('anywhere')
  const [activityType, setActivityType] = useState('solo')
  const [status, setStatus] = useState('')
  const [mobileSection, setMobileSection] = useState<'manage' | 'add'>('manage')

  async function loadActivities() {
    const { data, error } = await supabase
      .from('activities')
      .select('id, title, energy_level, location_type, activity_type')
      .order('title')

    if (error) {
      console.error('Load activities error:', error)
      setStatus('Could not load activities')
      return
    }

    setActivities(data || [])
  }

  async function addActivity() {
    const trimmedTitle = title.trim()

    if (!trimmedTitle) {
      setStatus('Enter an activity title first')
      return
    }

    const { error } = await supabase
      .from('activities')
      .insert({
        title: trimmedTitle,
        energy_level: energyLevel,
        location_type: locationType,
        activity_type: activityType,
      })

    if (error) {
      console.error('Add activity error:', error)
      setStatus('Could not add activity')
      return
    }

    setTitle('')
    setEnergyLevel('medium')
    setLocationType('anywhere')
    setActivityType('solo')
    setStatus('Activity added')
    await loadActivities()
  }

  async function updateActivity(
    activityId: string,
    updates: Partial<Activity>
  ) {
    const { error } = await supabase
      .from('activities')
      .update(updates)
      .eq('id', activityId)

    if (error) {
      console.error('Update activity error:', error)
      setStatus('Could not update activity')
      return
    }

    setActivities((current) =>
      current.map((activity) =>
        activity.id === activityId
          ? { ...activity, ...updates }
          : activity
      )
    )

    setStatus('Activity updated')
  }

  async function deleteActivity(activityId: string) {
    const { error } = await supabase
      .from('activities')
      .delete()
      .eq('id', activityId)

    if (error) {
      console.error('Delete activity error:', error)
      setStatus('Could not delete activity')
      return
    }

    setStatus('Activity deleted')
    await loadActivities()
  }

  useEffect(() => {
    loadActivities()
  }, [])

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-5xl">
        <NavBar />

        <ParentBackButton />

        <h1 className="mb-6 text-4xl font-bold tracking-tight">
          Parent Zone: Activities
        </h1>

        <ParentGate>
          <MobileSections label="Activity tools" selected={mobileSection} onSelect={setMobileSection}
            sections={[{ id: 'manage', label: 'Activities' }, { id: 'add', label: 'Add an activity' }]} />
          {status && (
            <section className="mb-6 rounded-2xl bg-white p-4 text-sm text-slate-500 shadow-sm">
              {status}
            </section>
          )}

          <section data-mobile-hidden={mobileSection !== 'add'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-5 text-2xl font-semibold">
              Add Activity
            </h2>

            <div className="grid gap-4">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="rounded-2xl border border-slate-200 p-4 text-lg"
                placeholder="Activity title"
              />

              <div className="grid gap-4 md:grid-cols-3">
                <select
                  value={energyLevel}
                  onChange={(event) => setEnergyLevel(event.target.value)}
                  className="rounded-2xl border border-slate-200 p-4"
                >
                  <option value="low">Low energy</option>
                  <option value="medium">Medium energy</option>
                  <option value="high">High energy</option>
                </select>

                <select
                  value={locationType}
                  onChange={(event) => setLocationType(event.target.value)}
                  className="rounded-2xl border border-slate-200 p-4"
                >
                  <option value="indoors">Indoors</option>
                  <option value="outdoors">Outdoors</option>
                  <option value="anywhere">Anywhere</option>
                </select>

                <select
                  value={activityType}
                  onChange={(event) => setActivityType(event.target.value)}
                  className="rounded-2xl border border-slate-200 p-4"
                >
                  <option value="solo">Solo</option>
                  <option value="family">Family</option>
                </select>
              </div>

              <button
                onClick={addActivity}
                className="rounded-2xl bg-blue-600 p-4 text-lg font-semibold text-white hover:bg-blue-700"
              >
                Add activity
              </button>
            </div>
          </section>

          <section data-mobile-hidden={mobileSection !== 'manage'} className="rounded-2xl bg-white p-4 shadow-sm md:rounded-3xl md:p-6">
            <h2 className="mb-5 text-2xl font-semibold">
              Existing Activities
            </h2>

            <div className="space-y-2 md:space-y-3">
              {activities.map((activity) => (
                <MobileDisclosure key={activity.id} summary={activity.title}
                  className="rounded-xl border border-slate-200 bg-slate-50 md:rounded-2xl"
                >
                  <div className="grid gap-2 p-3 md:grid-cols-2 md:gap-3 md:p-4 lg:grid-cols-[minmax(0,1fr)_135px_135px_135px_auto]">
                  <input
                    value={activity.title}
                    onChange={(event) =>
                      updateActivity(activity.id, {
                        title: event.target.value,
                      })
                    }
                    aria-label="Activity title" className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"
                  />

                  <select
                    value={activity.energy_level}
                    onChange={(event) =>
                      updateActivity(activity.id, {
                        energy_level: event.target.value,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>

                  <select
                    value={activity.location_type}
                    onChange={(event) =>
                      updateActivity(activity.id, {
                        location_type: event.target.value,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <option value="indoors">Indoors</option>
                    <option value="outdoors">Outdoors</option>
                    <option value="anywhere">Anywhere</option>
                  </select>

                  <select
                    value={activity.activity_type}
                    onChange={(event) =>
                      updateActivity(activity.id, {
                        activity_type: event.target.value,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <option value="solo">Solo</option>
                    <option value="family">Family</option>
                  </select>

                  <button
                    onClick={() => deleteActivity(activity.id)}
                    className="rounded-xl border border-red-200 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                  >
                    Delete
                  </button>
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
