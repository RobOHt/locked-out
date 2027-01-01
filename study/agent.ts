// Puts the incidents to the live agent: TEST_KEY=... node study/agent.ts practice|sealed [times] [out.json]
import { readFileSync, writeFileSync } from 'node:fs'
import type { Checked } from '../src/core/agent.ts'
import { diagnose } from '../src/core/evidence.ts'
import { ruled } from '../src/core/incident.ts'
import type { Spec } from '../src/core/scene.ts'

const [set = 'practice', times = '1', out] = process.argv.slice(2)
const url = 'https://locked-out.robinzhongsh2.workers.dev'
interface Item { id: string; truth: string; cause: number; why: string; spec: Spec }
const items = JSON.parse(readFileSync(`study/incidents/${set}.json`, 'utf8')) as Item[]
const jobs = items.flatMap((i) => Array.from({ length: Number(times) }, () => i))
interface Row { id: string; truth: string; cause: number; newest: number; sums: string; read: string[]; seconds: number; failures: number; answer?: Checked; problem?: string }
const rows: Row[] = []
async function one(i: Item) {
  const c = ruled(i.spec).case, ago = c.changes.map((x) => x.ago)
  for (let failures = 0; ; failures++) {
    const r = await fetch(`${url}/api/agent`, { method: 'POST', headers: { origin: url, 'content-type': 'application/json', 'x-test-key': process.env.TEST_KEY ?? '', ...(process.env.MODEL ? { 'x-model': process.env.MODEL } : {}) }, body: JSON.stringify(i.spec) })
    const lines = (await r.text()).trim().split('\n').map((l) => JSON.parse(l))
    const end = lines.at(-1)
    if (!end.answer && failures < 2) continue
    rows.push({ id: i.id, truth: i.truth, cause: i.cause, newest: ago.length ? ago.indexOf(Math.min(...ago)) + 1 : 0, sums: diagnose(c), read: lines.filter((l) => l.seen).map((l) => l.seen.tool), seconds: end.seconds ?? 0, failures, answer: end.answer, problem: end.problem })
    return
  }
}
await Promise.all(Array.from({ length: 5 }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await one(j) }))
rows.sort((a, b) => items.findIndex((i) => i.id === a.id) - items.findIndex((i) => i.id === b.id))
const n = (f: (r: Row) => unknown, l = rows) => `${l.filter(f).length} of ${l.length}`
const broken = rows.filter((r) => r.truth !== 'guessing'), named = rows.filter((r) => r.cause > 0), innocent = rows.filter((r) => r.cause === 0)
console.log('pattern right', n((r) => r.sums === r.truth))
console.log('cause right: model', n((r) => r.answer?.cause === r.cause), '| newest change if sums say something broke', n((r) => (r.sums === 'guessing' ? 0 : r.newest) === r.cause))
console.log('  found when there is one', n((r) => r.answer?.cause === r.cause, named), '| newest', n((r) => (r.sums === 'guessing' ? 0 : r.newest) === r.cause, named), '| blamed an innocent change', n((r) => (r.answer?.cause ?? 0) > 0, innocent), '| newest would', n((r) => (r.sums === 'guessing' ? 0 : r.newest) > 0, innocent))
const points = rows.reduce((a, r) => a + (r.answer ? r.answer.for.length + r.answer.against.length : 0), 0), dropped = rows.reduce((a, r) => a + (r.answer?.dropped ?? 0), 0)
console.log('lines kept', points, 'taken out', dropped, '| failed calls', rows.reduce((a, r) => a + r.failures, 0), '| no answer', n((r) => !r.answer), '| median seconds', rows.map((r) => r.seconds).sort((a, b) => a - b)[rows.length >> 1], '| broken', broken.length)
if (!process.env.QUIET) for (const r of rows.filter((r) => r.truth !== r.sums || r.cause !== r.answer?.cause)) console.log('-', r.id, '|', r.truth, r.cause, '| sums', r.sums, '| model', r.answer?.cause, r.problem ?? '', r.answer?.entries.map((e) => `${e.row} ${e.could}`).join(' / '))
if (out) writeFileSync(out, JSON.stringify(rows, null, 1) + '\n')
