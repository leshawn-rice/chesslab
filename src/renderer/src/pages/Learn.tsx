import { Check } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import type { Course } from '@shared/content'
import { useApp } from '../state'
import { Bar } from '../components/ui'

export function Learn({ kind }: { kind: Course['kind'] }) {
  const { courses, progress } = useApp()
  return (
    <div className="page">
      <div className="stack">
        <h1>{kind === 'video' ? 'Video courses' : 'Lessons'}</h1>
        <p className="muted">{kind === 'video' ? 'Hand-picked videos from strong teachers, with puzzles to match. They stream from YouTube, so you need to be online.' : 'Learn by moving the pieces. Start at the top if you are new to chess.'}</p>
      </div>
      <div className="grid">
        {courses.filter((c) => c.kind === kind).map((c) => {
          const done = c.lessons.filter((l) => progress.lessons[l.id]?.done).length
          return (
            <Link key={c.id} to={`/course/${c.id}`} className="card stack">
              <h3>{c.title}</h3>
              <p className="muted">{c.summary}</p>
              <p className="small faint" style={{ marginTop: 'auto' }}>{c.level} · {done} of {c.lessons.length} done</p>
              <Bar value={done} max={c.lessons.length} label={`${c.title} progress`} />
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export function CoursePage() {
  const { id } = useParams()
  const { courses, progress } = useApp()
  const course = courses.find((c) => c.id === id)
  if (!course) return <div className="page">That course does not exist.</div>
  return (
    <div className="page">
      <div className="stack">
        <Link to={course.kind === 'video' ? '/videos' : '/learn'} className="small">{course.kind === 'video' ? 'Video courses' : 'Lessons'}</Link>
        <h1>{course.title}</h1>
        <p className="muted">{course.summary}</p>
        <p className="small faint">{course.level}</p>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {course.lessons.map((l) => {
          const p = progress.lessons[l.id]
          return (
            <Link key={l.id} to={`/lesson/${l.id}`} className="lesson-row">
              <span className={`mark ${p?.done ? 'done' : ''}`}>{p?.done && <Check size={14} aria-label="Done" />}</span>
              <span className="grow"><b>{l.title}</b><br /><span className="muted small">{l.summary}</span></span>
              <span className="small faint">{p && !p.done && p.step > 0 ? 'In progress' : course.kind === 'video' ? '' : `${l.minutes} min`}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
