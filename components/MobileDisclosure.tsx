'use client'

import type { ReactNode } from 'react'
import { useMobileLayout } from '@/lib/useMobileLayout'

export default function MobileDisclosure({ summary, className, children }: {
  summary: ReactNode
  className?: string
  children: ReactNode
}) {
  const mobileLayout = useMobileLayout()

  return <details open={!mobileLayout} className={className}>
    <summary className="min-h-11 cursor-pointer break-words rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600 md:hidden">
      {summary}
    </summary>
    {children}
  </details>
}
