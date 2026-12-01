'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { hubLinks, isHubLinkActive } from '@/lib/navigation'

const mainLinks = [hubLinks[0], hubLinks[4], hubLinks[1], hubLinks[2]]
const moreLinks = [hubLinks[5], { href: '/shopping', label: 'Shopping', emoji: '🛒' }, hubLinks[6], hubLinks[3], hubLinks[7]]
const navItem = 'flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-blue-600'

export default function MobileNavigation({ householdName, signOut }: { householdName: string; signOut: () => Promise<void> }) {
  const pathname = usePathname()
  const menu = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 48rem)')
    const closeOnResize = () => { if (wide.matches) menu.current?.close() }
    wide.addEventListener('change', closeOnResize)
    return () => wide.removeEventListener('change', closeOnResize)
  }, [])

  useEffect(() => { menu.current?.close() }, [pathname])

  return <>
    <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pt-1 pr-[max(0.375rem,env(safe-area-inset-right))] pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[max(0.375rem,env(safe-area-inset-left))] shadow-[0_-3px_12px_rgb(15_23_42_/_0.08)] md:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-0.5">
        {mainLinks.map((link) => {
          const active = isHubLinkActive(pathname, link.href)
          return <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined}
            className={`${navItem} ${active ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50'}`}>
            <span aria-hidden="true" className="text-lg leading-5">{link.emoji}</span>
            <span>{link.href === '/' ? 'Home' : link.label}</span>
          </Link>
        })}
        <button type="button" aria-haspopup="dialog" aria-controls="hub-more-menu" onClick={() => menu.current?.showModal()}
          className={`${navItem} ${moreLinks.some((link) => isHubLinkActive(pathname, link.href)) ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50'}`}>
          <span aria-hidden="true" className="text-lg leading-5">•••</span>
          <span>More</span>
        </button>
      </div>
    </nav>

    <dialog id="hub-more-menu" ref={menu} aria-labelledby="hub-more-heading"
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
      className="fixed inset-x-3 top-auto bottom-[max(0.75rem,env(safe-area-inset-bottom))] mx-auto mt-0 mb-0 max-h-[75dvh] w-auto max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40">
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="hub-more-heading" className="min-w-0 break-words text-lg font-semibold">{householdName}</h2>
          <button type="button" onClick={() => menu.current?.close()} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100">Close</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {moreLinks.map((link) => {
            const active = isHubLinkActive(pathname, link.href)
            return <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined} onClick={() => menu.current?.close()}
              className={`flex min-h-12 min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${active ? 'bg-blue-50 text-blue-800' : 'bg-slate-50 text-slate-800 hover:bg-slate-100'}`}>
              <span aria-hidden="true">{link.emoji}</span><span>{link.label}</span>
            </Link>
          })}
          <button type="button" onClick={() => { menu.current?.close(); void signOut() }}
            className="min-h-12 rounded-xl bg-slate-50 px-3 py-2 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100">Sign out</button>
        </div>
      </div>
    </dialog>
  </>
}
