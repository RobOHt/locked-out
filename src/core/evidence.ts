// What the agent may look up. Each tool only reads, and only what the service itself logged up to that moment.
import { LIMITS, expected, rule, tally, type Ruling, type Usual } from './gate.ts'
import type { Event, Spec } from './scene.ts'

export interface Table {
  title: string
  columns: string[]
  rows: (string | number)[][]
  note?: string
}

export interface Case {
  events: Event[]
  usual: Usual
  changes: Spec['changes']
  elsewhere: Spec['elsewhere']
  from: number
  to: number
}

const ghost = (e: Event) => e.reason === 'no such account'
/** Different accounts. An attempt on an account that does not exist counts for itself. */
const accounts = (l: Event[]) => new Set(l.map((e, i) => (ghost(e) ? `none ${i}` : e.account))).size

/** The sums behind the tables. In an outage strangers fail next to familiar people, in the proportion that is usual here. */
export function sums(c: Case) {
  const now = c.events.filter((e) => e.t >= c.from && e.t < c.to), before = c.events.filter((e) => e.t < c.from)
  const here = new Set(before.filter((e) => e.ok).map((e) => e.device)), alive = new Set(now.filter((e) => e.ok).map((e) => e.device))
  const denied = now.filter((e) => !e.ok), familiar = denied.filter((e) => e.familiar), strangers = denied.filter((e) => !e.familiar)
  const usual = now.filter((e) => e.familiar && (here.has(e.device) || alive.has(e.device)))
  const dead = denied.filter((e) => !here.has(e.device) && !alive.has(e.device))
  const share = expected(c.usual)
  return {
    denied: denied.length, accountsDenied: accounts(denied), familiarDenied: accounts(familiar), strangersDenied: accounts(strangers),
    strangersExpected: Math.round((accounts(familiar) * (1 - share)) / share),
    usualTries: usual.length, usualDenied: usual.filter((e) => !e.ok).length,
    deadTries: dead.length, deadFamiliar: accounts(dead.filter((e) => e.familiar)),
    familiarBefore: before.filter((e) => e.familiar).length, familiarNow: now.filter((e) => e.familiar).length, workedNow: now.filter((e) => e.ok).length,
    familiarWorkedBefore: before.filter((e) => e.ok && e.familiar).length, familiarWorkedNow: now.filter((e) => e.ok && e.familiar).length,
  }
}

const tooManyStrangers = (s: ReturnType<typeof sums>) => s.strangersDenied - s.strangersExpected >= 10

/** What the sums point to. On the practice incidents no model was as good at this, so code decides it. */
export type Verdict = 'guessing' | 'change' | 'both' | 'unclear'
export function diagnose(c: Case): Verdict {
  const s = sums(c)
  // One account over and over is a stuck app or somebody after that account. Neither is a run, and a block does not help.
  if (s.accountsDenied < 5) return 'unclear'
  // Everybody familiar is gone at once and nothing works. New account numbers after a move look like this, and so does a flood.
  if (s.familiarBefore >= 5 && !s.familiarNow && !s.workedNow) return 'unclear'
  const broken = s.usualDenied >= 5 && s.usualDenied >= 0.3 * s.usualTries
  const strangers = tooManyStrangers(s)
  const guessed = strangers || s.deadFamiliar >= 10
  // Familiar accounts that fail, and nobody wrote down why: an outage and a colleague's stolen laptop look the same.
  if (!strangers && !c.changes.length && !c.elsewhere.length) return 'unclear'
  // As many familiar people get in as a minute ago, and the denials come on top, on the browsers people use here.
  // That can be somebody inside who tries colleagues, or a change that only some people got.
  if (broken && !guessed && s.familiarWorkedNow >= 0.7 * s.familiarWorkedBefore) return 'unclear'
  // The same with far more tries than a minute ago: somebody inside, or people who retry a lot in an outage.
  if (broken && !guessed && s.familiarNow >= 2.5 * Math.max(5, s.familiarBefore)) return 'unclear'
  return broken && guessed ? 'both' : broken ? 'change' : guessed ? 'guessing' : 'unclear'
}

/** Browsers that were not here before the alarm and on which nothing ever worked. */
export const newBrowsers = (c: Case) => {
  const here = new Set(c.events.filter((e) => e.ok).map((e) => e.device))
  return [...new Set(c.events.filter((e) => !here.has(e.device)).map((e) => e.device))]
}

