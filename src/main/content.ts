import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { checkCourse, CourseSchema, type Course } from '@shared/content'
import { checkKnowledge, KnowledgeSchema, type Knowledge } from '@shared/knowledge'
import type { Puzzle } from '@shared/api'
import { readPuzzles } from '@shared/puzzles'
import { OpeningSchema, PositionSchema, type PracticeContent } from '@shared/practice'

/** Loads every course. A broken file is reported and skipped, never fatal. */
export function loadCourses(dir: string): { courses: Course[]; errors: string[] } {
  const courses: Course[] = []
  const errors: string[] = []
  for (const f of readdirSync(join(dir, 'courses')).filter((n) => n.endsWith('.yaml'))) {
    try {
      const course = CourseSchema.parse(parse(readFileSync(join(dir, 'courses', f), 'utf8')))
      if (course.id !== f.replace('.yaml', '')) errors.push(`${f}: the id must match the file name`)
      errors.push(...checkCourse(course))
      courses.push(course)
    } catch (e) {
      errors.push(`${f}: ${(e as Error).message}`)
    }
  }
  const ids = courses.flatMap((c) => c.lessons.map((l) => l.id))
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) errors.push(`lesson id used twice: ${id}`)
  return { courses: courses.sort((a, b) => a.order - b.order), errors }
}

export function loadPractice(dir: string): PracticeContent {
  const read = (f: string) => parse(readFileSync(join(dir, 'practice', f), 'utf8'))
  const ideas = read('opening-ideas.yaml') as { id: string }[]
  return { openings: OpeningSchema.array().parse((read('openings.yaml') as { id: string }[]).map((o) => ({ ...o, ideas: ideas.find((i) => i.id === o.id) }))), positions: PositionSchema.array().parse(read('positions.yaml')) }
}

export const loadPuzzles = (dir: string): Puzzle[] => readPuzzles(readFileSync(join(dir, 'puzzles.csv'), 'utf8'))

/** What the coach may say about chess in general. Entries that do not match their lesson are reported. */
export function loadKnowledge(dir: string, courses: Course[]): { entries: Knowledge[]; errors: string[] } {
  try {
    const entries = KnowledgeSchema.array().parse(parse(readFileSync(join(dir, 'knowledge.yaml'), 'utf8')))
    return { entries, errors: checkKnowledge(entries, courses) }
  } catch (e) {
    return { entries: [], errors: [`knowledge.yaml: ${(e as Error).message}`] }
  }
}
