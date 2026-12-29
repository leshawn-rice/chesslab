import { useEffect, type KeyboardEvent, type RefObject } from 'react'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
const chosen = '[aria-pressed="true"], [aria-current="true"]'

/**
 * Makes a group of buttons one stop for the Tab key. The arrow keys, Home and End go between its buttons, and Enter picks one.
 * A list of moves is `upDown`: there the left and right arrows still step through the game, and the focus follows.
 */
export function useArrows(box: RefObject<HTMLElement | null>, { buttons = 'button', upDown = false } = {}) {
  const all = () => [...(box.current?.querySelectorAll<HTMLButtonElement>(buttons) ?? [])].filter((b) => !b.disabled)
  const stopAt = (stop: Element | null | undefined) => all().forEach((b) => { b.tabIndex = b === stop ? 0 : -1 })
  // Buttons come and go, so this looks again after every change.
  useEffect(() => {
    const now = all()
    const picked = now.find((b) => b.matches(chosen))
    const focused = now.find((b) => b === document.activeElement)
    if (upDown && focused && picked && focused !== picked && picked !== last.get(box)) picked.focus({ preventScroll: true })
    last.set(box, picked)
    stopAt(now.find((b) => b === document.activeElement) ?? picked ?? now[0])
  })
  return {
    // A link inside the group can have the focus too. Then the stop stays where it was, or Tab would skip the whole group.
    onFocus: () => { const at = all().find((b) => b === document.activeElement); if (at) stopAt(at) },
    onKeyDown: (e: KeyboardEvent) => {
      const at = all().indexOf(e.target as HTMLButtonElement)
      // After a click, the arrow keys belong to the board again.
      if (at < 0 || e.ctrlKey || e.metaKey || e.altKey || !(e.target as HTMLElement).matches(':focus-visible')) return
      if (upDown && !/Up|Down/.test(e.key)) return
      const n = all().length
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key in STEP ? (at + STEP[e.key] + n) % n : -1
      if (to < 0) return
      e.preventDefault(); e.stopPropagation()
      all()[to].focus()
    }
  }
}
/** The button that was picked before the last change, for each group. */
const last = new WeakMap<object, Element | undefined>()
