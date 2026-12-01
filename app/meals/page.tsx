'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '../../lib/supabaseClient'
import NavBar from '../../components/NavBar'
import { useHousehold } from '../../components/AuthProvider'
import { joinMealsToPlan } from '../../lib/mealPlan'
import MobileMemberPicker from '@/components/MobileMemberPicker'
import MobileSections from '@/components/MobileSections'
import { useCalendarClock } from '@/lib/useCalendarClock'
import { weekday } from '@/supabase/functions/_shared/calendar'

type FamilyMember = {
  id: string
  name: string
  avatar_emoji: string | null
  role: 'parent' | 'child' | 'pet' | null
}

type MenuMeal = {
  id: string
  day_of_week: number
  meal_id: string | null
  notes: string | null
  meals: Meal | null
}

type MealRating = {
  meal_id: string
  family_member_id: string
  rating: number
}

type Meal = {
  id: string
  title: string
  staple?: string | null
}

const dayNames: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
}

export default function MealsPage() {
  const { householdId } = useHousehold()
  const { today } = useCalendarClock()
  const currentDay = weekday(today)
  const [mobileSection, setMobileSection] = useState<'today' | 'week' | 'ratings'>('today')
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([])
  const [selectedMember, setSelectedMember] = useState('')
  const [menuMeals, setMenuMeals] = useState<MenuMeal[]>([])
  const [ratings, setRatings] = useState<MealRating[]>([])
  const [reratingMealIds, setReratingMealIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [allMeals, setAllMeals] = useState<Meal[]>([])

  const loadData = useCallback(async () => {
    if (!householdId) return

    setLoading(true)

    try {
      const [
        { data: membersData, error: membersError },
        { data: planData, error: planError },
        { data: ratingsData, error: ratingsError },
        { data: allMealsData, error: mealsError },
      ] = await Promise.all([
        supabase
          .from('family_members')
          .select('id, name, avatar_emoji, role')
          .eq('household_id', householdId)
          .eq('profile_state', 'active')
          .or('role.is.null,role.neq.pet')
          .order('display_order'),
        supabase
          .from('meal_plan')
          .select('id, day_of_week, meal_id, notes')
          .eq('household_id', householdId)
          .eq('active', true)
          .order('day_of_week', { ascending: true }),
        supabase
          .from('meal_ratings')
          .select('meal_id, family_member_id, rating')
          .eq('household_id', householdId),
        supabase
          .from('meals')
          .select('id, title, staple')
          .eq('household_id', householdId),
      ])

      const safeMembers = (membersData as FamilyMember[]) || []
      const personIds = new Set(safeMembers.map((member) => member.id))
      const safeRatings = ((ratingsData as MealRating[]) || []).filter(
        (rating) => personIds.has(rating.family_member_id)
      )

      if (membersError) console.error('Load meal members error:', membersError)
      if (planError) console.error('Load meal plan error:', planError)
      if (ratingsError) console.error('Load meal ratings error:', ratingsError)
      if (mealsError) console.error('Load meal library error:', mealsError)

      setFamilyMembers(safeMembers)
      setSelectedMember((current) =>
        safeMembers.some((member) => member.id === current)
          ? current
          : safeMembers[0]?.id || ''
      )
      setMenuMeals(
        joinMealsToPlan(planData || [], allMealsData || []) as MenuMeal[]
      )
      setRatings(safeRatings)
      setAllMeals((allMealsData as Meal[]) || [])
    } catch (error) {
      console.error('Load meals failed:', error)
    } finally {
      setLoading(false)
    }
  }, [householdId])

  useEffect(() => {
    loadData()
  }, [loadData])

  function getMealFromPlan(item: MenuMeal) {
    return item.meals
  }

  async function rateMeal(mealId: string, rating: number) {
    if (!selectedMember) return

    const { error } = await supabase
      .from('meal_ratings')
      .upsert(
        {
          meal_id: mealId,
          family_member_id: selectedMember,
          household_id: householdId,
          rating,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: 'meal_id,family_member_id',
        }
      )

    if (error) {
      console.error('Rate meal error:', error)
      alert(error.message)
      return
    }

    setReratingMealIds((current) => current.filter((id) => id !== mealId))
    await loadData()
  }

  function getMemberRating(mealId: string) {
    return ratings.find(
      (rating) =>
        rating.meal_id === mealId &&
        rating.family_member_id === selectedMember
    )?.rating
  }

  function getMealRatingSummary(mealId: string) {
    const mealRatings = ratings.filter((rating) => rating.meal_id === mealId)

    if (mealRatings.length === 0) {
      return {
        average: null as number | null,
        count: 0,
      }
    }

    const total = mealRatings.reduce((sum, rating) => sum + rating.rating, 0)

    return {
      average: Math.round((total / mealRatings.length) * 10) / 10,
      count: mealRatings.length,
    }
  }

  function getRatedMeals() {
  return allMeals
    .map((meal) => {
      const mealRatings = ratings
        .filter((rating) => rating.meal_id === meal.id)
        .map((rating) => rating.rating)

      if (mealRatings.length === 0) return null

      const average =
        mealRatings.reduce((sum, rating) => sum + rating, 0) /
        mealRatings.length

      return {
        id: meal.id,
        title: meal.title,
        staple: meal.staple,
        average: Math.round(average * 10) / 10,
        count: mealRatings.length,
      }
    })
    .filter(Boolean) as {
      id: string
      title: string
      staple?: string | null
      average: number
      count: number
    }[]
}

  const familyFavourites = getRatedMeals()
    .filter((meal) => meal.average >= 4)
    .sort((a, b) => b.average - a.average)
    .slice(0, 5)

  const needsReview = getRatedMeals()
    .filter((meal) => meal.average <= 2.5)
    .sort((a, b) => a.average - b.average)
    .slice(0, 5)

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-7xl">
        <NavBar />

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-6">
          <h1 className="text-5xl font-bold tracking-tight">Meals</h1>
          <Link href="/shopping" className="inline-flex min-h-11 items-center rounded-xl bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 md:hidden">Shopping list</Link>
        </div>

        <section data-mobile-hidden={mobileSection === 'ratings'} className="mb-3 rounded-2xl bg-white p-3 shadow-sm md:mb-6 md:rounded-3xl md:p-6">
          <MobileMemberPicker label="Rating as" members={familyMembers} selected={selectedMember} onSelect={setSelectedMember} />
          <h2 className="mb-5 hidden text-2xl font-semibold md:block">Who&apos;s rating?</h2>

          <div className="hidden gap-4 md:grid md:grid-cols-4">
            {familyMembers.map((member) => (
              <button
                key={member.id}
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

                <div className="text-xl font-medium">{member.name}</div>
              </button>
            ))}
          </div>
        </section>

        <MobileSections label="Meal sections" selected={mobileSection} onSelect={setMobileSection}
          sections={[{ id: 'today', label: 'Today' }, { id: 'week', label: 'This week' }, { id: 'ratings', label: 'Family ratings' }]} />
        <section data-mobile-hidden={mobileSection === 'ratings'} className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6">
          <h2 className="mb-2 text-xl font-semibold md:text-3xl">
            <span className="md:hidden">{mobileSection === 'today' ? 'Today’s menu' : 'This week’s menu'}</span>
            <span className="hidden md:inline">This Week&apos;s Menu</span>
          </h2>

          <p className="mb-5 hidden text-sm text-slate-500 md:block">
            Rate the meals currently on this week&apos;s menu.
          </p>

          {loading && <p className="text-slate-500">Loading meals...</p>}

          {!loading && menuMeals.length === 0 && (
            <p data-mobile-hidden={mobileSection === 'today'} className="text-slate-500">No meals planned this week.</p>
          )}
          {!loading && mobileSection === 'today' && !menuMeals.some((item) => item.day_of_week === currentDay && getMealFromPlan(item)) && (
            <p className="text-sm text-slate-600 md:hidden">No meal planned for today.</p>
          )}

          <div className="space-y-2 md:space-y-4">
            {menuMeals.map((item) => {
              const meal = getMealFromPlan(item)

              if (!meal) return null

              const memberRating = getMemberRating(meal.id)
              const summary = getMealRatingSummary(meal.id)
              const isRerating = reratingMealIds.includes(meal.id)

              return (
                <div
                  key={item.id}
                  data-mobile-hidden={mobileSection === 'today' && item.day_of_week !== currentDay}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 md:rounded-2xl md:p-5"
                >
                  <div className="mb-2 flex flex-wrap items-start justify-between gap-2 md:mb-4 md:gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-500">
                        {dayNames[item.day_of_week] || 'Menu day'}
                      </p>

                      <h3 className="break-words text-lg font-semibold md:text-2xl">{meal.title}</h3>

                      {item.notes && (
                        <p className="mt-1 text-sm text-slate-500">
                          {item.notes}
                        </p>
                      )}

                      {meal.staple && (
                        <p className="mt-2 inline-flex rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-500">
                          {meal.staple}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl bg-white px-2.5 py-1.5 text-sm text-slate-600 md:px-4 md:py-3">
                      {summary.average ? (
                        <>
                          <div className="font-semibold">
                            ⭐ {summary.average}/5
                          </div>
                          <div>
                            {summary.count} rating
                            {summary.count !== 1 ? 's' : ''}
                          </div>
                        </>
                      ) : (
                        <div>No ratings yet</div>
                      )}
                    </div>
                  </div>

                  {memberRating && !isRerating ? (
                    <div className="rounded-xl bg-white p-2.5 md:p-4">
                      <p className="text-sm font-medium text-slate-500">
                        Your last rating
                      </p>

                      <p className="mt-1 text-lg font-bold">
                        {'⭐'.repeat(memberRating)} {memberRating}/5
                      </p>

                      <div className="mt-2 flex flex-wrap gap-2 md:mt-3">
                        <button
                          onClick={() =>
                            setReratingMealIds((current) => [
                              ...current,
                              meal.id,
                            ])
                          }
                          className="min-h-11 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-800 md:px-4 md:py-3"
                        >
                          Change rating
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="mb-2 text-sm font-medium text-slate-500">
                        {memberRating ? 'Choose a new rating' : 'How was this meal?'}
                      </p>

                      <div className="grid grid-cols-5 gap-1 md:flex md:flex-wrap md:gap-2">
                        {[1, 2, 3, 4, 5].map((rating) => (
                          <button
                            key={rating}
                            type="button" aria-label={`Rate ${meal.title} ${rating} out of 5`}
                            onClick={() => rateMeal(meal.id, rating)}
                            className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-1 text-sm font-semibold transition hover:bg-yellow-50 md:rounded-xl md:px-4 md:py-3 md:text-lg"
                          >
                            <span className="md:hidden">{rating}<span aria-hidden="true">★</span></span>
                            <span className="hidden md:inline">{'⭐'.repeat(rating)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <section data-mobile-hidden={mobileSection !== 'ratings'} className="grid gap-3 md:mt-6 md:grid-cols-2 md:gap-6">
          <div className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6">
            <h2 className="mb-2 text-2xl font-semibold">⭐ Family Favourites</h2>

            <p className="mb-5 text-sm text-slate-500">
              Highest-rated meals from your full meal library.
            </p>

            {familyFavourites.length === 0 ? (
              <p className="text-sm text-slate-500">
                No family favourites yet.
              </p>
            ) : (
              <div className="space-y-3">
                {familyFavourites.map((meal) => (
                  <div
                    key={meal.id}
                    className="rounded-2xl bg-yellow-50 p-4"
                  >
                    <div className="font-semibold">{meal.title}</div>
                    <div className="text-sm text-slate-600">
                      ⭐ {meal.average}/5 from {meal.count} rating
                      {meal.count !== 1 ? 's' : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6">
            <h2 className="mb-2 text-2xl font-semibold">⚠️ Needs Review</h2>

            <p className="mb-5 text-sm text-slate-500">
              Low-rated meals from your full meal library.
            </p>

            {needsReview.length === 0 ? (
              <p className="text-sm text-slate-500">
                Nothing needs review yet.
              </p>
            ) : (
              <div className="space-y-3">
                {needsReview.map((meal) => (
                  <div
                    key={meal.id}
                    className="rounded-2xl bg-orange-50 p-4"
                  >
                    <div className="font-semibold">{meal.title}</div>
                    <div className="text-sm text-slate-600">
                      ⭐ {meal.average}/5 from {meal.count} rating
                      {meal.count !== 1 ? 's' : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
