// What the narrator says in a lesson, so that it can be made ready before it is needed.
import type { Step } from '@shared/content'

/** What is read when a step opens. Videos speak for themselves. */
export function spokenStep(s: Step): string {
  if (s.type === 'video') return ''
  if (s.type === 'game') return s.intro
  if (s.type === 'choice') return [s.prompt, ...s.options].join('\n')
  if (s.type !== 'text') return s.prompt
  return s.title ? `${s.title.replace(/[.:]$/, '')}${/[?!]$/.test(s.title) ? '' : '.'}\n\n${s.md}` : s.md
}

/** What may be read during a step, most likely first. */
export function spokenReplies(s: Step): string[] {
  if (s.type === 'choice') return [`Correct. ${s.explain}`, 'Not quite. Try another answer.']
  if (s.type === 'move') return [...(s.line.length > 1 ? s.notes.slice(0, 1) : []), `Correct. ${s.explain}`, s.hint, ...Object.values(s.wrong).slice(0, 3)]
  if (s.type === 'play') return [s.hint]
  return []
}
