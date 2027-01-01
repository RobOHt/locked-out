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

export const FIELDS = ['time', 'address', 'account', 'result', 'device'] as const
export type Field = (typeof FIELDS)[number]
export type Columns = Record<Field, number>
export type Meaning = 'worked' | 'denied' | 'left out'

// Column names as they come out of Okta, Auth0, Entra ID, nginx and home made exports. The first one that is there wins.
const NAMES: Record<Field, string[]> = {
  time: ['time', 'timestamp', 'datetime', 'date', 'dateutc', 'logintimestamp', 'eventtime', 'eventtimestamp', 'timegenerated', 'createddatetime', 'createdat', 'published', 'timelocal', 'ts', 'at'],
  address: ['ip', 'ipaddress', 'address', 'clientip', 'clientipaddress', 'sourceip', 'srcip', 'remoteaddr', 'source'],
  account: ['account', 'accountid', 'userprincipalname', 'username', 'userid', 'email', 'actoralternateid', 'actorid', 'remoteuser', 'user', 'subject', 'principal'],
  result: ['result', 'ok', 'success', 'successful', 'loginsuccessful', 'outcomeresult', 'outcome', 'status', 'statuscode', 'errorcode', 'signinerrorcode', 'statuserrorcode', 'resulttype', 'type'],
  device: ['browser', 'useragent', 'useragentstring', 'httpuseragent', 'clientuseragentrawuseragent', 'device', 'deviceid', 'client'],
}

export function findColumns(head: string[]): Columns {
  const plain = head.map((h) => h.toLowerCase().replace(/\[.*\]/, '').replace(/[^a-z]/g, ''))
  return Object.fromEntries(FIELDS.map((f) => [f, NAMES[f].map((n) => plain.indexOf(n)).find((i) => i >= 0) ?? -1])) as Columns
}

/** What a value probably means. 3xx is left out, because many sign-in forms answer with a redirect either way. */
export function meaningOf(value: string, column: string): Meaning {
  const v = value.toLowerCase(), error = /error|resulttype/i.test(column)
  // Entra ID also logs the steps in between, such as a prompt for the second factor.
  if (error && /^\d+$/.test(v)) return Number(v) === 0 ? 'worked' : /^(50072|50074|50076|50079|50097|50125|50140|50203|65001)$/.test(v) ? 'left out' : 'denied'
  if (/^type$/i.test(column) && /^(s|f|fp|fu|fcoa|fepft)$/.test(v)) return v === 's' ? 'worked' : 'denied'
  if (/^(true|1|ok|yes|success|successful|succeeded|allow|allowed|pass|passed|2\d\d)$/.test(v)) return 'worked'
  if (/^(false|0|no|fail|failed|failure|deny|denied|error|invalid|4\d\d|5\d\d)$/.test(v)) return 'denied'
  return 'left out'
}

const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec'
/** Times without a zone count as UTC. Only the distance between them matters here. */
export function when(s: string): number {
  if (/^\d{9,11}(\.\d+)?$/.test(s)) return Number(s)
  if (/^\d{12,14}$/.test(s)) return Number(s) / 1000
  const web = /^\[?(\d\d)\/([a-z]{3})\/(\d{4}):(\d\d:\d\d:\d\d)(?: ([+-]\d\d)(\d\d))?\]?$/i.exec(s)
  if (web) return Date.parse(`${web[3]}-${String(MONTHS.indexOf(web[2]!.toLowerCase()) / 3 + 1).padStart(2, '0')}-${web[1]}T${web[4]}${web[5] ? `${web[5]}:${web[6]}` : 'Z'}`) / 1000
  const iso = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?)\s*(Z|UTC|[+-]\d\d:?\d\d)?$/i.exec(s)
  if (iso) return Date.parse(`${iso[1]}T${iso[2]!.replace(/(\.\d{3})\d+$/, '$1')}${!iso[3] || /^(z|utc)$/i.test(iso[3]) ? 'Z' : iso[3].replace(/^(...)(\d\d)$/, '$1:$2')}`) / 1000
  const zone = /(z|utc|gmt|[+-]\d\d:?\d\d)$/i.test(s)
  return Date.parse(zone ? s : `${s} UTC`) / 1000
}

/** Okta puts every event in one log. Only the sign-ins count. */
const SIGN_IN = /^user\.(session\.start|authentication\.(auth_via|verify))/

export interface Read { head: string[]; noAccount: number; columns: Columns; results: { value: string; count: number; meaning: Meaning }[] }

