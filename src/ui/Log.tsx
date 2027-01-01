import { useEffect, useRef, useState } from 'react'
import { FIELDS, type Columns, type Field, type Meaning, type Outcome, type Read, type replay } from '../core/log.ts'
import Reader from '../core/reader.worker.ts?worker'

type Result = ReturnType<typeof replay> & { skipped: number }
const n = (x: number) => x.toLocaleString('en')
const NAMES: Record<Outcome['policy'], string> = { counts: 'Block the address', strangers: 'Always refuse only strangers', evidence: 'Look whose sign-ins fail first' }
const LOOKS = [[60, '1 minute'], [600, '10 minutes'], [3600, '1 hour'], [21600, '6 hours']] as const

export function Log() {
  const [file, setFile] = useState<{ name: string; blob: Blob } | null>(null)
  const [look, setLook] = useState(60)
  const [result, setResult] = useState<Result | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [read, setRead] = useState<Read | null>(null)
  const [columns, setColumns] = useState<Partial<Columns>>({})
  const [meanings, setMeanings] = useState<Record<string, Meaning>>({})
  const start = (f: { name: string; blob: Blob }) => { setColumns({}); setMeanings({}); setRead(null); setFile(f) }
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!file) return
    setBusy(true); setProblem(''); setResult(null)
    const w = new Reader()
    w.onmessage = (m: MessageEvent<{ result?: Result; problem?: string; read?: Read }>) => { setBusy(false); setRead(m.data.read ?? null); setResult(m.data.result ?? null); setProblem(m.data.problem ?? ''); w.terminate() }
    w.onerror = () => { setBusy(false); setProblem('The file could not be read.'); w.terminate() }
    w.postMessage({ file: file.blob, window: look, columns, meanings })
    return () => w.terminate()
  }, [file, look, columns, meanings])

  async function sample() {
    const r = await fetch('/sample-log.csv').catch(() => null)
    if (!r?.ok) return setProblem('The sample could not be loaded.')
    setLook(21600)
    start({ name: 'sample-log.csv', blob: await r.blob() })
  }
  const counts = result?.outcomes.find((o) => o.policy === 'counts')
  return (
    <section id="log">
      <h2>Who would you have locked out?</h2>
      <p className="lead">Before you switch blocking on, replay a log you already have. Open a CSV export from Okta, Auth0, Entra ID or your own service. It is read in your browser and sent nowhere.</p>
      <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) start({ name: f.name, blob: f }) }}>
        <button className="main" onClick={() => input.current!.click()}>Open a log</button>
        <button onClick={sample}>Use the sample</button>
        <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) start({ name: f.name, blob: f }); e.target.value = '' }} />
        <label>One window is <select value={look} onChange={(e) => setLook(Number(e.target.value))}>{LOOKS.map(([s, name]) => <option key={s} value={s}>{name}</option>)}</select></label>
      </div>
      {busy && <p className="quiet">Reading {file?.name}…</p>}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {read && (
        <details className="read" open={!result || undefined}>
          <summary>How I read the file</summary>
          <div className="fields">
            {FIELDS.map((f: Field) => <label key={f}>{f === 'device' ? 'browser' : f} <select value={read.columns[f]} onChange={(e) => { const i = Number(e.target.value); setColumns((c) => ({ ...c, [f]: i })) }}><option value={-1}>{f === 'device' ? 'none' : 'choose'}</option>{read.head.map((h, i) => <option key={i} value={i}>{h || `column ${i + 1}`}</option>)}</select></label>)}
          </div>
          {read.results.length > 0 && <div className="fields">{read.results.map((r) => <label key={r.value}>{r.value || 'empty'} ({n(r.count)}) <select value={r.meaning} onChange={(e) => { const m = e.target.value as Meaning; setMeanings((x) => ({ ...x, [r.value]: m })) }}><option>worked</option><option>denied</option><option>left out</option></select></label>)}</div>}
        </details>
      )}
      {read && result && read.noAccount > 0.2 * result.worked && <p className="problem">{n(read.noAccount)} of the {n(result.worked)} sign-ins that worked name no account. Without accounts nobody can be familiar, and the three rules do the same. Choose the right column above.</p>}
      {result && counts && (
        <>
          <p><b>{file!.name}:</b> {n(result.attempts)} sign-ins at {n(result.addresses)} {result.addresses === 1 ? 'address' : 'addresses'}, {n(result.denied)} denied.{result.skipped > 0 && ` ${n(result.skipped)} rows could not be read and are left out.`}{!counts.rulings && ' No address reached 12 denials and half of its sign-ins in one window, so none of the rules would have acted. Try a longer window.'}</p>
          {counts.rulings > 0 && (
            <div className="scroll"><table className="outcomes">
              <thead><tr><th>Rule</th><th>Working sign-ins turned away</th><th>People</th><th>Denied attempts kept out</th><th>Restrictions</th><th>Questions to a person</th></tr></thead>
              <tbody>{result.outcomes.map((o) => <tr key={o.policy} className={o.policy}><th>{NAMES[o.policy]}</th><td>{n(o.turnedAway)}</td><td>{n(o.people)}</td><td>{n(o.deniedRefused)}</td><td>{n(o.rulings - o.asked)}</td><td>{n(o.asked)}</td></tr>)}</tbody>
            </table></div>
          )}
          {counts.worst.length > 0 && <p className="quiet">Blocking by counts hits hardest at {counts.worst.map((w) => `${w.address} (${n(w.turnedAway)})`).join(', ')}. Nobody is familiar at the start of a log, so the first days look worse than they are.</p>}
        </>
      )}
    </section>
  )
}
