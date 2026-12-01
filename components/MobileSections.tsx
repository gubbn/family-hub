'use client'

type Option<Id extends string> = { id: Id; label: string }

export default function MobileSections<Id extends string>({ label, sections, selected, onSelect }: {
  label: string
  sections: readonly Option<Id>[]
  selected: Id
  onSelect: (id: Id) => void
}) {
  return <div role="group" aria-label={label} className="mb-3 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 md:hidden">
    {sections.map(({ id, label: text }) => <button key={id} type="button" onClick={() => onSelect(id)}
      aria-pressed={id === selected} className={`min-h-11 min-w-0 max-w-full flex-auto break-words rounded-lg px-2 py-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 ${
        id === selected ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-50'
      }`}>{text}</button>)}
  </div>
}
