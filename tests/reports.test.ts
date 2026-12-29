import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { cleared, readBackup, writeBackup } from '../src/main/backup'
import { Store } from '../src/main/store'
import { MOST_REPORTS, NewReportSchema, reportText, type CoachReport } from '@shared/reports'

const report = (n: number): CoachReport => ({ id: `r${n}`, at: new Date(Date.UTC(2026, 11, 29, 0, n % 60)).toISOString(), said: `Said ${n}.`, by: 'worded', facts: ['You played e4.'], startFen: new Chess().fen(), moves: ['e2e4'], note: 'Not true.', model: 'some-model' })

it('keeps reports, the newest first, and through a backup', () => {
  const s = new Store(':memory:'), to = new Store(':memory:'), now = new Date()
  for (const n of [1, 2, 3]) s.addReport(report(n))
  s.deleteReport('r2')
  expect(s.reports().map((r) => r.id)).toEqual(['r3', 'r1'])
  const { data } = readBackup(writeBackup(s.dump(), now), () => true)
  to.load(data)
  expect(to.reports()).toEqual(s.reports())
  expect(cleared(data, 'progress', now).reports).toEqual([])
  const { reports: _r, ...older } = s.dump()
  expect(readBackup(writeBackup(older as never, now), () => true).data.reports).toEqual([])
})
it('makes room for new reports', () => {
  const s = new Store(':memory:')
  for (let n = 0; n < MOST_REPORTS + 3; n++) s.addReport(report(n))
  expect(s.reports()).toHaveLength(MOST_REPORTS)
  expect(s.reports()[0].id).toBe(`r${MOST_REPORTS + 2}`)
})
it('takes only well-formed reports, and writes out all that is needed to look into one', () => {
  const { id: _i, at: _a, model: _m, ...fresh } = report(1)
  expect(NewReportSchema.safeParse(fresh).success).toBe(true)
  for (const bad of [{ said: '' }, { by: 'me' }, { moves: ['e4'] }, { note: 'x'.repeat(1001) }]) expect(NewReportSchema.safeParse({ ...fresh, ...bad }).success).toBe(false)
  expect(reportText(report(1))).toBe(`Reported: 2026-12-29\nThe coach said: Said 1.\nSource: model, checked against the facts (some-model)\nWhat is wrong: Not true.\nFacts: You played e4.\nStart: ${new Chess().fen()}\nMoves: e2e4`)
})
