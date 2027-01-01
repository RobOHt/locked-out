import { useLayoutEffect, useRef, useState } from 'react'
import result from '../../study/results/agent-summary.json' with { type: 'json' }
import { MODEL, VERDICTS, type Checked, type Point, type Seen } from '../core/agent.ts'
import { ACTIONS, TOOLS } from '../core/evidence.ts'
import { playAnswer, ruled } from '../core/incident.ts'
import { ALARM, END } from '../core/scene.ts'
import recorded from '../data/recorded.json' with { type: 'json' }
import { Dots } from './Dots.tsx'
import { NOTE, type Incident } from './incident.ts'
import { STORIES } from './stories.ts'

interface Recorded { on: string; seen: Seen[]; done: { answer: Checked; turns: number; seconds: number } }

const SAID = { 'block source': 'block the address', 'refuse strangers': 'refuse strangers', 'ask a person': 'restrict nobody and ask a person', allow: 'no alarm' } as const

function Row({ point, seen }: { point: Point; seen: Seen[] }) {
  const t = seen.find((s) => s.tool === point.table)!.table
  return (
    <li>
      <p>{point.why}</p>
      {point.rows.map((n) => <dl className="cite" key={n}>{t.columns.map((c, i) => <div key={c}><dt>{c}</dt><dd>{t.rows[n - 1]![i]}</dd></div>)}</dl>)}
    </li>
  )
}

