// From a short description to a case: build the events, let the rules run over them, and cut out what the agent may see.
import { Gate, LIMITS, rule, tally, type Policy, type Ruling } from './gate.ts'
import { newBrowsers, type Action, type Case } from './evidence.ts'
import { ALARM, APP, build, places, type Event, type Spec } from './scene.ts'

export const caseOf = (spec: Spec): Case => {
  const { events, usual } = build(spec)
  return { events: events.filter((e) => e.t < 2 * ALARM), usual, changes: spec.changes, elsewhere: spec.elsewhere, from: ALARM, to: 2 * ALARM }
}

/** The gate knows an account only if it exists. */
const seenByGate = (e: Event) => ({ t: e.t, ok: e.ok, familiar: e.familiar, ...(e.reason === 'no such account' ? {} : { account: e.account }) })

/** What the evidence rule says about the whole minute. */
export function ruled(spec: Spec): { case: Case; ruling: Ruling } {
  const c = caseOf(spec)
  const now = c.events.filter((e) => e.t >= c.from)
  return { case: c, ruling: rule('evidence', tally(now.map(seenByGate)), LIMITS, c.usual) }
}

/** Runs one rule over the incident and says what it did to every attempt. */
export function play(spec: Spec, policy: Policy) {
  const { events, usual } = build(spec)
  const g = new Gate(policy)
  Object.assign(g.usual, usual)
  const bands: { from: number; to: number; kind: string }[] = []
  const through = events.map((e) => {
    const before = g.rulings
    const pass = g.step(seenByGate(e))
    if (g.rulings > before) bands.push({ from: e.t, to: g.until, kind: g.ruling.replace(/ .*/, '') })
    return pass
  })
  const refused = events.filter((_, i) => !through[i])
  const kinds = [...new Set(bands.map((b) => b.kind))]
  const said = !kinds.length ? 'No alarm' : kinds.map((k) => ({ block: 'Blocks the address', refuse: 'Refuses strangers', ask: 'Restricts nobody and asks a person' })[k]).join(', then ')
  return { events, through, bands, said, refusedGuesses: refused.filter((e) => e.guess).length, turnedAway: refused.filter((e) => e.ok).length }
}

const within = (x: unknown, a: number, b: number) => { const n = Number(x); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : a }
const text = (x: unknown, most: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, most) : '')

/** Takes only what the page can set, within its limits. */
export function readSpec(x: any): Spec | null {
  if (!x || typeof x !== 'object') return null
  return {
    place: Math.floor(within(x.place, 0, places - 1)), seed: Math.floor(within(x.seed, 1, 1e6)),
    breaks: within(x.breaks, 0, 1), breakReason: text(x.breakReason, 80) || 'wrong password',
    guesses: Math.floor(within(x.guesses, 0, 400)), names: ['random', 'leaked', 'colleagues'].includes(x.names) ? x.names : 'random',
    devices: Math.floor(within(x.devices, 0, 300)), guessApp: text(x.guessApp, 200) || APP.before,
    changes: (Array.isArray(x.changes) ? x.changes : []).slice(0, 5).map((c: any) => ({ ago: Math.floor(within(c?.ago, 0, 100000)), text: text(c?.text, 200) })).filter((c: { text: string }) => c.text),
    elsewhere: (Array.isArray(x.elsewhere) ? x.elsewhere : []).slice(0, 5).map((e: any) => [text(e?.[0], 200), Math.floor(within(e?.[1], 0, 1e6)), Math.floor(within(e?.[2], 0, 1e6))] as [string, number, number]),
  }
}

/** What the proposal would do in the three minutes after the alarm. */
export function playAnswer(spec: Spec, action: Action) {
  const fresh = new Set(newBrowsers(caseOf(spec)))
  const { events, usual } = build(spec)
  const g = new Gate('evidence')
  Object.assign(g.usual, usual)
  const through = events.map((e) => {
    if (e.t < 2 * ALARM) return g.step(seenByGate(e))
    if (action === 'refuse strangers') return e.familiar
    if (action === 'refuse new browsers') return !fresh.has(e.device)
    return true
  })
  const late = events.map((e, i) => ({ e, pass: through[i]! })).filter((x) => x.e.t >= 2 * ALARM)
  const refused = late.filter((x) => !x.pass).map((x) => x.e)
  return { events, through, guesses: late.filter((x) => x.e.guess).length, refusedGuesses: refused.filter((e) => e.guess).length, turnedAway: refused.filter((e) => e.ok).length }
}
