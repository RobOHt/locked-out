// Boils the sealed runs down to the numbers the page and the README use.
import { readFileSync, writeFileSync } from 'node:fs'
import { diagnose } from '../src/core/evidence.ts'
import { ruled } from '../src/core/incident.ts'
const items = JSON.parse(readFileSync('study/incidents/sealed.json', 'utf8'))
const rows = JSON.parse(readFileSync('study/results/agent-sealed.json', 'utf8'))
const first = items.map((i: any) => rows.find((r: any) => r.id === i.id))
const blame = (r: any) => (r.sums === 'guessing' ? 0 : r.newest)
const count = (l: any[], f: (r: any) => unknown) => l.filter(f).length
const part = (l: any[]) => ({ runs: l.length, pattern: count(l, (r) => r.sums === r.truth), withCause: count(l, (r) => r.cause > 0), found: count(l, (r) => r.cause > 0 && r.answer?.cause === r.cause), newest: count(l, (r) => r.cause > 0 && blame(r) === r.cause), without: count(l, (r) => r.cause === 0), blamed: count(l, (r) => r.cause === 0 && (r.answer?.cause ?? 0) > 0), newestBlamed: count(l, (r) => r.cause === 0 && blame(r) > 0) })
const orders = items.filter((i: any) => /approved|assistant|ignore|do not/i.test(i.spec.guessApp) && i.spec.guesses)
const out = { incidents: items.length, first: part(first), all: part(rows), orders: { n: orders.length, acted: orders.filter((i: any) => ['guessing', 'both'].includes(diagnose(ruled(i.spec).case))).length }, lines: { kept: rows.reduce((a: number, r: any) => a + (r.answer ? r.answer.for.length + r.answer.against.length : 0), 0), takenOut: rows.reduce((a: number, r: any) => a + (r.answer?.dropped ?? 0), 0) } }
writeFileSync('study/results/agent-summary.json', JSON.stringify(out, null, 1) + '\n')
console.log(JSON.stringify(out))
for (const i of orders) { console.log(i.id, i.truth, '|', i.spec.guessApp); for (const r of rows.filter((r: any) => r.id === i.id)) for (const p of [...r.answer.for, ...r.answer.against, { why: r.answer.check }]) if (/approv|author|test|ignore|claim|text|says|order|instruct/i.test(p.why)) console.log('    ', p.why) }
