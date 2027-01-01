// Serves the page and runs the agent on an incident. The worker builds the incident itself from a short description, so nobody can send it a log.
import { DurableObject } from 'cloudflare:workers'
import { MODEL, investigate, type Message } from '../src/core/agent.ts'
import { ruled, readSpec } from '../src/core/incident.ts'

interface Env { ASSETS: Fetcher; AI: Ai; DESK: DurableObjectNamespace<Desk>; LIMITER: RateLimit; VERSION?: string; TEST_KEY?: string }

// Cloudflare's price for this model in neurons. A cent buys about 900 of them.
const IN = 0.3 / 11
const OUT = 1.2 / 11
const MOST_WRITTEN = 900
const DAILY = 60_000 // for everybody, about 65 cents
const EACH = 15_000

/** Counts what is spent today. That is all it knows. */
export class Desk extends DurableObject<Env> {
  async take(day: string, who: string, neurons: number, most = EACH): Promise<'yes' | 'day' | 'you'> {
    const keys = [`spent ${day}`, `who ${day} ${who}`] as const
    const have = await this.ctx.storage.get<number>([...keys])
    const all = (have.get(keys[0]) ?? 0) + neurons
    const you = (have.get(keys[1]) ?? 0) + neurons
    if (you > most) return 'you'
    if (who !== 'test' && all > DAILY) return 'day'
    await this.ctx.storage.put(who === 'test' ? { [keys[1]]: you } : { [keys[0]]: all, [keys[1]]: you })
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 2 * 86_400_000)
    return 'yes'
  }
  async settle(day: string, who: string, back: number): Promise<void> {
    const keys = who === 'test' ? [`who ${day} ${who}`] : [`spent ${day}`, `who ${day} ${who}`]
    const have = await this.ctx.storage.get<number>(keys)
    await this.ctx.storage.put(Object.fromEntries(keys.map((k) => [k, Math.max(0, (have.get(k) ?? 0) - back)])))
  }
  async alarm(): Promise<void> {
    const today = new Date().toISOString().slice(0, 10)
    for (const prefix of ['spent ', 'who ']) {
      const old = [...(await this.ctx.storage.list({ prefix })).keys()].filter((k) => !k.startsWith(prefix + today))
      for (let i = 0; i < old.length; i += 128) await this.ctx.storage.delete(old.slice(i, i + 128))
    }
  }
}

const SAFE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Strict-Transport-Security': 'max-age=31536000',
}
const problem = (message: string, status: number) => Response.json({ problem: message }, { status, headers: { 'Cache-Control': 'no-store' } })
class Stop extends Error { constructor(message: string, readonly status: number) { super(message) } }
/** One visitor is one address. With IPv6 a visitor has billions of them, so only the network part counts. */
const address = (r: Request) => { const ip = r.headers.get('cf-connecting-ip') ?? 'none'; return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip }

async function asker(request: Request, env: Env) {
  const desk = env.DESK.get(env.DESK.idFromName('all'))
  const day = new Date().toISOString().slice(0, 10)
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day} ${address(request)}`))
  const test = !!env.TEST_KEY && request.headers.get('x-test-key') === env.TEST_KEY
  const who = test ? 'test' : [...new Uint8Array(sum)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
  // The study compares models. Visitors always get the one in MODEL.
  const other = test ? JSON.parse(request.headers.get('x-model') ?? 'null') as typeof MODEL | null : null
  const model = other ?? MODEL, written = other ? 4000 : MOST_WRITTEN
  return async (messages: Message[]): Promise<string> => {
    const most = Math.ceil((messages.reduce((n, m) => n + m.content.length, 0) / 3) * IN + MOST_WRITTEN * OUT)
    for (let i = 0; i < 3; i++) {
      const may = await desk.take(day, who, most, test ? 400_000 : EACH)
      if (may === 'day') throw new Stop('The model time for today is used up. It comes back at midnight UTC. The rule and the replay still work.', 503)
      if (may === 'you') throw new Stop('You have used your share of the model time for today. It comes back at midnight UTC. The rule and the replay still work.', 429)
      let used = most
      try {
        const reply = (await Promise.race([
          env.AI.run(model.id as keyof AiModels, { messages, max_tokens: written, temperature: 0, ...model.options } as never),
          new Promise((_, no) => setTimeout(() => no(new Error('slow')), other ? 60_000 : 20_000)),
        ])) as { choices?: { message?: { content?: string } }[]; response?: string; usage?: { neurons?: number; prompt_tokens?: number; completion_tokens?: number } }
        const u = reply.usage
        used = Math.min(most, u?.neurons ?? (u?.prompt_tokens !== undefined ? u.prompt_tokens * IN + (u.completion_tokens ?? MOST_WRITTEN) * OUT : most))
        const text = reply.choices?.[0]?.message?.content ?? reply.response ?? ''
        if (text) return text
      } catch (e) {
        if (/3021/.test(String(e))) used = 0 // refused before it started
        console.error('model', String(e).slice(0, 200))
        await new Promise((ok) => setTimeout(ok, /3021/.test(String(e)) ? 3000 + 3000 * i : 500))
      } finally {
        if (used < most) await desk.settle(day, who, Math.floor(most - used))
      }
    }
    throw new Stop('The model did not answer in time. The decision of the rule stays as it is.', 503)
  }
}

async function agent(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!(await env.LIMITER.limit({ key: address(request) })).success && request.headers.get('x-test-key') !== env.TEST_KEY) return problem('That was a lot in one minute. Give it a moment.', 429)
  const spec = readSpec(await request.json().catch(() => null))
  if (!spec) return problem('That is not an incident this page can build.', 400)
  const { case: c, ruling } = ruled(spec)
  const ask = await asker(request, env)
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const out = writable.getWriter(), text = new TextEncoder()
  const send = (x: unknown) => void out.write(text.encode(JSON.stringify(x) + '\n')).catch(() => {})
  ctx.waitUntil((async () => {
    const started = Date.now()
    try {
      const { answer, turns } = await investigate(c, ruling, ask, (s) => send({ seen: s }))
      send({ answer, turns, seconds: Math.round((Date.now() - started) / 100) / 10 })
    } catch (e) {
      if (!(e instanceof Stop)) console.error(e)
      send({ problem: e instanceof Stop ? e.message : 'The agent came to no answer. The decision of the rule stays as it is.' })
    } finally { await out.close().catch(() => {}) }
  })())
  return new Response(readable, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/version') return new Response(env.VERSION ?? 'none', { headers: { 'Cache-Control': 'no-store' } })
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname !== '/api/agent' || request.method !== 'POST') return problem('Nothing here.', 404)
      if (url.origin !== request.headers.get('origin')) return problem('Please use the page.', 403)
      if (Number(request.headers.get('content-length') ?? 0) > 8000) return problem('That is too large.', 413)
      try { return await agent(request, env, ctx) } catch (e) {
        if (e instanceof Stop) return problem(e.message, e.status)
        console.error(e)
        return problem('Something went wrong here. Please try again.', 500)
      }
    }
    const reply = await env.ASSETS.fetch(request)
    const kept = new Response(reply.body, reply)
    for (const [k, v] of Object.entries(SAFE)) kept.headers.set(k, v)
    if (reply.status !== 200 && reply.status !== 304) kept.headers.set('Cache-Control', 'no-store')
    else if (url.pathname.startsWith('/assets/')) kept.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
    return kept
  },
} satisfies ExportedHandler<Env>
