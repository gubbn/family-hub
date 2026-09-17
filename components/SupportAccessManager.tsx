'use client'

import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

type ApprovedUser = {
  userId: string
  email: string
  tickets: boolean
  simulator: boolean
  admins: boolean
  createdAt: string
}

export default function SupportAccessManager() {
  const [users, setUsers] = useState<ApprovedUser[]>([])
  const [email, setEmail] = useState('')
  const [tickets, setTickets] = useState(true)
  const [simulator, setSimulator] = useState(false)
  const [admins, setAdmins] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  async function loadUsers() {
    setLoading(true)
    const { data, error } = await supabase.rpc('admin_list_support_users')

    if (error) {
      setMessage('We could not load approved support users.')
    } else {
      setUsers((data as ApprovedUser[]) || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    void loadUsers()
  }, [])

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage('')

    const { error } = await supabase.rpc('admin_set_support_user', {
      target_email: email.trim().toLowerCase(),
      allow_tickets: tickets,
      allow_simulator: simulator,
      allow_admin_management: admins,
    })

    if (error) {
      setMessage(error.message)
      setSaving(false)
      return
    }

    setMessage(`Support permissions saved for ${email.trim().toLowerCase()}.`)
    setEmail('')
    setTickets(true)
    setSimulator(false)
    setAdmins(false)
    await loadUsers()
    setSaving(false)
  }

  function editUser(user: ApprovedUser) {
    setEmail(user.email)
    setTickets(user.tickets)
    setSimulator(user.simulator)
    setAdmins(user.admins)
    setMessage('')
  }

  async function removeUser(user: ApprovedUser) {
    if (!window.confirm(`Remove all support access for ${user.email}?`)) return

    setSaving(true)
    setMessage('')
    const { error } = await supabase.rpc('admin_set_support_user', {
      target_email: user.email,
      allow_tickets: false,
      allow_simulator: false,
      allow_admin_management: false,
    })

    if (error) {
      setMessage(error.message)
    } else {
      setMessage(`Support access removed for ${user.email}.`)
      await loadUsers()
    }
    setSaving(false)
  }

  return (
    <section>
      <div className="mb-5">
        <h2 className="text-2xl font-bold">Support access</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Only existing Supabase users can be approved. Enter the email address
          they use to sign in to Family Hub, then choose exactly what they can
          access.
        </p>
      </div>

      {message ? (
        <p role="status" className="mb-4 rounded-2xl bg-blue-50 p-4 text-sm">
          {message}
        </p>
      ) : null}

      <form
        onSubmit={saveUser}
        className="grid gap-4 rounded-3xl bg-white p-6 shadow-sm"
      >
        <label className="block">
          <span className="mb-2 block font-semibold">Supabase login email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-2xl border border-slate-300 px-4 py-3"
            placeholder="support@example.com"
          />
        </label>

        <fieldset>
          <legend className="mb-2 font-semibold">Allowed tools</legend>
          <div className="grid gap-3 md:grid-cols-3">
            {[
              ['Support tickets', tickets, setTickets],
              ['Household simulator', simulator, setSimulator],
              ['Manage support access', admins, setAdmins],
            ].map(([label, checked, setter]) => (
              <label
                key={label as string}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4"
              >
                <input
                  type="checkbox"
                  checked={checked as boolean}
                  onChange={(event) =>
                    (setter as (value: boolean) => void)(event.target.checked)
                  }
                  className="h-5 w-5"
                />
                <span className="font-medium">{label as string}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <button
          type="submit"
          disabled={saving || (!tickets && !simulator && !admins)}
          className="rounded-2xl bg-violet-700 px-5 py-3 font-semibold text-white hover:bg-violet-800 disabled:opacity-50 sm:w-fit"
        >
          {saving ? 'Saving…' : 'Approve or update user'}
        </button>
      </form>

      <div className="mt-6 overflow-hidden rounded-3xl bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="font-bold">Approved users</h3>
        </div>
        {loading ? (
          <p className="p-6 text-slate-600">Loading approved users…</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {users.map((user) => (
              <div
                key={user.userId}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-semibold">{user.email}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {[
                      user.tickets ? 'Tickets' : null,
                      user.simulator ? 'Simulator' : null,
                      user.admins ? 'Access management' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => editUser(user)}
                    className="rounded-xl bg-slate-100 px-4 py-2 font-semibold text-slate-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void removeUser(user)}
                    className="rounded-xl bg-red-50 px-4 py-2 font-semibold text-red-700 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
