import { Chess } from 'chess.js'
import { LEGALITY_TRIES, LLAMA_CPP, movePrompt, parseMove } from '@shared/bots'

type Message = { role: 'system' | 'user'; content: string }

/** Where keys and the built-in llama.cpp come from. The main process fills this in. */
export const llmAccess: { key: (origin: string) => string | undefined; llama: (model: string) => Promise<{ url: string; key: string }> } = {
  key: () => undefined,
  llama: () => Promise.reject(new Error('llama.cpp is not set up.'))
}

async function endpoint(baseUrl: string, path: string, model = ''): Promise<{ url: string; headers: Record<string, string> }> {
  const local = baseUrl === LLAMA_CPP ? await llmAccess.llama(model) : null
  const base = local?.url ?? baseUrl
  let u: URL
  try { u = new URL(base) } catch { throw new Error('That server address is not valid.') }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('The server address must start with http:// or https://.')
  const key = local?.key ?? llmAccess.key(u.origin)
  const headers: Record<string, string> = {}
  if (key) {
    if (u.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error('ChessLab only sends an API key over https://.')
    if (u.hostname === 'api.anthropic.com' && path === 'models') Object.assign(headers, { 'x-api-key': key, 'anthropic-version': '2023-06-01' })
    else headers.Authorization = `Bearer ${key}`
  }
  return { url: `${base.replace(/\/+$/, '')}/${path}`, headers }
}

class ServerError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(status === 401 ? 'The service did not accept the API key.' : `The model server answered with an error (${status}): ${body.slice(0, 200)}`)
  }
}

async function request(url: string, init: RequestInit, timeoutMs: number, stop?: AbortSignal): Promise<any> {
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(stop ? [stop] : [])]) })
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? 'The model took too long to answer.' : `Nothing answered at ${new URL(url).origin}. Is the model server running?`)
  }
  if (!res.ok) throw new ServerError(res.status, await res.text())
  return res.json()
}

/** Any server or service that speaks the OpenAI chat format. */
export async function chat(baseUrl: string, model: string, messages: Message[], temperature: number, timeoutMs = 180000, stop?: AbortSignal): Promise<string> {
  const { url, headers } = await endpoint(baseUrl, 'chat/completions', model)
  const send = (extra: object) => request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ model, messages, stream: false, ...extra }) }, timeoutMs, stop)
  const r = await send({ temperature }).catch((e) => {
    // Some online models refuse this setting.
    if (e instanceof ServerError && e.status === 400 && /temperature/i.test(e.body)) return send({})
    throw e
  })
  return String(r?.choices?.[0]?.message?.content ?? '')
}

export async function listModels(baseUrl: string): Promise<string[]> {
  const { url, headers } = await endpoint(baseUrl, 'models')
  const r = await request(url, { headers }, 15000)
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
