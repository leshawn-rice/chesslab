import { Chess } from 'chess.js'
import { isLocal, LEGALITY_TRIES, LLAMA_CPP, movePrompt, parseMove } from '@shared/bots'

type Message = { role: 'system' | 'user'; content: string }

/** Where keys and the built-in llama.cpp come from. The main process fills this in. */
export const llmAccess: { /** The person wants nothing sent to other computers. */ offline: () => boolean; key: (origin: string) => string | undefined | Promise<string | undefined>; llama: (model: string) => Promise<{ url: string; key: string }> } = {
  offline: () => false,
  key: () => undefined,
  llama: () => Promise.reject(new Error('llama.cpp is not set up.'))
}

async function endpoint(baseUrl: string, path: string, model = ''): Promise<{ url: string; headers: Record<string, string> }> {
  const local = baseUrl === LLAMA_CPP ? await llmAccess.llama(model) : null
  const base = local?.url ?? baseUrl
  let u: URL
  try { u = new URL(base) } catch { throw new Error('That server address is not valid.') }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('The server address must start with http:// or https://.')
  if (llmAccess.offline() && !isLocal(base)) throw new Error('Internet is off under Privacy in Settings, so ChessLab does not use this model.')
  const key = local?.key ?? await llmAccess.key(u.origin)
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

/** Bytes. Even long lists of models stay far below this. */
const MOST = 5_000_000
/** A streamed answer wraps every word in a line of its own, so it gets more room. */
const MOST_STREAMED = 20_000_000

/** An answer piece by piece, given up when it gets too long. */
async function* pieces(res: Response, most: number): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let read = 0
  for await (const chunk of (res.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    if ((read += chunk.length) > most) throw new Error('The model server sent far more than ChessLab expected, so it stopped reading.')
    yield decoder.decode(chunk, { stream: true })
  }
  yield decoder.decode()
}
async function whole(res: Response): Promise<string> {
  let text = ''
  for await (const piece of pieces(res, MOST)) text += piece
  return text
}

/** Reads a streamed answer, telling `onText` everything written so far. Servers that ignore `stream` send plain JSON instead. */
async function readStream(res: Response, onText: (soFar: string) => void): Promise<string> {
  let text = '', rest = ''
  for await (const piece of pieces(res, MOST_STREAMED)) {
    const lines = (rest + piece).split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      const data = /^data:\s*(\{.*)/.exec(line)?.[1]
      if (!data) continue
      const part = JSON.parse(data)
      if (part.error) throw new Error(`The model server stopped with an error: ${String(part.error.message ?? '').slice(0, 200)}`)
      const more = part.choices?.[0]?.delta?.content
      if (more) onText((text += more))
    }
  }
  return text
}

async function request(url: string, init: RequestInit, timeoutMs: number, stop?: AbortSignal, onText?: (soFar: string) => void): Promise<any> {
  let res: Response
  try {
    res = await fetch(url, { ...init, ...(llmAccess.offline() ? { redirect: 'error' as const } : {}), signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(stop ? [stop] : [])]) })
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? 'The model took too long to answer.' : `Nothing answered at ${new URL(url).origin}. Is the model server running?`)
  }
  if (!res.ok) throw new ServerError(res.status, await whole(res))
  if (onText && res.headers.get('content-type')?.includes('event-stream')) return { choices: [{ message: { content: await readStream(res, onText) } }] }
  return JSON.parse(await whole(res))
}

/** Any server or service that speaks the OpenAI chat format. `onText` hears the answer as it is written. */
export async function chat(baseUrl: string, model: string, messages: Message[], temperature: number, timeoutMs = 180000, stop?: AbortSignal, onText?: (soFar: string) => void): Promise<string> {
  const { url, headers } = await endpoint(baseUrl, 'chat/completions', model)
  const send = (extra: object) => request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ model, messages, stream: !!onText, ...extra }) }, timeoutMs, stop, onText)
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
