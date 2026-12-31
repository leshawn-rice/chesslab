// Ready-made playbooks, which come with ChessLab in content/playbooks. They are read from there each time and never saved with the person's own.
import { z } from 'zod'
import type { Chapter, Notebook } from './notebook'
import { readTree, treeToPgn } from './tree'

const id = z.string().regex(/^[a-z0-9-]+$/)
export const PlaybookSchema = z.strictObject({
  id, name: z.string(), group: z.enum(['white', 'black', 'more']), order: z.number().int(),
  /** Who it suits, as a rating. */
  level: z.string(), about: z.string(),
  /** Lessons, openings of the trainer and positions to play out that go with it. */
  lessons: z.array(id).default([]), openings: z.array(id).default([]), positions: z.array(id).default([]),
  lines: z.array(z.strictObject({ id, title: z.string(), /** The side to practice, when it is not the playbook's. */ side: z.enum(['white', 'black']).optional(), fen: z.string().optional(), pgn: z.string() })).min(1)
})
export type Playbook = z.infer<typeof PlaybookSchema>
export const GROUPS = { white: 'For White', black: 'For Black', more: 'Traps and endgames' } as const

/** What a ready-made playbook has besides its lines. */
export type Ready = Pick<Playbook, 'about' | 'level' | 'lessons' | 'openings' | 'positions'>
export type ReadyHead = Pick<Playbook, 'name' | 'group' | 'level' | 'about'> & { id: string; chapters: number }

/** Ids of the person's own notebooks are random and have no letter after f. */
const READY = 'ready-'
export const isReady = (id: string) => id.startsWith(READY)
/** The example that 0.13.0 could add. Whoever has it keeps it. */
export const EXAMPLE_NAME = 'Example: Italian Game'

export const readyHead = (b: Playbook): ReadyHead => ({ id: READY + b.id, name: b.name, group: b.group, level: b.level, about: b.about, chapters: b.lines.length })
export const readyChapters = (b: Playbook): Chapter[] => b.lines.map((l) => ({
  id: `${READY}${b.id}.${l.id}`, notebook: READY + b.id, title: l.title, flipped: (l.side ?? b.group) === 'black', link: '',
  pgn: treeToPgn(readTree(`${l.fen ? `[FEN "${l.fen}"]\n\n` : ''}${l.pgn}`), { Event: '?' })
}))
export const readyNotebook = (b: Playbook): Notebook => ({
  id: READY + b.id, name: b.name, chapters: readyChapters(b).map(({ id, title }) => ({ id, title })),
  ready: { about: b.about, level: b.level, lessons: b.lessons, openings: b.openings, positions: b.positions }
})
