'use client'

export default function MobileMemberPicker({ label, members, selected, onSelect }: {
  label: string
  members: { id: string; name: string; avatar_emoji: string | null }[]
  selected: string
  onSelect: (id: string) => void
}) {
  return <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700 md:hidden">
    {label}
    <select value={selected} onChange={(event) => onSelect(event.target.value)} disabled={!members.length}
      className="min-h-11 min-w-0 grow rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-slate-900">
      {!members.length && <option value="">No profiles available</option>}
      {members.map((member) => <option key={member.id} value={member.id}>{member.avatar_emoji || '🙂'} {member.name}</option>)}
    </select>
  </label>
}
