import { Chess } from 'chess.js'
import { LEGALITY_TRIES, movePrompt, parseMove } from '@shared/bots'

type Message = { role: 'system' | 'user'; content: string }

const endpoint = (baseUrl: string, path: string) => {
  const u = new URL(baseUrl)
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('The server address must start with http:// or https://.')
  return `${baseUrl.replace(/\/+$/, '')}/${path}`
}

async function request(url: string, init: RequestInit, timeoutMs: number): Promise<any> {
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? 'The model took too long to answer.' : `Nothing answered at ${new URL(url).origin}. Is the model server running?`)
  }
  if (!res.ok) throw new Error(`The model server answered with an error (${res.status}): ${(await res.text()).slice(0, 200)}`)
  return res.json()
}

/** Any server that speaks the OpenAI chat format: Ollama, LM Studio, llama.cpp, vLLM and others. */
export async function chat(baseUrl: string, model: string, messages: Message[], temperature: number, timeoutMs = 180000): Promise<string> {
  const body = JSON.stringify({ model, messages, temperature, stream: false })
  const r = await request(endpoint(baseUrl, 'chat/completions'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, timeoutMs)
  return String(r?.choices?.[0]?.message?.content ?? '')
}

export async function listModels(baseUrl: string): Promise<string[]> {
  const r = await request(endpoint(baseUrl, 'models'), {}, 4000)
  return (r?.data ?? []).map((m: { id: string }) => String(m.id)).sort()
}

/** Asks for a move, retrying when the answer is not legal. Null after the last try. */
export async function llmMove(cfg: { baseUrl: string; model: string; temperature: number }, game: Chess): Promise<string | null> {
  const legal = game.moves({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan }))
  let rejected: string | undefined
  for (let i = 0; i < LEGALITY_TRIES; i++) {
    const reply = await chat(cfg.baseUrl, cfg.model, movePrompt(game.fen(), game.history(), legal, rejected), cfg.temperature)
    const move = parseMove(reply, legal)
    if (move) return move
    rejected = reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() || '(nothing)'
  }
  return null
}
