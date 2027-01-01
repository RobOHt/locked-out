// Replays a sign-in log that somebody opens on the page. Nothing leaves the browser.
import { Gate, type Limits, type Policy } from './gate.ts'

export interface LogRow { t: number; address: string; account: string; device: string; ok: boolean }
export class BadLog extends Error {}

/** Splits CSV, with quotes, commas or semicolons or tabs. */
export function cells(line: string, mark: string): string[] {
  const out: string[] = []
  let cell = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (quoted) { if (c !== '"') cell += c; else if (line[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
    else if (c === '"') quoted = true
    else if (c === mark) { out.push(cell.trim()); cell = '' }
    else cell += c
  }
  out.push(cell.trim())
  return out
}

const NAMES = {
  time: /^(time|timestamp|date|datetime|logintimestamp|eventtime|createdat|ts|at)$/,
  address: /^(ip|ipaddress|address|source|sourceip|clientip|srcip|remoteaddr)$/,
  account: /^(account|user|userid|username|email|accountid|subject|principal)$/,
  result: /^(ok|success|successful|loginsuccessful|result|outcome|status|statuscode)$/,
  device: /^(browser|device|deviceid|useragent|useragentstring|client)$/,
}
const YES = /^(true|1|ok|yes|success|successful|succeeded|allow|allowed|pass|passed|2\d\d|30[2-7])$/i
const NO = /^(false|0|no|fail|failed|failure|deny|denied|error|invalid|4\d\d|5\d\d)$/i

const when = (s: string) => {
  if (/^\d{9,11}(\.\d+)?$/.test(s)) return Number(s)
  if (/^\d{12,14}$/.test(s)) return Number(s) / 1000
  const plain = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)$/.exec(s)
  return Date.parse(plain ? `${plain[1]}T${plain[2]}Z` : s) / 1000
}

export function readLog(text: string): { rows: LogRow[]; skipped: number } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new BadLog('The file has no rows.')
  const mark = [',', ';', '\t'].map((m) => [cells(lines[0]!, m).length, m] as const).sort((a, b) => b[0] - a[0])[0]![1]
  const head = cells(lines[0]!, mark).map((h) => h.toLowerCase().replace(/\[.*\]/, '').replace(/[^a-z]/g, ''))
  const find = (k: keyof typeof NAMES) => head.findIndex((h) => NAMES[k].test(h))
  const col = { time: find('time'), address: find('address'), account: find('account'), result: find('result'), device: find('device') }
  const missing = (['time', 'address', 'account', 'result'] as const).filter((k) => col[k] < 0)
  if (missing.length) throw new BadLog(`I could not find a column for ${missing.join(', ')}. The first line has to name the columns, for example time, address, account, result, browser.`)
  const rows: LogRow[] = []
  let skipped = 0
  for (const line of lines.slice(1)) {
    const c = cells(line, mark)
    const t = when(c[col.time] ?? ''), result = c[col.result] ?? '', address = c[col.address] ?? ''
    const ok = YES.test(result)
    if (!Number.isFinite(t) || !address || (!ok && !NO.test(result))) { skipped++; continue }
    rows.push({ t, address, account: c[col.account] ?? '', device: col.device < 0 ? '' : (c[col.device] ?? ''), ok })
  }
  if (!rows.length) throw new BadLog('No row could be read. The time has to look like 2026-12-30 08:15:00, and the result like true, false, 200 or 401.')
  return { rows: rows.sort((a, b) => a.t - b.t), skipped }
}

export interface Outcome { policy: Policy; rulings: number; asked: number; turnedAway: number; people: number; deniedRefused: number; worst: { address: string; turnedAway: number }[] }

export function replay(rows: LogRow[], limits: Limits): { attempts: number; worked: number; denied: number; addresses: number; familiar: number; outcomes: Outcome[] } {
  const known = new Set<string>()
  const policies: Policy[] = ['counts', 'strangers', 'evidence']
  const state = policies.map((policy) => ({ policy, gates: new Map<string, Gate>(), away: new Map<string, number>(), people: new Set<string>(), denied: 0 }))
  const addresses = new Set<string>()
  let worked = 0, familiarOnes = 0
  for (const r of rows) {
    addresses.add(r.address)
    const here = `${r.account}\u0000a${r.address}`, with_ = r.device && `${r.account}\u0000d${r.device}`
    const familiar = !!r.account && (known.has(here) || (!!with_ && known.has(with_)))
    if (r.ok) { worked++; if (familiar) familiarOnes++ }
    for (const s of state) {
      let g = s.gates.get(r.address)
      if (!g) s.gates.set(r.address, (g = new Gate(s.policy, limits)))
      if (g.step({ t: r.t, ok: r.ok, familiar, ...(r.account ? { account: r.account } : {}) })) continue
      if (!r.ok) { s.denied++; continue }
      s.away.set(r.address, (s.away.get(r.address) ?? 0) + 1)
      s.people.add(r.account)
    }
    if (r.ok && r.account) { known.add(here); if (with_) known.add(with_) }
  }
  return {
    attempts: rows.length, worked, denied: rows.length - worked, addresses: addresses.size, familiar: familiarOnes,
    outcomes: state.map((s) => {
      const gates = [...s.gates.values()]
      return {
        policy: s.policy, rulings: gates.reduce((n, g) => n + g.rulings, 0), asked: gates.reduce((n, g) => n + g.asked, 0), deniedRefused: s.denied, people: s.people.size,
        turnedAway: [...s.away.values()].reduce((a, b) => a + b, 0),
        worst: [...s.away].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([address, turnedAway]) => ({ address, turnedAway })),
      }
    }),
  }
}
