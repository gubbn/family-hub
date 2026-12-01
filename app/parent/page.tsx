import Link from 'next/link'
import NavBar from '../../components/NavBar'
import ParentGate from '../../components/ParentGate'
import HouseholdSupportCode from '../../components/HouseholdSupportCode'
import ParentSupport from '../../components/ParentSupport'
import AdminSupportLink from '../../components/AdminSupportLink'

const parentCards = [
  {
    title: 'Meals',
    description: 'Add meals and plan dinners for the week.',
    href: '/parent/meals',
    emoji: '🍽️',
  },
  {
  title: 'Shopping List',
  description: 'Build a shopping list from this week’s meal plan.',
  href: '/parent/shopping',
  emoji: '🛒',
  },
  {
    title: 'Our Week',
    description: 'Add and manage each day of the family week.',
    href: '/parent/schedule',
    emoji: '📅',
  },
  {
    title: 'Activities',
    description: 'Manage boredom buster ideas.',
    href: '/parent/activities',
    emoji: '🎲',
  },
  {
    title: 'Family',
    description: 'Manage family members and emojis.',
    href: '/parent/family',
    emoji: '👨‍👩‍👧',
  },
  {
  title: 'Chores',
  description: 'Add chores and assign them to family members.',
  href: '/parent/chores',
  emoji: '🧹',
},
{
  title: 'Routines',
  description: 'Add and manage routine steps.',
  href: '/parent/routines',
  emoji: '🌅',
},
  {
    title: 'Rewards',
    description: 'Set rewards, choose point values and approve spending.',
    href: '/parent/rewards',
    emoji: '🎁',
  },
  {
    title: 'Parent Access',
    description: 'Invite another parent or manage existing access.',
    href: '/parent/access',
    emoji: '🔑',
  },
  {
  title: 'Settings',
  description: 'Manage home postcode and family app settings.',
  href: '/parent/settings',
  emoji: '⚙️',
},
]

export default function ParentPage() {
  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-6xl">
        <NavBar />

        <h1 className="mb-3 text-4xl font-bold tracking-tight md:mb-6">
          Parent Zone
        </h1>

        <ParentGate>
          <>
            <section aria-label="Parent tools" className="grid grid-cols-2 gap-2 md:gap-4">
              {parentCards.map((card) => (
                <Link
                  key={card.href}
                  href={card.href}
                  className="flex min-h-14 min-w-0 items-center gap-2 rounded-xl bg-white px-3 py-2 shadow-sm transition hover:bg-blue-50 md:block md:rounded-3xl md:p-6 md:hover:-translate-y-0.5 md:hover:shadow-md"
                >
                  <div aria-hidden="true" className="shrink-0 text-xl md:mb-3 md:text-5xl">
                    {card.emoji}
                  </div>

                  <h2 className="min-w-0 text-sm font-semibold leading-tight md:mb-2 md:text-2xl">
                    {card.title}
                  </h2>

                  <p className="hidden text-sm text-slate-600 md:block">
                    {card.description}
                  </p>
                </Link>
              ))}
            </section>
            <ParentSupport />
            <AdminSupportLink />
            <HouseholdSupportCode />
          </>
        </ParentGate>
      </div>
    </main>
  )
}
