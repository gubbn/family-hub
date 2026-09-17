'use client'

import { useHousehold } from './AuthProvider'
import SupportForm from './SupportForm'

export default function ParentSupport() {
  const { householdId, user } = useHousehold()

  return (
    <section className="mt-6 rounded-3xl bg-white p-6 shadow-sm">
      <div className="flex gap-4">
        <div className="text-4xl" aria-hidden="true">
          🛟
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-semibold">Help & Support</h2>
          <p className="mt-1 text-sm text-slate-600">
            Send us a message if something isn’t working or you need a hand.
            Your family support code will be attached automatically.
          </p>
          <div className="mt-4">
            <SupportForm
              defaultEmail={user.email || ''}
              householdId={householdId}
              source="parent_zone"
            />
          </div>
        </div>
      </div>
    </section>
  )
}
