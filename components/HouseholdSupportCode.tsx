'use client'

import { useState } from 'react'
import { useHousehold } from './AuthProvider'
import MobileDisclosure from './MobileDisclosure'

export default function HouseholdSupportCode() {
  const { householdId } = useHousehold()
  const [copied, setCopied] = useState(false)

  async function copyCode() {
    await navigator.clipboard.writeText(householdId)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <footer className="mt-3 text-center md:mt-8 md:border-t md:border-slate-200 md:pt-5">
      <MobileDisclosure summary="Family support code" className="rounded-xl bg-white text-left md:bg-transparent md:text-center">
      <p className="hidden text-xs font-medium uppercase tracking-wide text-slate-500 md:block">
        Family support code
      </p>
      <div className="flex flex-wrap items-center gap-2 px-3 md:mt-2 md:justify-center md:px-0">
        <code className="break-all rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 md:bg-white md:text-xs md:shadow-sm">
          {householdId}
        </code>
        <button
          type="button"
          onClick={copyCode}
          className="min-h-11 rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-800 hover:bg-blue-100 md:min-h-0 md:bg-white md:text-xs md:shadow-sm"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="mt-2 px-3 pb-3 text-sm text-slate-600 md:px-0 md:pb-0 md:text-xs">
        Share this code only when you need help with your account.
      </p>
      </MobileDisclosure>
    </footer>
  )
}