/** What may be done, and who has to say yes. Nothing outside this list can happen. */
export const ACTIONS = {
  hold: { about: 'Restrict nobody. A block would only add to the trouble.', needs: 'nobody' },
  'refuse strangers': { about: 'For three minutes, refuse accounts that never signed in from this address or with this browser.', needs: 'nobody' },
  'refuse new browsers': { about: 'For three minutes, refuse the browsers that were not here before the alarm and never worked. They try accounts that belong here, so refusing strangers would not stop them.', needs: 'a person' },
} as const
export type Action = keyof typeof ACTIONS

/** What the gate knows of an attempt. It knows an account only if it exists. */
export const seenByGate = (e: Event) => ({ t: e.t, ok: e.ok, familiar: e.familiar, ...(ghost(e) ? {} : { account: e.account }) })
/** What the evidence rule says about the whole minute. */
export const ruling = (c: Case): Ruling => rule('evidence', tally(c.events.filter((e) => e.t >= c.from && e.t < c.to).map(seenByGate)), LIMITS, c.usual)

/** The next step never loosens what the rule is already doing. Only a person can do that. */
export function propose(c: Case): Action {
  const v = diagnose(c)
  if (v === 'change' || v === 'unclear') return ruling(c) === 'refuse strangers' ? 'refuse strangers' : 'hold'
  return tooManyStrangers(sums(c)) || ruling(c) === 'refuse strangers' ? 'refuse strangers' : 'refuse new browsers'
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : 'none')
const distinct = (e: Event[], k: 'account' | 'device') => new Set(e.map((x) => x[k])).size
const MOST = 8

function by(c: Case, field: 'app' | 'device'): Table {
  const now = c.events.filter((e) => e.t >= c.from && e.t < c.to)
  const before = c.events.filter((e) => e.t < c.from)
  const line = (name: string, is: (e: Event) => boolean) => {
    const e = now.filter(is), denied = e.filter((x) => !x.ok)
    return [name, before.filter(is).length, e.length, e.length - denied.length, denied.length, accounts(denied.filter((x) => x.familiar)), accounts(denied.filter((x) => !x.familiar))]
  }
  const names = [...Map.groupBy(now, (e) => e[field])].sort((x, y) => y[1].length - x[1].length).map(([n]) => n)
  const first = names.slice(0, MOST), rest = new Set(names.slice(MOST))
  return {
    title: field === 'app' ? 'This minute by app version' : 'This minute by browser',
    columns: [field === 'app' ? 'app version' : 'browser', 'attempts in the minute before', 'attempts now', 'worked', 'denied', 'familiar accounts denied', 'strangers denied'],
    rows: [...first.map((n) => line(n, (e) => e[field] === n)), ...(rest.size ? [line(`${rest.size} others together`, (e) => rest.has(e[field]))] : [])],
    note: field === 'app' ? 'The app version is what the client says about itself. Anybody can send any text here.' : 'Many people share a browser, so many accounts on one browser are normal. A browser that was not here before and never works is not.',
  }
}

