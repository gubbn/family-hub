self.addEventListener('push', (event) => {
  const reminder = event.data?.json()
  if (!reminder) return
  event.waitUntil(self.registration.showNotification(reminder.title, {
    body: reminder.body,
    icon: '/family-hub-192.png',
    tag: reminder.tag,
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const url = new URL('/schedule', self.location.origin).href
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const schedule = windows.find((client) => client.url === url)
    if (schedule) await schedule.focus()
    else await self.clients.openWindow(url)
  })())
})
