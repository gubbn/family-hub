'use client'

import { useHousehold } from './AuthProvider'
import SupportForm from './SupportForm'
import MobileDisclosure from './MobileDisclosure'

export default function ParentSupport() {
  const { user } = useHousehold()

  return (
    <MobileDisclosure summary="Help & Support" className="mt-3 rounded-xl bg-white shadow-sm md:mt-6 md:rounded-3xl">
      <div className="flex gap-4 p-3 md:p-6">
        <div className="hidden text-4xl md:block" aria-hidden="true">
          🛟
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="hidden text-2xl font-semibold md:block">Help & Support</h2>
          <p className="mt-1 text-sm text-slate-600">
            Send us a message if something isn’t working or you need a hand.
            Your family support code will be attached automatically.
          </p>
          <div className="mt-4">
            <SupportForm
              defaultEmail={user.email || ''}
              source="parent_zone"
            />
          </div>
        </div>
      </div>
    </MobileDisclosure>
  )
}
