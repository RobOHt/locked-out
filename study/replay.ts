// Replays the dataset through the rules, in the order in which it happened.
// node study/replay.ts <folder from prepare.py> [tune|test] [seconds per window]
import { readFileSync, writeFileSync } from 'node:fs'
import { Gate, type Attempt, type Limits, type Policy } from '../src/core/gate.ts'

const [dir = 'data', part = 'tune', span = '21600'] = process.argv.slice(2)
const u32 = (n: string) => { const b = readFileSync(`${dir}/${n}.bin`); return new Uint32Array(b.buffer, b.byteOffset, b.length / 4) }
const ip = u32('ip'), t = u32('t'), u = u32('u'), d = u32('d'), pa = u32('pa'), pb = u32('pb'), f = new Uint8Array(readFileSync(`${dir}/f.bin`))
const at = (s: string) => Date.parse(s + 'T00:00:00Z') / 1000
const [start, end] = part === 'tune' ? [at('2020-08-01'), at('2020-11-01')] : [at('2020-11-01'), at('2021-03-01')]
const W = Number(span), N = t.length
const limits: Limits = { window: W, hold: 3 * W, denied: 12, share: 0.5 }
const OK = 1, UNKNOWN = 2, ATTACK = 4, TAKEOVER = 8
const policies: Policy[] = ['counts', 'strangers', 'evidence']
let addresses = 0
for (const x of ip) if (x >= addresses) addresses = x + 1
let first = 0
while (t[first]! < start) first++
let last = first
while (last < N && t[last]! < end) last++

const range = (n: number[]) => { const s = [...n].sort((a, b) => a - b); return { median: s[s.length >> 1]!, least: s[0]!, most: s.at(-1)! } }

// Who is familiar before the period starts is the same for every rule.
const byAddress = new Uint8Array(N), byBrowser = new Uint8Array(N), worked = new Uint32Array(addresses), known = new Uint32Array(addresses)
for (let i = 0; i < first; i++) {
  if (!(f[i]! & OK)) continue
  worked[ip[i]!]!++
  if (byAddress[pa[i]!] || byBrowser[pb[i]!]) known[ip[i]!]!++
  byAddress[pa[i]!] = byBrowser[pb[i]!] = 1
}

/** The traffic as it was. Each rule learns only from the sign-ins that it let through itself. */
function traffic(policy: Policy) {
  const a = byAddress.slice(), b = byBrowser.slice(), gates = new Map<number, Gate>()
  const s = { rulings: 0, asked: 0, unknown: 0, unknownRefused: 0, wrong: 0, wrongRefused: 0, real: 0, realRefused: 0, takeovers: 0, takeoversRefused: 0, addresses: 0 }
  const hit = new Set<number>()
  for (let i = first; i < last; i++) {
    const at = ip[i]!, ok = !!(f[i]! & OK), unknown = !!(f[i]! & UNKNOWN)
    let g = gates.get(at)
    if (!g) { gates.set(at, (g = new Gate(policy, limits))); g.usual.worked = worked[at]!; g.usual.familiar = known[at]! }
    const through = g.step({ t: t[i]!, ok, familiar: !unknown && !!(a[pa[i]!] || b[pb[i]!]), ...(unknown ? {} : { account: u[i]! }) })
    if (through && ok) a[pa[i]!] = b[pb[i]!] = 1
    if (f[i]! & TAKEOVER) { s.takeovers++; if (!through) s.takeoversRefused++ }
    else if (ok) { s.real++; if (!through) { s.realRefused++; hit.add(at) } }
    else if (unknown) { s.unknown++; if (!through) s.unknownRefused++ }
    else { s.wrong++; if (!through) s.wrongRefused++ }
  }
  for (const g of gates.values()) { s.rulings += g.rulings; s.asked += g.asked }
  return { ...s, addresses: hit.size }
}

