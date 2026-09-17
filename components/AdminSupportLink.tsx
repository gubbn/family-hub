'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

export default function AdminSupportLink() {
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function checkAccess() {
      const { data, error } = await supabase.rpc('support_admin_permissions')

      if (!cancelled && !error) {
        const permissions = data as { approved?: boolean }
        setIsAdmin(Boolean(permissions?.approved))
      }
    }

    void checkAccess()

    return () => {
      cancelled = true
    }
  }, [])

  if (!isAdmin) return null

  return (
    <Link
      href="/admin"
      className="mt-6 flex items-center justify-between rounded-3xl border-2 border-violet-200 bg-violet-50 p-6 transition hover:border-violet-300 hover:bg-violet-100"
    >
      <span>
        <span className="block text-xl font-semibold text-violet-950">
          🛟 Support portal
        </span>
        <span className="mt-1 block text-sm text-violet-800">
          Manage support tickets and open the household simulator.
        </span>
      </span>
      <span aria-hidden="true" className="text-2xl text-violet-700">
        →
      </span>
    </Link>
  )
}
