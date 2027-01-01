import { useState } from 'react'
import { LIMITS, expected, rule, tally } from '../core/gate.ts'
import { pair } from '../core/scene.ts'
import { Dots } from './Dots.tsx'

const { run, calm } = pair()
const sides = [
  { id: 'A', ...calm, what: 'A new app version broke sign-in', who: 'These are people who belong here' },
  { id: 'B', ...run, what: 'Somebody is guessing account names', who: 'These are strangers' },
].map((s) => {
  const w = tally(s.events.map(({ account, ...e }) => (account < 0 ? e : { ...e, account })))
  return { ...s, ...w, usually: Math.round(100 * expected(s.usual)), counts: rule('counts', w, LIMITS, s.usual), evidence: rule('evidence', w, LIMITS, s.usual) }
})

export function Pair() {
  const [picked, pick] = useState('')
  return (
    <section className="pair">
      <h1>{sides[0]!.denied} of {sides[0]!.attempts} sign-ins failed.<br />Which address do you block?</h1>
      <p className="lead">Two shared addresses with the same counts in one minute. At one of them somebody is guessing. At the other a release went wrong, and a block would lock out the people who work there.</p>
      <div className="sides">
        {sides.map((s) => (
          <article key={s.id} className={picked ? (picked === s.id ? 'picked' : 'other') : ''}>
            <header><b>Address {s.id}</b><span>{s.attempts} sign-ins, {s.denied} denied</span></header>
            <Dots dots={s.events} from={0} to={60} show={picked ? 'people' : 'result'} label={`${s.attempts} sign-ins at address ${s.id}, ${s.denied} of them denied`} />
            {!picked ? <button onClick={() => pick(s.id)}>Block address {s.id}</button> : (
              <div className="reveal">
                <h2>{s.what}</h2>
                <p><b>{s.familiarAccounts} of the {s.accounts}</b> denied accounts had signed in before, from this address or with this browser. {s.who}: usually {s.usually} in 100 sign-ins here are that familiar.</p>
                <dl><div><dt>By counts</dt><dd>{s.counts === 'block source' ? 'block the address' : s.counts}</dd></div><div><dt>By evidence</dt><dd>{s.evidence === 'ask a person' ? 'block nobody, ask a person' : 'refuse only strangers'}</dd></div></dl>
              </div>
            )}
          </article>
        ))}
      </div>
      {picked ? (
        <p className="after">{picked === 'B' ? 'That was the right one.' : 'You just locked out an office.'} The counts could not tell you. <span className="key"><i className="full" /> signed in before, here or with this browser</span><span className="key"><i className="ring" /> not seen before</span></p>
      ) : (
        <p className="after"><span className="key"><i className="up" /> worked</span><span className="key"><i className="full" /> denied</span></p>
      )}
      <p className="source">Both come from a <a href="https://github.com/das-group/rba-dataset">public dataset</a> of sign-ins, with six hours shown as one minute. The guessing was in the data. The outage I added, until the counts were the same.</p>
      <p className="source">NoxBastion's response simulator shows the same counts, {sides[0]!.denied} of {sides[0]!.attempts}, for a failed <a href="https://noxbastion.com/#demo/saas/case/0">SSO rollout</a> and suggests a block of 180 seconds. Their page says that this decision uses request counts alone and that <a href="https://noxbastion.com/industries/saas">other signals need a separate review</a>. This is a try at that review. They are careful about blocking too. It needs the customer's approval after at least 72 hours of watching, and in <a href="https://noxbastion.com/website-protection">another example</a> the person on call finds out that the customers share an office network, and blocks nobody.</p>
    </section>
  )
}
