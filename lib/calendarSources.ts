import { supabase } from './supabaseClient'
import type { ImportedCalendarSource } from '@/supabase/functions/_shared/calendar'

export async function loadCalendarSources(householdId: string) {
  const [synced, imported] = await Promise.all([
    supabase.from('calendar_feeds').select('contents, display_name').eq('household_id', householdId)
      .order('id').returns<ImportedCalendarSource[]>(),
    supabase.from('calendar_imports').select('contents, display_name').eq('household_id', householdId)
      .maybeSingle<ImportedCalendarSource>(),
  ])
  return {
    sources: [...(synced.data ?? []), ...(imported.data ? [imported.data] : [])],
    error: synced.error ?? imported.error,
  }
}