// A broken release is made at every address, at most once in four windows and once a day, where enough people sign in.
// Until the second review only those were used where at least 70 percent of the attempts worked. `quiet` marks them.
const rows = new Map<number, number[]>()
const many = new Uint32Array(addresses)
for (let i = first; i < last; i++) many[ip[i]!]!++
for (let i = first; i < last; i++) if (many[ip[i]!]! >= 15 && !(f[i]! & ATTACK)) { const l = rows.get(ip[i]!); if (l) l.push(i); else rows.set(ip[i]!, [i]) }
const releases: number[][] = []
const quiet: boolean[] = []
const places = new Set<number>()
for (const [a, l] of rows) {
  let free = 0
  for (let k = 0; k < l.length; k++) {
    const i = l[k]!
    if (t[i]! < free || !(f[i]! & OK) || t[i]! >= end - 5 * W) continue
    const people = new Set<number>(); let ok = 0, all = 0, j = k
    for (; j < l.length && t[l[j]!]! < t[i]! + W; j++) { all++; if (f[l[j]!]! & OK) { ok++; people.add(u[l[j]!]!) } }
    if (ok < 15 || people.size < 10) continue
    quiet.push(ok >= 0.7 * all)
    while (j < l.length && t[l[j]!]! < t[i]! + 4 * W) j++
    releases.push(l.slice(k, j)); places.add(a)
    free = t[i]! + Math.max(24 * 3600, 4 * W)
  }
}
// When a pair of account and address, or account and browser, first worked.
const never = 0xffffffff
const firstA = new Uint32Array(N).fill(never), firstB = new Uint32Array(N).fill(never)
for (let i = 0; i < last; i++) if (f[i]! & OK) { if (firstA[pa[i]!] === never) firstA[pa[i]!] = i; if (firstB[pb[i]!] === never) firstB[pb[i]!] = i }
const before = new Map<number, [number, number][]>() // address: [row, familiar] of the sign-ins that worked in the period
const usualAt = (a: number, row: number) => { // what was usual at the address when the release went out
  let w = worked[a]!, k = known[a]!
  for (const [i, fam] of before.get(a) ?? []) { if (i >= row) break; w++; k += fam }
  return { worked: w, familiar: k }
}
for (const a of places) before.set(a, rows.get(a)!.filter((i) => f[i]! & OK).map((i) => [i, Number(firstA[pa[i]!]! < i || firstB[pb[i]!]! < i)]))

function breakReleases(guesses: number, draw: number, only = releases) {
  let seed = draw
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
  const out = policies.map(() => ({ shutOut: 0, guessesRefused: 0, acted: 0, asked: 0 }))
  let working = 0, tries = 0
  for (const r of only) {
    const i0 = r[0]!, a = ip[i0]!, from = t[i0]!, broken = [0.7, 0.85, 1][Math.floor(random() * 3)]!, luck = new Map<number, boolean>()
    const events: { t: number; ok: boolean; i: number }[] = []
    for (const i of r) {
      if (!luck.has(u[i]!)) luck.set(u[i]!, random() < broken)
      const down = t[i]! < from + W
      events.push({ t: t[i]!, ok: !!(f[i]! & OK) && !(down && luck.get(u[i]!)), i })
      if (down) for (let g = 0; g < guesses; g++) events.push({ t: from + Math.floor(random() * W), ok: false, i: -1 })
    }
    events.sort((x, y) => x.t - y.t)
    for (const e of events) { if (e.ok) working++; if (e.i < 0) tries++ }
    const usual = usualAt(a, i0)
    policies.forEach((p, k) => {
      const g = new Gate(p, limits), learned = new Set<string>(), o = out[k]!
      Object.assign(g.usual, usual)
      for (const e of events) {
        const i = e.i, unknown = i < 0 || !!(f[i]! & UNKNOWN)
        const familiar = !unknown && (firstA[pa[i]!]! < i0 || firstB[pb[i]!]! < i0 || learned.has(`a${pa[i]}`) || learned.has(`b${pb[i]}`))
        const x: Attempt = { t: e.t, ok: e.ok, familiar, ...(unknown ? {} : { account: u[i]! }) }
        if (g.step(x)) { if (e.ok) { learned.add(`a${pa[i]}`); learned.add(`b${pb[i]}`) } }
        else if (e.ok) o.shutOut++
        else if (i < 0) o.guessesRefused++
      }
      if (g.rulings > g.asked) o.acted++
      if (g.asked) o.asked++
    })
  }
  return { working, tries, out }
}
function draws(guesses: number, only = releases) {
  const all = Array.from({ length: 21 }, (_, n) => breakReleases(guesses, (part === 'tune' ? 1000 : 2000) + n, only))
  return {
    n: only.length, addresses: new Set(only.map((r) => ip[r[0]!])).size, draws: all.length, working: range(all.map((x) => x.working)).median, guesses: all[0]!.tries,
    ...Object.fromEntries(policies.map((p, k) => [p, { shutOut: range(all.map((x) => x.out[k]!.shutOut)), guessesRefused: range(all.map((x) => x.out[k]!.guessesRefused)).median, acted: range(all.map((x) => x.out[k]!.acted)).median, asked: range(all.map((x) => x.out[k]!.asked)).median }])),
  }
}
const result = { part, window: W, attempts: last - first, traffic: Object.fromEntries(policies.map((p) => [p, traffic(p)])), release: draws(0), releaseWhereQuiet: draws(0, releases.filter((_, i) => quiet[i])), releaseAndRun: draws(1), releaseAndBigRun: draws(4) }
void d
console.log(JSON.stringify(result, null, 1))
if (process.env.SAVE) writeFileSync(process.env.SAVE, JSON.stringify(result, null, 1) + '\n')
