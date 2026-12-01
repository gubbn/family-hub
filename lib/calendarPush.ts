import { supabase } from './supabaseClient'

export function supportsCalendarPush() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export async function removeDeviceReminder(userId: string, subscription: PushSubscription) {
  const { error } = await supabase.from('calendar_reminders').delete()
    .eq('user_id', userId).eq('endpoint', subscription.endpoint)
  if (error) throw error
  await subscription.unsubscribe()
}

export async function stopCalendarPushOnSignOut(userId: string) {
  if (!supportsCalendarPush()) return
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription) {
    try {
      await removeDeviceReminder(userId, subscription)
    } finally {
      await subscription.unsubscribe()
    }
  }
}