export const TOOLS = {
  who_was_denied: {
    about: 'Were the denied accounts ones that normally sign in at this address? Compares them with what is usual here, and counts accounts and tries.',
    run: (c: Case): Table => {
      const s = sums(c)
      const now = c.events.filter((e) => e.t >= c.from && e.t < c.to)
      const pattern = { guessing: 'a guessing run', change: 'a change that broke sign-in', both: 'both at once', unclear: 'not clear' }[diagnose(c)]
      return {
        title: 'Whose sign-ins were denied',
        columns: ['question', 'answer'],
        rows: [
          ['denied attempts', `${s.denied} of ${now.length}`],
          ['different accounts among them', s.accountsDenied],
          ['familiar ones among these accounts', `${s.familiarDenied} (${pct(s.familiarDenied, s.accountsDenied)}, usual here is ${Math.round(100 * expected(c.usual))}%)`],
          ['strangers among these accounts', s.strangersDenied],
          ['strangers to expect next to so many familiar accounts in an outage', s.strangersExpected],
          ['familiar accounts on browsers that are used here: tries, and denied', `${s.usualTries}, ${s.usualDenied} denied`],
          ['denied on browsers that were not here before and never work', `${s.deadTries}, on ${s.deadFamiliar} familiar accounts`],
          ['tries on familiar accounts, in the minute before and now', `${s.familiarBefore}, then ${s.familiarNow}`],
          ['the pattern these sums point to', pattern],
        ],
        note: 'Familiar means that the account signed in before, from this address or with this browser.',
      }
    },
  },
  groups: {
    about: 'Splits the minute into groups: familiar accounts and strangers, each on browsers that were here before and on new ones.',
    run: (c: Case): Table => {
      const now = c.events.filter((e) => e.t >= c.from && e.t < c.to)
      const here = new Set(c.events.filter((e) => e.t < c.from).map((e) => e.device))
      const row = (name: string, is: (e: Event) => boolean) => {
        const e = now.filter(is)
        return [name, e.length, e.filter((x) => x.ok).length, e.filter((x) => !x.ok).length, distinct(e, 'account')]
      }
      return {
        title: 'Who was there in this minute',
        columns: ['group', 'attempts', 'worked', 'denied', 'accounts'],
        rows: [
          row('familiar accounts, browsers seen here in the minute before', (e) => e.familiar && here.has(e.device)),
          row('familiar accounts, browsers not seen in the minute before', (e) => e.familiar && !here.has(e.device)),
          row('strangers, browsers seen here in the minute before', (e) => !e.familiar && !ghost(e) && here.has(e.device)),
          row('strangers, browsers not seen in the minute before', (e) => !e.familiar && !ghost(e) && !here.has(e.device)),
          row('accounts that do not exist', (e) => !e.familiar && ghost(e)),
        ],
        note: 'A group in which something works is made of people. A large group in which nothing works is either broken or guessing.',
      }
    },
  },
  preview: {
    about: 'What each action would have done to this minute.',
    run: (c: Case): Table => {
      const now = c.events.filter((e) => e.t >= c.from && e.t < c.to)
      const row = (name: string, is: (e: Event) => boolean) => [name, now.filter((e) => is(e) && !e.ok).length, now.filter((e) => is(e) && e.ok).length]
      const fresh = new Set(newBrowsers(c))
      return {
        title: 'What each action would have refused in this minute',
        columns: ['action', 'denied attempts refused', 'working sign-ins turned away'],
        rows: [row('hold', () => false), row('refuse strangers', (e) => !e.familiar), row('refuse new browsers', (e) => fresh.has(e.device))],
      }
    },
  },
  by_app_version: { about: 'Splits this minute by app version, to see if one version fails and another one works.', run: (c: Case) => by(c, 'app') },
  by_browser: { about: 'Splits this minute by browser, to see if the browsers that fail are the ones people use here, or new ones that never work.', run: (c: Case) => by(c, 'device') },
  by_reason: {
    about: 'Splits the denials by the reason the service gave.',
    run: (c: Case): Table => {
      const at = (from: number, to: number) => c.events.filter((e) => !e.ok && e.t >= from && e.t < to)
      const now = at(c.from, c.to), before = at(c.from - (c.to - c.from), c.from)
      return {
        title: 'This minute by reason for the denial',
        columns: ['reason', 'denied in the minute before', 'denied now', 'accounts', 'of these, familiar'],
        rows: [...Map.groupBy(now, (e) => e.reason)].sort((x, y) => y[1].length - x[1].length).map(([n, e]) => [n, before.filter((x) => x.reason === n).length, e.length, distinct(e, 'account'), pct(e.filter((x) => x.familiar).length, e.length)]),
      }
    },
  },
  minute_before: {
    about: 'How the same address looked in the minute before the alarm.',
    run: (c: Case): Table => {
      const row = (name: string, a: number, b: number) => {
        const e = c.events.filter((x) => x.t >= a && x.t < b)
        return [name, e.length, e.filter((x) => !x.ok).length, distinct(e, 'account'), distinct(e, 'device')]
      }
      return { title: 'This address, minute by minute', columns: ['minute', 'attempts', 'denied', 'accounts', 'browsers'], rows: [row('before', c.from - (c.to - c.from), c.from), row('now', c.from, c.to)] }
    },
  },
  changes: {
    about: 'What the company itself changed lately: releases, settings, maintenance.',
    run: (c: Case): Table => ({
      title: 'Change log of the company',
      columns: ['minutes before the alarm', 'change'],
      rows: c.changes.length ? c.changes.map((x) => [x.ago, x.text]) : [['none', 'The change log could not be read, or nothing was written down. This is missing, which does not mean that nothing changed.']],
    }),
  },
  other_addresses: {
    about: 'How each app version does at all other addresses in the same minute.',
    run: (c: Case): Table => ({
      title: 'The same minute at all other addresses',
      columns: ['app version', 'attempts', 'denied', 'share denied'],
      rows: c.elsewhere.length ? c.elsewhere.map(([v, a, d]) => [v, a, d, pct(d, a)]) : [['none', 0, 0, 'The other addresses did not report in this minute.']],
    }),
  },
} as const

export type ToolName = keyof typeof TOOLS
export const isTool = (x: unknown): x is ToolName => typeof x === 'string' && Object.hasOwn(TOOLS, x)
