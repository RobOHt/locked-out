// Keeps one answer of the live agent for each of the four stories, for the days on which the model time is used up.
import { writeFileSync } from 'node:fs'
import { STORIES } from '../src/ui/stories.ts'
const url = 'https://locked-out.robinzhongsh2.workers.dev', out: Record<string, unknown> = {}
for (const [name, { spec }] of Object.entries(STORIES)) {
  const r = await fetch(`${url}/api/agent`, { method: 'POST', headers: { origin: url, 'content-type': 'application/json', 'x-test-key': process.env.TEST_KEY ?? '' }, body: JSON.stringify(spec) })
  const lines = (await r.text()).trim().split('\n').map((l) => JSON.parse(l)), end = lines.at(-1)
  if (!end.answer) throw new Error(`${name}: ${end.problem}`)
  out[name] = { on: new Date().toISOString().slice(0, 10), seen: lines.filter((l) => l.seen).map((l) => l.seen), done: end }
}
writeFileSync('src/data/recorded.json', JSON.stringify(out) + '\n')
console.log(Object.keys(out).join(', '))
