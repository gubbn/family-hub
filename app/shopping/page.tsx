'use client'

import { useCallback, useEffect, useState } from 'react'
import NavBar from '../../components/NavBar'
import { supabase } from '../../lib/supabaseClient'
import { useHousehold } from '../../components/AuthProvider'
import { joinMealsToPlan } from '../../lib/mealPlan'
import {
  countMealsByIngredient,
  ingredientKey,
  parseIngredientList,
  shoppingCategories,
} from '../../lib/ingredients'

type MealPlanItem = {
  id: string
  day_of_week: number
  meal_id: string | null
  notes: string | null
  meals: {
    id: string
    title: string
    ingredients: string | null
  } | null
}

type ShoppingItem = {
  id: string
  category: string
  item: string
  completed: boolean
}

export default function ShoppingPage() {
  const { householdId } = useHousehold()
  const [mealPlan, setMealPlan] = useState<MealPlanItem[]>([])
  const [manualItems, setManualItems] = useState<ShoppingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState('')

  const loadShoppingList = useCallback(async () => {
    if (!householdId) {
      setLoading(false)
      return
    }

    setLoading(true)

    const { data: planData, error: planError } = await supabase
      .from('meal_plan')
      .select('id, day_of_week, meal_id, notes')
      .eq('household_id', householdId)
      .eq('active', true)
      .order('day_of_week', { ascending: true })

    const { data: mealsData, error: mealsError } = await supabase
      .from('meals')
      .select('id, title, ingredients')
      .eq('household_id', householdId)

    const { data: itemsData, error: itemsError } = await supabase
      .from('shopping_items')
      .select('id, category, item, completed')
      .eq('household_id', householdId)
      .order('created_at', { ascending: true })

    if (planError || mealsError) {
      console.error('Load shopping list error:', planError || mealsError)
      setMealPlan([])
    } else {
      setMealPlan(
        joinMealsToPlan(planData || [], mealsData || []) as MealPlanItem[]
      )
    }

    if (itemsError) {
      console.error('Load direct shopping items error:', itemsError)
      setManualItems([])
    } else {
      setManualItems((itemsData as ShoppingItem[]) || [])
    }

    setLoading(false)
  }, [householdId])

  useEffect(() => {
    loadShoppingList()
  }, [loadShoppingList])

  function getMeal(item: MealPlanItem) {
    return item.meals
  }

  const mealCountsByIngredient = countMealsByIngredient(
    mealPlan.map((item) => getMeal(item)?.ingredients || null)
  )

  const ingredientsByCategory = shoppingCategories
    .map((category) => ({
      category,
      items: [
        ...manualItems
          .filter(
            (item) =>
              (item.category || 'Other').toLowerCase() ===
              category.toLowerCase()
          )
          .map((item) => ({
            item: item.item,
            mealCount:
              mealCountsByIngredient.get(
                ingredientKey({
                  category,
                  item: item.item,
                })
              ) || 0,
          })),
        ...mealPlan.flatMap((item) => {
          const meal = getMeal(item)
          return parseIngredientList(meal?.ingredients || null)
            .filter((ingredient) => ingredient.category === category)
            .map((ingredient) => ({
              item: ingredient.item,
              mealCount:
                mealCountsByIngredient.get(ingredientKey(ingredient)) || 0,
            }))
        }),
      ],
    }))
    .map((group) => ({
      ...group,
      items: [
        ...new Map(
          group.items.map((ingredient) => [
            ingredient.item.trim().toLowerCase(),
            ingredient,
          ])
        ).values(),
      ].sort((a, b) => a.item.localeCompare(b.item)),
    }))
    .filter((group) => group.items.length > 0)

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-5xl">
        <NavBar />

        <h1 className="mb-3 text-5xl font-bold tracking-tight md:mb-6">
          Shopping List
        </h1>

        <section className="rounded-2xl bg-white p-3 shadow-sm md:rounded-3xl md:p-6">
          <h2 className="mb-2 hidden text-2xl font-semibold md:block">
            This Week&apos;s Shopping List
          </h2>

          <p className="mb-6 hidden text-sm text-slate-500 md:block">
            Meal ingredients and extras added directly by a parent.
          </p>

          {loading && (
            <p className="text-slate-500">
              Loading shopping list...
            </p>
          )}

          {!loading && ingredientsByCategory.length === 0 && (
            <p className="text-slate-500">
              Nothing on the shopping list yet.
            </p>
          )}

          {!loading && ingredientsByCategory.length > 0 && (<>
            <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700 md:hidden">
              Category
              <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}
                className="min-h-11 min-w-0 grow rounded-xl border border-slate-300 bg-white px-3 text-base font-medium">
                <option value="">All categories</option>
                {ingredientsByCategory.map(({ category }) => <option key={category}>{category}</option>)}
              </select>
            </label>
            <div className="grid gap-2 md:grid-cols-2 md:gap-4">
              {ingredientsByCategory.map((group) => (
                <div
                  key={group.category}
                  data-mobile-hidden={!!categoryFilter && categoryFilter !== group.category}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 md:rounded-2xl md:p-5"
                >
                  <h3 className="text-lg font-semibold md:text-xl">{group.category}</h3>
                  <ul className="mt-1 list-disc space-y-1 break-words pl-5 text-slate-700 md:mt-3 md:pl-6">
                    {group.items.map((ingredient) => (
                      <li key={ingredient.item}>
                        {ingredient.item}
                        {ingredient.mealCount > 1
                          ? ` (${ingredient.mealCount} meals)`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>)}
        </section>
      </div>
    </main>
  )
}
