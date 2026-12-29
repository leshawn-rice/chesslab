import { useEffect, type RefObject } from 'react'

const heading = (main: HTMLElement | null) => main?.querySelector<HTMLElement>('h1') ?? null
/** Moves the focus to the heading of the screen, which screen readers then read. Tab goes on from there. */
export function focusScreen(main: HTMLElement | null): void {
  const to = heading(main) ?? main
  if (to !== main) to?.setAttribute('tabindex', '-1')
  to?.focus({ preventScroll: true })
}

/** Starts each new screen at its heading, and names the window after it. F6 goes between the menu and the screen. */
export function useScreenFocus(main: RefObject<HTMLElement | null>, path: string): void {
  useEffect(() => {
    const box = main.current!
    const name = () => {
      const h = heading(box)?.textContent?.trim()
      const title = h ? `${h} - ChessLab` : 'ChessLab'
      if (document.title !== title) document.title = title
      // Some screens load first, and their heading comes later.
      if (h && document.activeElement === box) focusScreen(box)
    }
    name()
    const watch = new MutationObserver(name)
    watch.observe(box, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [main])
  // A button that is pressed and then goes away, such as Check or Start, hands the focus to what takes its place.
  useEffect(() => {
    const box = main.current!
    let at: HTMLElement | null = null
    let around: HTMLElement[] = []
    const focused = (e: FocusEvent) => {
      const el = e.target as HTMLElement
      at = el.matches('button:focus-visible') ? el : null
      around = []
      for (let up = at?.parentElement; up && up !== box && !up.matches('.page, .table'); up = up.parentElement) around.push(up)
    }
    const first = (all: (Element | undefined)[], what: string) => all.map((x) => (x?.matches(what) ? x : x?.querySelector(what))).find(Boolean) as HTMLElement | undefined
    const watch = new MutationObserver((changes) => {
      if (!at || at.isConnected || document.activeElement !== document.body) return
      const near = around.find((x) => x.isConnected)
      at = null
      const fresh = changes.flatMap((c) => [...c.addedNodes]).filter((n): n is Element => n instanceof Element && n.isConnected && !!near?.contains(n))
      const next = first([...fresh, near], '.btn.primary:not(:disabled)') ?? first(fresh, '.btn:not(:disabled, .danger)')
        ?? (near?.matches('.side, .panel-foot') ? near.closest('.table')?.querySelector<HTMLElement>('.board-wrap') : near?.querySelector<HTMLElement>('.btn:enabled:not(.danger)'))
      next?.focus({ preventScroll: true })
    })
    box.addEventListener('focusin', focused)
    watch.observe(box, { childList: true, subtree: true })
    return () => { box.removeEventListener('focusin', focused); watch.disconnect() }
  }, [main])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'F6') return
      e.preventDefault()
      const menu = document.querySelector('.sidebar')
      if (menu?.contains(document.activeElement)) focusScreen(main.current)
      else (menu?.querySelector<HTMLElement>('.active') ?? menu?.querySelector<HTMLElement>('a'))?.focus()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [main])
  useEffect(() => {
    main.current?.scrollTo(0, 0)
    if (path !== before && before !== null && !main.current?.contains(document.activeElement)) focusScreen(main.current)
    before = path
  }, [main, path])
}
let before: string | null = null