export function readLog(text: string, chosen: Partial<Columns> = {}, meanings: Record<string, Meaning> = {}): { rows: LogRow[]; skipped: number; read: Read; problem?: string } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new BadLog('The file has no rows.')
  const mark = [',', ';', '\t'].map((m) => [cells(lines[0]!, m).length, m] as const).sort((a, b) => b[0] - a[0])[0]![1]
  const head = cells(lines[0]!, mark)
  const columns = { ...findColumns(head), ...chosen }
  const counts = new Map<string, number>()
  const event = head.findIndex((h) => /^event\W?type$/i.test(h))
  const okta = event >= 0 && lines.slice(1, 200).some((l) => SIGN_IN.test(cells(l, mark)[event] ?? ''))
  // 13/12/2026 somewhere in the file means that the day comes first everywhere.
  const first = (l: string) => /^(\d\d?)\/(\d\d?)\/(\d{4})(.*)$/.exec(cells(l, mark)[columns.time] ?? '')
  const dayFirst = columns.time >= 0 && lines.slice(1).some((l) => Number(first(l)?.[1] ?? 0) > 12)
  let noAccount = 0
  const read = (): Read => ({ head, noAccount, columns, results: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([value, count]) => ({ value, count, meaning: meanings[value] ?? meaningOf(value, head[columns.result] ?? '') })) })
  const missing = (['time', 'address', 'account', 'result'] as const).filter((k) => columns[k] < 0)
  if (missing.length) return { rows: [], skipped: 0, read: read(), problem: `I could not find a column for ${missing.join(', ')}. Choose it below.` }
  const means = new Map<string, Meaning>()
  const rows: LogRow[] = []
  let skipped = 0
  for (const line of lines.slice(1)) {
    const c = cells(line, mark), value = c[columns.result] ?? ''
    if (okta && !SIGN_IN.test(c[event] ?? '')) { skipped++; continue }
    counts.set(value, (counts.get(value) ?? 0) + 1)
    let m = means.get(value)
    if (!m) means.set(value, (m = meanings[value] ?? meaningOf(value, head[columns.result]!)))
    const d = dayFirst ? first(line) : null
    const t = when(d ? `${d[2]}/${d[1]}/${d[3]}${d[4]}` : (c[columns.time] ?? '')), address = c[columns.address] ?? ''
    if (!Number.isFinite(t) || !address || m === 'left out') { skipped++; continue }
    const account = (c[columns.account] ?? '').replace(/^-$/, '')
    if (!account && m === 'worked') noAccount++
    rows.push({ t, address, account, device: columns.device < 0 ? '' : (c[columns.device] ?? ''), ok: m === 'worked' })
  }
  return { rows: rows.sort((a, b) => a.t - b.t), skipped, read: read(), ...(rows.length ? {} : { problem: 'No row could be read. Check below which column is which, and what the results mean.' }) }
}

export interface Outcome { policy: Policy; rulings: number; asked: number; turnedAway: number; people: number; deniedRefused: number; worst: { address: string; turnedAway: number }[] }

export function replay(rows: LogRow[], limits: Limits): { attempts: number; worked: number; denied: number; addresses: number; outcomes: Outcome[] } {
  const policies: Policy[] = ['counts', 'strangers', 'evidence']
  // Each rule learns only from the sign-ins that it let through itself.
  const state = policies.map((policy) => ({ policy, known: new Set<string>(), gates: new Map<string, Gate>(), away: new Map<string, number>(), people: new Set<string>(), denied: 0 }))
  const addresses = new Set<string>()
  let worked = 0
  for (const r of rows) {
    addresses.add(r.address)
    if (r.ok) worked++
    const here = `${r.account}\u0000a${r.address}`, with_ = r.device && `${r.account}\u0000d${r.device}`
    for (const s of state) {
      const familiar = !!r.account && (s.known.has(here) || (!!with_ && s.known.has(with_)))
      let g = s.gates.get(r.address)
      if (!g) s.gates.set(r.address, (g = new Gate(s.policy, limits)))
      if (g.step({ t: r.t, ok: r.ok, familiar, ...(r.account ? { account: r.account } : {}) })) {
        if (r.ok && r.account) { s.known.add(here); if (with_) s.known.add(with_) }
      } else if (!r.ok) s.denied++
      else {
        s.away.set(r.address, (s.away.get(r.address) ?? 0) + 1)
        s.people.add(r.account)
      }
    }
  }
  return {
    attempts: rows.length, worked, denied: rows.length - worked, addresses: addresses.size,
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
