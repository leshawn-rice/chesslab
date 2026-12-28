import { useRef } from 'react'

/** When something practiced will be asked again, in words. */
export function comesBack(due: string | null): string {
  if (!due) return 'You have learned it, so it will not come back.'
  const days = Math.max(1, Math.round((Date.parse(due) - Date.now()) / 86400000))
  return days === 1 ? 'It will come back tomorrow.' : `It will come back in ${days} days.`
}

/** Counts the time and the wrong tries for one puzzle or mistake. */
export function useEffort() {
  const at = useRef({ began: 0, tries: 0 })
  return {
    begin: () => { at.current = { began: Date.now(), tries: 0 } },
    miss: () => { at.current.tries++ },
    ms: () => Date.now() - at.current.began,
    tries: () => at.current.tries
  }
}