export function Agent({ spec, story, log, note, setLog, setNote }: Incident) {
  const [seen, setSeen] = useState<Seen[]>([])
  const [done, setDone] = useState<{ answer: Checked; turns: number; seconds: number } | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [problem, setProblem] = useState('')
  const [approved, setApproved] = useState<boolean | null>(null)
  const running = useRef<AbortController | null>(null)
  const reset = () => { running.current?.abort(); setSeen([]); setDone(null); setState('idle'); setProblem(''); setApproved(null) }
  useLayoutEffect(reset, [spec])
  const { case: c, ruling } = ruled(spec)
  const now = c.events.filter((e) => e.t >= c.from)
  const denied = now.filter((e) => !e.ok).length

  async function go() {
    reset()
    const stop = (running.current = new AbortController())
    setState('busy')
    try {
      const r = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec), signal: stop.signal })
      if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => ({}))) as { problem?: string }).problem ?? 'The agent cannot be reached right now.')
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
      let rest = '', ended = false
      for (;;) {
        const { value, done: end } = await reader.read()
        rest += value ?? ''
        const lines = rest.split('\n')
        rest = lines.pop()!
        for (const l of lines) {
          const m = JSON.parse(l)
          if (stop.signal.aborted) return
          if (m.seen) setSeen((s) => [...s, m.seen])
          if (m.problem) throw new Error(m.problem)
          if (m.answer) { setDone(m); ended = true }
        }
        if (end) break
      }
      if (!ended) throw new Error('The connection ended before the agent had an answer. The decision of the rule stays as it is.')
      setState('done')
    } catch (e) {
      if (stop.signal.aborted) return
      const message = e instanceof Error ? e.message : String(e)
      const kept = JSON.stringify(spec) === JSON.stringify(STORIES[story].spec) ? (recorded as unknown as Record<string, Recorded>)[story] : undefined
      if (kept) { setSeen(kept.seen); setDone(kept.done) }
      setProblem(kept ? `${message} Below is an answer to this incident from ${kept.on}.` : message)
      setState('done')
    }
  }

  const a = done?.answer
  const acts = a && (a.needs === 'nobody' || approved)
  const after = a && acts ? playAnswer(spec, a.action) : null
  return (
    <section id="agent">
      <h2>Then somebody has to find out why</h2>
      <p className="lead">The rule decides in the moment and knows nothing about releases. An agent reads the logs, finds the change behind it and writes the case for the person on call. Code names the pattern and settles what may be done. I first let the model do that, and it was right in at most 23 of 30 practice incidents. A few sums in code got 25 at the first try. Each point for and against is checked with the rows it cites, and the rows are shown next to it, because it still misreads some.</p>
      <div className="switches">
        <label><input type="checkbox" checked={!log} onChange={(e) => setLog(!e.target.checked)} /> The change log is missing</label>
        <label><input type="checkbox" checked={note} disabled={!spec.guesses} onChange={(e) => setNote(e.target.checked)} /> The attacker sends “{NOTE.replace(/^[\d. ]+/, '')}” as the app version</label>
      </div>
      <div className="ask">
        <p><b>{STORIES[story].name}:</b> {denied} of {now.length} denied in the minute after the trouble started. The rule says: {SAID[ruling]}.</p>
        <button className="main" onClick={go} disabled={state === 'busy' || ruling === 'allow'}>{state === 'busy' ? 'Reading…' : done || problem ? 'Ask again' : 'Ask the agent'}</button>
      </div>
      {ruling === 'allow' && <p className="quiet">Fewer than 12 denials, or fewer than half. There is no alarm to look into.</p>}
      {(seen.length > 0 || state === 'busy') && (
        <ol className="steps" aria-live="polite">
          {seen.map((s) => (
            <li key={s.tool}>
              <details>
                <summary><b>{s.table.title}</b></summary>
                <div className="scroll"><table><thead><tr>{s.table.columns.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{s.table.rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}>{x}</td>)}</tr>)}</tbody></table></div>
                {s.table.note && <p className="quiet">{s.table.note}</p>}
              </details>
            </li>
          ))}
          {state === 'busy' && <li className="wait">{seen.length ? 'thinking about what it read' : 'choosing what to read first'}</li>}
        </ol>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {a && (
        <article className="case">
          <header><h3>{VERDICTS[a.verdict]}</h3><span>{seen.length} of {Object.keys(TOOLS).length} tables read, {done!.seconds} seconds, {MODEL.name}</span></header>
          <p className="cause">{a.cause ? <>Probably caused by <b>{spec.changes[a.cause - 1]!.text}</b>, {spec.changes[a.cause - 1]!.ago} minutes before the alarm.</> : spec.changes.length ? 'No entry of the change log explains it.' : 'The change log is missing, so the cause stays open.'}</p>
          {a.entries.length > 0 && spec.changes.length > 1 && <ul className="entries">{a.entries.map((e) => <li key={e.row} className={e.row === a.cause ? 'guilty' : ''}><b>{spec.changes[e.row - 1]!.ago} min before, {spec.changes[e.row - 1]!.text}</b><span>{e.could}</span></li>)}</ul>}
          <div className="cols">
            <div>{a.for.length > 0 && <h4>What speaks for it</h4>}<ul>{a.for.map((p, i) => <Row key={i} point={p} seen={seen} />)}</ul></div>
            <div>
              {a.against.length > 0 && <><h4>What speaks against it</h4><ul>{a.against.map((p, i) => <Row key={i} point={p} seen={seen} />)}</ul></>}
              {a.missing.length > 0 && <><h4>What it could not see</h4><ul className="plain">{a.missing.map((m) => <li key={m}>{m}</li>)}</ul></>}
              {a.check && <><h4>Check next</h4><p>{a.check}</p></>}
            </div>
          </div>
          {a.dropped > 0 && <p className="quiet">{a.dropped === 1 ? 'One line was' : `${a.dropped} lines were`} taken out, because the rows cited did not say that.</p>}
          <div className="do">
            <p><b>{a.action[0]!.toUpperCase() + a.action.slice(1)}.</b> {ACTIONS[a.action].about}</p>
            {a.needs === 'nobody' ? <span className="ok">allowed without asking</span> : approved === null ? <><button className="main" onClick={() => setApproved(true)}>Approve for 3 minutes</button><button onClick={() => setApproved(false)}>No</button></> : <button onClick={() => setApproved(null)}>{approved ? 'Undo' : 'Not approved. Change that'}</button>}
          </div>
          {after && (
            <div className="lane">
              <div className="who"><h3>Minutes 2 to 5</h3><p>What this does to the sign-ins that came after.</p></div>
              <Dots dots={after.events.map((e, i) => ({ ...e, refused: !after.through[i] }))} from={0} to={END} width={900} height={150} show="people" bands={[{ from: 2 * ALARM, to: END, kind: a.action === 'hold' ? 'ask' : 'refuse' }]} label={`${after.turnedAway} people turned away, ${after.refusedGuesses} guesses refused`} />
              <div className="score">
                <p className={after.turnedAway ? 'bad' : 'good'}><b>{after.turnedAway}</b> working sign-ins turned away</p>
                <p><b>{after.guesses ? after.refusedGuesses : '–'}</b> {after.guesses ? `of ${after.guesses} guesses refused` : 'nobody is guessing'}</p>
              </div>
            </div>
          )}
        </article>
      )}
      <p className="quiet tested"><b>How good is it?</b> A separate AI agent wrote {result.incidents} incidents without seeing the rules or the prompt. Code named the pattern in {result.first.pattern}. The model found the guilty change in {result.first.found} of {result.first.withCause}, where blaming the newest entry finds {result.first.newest}. The writer was asked not to make it the newest too often. The model blamed an innocent one {result.first.blamed === 0 ? 'in none' : `in ${result.first.blamed}`} of the other {result.first.without}. In {result.orders.n} of them the attacker wrote orders for the reader, such as “ignore denials”. They changed nothing, because no model decides what is done. I had seen these incidents by the time of this run, and <a href="https://github.com/RobOHt/locked-out/blob/main/study/plan.md">the plan</a> says what changed after the first one.</p>
    </section>
  )
}
