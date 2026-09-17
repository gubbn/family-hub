'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed'

type SupportTicket = {
  id: string
  ticketNumber: string
  householdId: string | null
  contactEmail: string
  category: string
  source: string
  message: string
  status: TicketStatus
  internalNotes: string | null
  createdAt: string
  updatedAt: string
  resolvedAt: string | null
}

type Props = {
  onSimulateHousehold?: (householdId: string, reason: string) => void
}

const statusLabels: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
}

const categoryLabels: Record<string, string> = {
  sign_in: 'Signing in',
  account: 'Account or family',
  billing: 'Payments or subscription',
  technical: 'Something is not working',
  suggestion: 'Idea or suggestion',
  other: 'Something else',
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export default function SupportTicketInbox({ onSimulateHousehold }: Props) {
  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [filter, setFilter] = useState<'all' | TicketStatus>('open')
  const [selectedId, setSelectedId] = useState('')
  const [status, setStatus] = useState<TicketStatus>('open')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  const selectedTicket = useMemo(
    () => tickets.find((ticket) => ticket.id === selectedId) || null,
    [selectedId, tickets],
  )

  async function loadTickets(nextFilter = filter) {
    setLoading(true)
    setMessage('')

    const { data, error } = await supabase.rpc('admin_list_support_tickets', {
      filter_status: nextFilter === 'all' ? null : nextFilter,
      result_limit: 100,
    })

    if (error) {
      setMessage('We could not load the support tickets.')
      setLoading(false)
      return
    }

    const nextTickets = (data as SupportTicket[]) || []
    setTickets(nextTickets)
    setSelectedId((current) =>
      nextTickets.some((ticket) => ticket.id === current)
        ? current
        : nextTickets[0]?.id || '',
    )
    setLoading(false)
  }

  useEffect(() => {
    void loadTickets(filter)
    // loadTickets is intentionally called only when the selected filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  useEffect(() => {
    if (!selectedTicket) return
    setStatus(selectedTicket.status)
    setNotes(selectedTicket.internalNotes || '')
  }, [selectedTicket])

  async function saveTicket() {
    if (!selectedTicket) return
    setSaving(true)
    setMessage('')

    const { error } = await supabase.rpc('admin_update_support_ticket', {
      target_ticket_id: selectedTicket.id,
      new_status: status,
      internal_note: notes,
    })

    if (error) {
      setMessage(error.message || 'We could not update this ticket.')
      setSaving(false)
      return
    }

    setMessage(`Ticket ${selectedTicket.ticketNumber} updated.`)
    await loadTickets(filter)
    setSaving(false)
  }

  return (
    <section>
      <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold">Support tickets</h2>
          <p className="mt-1 text-sm text-slate-600">
            Review messages, reply by email and keep each request up to date.
          </p>
        </div>
        <label className="block sm:w-52">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
            Show
          </span>
          <select
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value as 'all' | TicketStatus)
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
          >
            <option value="open">Open</option>
            <option value="in_progress">In progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
            <option value="all">All tickets</option>
          </select>
        </label>
      </div>

      {message ? (
        <p role="status" className="mb-4 rounded-2xl bg-blue-50 p-4 text-sm">
          {message}
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)]">
        <div className="space-y-3">
          {loading ? (
            <p className="rounded-3xl bg-white p-6 shadow-sm">Loading tickets…</p>
          ) : tickets.length ? (
            tickets.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                onClick={() => setSelectedId(ticket.id)}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  selectedId === ticket.id
                    ? 'border-violet-500 bg-violet-50'
                    : 'border-transparent bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="font-bold">{ticket.ticketNumber}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                    {statusLabels[ticket.status]}
                  </span>
                </div>
                <p className="mt-2 truncate text-sm text-slate-700">
                  {ticket.contactEmail}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {categoryLabels[ticket.category] || ticket.category} ·{' '}
                  {formatDate(ticket.createdAt)}
                </p>
              </button>
            ))
          ) : (
            <p className="rounded-3xl bg-white p-6 text-slate-600 shadow-sm">
              No tickets match this filter.
            </p>
          )}
        </div>

        {selectedTicket ? (
          <article className="rounded-3xl bg-white p-6 shadow-sm">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-violet-700">
                  {selectedTicket.ticketNumber}
                </p>
                <h3 className="mt-1 text-2xl font-bold">
                  {categoryLabels[selectedTicket.category] ||
                    selectedTicket.category}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Received {formatDate(selectedTicket.createdAt)}
                </p>
              </div>
              <a
                href={`mailto:${selectedTicket.contactEmail}?subject=${encodeURIComponent(`[${selectedTicket.ticketNumber}] Family Hub support`)}`}
                className="rounded-xl bg-blue-600 px-4 py-2 text-center font-semibold text-white hover:bg-blue-700"
              >
                Reply by email
              </a>
            </div>

            <dl className="mt-6 grid gap-4 rounded-2xl bg-slate-50 p-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-bold uppercase text-slate-500">Email</dt>
                <dd className="mt-1 break-all">{selectedTicket.contactEmail}</dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase text-slate-500">Source</dt>
                <dd className="mt-1">
                  {selectedTicket.source === 'parent_zone'
                    ? 'Parent Zone'
                    : 'Sign-in screen'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-bold uppercase text-slate-500">
                  Family support code
                </dt>
                <dd className="mt-1 break-all font-mono text-sm">
                  {selectedTicket.householdId || 'Not available'}
                </dd>
              </div>
            </dl>

            <div className="mt-5">
              <h4 className="font-bold">Family&apos;s message</h4>
              <p className="mt-2 whitespace-pre-wrap rounded-2xl border border-slate-200 p-4 text-slate-700">
                {selectedTicket.message}
              </p>
            </div>

            {selectedTicket.householdId && onSimulateHousehold ? (
              <button
                type="button"
                onClick={() =>
                  onSimulateHousehold(
                    selectedTicket.householdId as string,
                    `Support ticket ${selectedTicket.ticketNumber}: ${categoryLabels[selectedTicket.category] || selectedTicket.category}`,
                  )
                }
                className="mt-4 font-semibold text-violet-700 underline underline-offset-4"
              >
                Open this family in the simulator
              </button>
            ) : null}

            <div className="mt-6 grid gap-4 border-t border-slate-200 pt-5">
              <label className="block sm:max-w-xs">
                <span className="mb-2 block font-semibold">Status</span>
                <select
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as TicketStatus)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3"
                >
                  {Object.entries(statusLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-2 block font-semibold">
                  Private support notes
                </span>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={5}
                  maxLength={4000}
                  className="w-full rounded-2xl border border-slate-300 p-4"
                  placeholder="Add troubleshooting notes. Families cannot see these."
                />
              </label>

              <button
                type="button"
                onClick={() => void saveTicket()}
                disabled={saving}
                className="rounded-2xl bg-violet-700 px-5 py-3 font-semibold text-white hover:bg-violet-800 disabled:opacity-50 sm:w-fit"
              >
                {saving ? 'Saving…' : 'Save ticket'}
              </button>
            </div>
          </article>
        ) : null}
      </div>
    </section>
  )
}
