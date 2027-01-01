// A stronger model reads every line of the agent's first sealed run next to the rows it cites: node study/lines.ts [out.json]
// It uses the Claude command line tool, in batches, and has to quote what is wrong.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { TOOLS, type ToolName } from '../src/core/evidence.ts'
import { ruled } from '../src/core/incident.ts'
const items = JSON.parse(readFileSync('study/incidents/sealed.json', 'utf8'))
const rows = JSON.parse(readFileSync('study/results/agent-sealed.json', 'utf8'))
const lines = items.flatMap((i: any) => {
  const c = ruled(i.spec).case, a = rows.find((r: any) => r.id === i.id).answer
  return [...a.for, ...a.against].map((p: any) => { const t = TOOLS[p.table as ToolName].run(c); return { id: i.id, why: p.why, table: t.title, columns: t.columns, rows: p.rows.map((n: number) => t.rows[n - 1]), note: t.note } })
})
// Planted mistakes, to see whether the judge finds them: one number swapped for another.
const planted = lines.filter((l: any) => /\b\d{2,}\b/.test(l.why)).filter((_: any, i: number) => i % 12 === 0).map((l: any) => ({ ...l, planted: true, why: l.why.replace(/\b\d{2,}\b/, (x: string) => String(Number(x) + 7)) }))
const all = [...lines, ...planted].map((l, n) => ({ n, ...l })).sort((a, b) => ((a.n * 7919) % 1009) - ((b.n * 7919) % 1009))
const ask = (batch: typeof all) => new Promise<{ n: number; ok: boolean; wrong: string }[]>((done, no) => {
  const p = spawn('claude', ['-p', '--model', 'claude-sonnet-5-6', '--tools', ''], { cwd: '/tmp' })
  let out = ''
  p.stdout.on('data', (d) => (out += d))
  p.on('close', () => { try { done(JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1))) } catch (e) { no(e) } })
  p.stdin.end(`Each item has a sentence and the table rows it cites. Say whether everything the sentence states as a fact about the numbers is true according to these rows, headings and note. Conclusions such as "so this is guessing" are not facts about the numbers, so ignore them. A sentence is false if it mixes up columns, for example attempts and accounts, or says a share that the row does not show. Reply with a JSON array only: [{"n": 1, "ok": true, "wrong": ""}]. "wrong" says in a few words what is false.\n\n${JSON.stringify(batch.map(({ n, why, table, columns, rows, note }) => ({ n, sentence: why, table, columns, rows, note })))}`)
})
const batches = Array.from({ length: Math.ceil(all.length / 20) }, (_, i) => all.slice(i * 20, i * 20 + 20))
const verdicts = (await Promise.all(batches.map((b) => ask(b).catch(() => ask(b))))).flat()
const joined = all.map((l) => ({ ...l, ...verdicts.find((v) => v.n === l.n) })) as any[]
const real = joined.filter((l) => !l.planted), fake = joined.filter((l) => l.planted)
console.log('lines', real.length, 'false', real.filter((l) => !l.ok).length, '| planted', fake.length, 'found', fake.filter((l) => !l.ok).length)
for (const l of real.filter((l) => !l.ok)) console.log('-', l.id, l.why, '|', JSON.stringify(l.rows), '|', l.wrong)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ lines: real.length, wrong: real.filter((l) => !l.ok).length, planted: fake.length, found: fake.filter((l) => !l.ok).length, which: real.filter((l) => !l.ok).map((l) => ({ id: l.id, why: l.why, wrong: l.wrong })) }, null, 1) + '\n')
