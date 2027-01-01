import { useMemo } from 'react'
import { LIMITS, type Policy } from '../core/gate.ts'
import { play } from '../core/incident.ts'
import { ALARM, END, type Spec } from '../core/scene.ts'
import { Dots } from './Dots.tsx'
import type { Incident } from './incident.ts'
import { STORIES, type Story } from './stories.ts'

const LANES: { policy: Policy; name: string; about: string }[] = [
  { policy: 'counts', name: 'By counts', about: 'My stand-in for a rule that counts. It blocks the address when 12 or more sign-ins, and at least half, are denied in a minute.' },
  { policy: 'evidence', name: 'By evidence', about: 'Waits for the same alarm, then looks whose sign-ins fail. It refuses strangers or asks a person. Accounts that signed in before, here or with this browser, always get through.' },
]

export function Lane({ spec, policy, name, about }: { spec: Spec; policy: Policy; name: string; about: string }) {
  const r = useMemo(() => play(spec, policy), [spec, policy])
  const guesses = r.events.filter((e) => e.guess).length
  return (
    <div className="lane">
      <div className="who"><h3>{name}</h3><p>{about}</p></div>
      <Dots dots={r.events.map((e, i) => ({ ...e, refused: !r.through[i] }))} from={0} to={END} width={900} height={150} show="people" bands={r.bands} label={`${name}: ${r.turnedAway} people turned away, ${r.refusedGuesses} guesses refused`} />
      <div className="score">
        <p className={r.turnedAway ? 'bad' : 'good'}><b>{r.turnedAway}</b> working sign-ins turned away</p>
        <p><b>{guesses ? r.refusedGuesses : '–'}</b> {guesses ? `of ${guesses} guesses refused` : 'nobody is guessing'}</p>
        <p className="said">{r.said}</p>
      </div>
    </div>
  )
}

export function Replay({ story, spec, open, change }: Incident) {
  return (
    <section id="replay">
      <h2>Five minutes at one address</h2>
      <p className="lead">The sign-ins come from five busy stretches at one shared address in the dataset, with six hours shown as one minute. I added the trouble. It starts after one minute, and a broken release is rolled back a minute later. A block lasts {LIMITS.hold / 60} minutes.</p>
      <div className="tabs" role="group" aria-label="What goes wrong">
        {(Object.keys(STORIES) as Story[]).map((s) => <button key={s} aria-pressed={s === story} onClick={() => open(s)}>{STORIES[s].name}</button>)}
      </div>
      <div className="sliders">
        <label>People whose sign-in breaks <b>{Math.round(spec.breaks * 100)}%</b><input type="range" min={0} max={100} step={5} value={Math.round(spec.breaks * 100)} onChange={(e) => change({ breaks: Number(e.target.value) / 100 })} /></label>
        <label>Guesses per minute <b>{spec.guesses}</b><input type="range" min={0} max={200} step={5} value={spec.guesses} onChange={(e) => change({ guesses: Number(e.target.value) })} /></label>
        <label>They guess <select value={spec.names} onChange={(e) => change({ names: e.target.value as Spec['names'] })}><option value="random">made up names</option><option value="leaked">a leaked list</option><option value="colleagues">accounts of this office</option></select></label>
      </div>
      <div className="lanes">
        {LANES.map((l) => <Lane key={l.policy} spec={spec} {...l} />)}
        <p className="axis"><span>0:00</span><span style={{ left: `${(100 * ALARM) / END}%` }}>1:00 trouble starts</span><span style={{ left: '40%' }}>2:00 rollback</span><span className="end">5:00</span></p>
      </div>
      <p className="after"><span className="key"><i className="full" /> signed in before, here or with this browser</span><span className="key"><i className="ring" /> not seen before</span><span className="key"><i className="away" /> would have worked, but the rule turned it away</span><span className="key">Above the line: worked. Below: denied.</span></p>
    </section>
  )
}
