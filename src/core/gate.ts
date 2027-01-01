// The rules. Everything here is plain arithmetic, and the same file runs the study, the page and the worker.

/** One sign-in attempt at one address. */
export interface Attempt {
  /** seconds */
  t: number
  ok: boolean
  /** this account has signed in before from this address, or with this browser */
  familiar: boolean
  /** any name for the account. Leave it out if the account does not exist, then every attempt counts for itself */
  account?: number | string
}

export interface Limits {
  /** how far back the gate looks, in seconds */
  window: number
  /** how long a restriction lasts, in seconds */
  hold: number
  /** fewer denials than this never lead to a restriction */
  denied: number
  /** and at least this share of the attempts must have been denied */
  share: number
}

/** A minute of looking and three minutes of blocking, the lengths NoxBastion publishes. */
export const LIMITS: Limits = { window: 60, hold: 180, denied: 12, share: 0.5 }

/** If the denied accounts are less than half as familiar as this address usually is, strangers are guessing. Set on August to October 2020. */
export const HALF = 0.5
/** While a person is being asked, it takes clearer evidence to refuse strangers after all. Set on the same months. */
export const QUARTER = 0.25

export type Ruling = 'allow' | 'block source' | 'refuse strangers' | 'ask a person'
/** counts: block the address. strangers: always refuse only strangers. evidence: first ask whose sign-ins are failing. */
export type Policy = 'counts' | 'strangers' | 'evidence'

/** Attempts are counted one by one. Denied accounts count once each, so that one account cannot speak for many. */
export interface Tally {
  attempts: number
  denied: number
  familiarDenied: number
  accounts: number
  familiarAccounts: number
}

/** Sign-ins that worked at this address before, and how many of them were familiar. */
export interface Usual {
  worked: number
  familiar: number
}

export const tooManyDenials = (w: Pick<Tally, 'attempts' | 'denied'>, l: Limits) => w.denied >= l.denied && w.denied >= l.share * w.attempts

/** The familiar share to expect here. An address nobody has used yet starts at a half. */
export const expected = (u: Usual) => (u.familiar + 1) / (u.worked + 2)

export function rule(policy: Policy, w: Tally, l: Limits, usual: Usual, less = HALF): Ruling {
  if (!tooManyDenials(w, l)) return 'allow'
  if (policy === 'counts') return 'block source'
  if (policy === 'strangers') return 'refuse strangers'
  const usually = expected(usual)
  // By accounts, so that one account cannot speak for many. By attempts, so that a few accounts cannot be tried without end.
  const strangers = w.familiarAccounts < less * usually * w.accounts || w.familiarDenied < QUARTER * usually * w.denied
  return strangers ? 'refuse strangers' : 'ask a person'
}

export function tally(events: Attempt[]): Tally {
  const denied = events.filter((e) => !e.ok)
  const once = (l: Attempt[]) => new Set(l.map((e, i) => e.account ?? `unknown ${i}`)).size
  return { attempts: events.length, denied: denied.length, familiarDenied: denied.filter((e) => e.familiar).length, accounts: once(denied), familiarAccounts: once(denied.filter((e) => e.familiar)) }
}

/** Would this attempt get through while the ruling is in force? */
export const passes = (ruling: Ruling, a: Pick<Attempt, 'familiar'>) =>
  ruling === 'block source' ? false : ruling === 'refuse strangers' ? a.familiar : true

/** One address over time. A refused attempt never reaches the sign-in service, so nothing is learned from it. */
export class Gate {
  private recent: Attempt[] = []
  private from = 0
  private w: Tally = { attempts: 0, denied: 0, familiarDenied: 0, accounts: 0, familiarAccounts: 0 }
  private times = new Map<number | string, number>()
  readonly usual: Usual = { worked: 0, familiar: 0 }
  readonly policy: Policy
  readonly limits: Limits
  ruling: Ruling = 'allow'
  until = -Infinity
  rulings = 0
  asked = 0

  constructor(policy: Policy, limits: Limits = LIMITS) {
    this.policy = policy
    this.limits = limits
  }

  private count(a: Attempt, by: 1 | -1) {
    this.w.attempts += by
    if (a.ok) return
    this.w.denied += by
    if (a.familiar) this.w.familiarDenied += by
    if (a.account !== undefined) {
      const key = a.familiar ? a.account : `new ${a.account}`
      const n = (this.times.get(key) ?? 0) + by
      if (n) this.times.set(key, n)
      else this.times.delete(key)
      if (n !== (by === 1 ? 1 : 0)) return
    }
    this.w.accounts += by
    if (a.familiar) this.w.familiarAccounts += by
  }

  /** Remembers a sign-in that worked, to know what is normal here. */
  learn(a: Attempt) {
    if (!a.ok) return
    this.usual.worked++
    if (a.familiar) this.usual.familiar++
  }

  private rules(next: Ruling, t: number) {
    this.ruling = next
    this.until = t + this.limits.hold
    this.rulings++
    if (next === 'ask a person') this.asked++
  }

  /** Returns true if the attempt was let through. */
  step(a: Attempt): boolean {
    if (a.t >= this.until) this.ruling = 'allow'
    if (!passes(this.ruling, a)) return false
    while (this.from < this.recent.length && this.recent[this.from]!.t <= a.t - this.limits.window) this.count(this.recent[this.from++]!, -1)
    if (this.from > 4096) {
      this.recent = this.recent.slice(this.from)
      this.from = 0
    }
    this.recent.push(a)
    this.count(a, 1)
    this.learn(a)
    // While a person is being asked, it keeps looking. If strangers take over, they are refused after all.
    if (this.ruling === 'allow' || this.ruling === 'ask a person') {
      const next = rule(this.policy, this.w, this.limits, this.usual, this.ruling === 'ask a person' ? QUARTER : HALF)
      if (next !== 'allow' && next !== this.ruling) this.rules(next, a.t)
    }
    return true
  }

  get tally(): Readonly<Tally> {
    return this.w
  }
}
