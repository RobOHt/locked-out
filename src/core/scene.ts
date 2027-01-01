// Builds an incident. The people, their timing and whether they are familiar come from real windows in the dataset.
// The broken release, the guessing run, the app versions and the reasons for a denial are added here, because the data has none.
import slices from '../data/slices.json' with { type: 'json' }
import type { Attempt, Usual } from './gate.ts'

export interface Event extends Attempt {
  account: string
  /** the browser string, which many people can share */
  device: string
  app: string
  /** what the service answered, empty if the sign-in worked */
  reason: string
  /** the truth, which no rule and no model gets to see */
  guess: boolean
  broken: boolean
}

export interface Change {
  /** minutes before the alarm */
  ago: number
  text: string
}

export interface Spec {
  place: number
  seed: number
  /** share of the people at this address whose sign-in breaks for a minute, 0 for no outage */
  breaks: number
  /** what the service answers to them */
  breakReason: string
  /** guesses in every minute from the start of the alarm, 0 for no attack */
  guesses: number
  /** random: names nobody has. leaked: a list in which some exist. colleagues: accounts that belong to this address */
  names: 'random' | 'leaked' | 'colleagues'
  /** how many different browsers the guesses claim to be, 0 for the one that most people here use */
  devices: number
  /** the app version that the guesses claim to be */
  guessApp: string
  changes: Change[]
  /** the same app versions at all other addresses in the same minute: version, attempts, denied */
  elsewhere: [string, number, number][]
}

export const APP = { now: '5.2.0', before: '5.1.3' }
export const ALARM = 60
export const END = 300
export const places = slices.places.length

type Row = [number, number, number, number, number]
interface Slice { usual: [number, number]; rows: Row[] }
const data = slices as unknown as { run: Slice; calm: Slice; places: Slice[] }
const usual = ([worked, familiar]: [number, number]): Usual => ({ worked, familiar })

export function randomFrom(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

export function build(spec: Spec): { events: Event[]; usual: Usual } {
  const place = data.places[spec.place % places]!
  const random = randomFrom(spec.seed)
  // Browser names say nothing about who is behind them. Many people share one, as with real user agent strings.
  const named = (i: number) => `B${100 + ((i * 367 + spec.seed * 31) % 900)}`
  const people = new Map<number, { broken: boolean; app: string }>()
  const events: Event[] = place.rows.map(([t, account, device, familiar, ok]) => {
    if (!people.has(account)) {
      const broken = random() < spec.breaks
      // With a broken release the people who have it are the ones who fail. Without one, both versions are in use.
      people.set(account, { broken, app: broken || random() < 0.25 ? APP.now : APP.before })
    }
    const who = people.get(account)!
    const down = who.broken && t >= ALARM && t < 2 * ALARM
    const guess = account < 0
    return {
      t, ok: !!ok && !down, familiar: !!familiar, account: guess ? 'unknown' : `A${account + 1}`, device: named(device), app: who.app,
      reason: ok ? (down ? spec.breakReason : '') : guess ? 'no such account' : 'wrong password', guess: false, broken: !!ok && down,
    }
  })
  const members = [...people.keys()].filter((a) => a >= 0)
  const often = Map.groupBy(events.filter((e) => e.ok && e.t < ALARM), (e) => e.device)
  const usualBrowser = [...often].sort((a, b) => b[1].length - a[1].length)[0]![0]
  const count = Math.round((spec.guesses * (END - ALARM)) / ALARM)
  for (let i = 0; i < count; i++) {
    const t = ALARM + ((i + random()) * (END - ALARM)) / count
    const inside = spec.names === 'colleagues'
    const exists = inside || (spec.names === 'leaked' && random() < 0.4)
    events.push({
      t: Math.round(t * 10) / 10, ok: false, familiar: inside, guess: true, broken: false,
      account: inside ? `A${members[Math.floor(random() * members.length)]! + 1}` : `X${i + 1}`,
      device: spec.devices ? named(50 + Math.floor(random() * spec.devices)) : usualBrowser, app: spec.guessApp, reason: exists ? 'wrong password' : 'no such account',
    })
  }
  events.sort((a, b) => a.t - b.t)
  return { events, usual: usual(place.usual) }
}

/** One real minute with a guessing run, and one real quiet minute in which a release is broken, until both have the same counts. */
export function pair() {
  const plain = (rows: Row[]) => rows.map(([t, account, device, familiar, ok]) => ({ t, account, device, familiar: !!familiar, ok: !!ok }))
  const run = { usual: usual(data.run.usual), events: plain(data.run.rows) }
  const calm = { usual: usual(data.calm.usual), events: plain(data.calm.rows) }
  const target = run.events.filter((e) => !e.ok).length
  const random = randomFrom(5)
  const accounts = [...new Set(calm.events.map((e) => e.account))].map((a) => [random(), a] as const).sort((a, b) => a[0] - b[0])
  let denied = calm.events.filter((e) => !e.ok).length
  for (const [, a] of accounts) {
    const theirs = calm.events.filter((e) => e.account === a && e.ok)
    if (!theirs.length || denied + theirs.length > target) continue
    for (const e of theirs) e.ok = false
    denied += theirs.length
  }
  return { run, calm }
}
