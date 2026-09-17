'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

type SupportFormProps = {
  defaultEmail?: string
  householdId?: string
  source: 'parent_zone' | 'sign_in'
  title?: string
  description?: string
}

const categories = [
  { value: 'sign_in', label: 'Signing in' },
  { value: 'account', label: 'My account or family' },
  { value: 'billing', label: 'Payments or subscription' },
  { value: 'technical', label: 'Something is not working' },
  { value: 'suggestion', label: 'An idea or suggestion' },
  { value: 'other', label: 'Something else' },
]

export default function SupportForm({
  defaultEmail = '',
  householdId,
  source,
  title = 'Help & Support',
  description = 'Tell us what has happened and we’ll get back to you by email.',
}: SupportFormProps) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState(defaultEmail)
  const [category, setCategory] = useState(
    source === 'sign_in' ? 'sign_in' : 'technical',
  )
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [ticketNumber, setTicketNumber] = useState('')

  useEffect(() => {
    if (!email && defaultEmail) setEmail(defaultEmail)
  }, [defaultEmail, email])

  async function submitTicket(event: React.FormEvent) {
    event.preventDefault()
    setSending(true)
    setFeedback('')
    setTicketNumber('')

    const {
      data: { session },
    } = await supabase.auth.getSession()

    try {
      const response = await fetch('/api/support', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({
          email,
          category,
          message,
          source,
          householdId,
          website,
        }),
      })

      const result = (await response.json()) as {
        error?: string
        ticketNumber?: string
      }

      if (!response.ok || !result.ticketNumber) {
        setFeedback(
          result.error || 'We could not send your message. Please try again.',
        )
        return
      }

      setTicketNumber(result.ticketNumber)
      setMessage('')
      setFeedback('Your message has been sent. We’ll reply by email.')
    } catch (error) {
      console.error('Support request error:', error)
      setFeedback('We could not send your message. Please try again.')
    } finally {
      setSending(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="font-semibold text-blue-700 underline decoration-2 underline-offset-4 hover:text-blue-900"
      >
        {source === 'sign_in' ? 'Need help signing in?' : 'Contact support'}
      </button>
    )
  }

  return (
    <section className="rounded-3xl border border-blue-100 bg-blue-50 p-5 text-left">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-500 hover:bg-white hover:text-slate-900"
          aria-label="Close support form"
        >
          Close
        </button>
      </div>

      <form onSubmit={submitTicket} className="mt-5 space-y-4">
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-800">
            Email address
          </span>
          <input
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-2xl border border-slate-300 bg-white p-3 text-slate-900"
          />
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-800">
            What do you need help with?
          </span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="w-full rounded-2xl border border-slate-300 bg-white p-3 text-slate-900"
          >
            {categories.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-800">
            What happened?
          </span>
          <textarea
            required
            minLength={10}
            maxLength={4000}
            rows={5}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="w-full resize-y rounded-2xl border border-slate-300 bg-white p-3 text-slate-900"
            placeholder="Please include enough detail for us to understand the problem."
          />
          <span className="mt-1 block text-xs text-slate-500">
            Never include your Parent PIN or a one-time login code.
          </span>
        </label>

        <label className="hidden" aria-hidden="true">
          Website
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>

        <button
          type="submit"
          disabled={sending}
          className="w-full rounded-2xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:bg-slate-400"
        >
          {sending ? 'Sending…' : 'Send support request'}
        </button>
      </form>

      {feedback ? (
        <div
          role="status"
          className="mt-4 rounded-2xl bg-white p-4 text-sm text-slate-700"
        >
          <p>{feedback}</p>
          {ticketNumber ? (
            <p className="mt-1 font-semibold text-slate-900">
              Ticket number: {ticketNumber}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
