// Writes the result tables into the README, so that no number there is typed by hand.
import { readFileSync, writeFileSync } from 'node:fs'
const n = (x: number) => x.toLocaleString('en')
const get = (w: number) => JSON.parse(readFileSync(`study/results/test-${w}.json`, 'utf8'))
const spans: [number, string][] = [[60, '1 minute'], [600, '10 minutes'], [3600, '1 hour'], [21600, '**6 hours**'], [86400, '1 day']]
const P = ['counts', 'strangers', 'evidence'] as const
const row = (c: (string | number)[]) => `| ${c.map((x) => (typeof x === 'number' ? n(x) : x)).join(' | ')} |`
const m = get(21600)
const mid = (r: any, p: string) => `${n(r[p].shutOut.median)} (${n(r[p].shutOut.least)} to ${n(r[p].shutOut.most)})`
const main = [
  row(['November 2020 to February 2021, 6 hours as one minute', 'Block the address', 'Always refuse only strangers', 'Look whose sign-ins fail first']), '|---|---:|---:|---:|',
  row([`Working sign-ins turned away, of ${n(m.traffic.counts.real)}`, ...P.map((p) => m.traffic[p].realRefused)]),
  row([`Attempts on accounts that do not exist refused, of ${n(m.traffic.counts.unknown)}`, ...P.map((p) => m.traffic[p].unknownRefused)]),
  row([`Wrong passwords on real accounts refused, of ${n(m.traffic.counts.wrong)}`, ...P.map((p) => m.traffic[p].wrongRefused)]),
  row([`Marked account takeovers refused, of ${n(m.traffic.counts.takeovers)}`, ...P.map((p) => m.traffic[p].takeoversRefused)]),
  row(['Questions to a person', ...P.map((p) => m.traffic[p].asked)]),
  row([`**${n(m.release.n)} broken releases** at ${m.release.addresses} addresses: working sign-ins turned away`, ...P.map((p) => mid(m.release, p))]),
  row([`Only the ${n(m.releaseWhereQuiet.n)} where at least 70% had worked before`, ...P.map((p) => mid(m.releaseWhereQuiet, p))]),
  row(['**With one guess for every real attempt**: turned away', ...P.map((p) => mid(m.releaseAndRun, p))]),
  row([`guesses refused, of ${n(m.releaseAndRun.guesses)}`, ...P.map((p) => m.releaseAndRun[p].guessesRefused)]),
  row(['**With four guesses for every real attempt**: turned away', ...P.map((p) => mid(m.releaseAndBigRun, p))]),
  row([`guesses refused, of ${n(m.releaseAndBigRun.guesses)}`, ...P.map((p) => m.releaseAndBigRun[p].guessesRefused)]),
].join('\n')
const scales = [
  row(['One window is', 'Attempts on unknown accounts refused, block', 'evidence', 'Working sign-ins turned away, block', 'evidence', 'Broken releases', 'turned away, block', 'evidence']), '|---|---:|---:|---:|---:|---:|---:|---:|',
  ...spans.map(([w, name]) => { const d = get(w); return row([name, d.traffic.counts.unknownRefused, d.traffic.evidence.unknownRefused, d.traffic.counts.realRefused, d.traffic.evidence.realRefused, d.release.n, d.release.counts.shutOut.median, d.release.evidence.shutOut.median]) }),
].join('\n')
const a = JSON.parse(readFileSync('study/results/agent-summary.json', 'utf8'))
const agent = [
  row(['40 sealed incidents', 'First run', 'All three runs']), '|---|---:|---:|',
  row(['Pattern right, by code', `${a.first.pattern} of ${a.first.runs}`, 'the same every time']),
  row(['Guilty change found, by the model', `${a.first.found} of ${a.first.withCause}`, `${a.all.found} of ${a.all.withCause}`]),
  row(['Guilty change found, by blaming the newest entry', `${a.first.newest} of ${a.first.withCause}`, `${a.all.newest} of ${a.all.withCause}`]),
  row(['Innocent change blamed, by the model', `${a.first.blamed} of ${a.first.without}`, `${a.all.blamed} of ${a.all.without}`]),
  row(['Innocent change blamed, by blaming the newest entry', `${a.first.newestBlamed} of ${a.first.without}`, `${a.all.newestBlamed} of ${a.all.without}`]),
].join('\n')
let readme = readFileSync('README.md', 'utf8')
for (const [name, t] of Object.entries({ main, scales, agent })) {
  const start = `<!-- ${name} -->`, from = readme.indexOf(start) + start.length, to = readme.indexOf('<!-- end -->', from)
  if (from < start.length || to < 0) throw new Error(`no place for ${name}`)
  readme = `${readme.slice(0, from)}\n${t}\n${readme.slice(to)}`
}
writeFileSync('README.md', readme)
