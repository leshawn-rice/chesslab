import { useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Play as PlayIcon } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import type { AREAS, Course } from '@shared/content'
import { knows, readPlacement } from '@shared/placement'
import { prepare } from '../audio'
import { spokenStep } from '../lesson-voice'
import { useApp } from '../state'
import { CourseArt } from '../components/CourseArt'
import { Bar, Empty, PageHeader, Segmented } from '../components/ui'

type Area = (typeof AREAS)[number]
const AREA_NAMES: Record<Area, string> = { basics: 'Basics', tactics: 'Tactics', openings: 'Openings', middlegame: 'Middlegame', strategy: 'Strategy', endgames: 'Endgames' }
/** Courses are grouped by the rating they start from. */
const LEVELS = [
  { title: 'Beginner', about: 'Up to about 800', from: 0 },
  { title: 'Improving', about: 'About 800 to 1400', from: 800 },
  { title: 'Advanced', about: 'About 1400 to 2000', from: 1400 }
]

export function Learn({ kind }: { kind: Course['kind'] }) {
  const { courses, progress, settings } = useApp()
  const placement = readPlacement(settings.placement)
  const [area, setArea] = useState<Area | 'all'>('all')
  const mine = courses.filter((c) => c.kind === kind)
  const areas = (Object.keys(AREA_NAMES) as Area[]).filter((a) => mine.some((c) => c.area === a))
  const shown = mine.filter((c) => area === 'all' || c.area === area)
  return (
    <div className="page">
      <PageHeader title={kind === 'video' ? 'Video courses' : 'Lessons'} section={kind === 'video' ? 'videos' : 'lessons'} sub={kind === 'video' ? 'Hand-picked videos from strong teachers, with puzzles to match. They stream from YouTube, so you need to be online.' : placement?.rating ? 'Learn by moving the pieces. Courses below your level say so, and you can still open them.' : 'Learn by moving the pieces. Start at the top if you are new to chess.'} />
      {areas.length > 2 && <Segmented label="Subject" value={area} onChange={setArea} options={[['all', 'All'] as const, ...areas.map((a) => [a, AREA_NAMES[a]] as const)]} />}
      {LEVELS.map((level, i) => {
        const group = shown.filter((c) => c.rating[0] >= level.from && c.rating[0] < (LEVELS[i + 1]?.from ?? Infinity))
        return group.length > 0 && (
          <section key={level.title} className="section">
            <div className="section-head"><h2>{level.title}</h2><span className="small faint">{level.about}</span></div>
            <div className="courses">
              {group.map((c) => {
                const done = c.lessons.filter((l) => progress.lessons[l.id]?.done).length
                const skippable = done < c.lessons.length && c.lessons.every((l) => progress.lessons[l.id]?.done || knows(placement, c, l))
                return (
                  <Link key={c.id} to={`/course/${c.id}`} className="card course">
                    <CourseArt course={c} />
                    <div>
                      <h3>{c.title}</h3>
                      {skippable && <span className="tag start">You can skip this</span>}
                      <p className="small muted">{c.summary}</p>
                      <div className="row push">
                        <div className="grow"><Bar value={done} max={c.lessons.length} label={`${c.title} progress`} /></div>
                        <span className="small faint num">{done === c.lessons.length ? 'Finished' : `${done} of ${c.lessons.length}`}</span>
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function CoursePage() {
  const { id } = useParams()
  const { courses, progress, settings } = useApp()
  const placement = readPlacement(settings.placement)
  const course = courses.find((c) => c.id === id)
  useEffect(() => {
    const left = course?.lessons.filter((l) => !progress.lessons[l.id]?.done)
    const first = course && (left!.find((l) => !knows(placement, course, l)) ?? left![0])
    if (first) prepare([], [spokenStep(first.steps[progress.lessons[first.id]?.step ?? 0] ?? first.steps[0])])
  }, [course])
  if (!course) return <div className="page"><Empty title="That course does not exist"><Link className="btn" to="/learn">All lessons</Link></Empty></div>
  const video = course.kind === 'video'
  const undone = course.lessons.filter((l) => !progress.lessons[l.id]?.done)
  const next = undone.find((l) => !knows(placement, course, l)) ?? undone[0]
  const done = course.lessons.filter((l) => progress.lessons[l.id]?.done).length
  const minutes = course.lessons.reduce((n, l) => n + l.minutes, 0)
  return (
    <div className="page" style={{ maxWidth: 940 }}>
      <PageHeader title={course.title} sub={course.summary} back={video ? { to: '/videos', label: 'Video courses' } : { to: '/learn', label: 'Lessons' }} />
      <div className="card row" style={{ gap: 24 }}>
        <CourseArt course={course} width={132} />
        <div className="grow stack">
          <div className="row wrap"><span className="tag">{AREA_NAMES[course.area]}</span><span className="tag">{course.level}</span>{!video && <span className="tag">About {minutes} min</span>}</div>
          <div className="row"><div className="grow"><Bar value={done} max={course.lessons.length} label={`${course.title} progress`} /></div><span className="small faint num">{done} of {course.lessons.length} done</span></div>
          {next ? <Link className="btn primary start" to={`/lesson/${next.id}`}>{done || progress.lessons[next.id]?.step ? 'Continue' : 'Start course'} <ArrowRight size={17} /></Link> : <p className="muted">You have finished this course. Open any lesson to repeat it.</p>}
        </div>
      </div>
      <div className="card flush">
        {course.lessons.map((l, i) => {
          const p = progress.lessons[l.id]
          return (
            <Link key={l.id} to={`/lesson/${l.id}`} className="lesson-row">
              <span className={`mark num ${p?.done ? 'done' : l === next ? 'now' : ''}`}>{p?.done ? <Check size={16} aria-label="Done" /> : video ? <PlayIcon size={13} aria-hidden /> : <span aria-hidden>{i + 1}</span>}</span>
              <span className="grow"><b>{l.title}</b><br /><span className="muted small">{l.summary}</span></span>
              {p && !p.done && p.step > 0 ? <span className="tag gold">In progress</span> : !p?.done && knows(placement, course, l) ? <span className="tag">You know this</span> : !video && <span className="small faint num">{l.minutes} min</span>}
              <ChevronRight size={18} className="faint" aria-hidden />
            </Link>
          )
        })}
      </div>
    </div>
  )
}
