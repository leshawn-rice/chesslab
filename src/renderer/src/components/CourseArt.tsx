import type { Course, Lesson } from '@shared/content'
import { MiniBoard } from './MiniBoard'

/** Positions that stand for a subject when a course has none of its own, as video courses do. */
const AREA_ART: Record<Course['area'], string> = {
  basics: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  tactics: 'r3k2r/ppN2ppp/2n5/3q4/8/5N2/PPP2PPP/R2QR1K1 b kq - 0 1',
  openings: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1',
  middlegame: 'r2q1rk1/pb1nbppp/1p2pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2Q1RK1 w - - 0 1',
  strategy: 'r2q1rk1/pp2bppp/2n1b3/3pN3/3P4/2N1B3/PP3PPP/R2Q1RK1 w - - 0 1',
  endgames: '8/5pk1/6p1/1R5p/1P5P/1r4P1/5PK1/8 w - - 0 1'
}
const lessonFen = (l: Lesson) => l.steps.map((s) => (s.type === 'video' || s.type === 'game' ? undefined : s.fen)).find((f) => f)

export function CourseArt({ course, lesson, width }: { course: Course; lesson?: Lesson; width?: number }) {
  const own = lesson ? lessonFen(lesson) : course.lessons.map(lessonFen).filter((f) => f)[Math.min(2, course.lessons.length - 1)]
  return <MiniBoard fen={own ?? AREA_ART[course.area]} width={width} />
}
