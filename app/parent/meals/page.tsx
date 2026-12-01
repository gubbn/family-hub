'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { getSetting } from '../../../lib/settings'
import NavBar from '../../../components/NavBar'
import ParentGate from '../../../components/ParentGate'
import ParentBackButton from '../../../components/ParentBackButton'
import MobileSections from '@/components/MobileSections'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { weekday } from '@/supabase/functions/_shared/calendar'
import { useHousehold } from '../../../components/AuthProvider'
import {
  ingredientsForEditing,
  normaliseIngredientList,
} from '../../../lib/ingredients'

const days = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const stapleOptions = [
  'Beef',
  'Chicken',
  'Vegetarian',
  'Fish',
  'Pasta',
  'Rice',
  'Side',
  'Quick Meal',
  'Slow Cooker',
  'Air Fryer',
]

type Meal = {
  id: string
  title: string
  notes: string | null
  staple: string | null
  ingredients: string | null
}

type MealPlan = {
  id: string
  day_of_week: number
  meal_id: string | null
  notes: string | null
  week_start: string | null
}

type MealRating = {
  meal_id: string
  rating: number
}

type GeneratedMeal = Meal & {
  average: number
  recentlyUsed: boolean
}

function getCurrentWeekStart() {
  const now = new Date()
  const day = now.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const monday = new Date(now)

  monday.setDate(now.getDate() + diff)

  return monday.toISOString().split('T')[0]
}

