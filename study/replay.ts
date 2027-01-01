// Replays the public sign-in dataset through the rules. node study/replay.ts <folder with the .bin files> [tune|test] [seconds per window]
import { readFileSync, writeFileSync } from 'node:fs'
import { Gate, type Limits, type Policy } from '../src/core/gate.ts'

const [dir = '../nox-data/bin', part = 'tune', span = '3600'] = process.argv.slice(2)
const u32 = (n: string) => { const b = readFileSync(`${dir}/${n}.bin`); return new Uint32Array(b.buffer, b.byteOffset, b.length / 4) }
const ip = u32('ip'), t = u32('t'), u = u32('u'), f = new Uint8Array(readFileSync(`${dir}/f.bin`))
const at = (d: string) => Date.parse(d + 'T00:00:00Z') / 1000
const [start, end] = part === 'tune' ? [at('2020-08-01'), at('2020-11-01')] : [at('2020-11-01'), at('2021-03-01')]
const W = Number(span)
const limits: Limits = { window: W, hold: 3 * W, denied: 12, share: 0.5 }
const OK = 1, GHOST = 2, ATTACK = 4, TAKEOVER = 8, FAMILIAR = 48

// A small seeded generator, so that every run draws the same releases.
let seed = part === 'tune' ? 1 : 2
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }

interface Sum { rulings: number; asked: number; guesses: number; guessesRefused: number; real: number; realRefused: number; addresses: Set<number> }
const policies: Policy[] = ['counts', 'strangers', 'evidence']
const plain = policies.map((): Sum => ({ rulings: 0, asked: 0, guesses: 0, guessesRefused: 0, real: 0, realRefused: 0, addresses: new Set() }))

interface Release { from: number; a: number; to: number; i: number }
const releases: Release[] = []
const N = ip.length
for (let a = 0; a < N; ) {
  let b = a
  while (b < N && ip[b] === ip[a]) b++
  // the traffic as it was
  if (b - a >= 12) {
    const gates = policies.map((p) => new Gate(p, limits))
    for (let i = a; i < b; i++) {
      const e = { t: t[i]!, ok: !!(f[i]! & OK), familiar: !!(f[i]! & FAMILIAR) }
      if (e.t < start) { gates.forEach((g) => g.learn(e)); continue }
      if (e.t >= end) break
      const real = e.ok && !(f[i]! & TAKEOVER), guess = !!(f[i]! & GHOST)
      gates.forEach((g, k) => {
        const s = plain[k]!, through = g.step(e)
        if (guess) { s.guesses++; if (!through) s.guessesRefused++ }
        if (real) { s.real++; if (!through) { s.realRefused++; s.addresses.add(ip[a]!) } }
      })
    }
    gates.forEach((g, k) => { plain[k]!.rulings += g.rulings; plain[k]!.asked += g.asked })
    // places where many people share the address, to break a release there
    if (!(f[a]! & ATTACK)) {
      let free = 0
      for (let i = a; i < b; i++) {
        if (t[i]! < start || t[i]! >= end - 5 * W || t[i]! < free || !(f[i]! & OK)) continue
        const people = new Set<number>(); let ok = 0, all = 0
        for (let j = i; j < b && t[j]! < t[i]! + W; j++) { all++; if (f[j]! & OK) { ok++; people.add(u[j]!) } }
        if (ok >= 15 && people.size >= 10 && ok >= 0.7 * all) { releases.push({ from: t[i]!, a, to: b, i }); free = t[i]! + 24 * 3600 }
      }
    }
  }
  a = b
}

// A broken release: for one window most sign-ins that used to work are denied, then it is rolled back.
// `guesses` adds a guessing run at the same address in the same window, that many tries for every real sign-in.
function breakReleases(guesses: number) {
  const out = policies.map(() => ({ blocked: 0, asked: 0, shutOut: 0, releasesWithShutOut: 0, guessesRefused: 0 }))
  let working = 0, tries = 0
  const shares: number[] = []
  for (const r of releases) {
    const broken = [0.7, 0.85, 1][Math.floor(random() * 3)]!
    const luck = new Map<number, boolean>()
    const gates = policies.map((p) => new Gate(p, limits))
    for (let i = r.a; i < r.i; i++) gates.forEach((g) => g.learn({ t: 0, ok: !!(f[i]! & OK), familiar: !!(f[i]! & FAMILIAR) }))
    const missed = policies.map(() => 0)
    let familiar = 0, denied = 0
    const events: { t: number; ok: boolean; familiar: boolean; guess: boolean }[] = []
    for (let i = r.i; i < r.to && t[i]! < r.from + 4 * W; i++) {
      const worked = !!(f[i]! & OK), down = t[i]! < r.from + W
      if (!luck.has(u[i]!)) luck.set(u[i]!, random() < broken)
      const ok = worked && !(down && luck.get(u[i]!))
      const e = { t: t[i]!, ok, familiar: !!(f[i]! & FAMILIAR), guess: false }
      if (worked && !ok) { denied++; if (e.familiar) familiar++ }
      events.push(e)
      if (down) for (let g = 0; g < guesses; g++) events.push({ t: r.from + Math.floor(random() * W), ok: false, familiar: false, guess: true })
    }
    events.sort((x, y) => x.t - y.t)
    for (const e of events) {
      if (e.ok) working++
      if (e.guess) tries++
      gates.forEach((g, k) => { if (g.step(e)) return; if (e.ok) missed[k]!++; if (e.guess) out[k]!.guessesRefused++ })
    }
    shares.push(familiar / Math.max(1, denied))
    gates.forEach((g, k) => { const o = out[k]!; if (g.rulings > g.asked) o.blocked++; if (g.asked) o.asked++; o.shutOut += missed[k]!; if (missed[k]) o.releasesWithShutOut++ })
  }
  shares.sort((x, y) => x - y)
  return {
    n: releases.length, addresses: new Set(releases.map((r) => ip[r.i])).size, workingSignIns: working, guesses: tries,
    familiarShare: shares.length ? [0, 0.01, 0.05, 0.5, 0.95].map((q) => +shares[Math.floor(q * (shares.length - 1))]!.toFixed(3)) : [],
    ...Object.fromEntries(policies.map((n, k) => [n, out[k]])),
  }
}
const result = {
  part, window: W,
  traffic: Object.fromEntries(policies.map((n, k) => [n, { ...plain[k]!, addresses: plain[k]!.addresses.size }])),
  release: breakReleases(0),
  releaseAndRun: breakReleases(1),
  releaseAndBigRun: breakReleases(4),
}
console.log(JSON.stringify(result, null, 1))
if (process.env.SAVE) writeFileSync(process.env.SAVE, JSON.stringify(result, null, 1) + '\n')
