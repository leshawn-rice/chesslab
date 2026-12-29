// Explanations the person reported as wrong. They stay on this computer.
import { z } from 'zod'

/** Who wrote what the coach said: ChessLab itself, a model whose words were checked against the facts, or a model alone. */
export type SaidBy = 'checked' | 'worded' | 'unchecked'

/** Something the coach said, and the model that wrote it, if one did. */
export interface Said { text: string; by: SaidBy; model?: string }

export const NewReportSchema = z.object({
  said: z.string().min(1).max(5000), by: z.enum(['checked', 'worded', 'unchecked']), question: z.string().max(500).optional(),
  facts: z.array(z.string().max(1000)).max(40), startFen: z.string().max(120), moves: z.array(z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)).max(2000), note: z.string().max(1000),
  /** The model that wrote it, if one did. */
  model: z.string().max(300).optional()
})
export const ReportSchema = NewReportSchema.extend({ id: z.string().min(1).max(60), at: z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s))) })
export type NewReport = z.infer<typeof NewReportSchema>
export type CoachReport = z.infer<typeof ReportSchema>
/** Older ones make room. */
export const MOST_REPORTS = 500

/** A report as text, with all it takes to look into it. */
export const reportText = (r: CoachReport): string => [
  `Reported: ${r.at.slice(0, 10)}`, ...(r.question ? [`Question: ${r.question}`] : []), `The coach said: ${r.said}`,
  `Source: ${{ checked: 'ChessLab', worded: 'model, checked against the facts', unchecked: 'model, not checked' }[r.by]}${r.model ? ` (${r.model})` : ''}`,
  ...(r.note ? [`What is wrong: ${r.note}`] : []), ...(r.facts.length ? [`Facts: ${r.facts.join(' ')}`] : []), `Start: ${r.startFen}`, `Moves: ${r.moves.join(' ')}`
].join('\n')
