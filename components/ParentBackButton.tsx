'use client'

import Link from 'next/link'

export default function ParentBackButton() {
  return (
    <Link
      href="/parent"
      className="mb-2 inline-flex min-h-11 items-center rounded-xl px-1 text-sm font-semibold text-blue-800 hover:underline md:mb-4 md:border md:border-slate-200 md:bg-white md:px-4 md:shadow-sm"
    >
      Back to Parent Zone
    </Link>
  )
}
