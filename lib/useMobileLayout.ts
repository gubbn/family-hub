import { useSyncExternalStore } from 'react'

const query = '(width < 48rem)'

function subscribe(onChange: () => void) {
  const viewport = window.matchMedia(query)
  viewport.addEventListener('change', onChange)
  return () => viewport.removeEventListener('change', onChange)
}

function getSnapshot() {
  return window.matchMedia(query).matches
}

export function useMobileLayout() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
