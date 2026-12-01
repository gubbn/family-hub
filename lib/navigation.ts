export const hubLinks = [
  { href: '/', label: 'Dashboard', emoji: '🏠' },
  { href: '/routines', label: 'Routine', emoji: '🌅' },
  { href: '/chores', label: 'Chores', emoji: '🧹' },
  { href: '/bored', label: 'Bored', emoji: '🎲' },
  { href: '/schedule', label: 'Our Day', emoji: '📅' },
  { href: '/meals', label: 'Meals', emoji: '🍽️' },
  { href: '/rewards', label: 'Rewards', emoji: '🎁' },
  { href: '/parent', label: 'Parent', emoji: '🔐' },
] as const

export function isHubLinkActive(pathname: string, href: string) {
  return pathname === href || href !== '/' && pathname.startsWith(`${href}/`)
}