export default function ParentMealsPage() {
  const { householdId } = useHousehold()
  const { today } = useCalendarClock()
  const [mobileSection, setMobileSection] = useState<'plan' | 'add' | 'library' | 'generate'>('plan')
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const planDay = selectedDay ?? weekday(today)
  const [meals, setMeals] = useState<Meal[]>([])
  const [mealPlan, setMealPlan] = useState<MealPlan[]>([])
  const [newMealTitle, setNewMealTitle] = useState('')
  const [newMealStaple, setNewMealStaple] = useState('')
  const [newMealIngredients, setNewMealIngredients] = useState('')
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMeal[]>([])
  const [selectedMealId, setSelectedMealId] = useState('')
  const [editMealTitle, setEditMealTitle] = useState('')
  const [editMealStaple, setEditMealStaple] = useState('')
  const [editMealNotes, setEditMealNotes] = useState('')
  const [editMealIngredients, setEditMealIngredients] = useState('')
  const [savingMeal, setSavingMeal] = useState(false)
  const [status, setStatus] = useState('')

  async function loadData() {
    const { data: mealsData, error: mealsError } = await supabase
      .from('meals')
      .select('id, title, notes, staple, ingredients')
      .order('created_at', { ascending: false })

    const { data: planData, error: planError } = await supabase
      .from('meal_plan')
      .select('id, day_of_week, meal_id, notes, week_start')
      .eq('active', true)
      .order('day_of_week', { ascending: true })

    if (mealsError) {
      console.error('Load meals error:', mealsError)
      setStatus('Could not load meals')
    }

    if (planError) {
      console.error('Load meal plan error:', planError)
      setStatus('Could not load meal plan')
    }

    setMeals((mealsData as Meal[]) || [])
    setMealPlan((planData as MealPlan[]) || [])
  }

  useEffect(() => {
    loadData()
  }, [])

  function getPlanForDay(day: number) {
    return mealPlan.find((plan) => plan.day_of_week === day)
  }

  async function addNewMeal() {
    const trimmedTitle = newMealTitle.trim()

    if (!trimmedTitle) {
      setStatus('Enter a meal name first')
      return
    }

    const { error } = await supabase.from('meals').insert({
      title: trimmedTitle,
      notes: null,
      staple: newMealStaple || null,
      ingredients: normaliseIngredientList(newMealIngredients),
    })

    if (error) {
      console.error('Add meal error:', error)
      setStatus('Could not add meal')
      return
    }

    setNewMealTitle('')
    setNewMealStaple('')
    setNewMealIngredients('')
    setStatus('Meal added')
    await loadData()
  }

  function selectMealForEditing(mealId: string) {
    setSelectedMealId(mealId)

    if (!mealId) {
      setEditMealTitle('')
      setEditMealStaple('')
      setEditMealNotes('')
      setEditMealIngredients('')
      return
    }

    const meal = meals.find((item) => item.id === mealId)
    if (!meal) return

    setEditMealTitle(meal.title)
    setEditMealStaple(meal.staple || '')
    setEditMealNotes(meal.notes || '')
    setEditMealIngredients(ingredientsForEditing(meal.ingredients))
    setStatus('')
  }

  async function saveSelectedMeal() {
    const trimmedTitle = editMealTitle.trim()

    if (!selectedMealId) {
      setStatus('Choose a meal to edit')
      return
    }

    if (!trimmedTitle) {
      setStatus('Meal name cannot be blank')
      return
    }

    setSavingMeal(true)

    const { error } = await supabase
      .from('meals')
      .update({
        title: trimmedTitle,
        staple: editMealStaple || null,
        notes: editMealNotes.trim() || null,
        ingredients: normaliseIngredientList(editMealIngredients),
      })
      .eq('id', selectedMealId)

    if (error) {
      console.error('Update meal error:', error)
      setStatus('Could not save meal changes')
      setSavingMeal(false)
      return
    }

    setEditMealTitle(trimmedTitle)
    setStatus('Meal changes saved')
    await loadData()
    setSavingMeal(false)
  }

  async function deleteMeal(mealId: string) {
    const { error } = await supabase.from('meals').delete().eq('id', mealId)

    if (error) {
      console.error('Delete meal error:', error)
      setStatus('Could not delete meal')
      return
    }

    selectMealForEditing('')
    setStatus('Meal deleted')
    await loadData()
  }

  async function updateMealPlan(day: number, mealId: string) {
    const existing = getPlanForDay(day)

    const { error } = await supabase.from('meal_plan').upsert(
      {
        id: existing?.id,
        household_id: householdId,
        day_of_week: day,
        meal_id: mealId || null,
        notes: existing?.notes || null,
        active: true,
        week_start: getCurrentWeekStart(),
      },
      { onConflict: 'household_id,day_of_week' }
    )

    if (error) {
      console.error('Update meal plan error:', error)
      setStatus('Could not update meal plan')
      return
    }

    setStatus('Meal plan saved')
    await loadData()
  }

  async function updatePlanNotes(day: number, notes: string) {
    const existing = getPlanForDay(day)

    const { error } = await supabase.from('meal_plan').upsert(
      {
        id: existing?.id,
        household_id: householdId,
        day_of_week: day,
        meal_id: existing?.meal_id || null,
        notes: notes.trim() || null,
        active: true,
        week_start: getCurrentWeekStart(),
      },
      { onConflict: 'household_id,day_of_week' }
    )

    if (error) {
      console.error('Update plan notes error:', error)
      setStatus('Could not update meal plan notes')
      return
    }

    setStatus('Meal plan notes saved')
    await loadData()
  }

  async function buildGeneratedMenu() {
    const { data: mealsData, error: mealsError } = await supabase
      .from('meals')
      .select('id, title, notes, staple, ingredients')

    const { data: ratingsData, error: ratingsError } = await supabase
      .from('meal_ratings')
      .select('meal_id, rating')

    const fourWeeksAgo = new Date()
    fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28)

    const { data: recentPlanData, error: recentPlanError } = await supabase
      .from('meal_plan')
      .select('meal_id')
      .gte('week_start', fourWeeksAgo.toISOString().split('T')[0])

    if (mealsError || ratingsError || recentPlanError) {
      console.error(
        'Generate menu error:',
        mealsError || ratingsError || recentPlanError
      )
      setStatus('Could not generate menu')
      return []
    }

    const allMeals = (mealsData as Meal[]) || []
    const ratings = (ratingsData as MealRating[]) || []

    if (allMeals.length < 7) {
      setStatus('You need at least 7 meals before generating a full week')
      return []
    }

    const recentMealIds =
      recentPlanData?.map((plan) => plan.meal_id).filter(Boolean) || []

    const chickenRule = Number((await getSetting('meal_rule_chicken')) || 2)
    const beefRule = Number((await getSetting('meal_rule_beef')) || 1)
    const vegetarianRule = Number(
      (await getSetting('meal_rule_vegetarian')) || 1
    )
    const fishRule = Number((await getSetting('meal_rule_fish')) || 1)
    const quickMealRule = Number(
      (await getSetting('meal_rule_quick_meal')) || 1
    )

    const targetStaples: string[] = [
      ...Array(chickenRule).fill('Chicken'),
      ...Array(beefRule).fill('Beef'),
      ...Array(vegetarianRule).fill('Vegetarian'),
      ...Array(fishRule).fill('Fish'),
      ...Array(quickMealRule).fill('Quick Meal'),
    ].slice(0, 7)

    const scoredMeals: GeneratedMeal[] = allMeals.map((meal) => {
      const mealRatings = ratings.filter((rating) => rating.meal_id === meal.id)

      const average =
        mealRatings.length === 0
          ? 3
          : mealRatings.reduce((sum, rating) => sum + rating.rating, 0) /
            mealRatings.length

      return {
        ...meal,
        average,
        recentlyUsed: recentMealIds.includes(meal.id),
      }
    })

    const selectedMeals: GeneratedMeal[] = []

    function pickMealByStaple(staple: string) {
      const match = scoredMeals
        .filter(
          (meal) =>
            meal.staple === staple &&
            !selectedMeals.some((selected) => selected.id === meal.id)
        )
        .sort((a, b) => {
          if (a.recentlyUsed !== b.recentlyUsed) {
            return a.recentlyUsed ? 1 : -1
          }

          return b.average - a.average
        })[0]

      if (match) {
        selectedMeals.push(match)
      }
    }

    targetStaples.forEach((staple) => {
      pickMealByStaple(staple)
    })

    const fillerMeals = scoredMeals
      .filter(
        (meal) => !selectedMeals.some((selected) => selected.id === meal.id)
      )
      .sort((a, b) => {
        if (a.recentlyUsed !== b.recentlyUsed) {
          return a.recentlyUsed ? 1 : -1
        }

        return b.average - a.average
      })

    while (selectedMeals.length < 7 && fillerMeals.length > 0) {
      const nextMeal = fillerMeals.shift()

      if (nextMeal) {
        selectedMeals.push(nextMeal)
      }
    }

    if (selectedMeals.length < 7) {
      setStatus('Could not find enough meals to build a full menu')
      return []
    }

    return selectedMeals
  }

  async function generateNextWeekMenu() {
    setStatus('Generating menu preview...')

    const selectedMeals = await buildGeneratedMenu()

    if (selectedMeals.length !== 7) return

    setGeneratedMenu(selectedMeals)
    setStatus('Menu preview generated. Confirm to save it.')
  }

  async function confirmGeneratedMenu() {
    if (generatedMenu.length !== 7) {
      setStatus('Generate a full menu first')
      return
    }

    for (let day = 1; day <= 7; day++) {
      const existing = getPlanForDay(day)
      const selectedMeal = generatedMenu[day - 1]

      const { error } = await supabase.from('meal_plan').upsert(
        {
          id: existing?.id,
          household_id: householdId,
          day_of_week: day,
          meal_id: selectedMeal.id,
          notes: existing?.notes || null,
          active: true,
          week_start: getCurrentWeekStart(),
        },
        { onConflict: 'household_id,day_of_week' }
      )

      if (error) {
        console.error('Confirm generated menu error:', error)
        setStatus('Could not save generated menu')
        return
      }
    }

    setGeneratedMenu([])
    setStatus('Generated menu saved')
    await loadData()
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-5xl">
        <NavBar />

        <ParentBackButton />

        <h1 className="mb-6 text-4xl font-bold tracking-tight">
          Parent Zone: Meals
        </h1>

        <ParentGate>
          <MobileSections label="Meal planning tools" selected={mobileSection} onSelect={setMobileSection}
            sections={[{ id: 'plan', label: 'Week plan' }, { id: 'add', label: 'Add a meal' }, { id: 'library', label: 'Edit meals' }, { id: 'generate', label: 'Generate menu' }]} />
          <div className="grid gap-3 md:gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div className="min-w-0">
          {status && (
            <section className="mb-6 rounded-2xl bg-white p-4 text-sm text-slate-500 shadow-sm">
              {status}
            </section>
          )}

          <section data-mobile-hidden={mobileSection !== 'add'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-3 text-2xl font-semibold md:mb-5">Add New Meal</h2>

            <div className="grid gap-3">
              <div className="grid gap-3 md:grid-cols-[1fr_220px_auto]">
                <input
                  value={newMealTitle}
                  onChange={(event) => setNewMealTitle(event.target.value)}
                  className="rounded-2xl border border-slate-200 p-4 text-lg"
                  placeholder="e.g. Chicken fajitas"
                />

                <select
                  value={newMealStaple}
                  onChange={(event) => setNewMealStaple(event.target.value)}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-lg"
                >
                  <option value="">Staple</option>

                  {stapleOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>

                <button
                  onClick={addNewMeal}
                  className="rounded-2xl bg-blue-600 px-6 py-4 text-lg font-semibold text-white hover:bg-blue-700"
                >
                  Add meal
                </button>
              </div>

              <textarea
                value={newMealIngredients}
                onChange={(event) => setNewMealIngredients(event.target.value)}
                className="min-h-28 rounded-2xl border border-slate-200 p-4 text-lg"
                placeholder={'One ingredient per line\nChicken breast\nPeppers\nWraps'}
              />

              <p className="text-sm text-slate-500">
                Just type one ingredient per line. Family Hub will organise the
                shopping list into supermarket sections for you.
              </p>
            </div>
          </section>

          <section data-mobile-hidden={mobileSection !== 'generate'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-2 text-2xl font-semibold">Generate Menu</h2>

            <p className="mb-4 text-sm text-slate-500">
              Pick 7 meals automatically using your generator rules, ratings,
              staple tags and recent menu history.
            </p>

            <button
              onClick={generateNextWeekMenu}
              className="rounded-2xl bg-green-600 px-6 py-4 text-lg font-semibold text-white hover:bg-green-700"
            >
              Generate menu preview
            </button>

            {generatedMenu.length > 0 && (
              <div className="mt-6 rounded-2xl bg-slate-50 p-4">
                <h3 className="mb-3 text-xl font-semibold">
                  Suggested Menu Preview
                </h3>

                <div className="space-y-2">
                  {generatedMenu.map((meal, index) => (
                    <div key={meal.id} className="rounded-xl bg-white p-3">
                      <div className="font-semibold">
                        {days[index + 1]}: {meal.title}
                      </div>

                      <div className="text-sm text-slate-500">
                        {meal.staple || 'No staple'} · ⭐{' '}
                        {Math.round(meal.average * 10) / 10}/5
                        {meal.recentlyUsed ? ' · used recently' : ''}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    onClick={confirmGeneratedMenu}
                    className="rounded-xl bg-green-600 px-5 py-3 font-semibold text-white hover:bg-green-700"
                  >
                    Confirm menu
                  </button>

                  <button
                    onClick={generateNextWeekMenu}
                    className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 hover:bg-white"
                  >
                    Regenerate
                  </button>

                  <button
                    onClick={() => {
                      setGeneratedMenu([])
                      setStatus('Menu preview cancelled')
                    }}
                    className="rounded-xl border border-red-200 px-5 py-3 font-semibold text-red-600 hover:bg-red-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>

          <section data-mobile-hidden={mobileSection !== 'plan'} className="rounded-2xl bg-white p-4 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
            <h2 className="mb-3 text-2xl font-semibold md:mb-5">Meals This Week</h2>

            <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700 md:hidden">
              Plan for
              <select value={planDay} onChange={(event) => setSelectedDay(Number(event.target.value))}
                className="min-h-11 min-w-0 grow rounded-xl border border-slate-300 bg-white px-3 text-base">
                {days.slice(1).map((day, index) => <option key={day} value={index + 1}>{day}</option>)}
              </select>
            </label>

            <div className="space-y-4">
              {days.slice(1).map((day, index) => {
                const dayNumber = index + 1
                const plan = getPlanForDay(dayNumber)

                return (
                  <div
                    key={day} data-mobile-hidden={dayNumber !== planDay}
                    className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-[160px_1fr_1fr]"
                  >
                    <div className="hidden text-xl font-semibold md:block">{day}</div>

                    <select
                      value={plan?.meal_id || ''}
                      onChange={(event) =>
                        updateMealPlan(dayNumber, event.target.value)
                      }
                      aria-label={`${day} meal`} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"
                    >
                      <option value="">No meal selected</option>

                      {meals.map((meal) => (
                        <option key={meal.id} value={meal.id}>
                          {meal.title}
                          {meal.staple ? ` (${meal.staple})` : ''}
                        </option>
                      ))}
                    </select>

                    <input
                      defaultValue={plan?.notes || ''}
                      onBlur={(event) =>
                        updatePlanNotes(dayNumber, event.target.value)
                      }
                      className="rounded-xl border border-slate-200 bg-white p-3"
                      placeholder="Daily meal notes"
                    />
                  </div>
                )
              })}
            </div>
          </section>

          <section data-mobile-hidden={mobileSection !== 'library'} className="rounded-2xl bg-white p-4 shadow-sm md:rounded-3xl md:p-6">
            <h2 className="mb-2 text-2xl font-semibold">Edit an Existing Meal</h2>
            <p className="mb-5 text-sm text-slate-500">
              Choose a meal, make all the changes you need, then save once.
            </p>

            {meals.length === 0 ? (
              <p className="rounded-2xl bg-slate-50 p-4 text-slate-500">
                No meals have been added yet.
              </p>
            ) : (
              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="existing-meal"
                    className="mb-2 block font-semibold text-slate-700"
                  >
                    Meal to edit
                  </label>
                  <select
                    id="existing-meal"
                    value={selectedMealId}
                    onChange={(event) =>
                      selectMealForEditing(event.target.value)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-lg"
                  >
                    <option value="">Choose a meal...</option>
                    {[...meals]
                      .sort((a, b) => a.title.localeCompare(b.title))
                      .map((meal) => (
                        <option key={meal.id} value={meal.id}>
                          {meal.title}
                        </option>
                      ))}
                  </select>
                </div>

                {selectedMealId && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 md:p-5">
                    <div className="grid gap-4 md:grid-cols-[1fr_220px]">
                      <div>
                        <label
                          htmlFor="edit-meal-name"
                          className="mb-2 block text-sm font-semibold text-slate-700"
                        >
                          Meal name
                        </label>
                        <input
                          id="edit-meal-name"
                          value={editMealTitle}
                          onChange={(event) =>
                            setEditMealTitle(event.target.value)
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white p-3"
                          required
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-meal-staple"
                          className="mb-2 block text-sm font-semibold text-slate-700"
                        >
                          Meal type
                        </label>
                        <select
                          id="edit-meal-staple"
                          value={editMealStaple}
                          onChange={(event) =>
                            setEditMealStaple(event.target.value)
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white p-3"
                        >
                          <option value="">No meal type</option>
                          {stapleOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      <div>
                        <label
                          htmlFor="edit-meal-notes"
                          className="mb-2 block text-sm font-semibold text-slate-700"
                        >
                          Notes
                        </label>
                        <textarea
                          id="edit-meal-notes"
                          value={editMealNotes}
                          onChange={(event) =>
                            setEditMealNotes(event.target.value)
                          }
                          className="min-h-32 w-full rounded-xl border border-slate-200 bg-white p-3"
                          placeholder="Anything helpful to remember"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-meal-ingredients"
                          className="mb-2 block text-sm font-semibold text-slate-700"
                        >
                          Ingredients
                        </label>
                        <textarea
                          id="edit-meal-ingredients"
                          value={editMealIngredients}
                          onChange={(event) =>
                            setEditMealIngredients(event.target.value)
                          }
                          className="min-h-32 w-full rounded-xl border border-slate-200 bg-white p-3"
                          placeholder={'One ingredient per line\nChicken breast\nPeppers\nWraps'}
                        />
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap gap-3">
                      <button
                        onClick={saveSelectedMeal}
                        disabled={savingMeal}
                        className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
                      >
                        {savingMeal ? 'Saving...' : 'Save changes'}
                      </button>

                      <button
                        onClick={() => deleteMeal(selectedMealId)}
                        disabled={savingMeal}
                        className="rounded-xl border border-red-200 px-5 py-3 font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                      >
                        Delete meal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
            </div>

  <aside data-mobile-hidden={mobileSection !== 'add' && mobileSection !== 'library'} className="h-fit rounded-2xl bg-blue-50 p-4 text-blue-950 shadow-sm md:rounded-3xl md:p-5 lg:sticky lg:top-6">
    <h2 className="mb-3 text-xl font-semibold">We&apos;ll sort the shopping</h2>
    <p className="text-sm leading-6 text-blue-900">
      Add ingredients naturally. Family Hub recognises everyday food and groups
      it into the right supermarket section. Anything it cannot place safely
      goes into Other, so nothing is lost.
    </p>
  </aside>
</div>
        </ParentGate>
      </div>
    </main>
  )
}
