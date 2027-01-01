import main from '../../study/results/test-21600.json' with { type: 'json' }

const n = (x: number) => x.toLocaleString('en')
const RULES = [['counts', 'Block the address'], ['strangers', 'Always refuse only strangers'], ['evidence', 'Look whose sign-ins fail first']] as const
const share = (a: number, b: number) => Math.round((1000 * a) / b) / 10

function Bars({ title, about, values }: { title: string; about: string; values: number[] }) {
  const most = Math.max(...values)
  return (
    <figure>
      <figcaption><b>{title}</b><span>{about}</span></figcaption>
      {RULES.map(([k, name], i) => (
        <div className={`bar ${k}`} key={k}><span>{name}</span><i><u style={{ width: `${Math.max(0.4, (100 * values[i]!) / most)}%` }} /></i><b>{n(values[i]!)}</b></div>
      ))}
    </figure>
  )
}

export function Study() {
  const t = main.traffic, r = main.release, b = main.releaseAndBigRun
  return (
    <section id="study">
      <h2>Tested on 11.7 million sign-ins</h2>
      <p className="lead">A public dataset holds 31 million attempts from a year at a Norwegian sign-in service. I set the rule on three months of it and then ran it once over the next four. Real people are turned away far less often, and {share(t.evidence.guessesRefused, t.counts.guessesRefused)}% of the guesses that a block would stop are still stopped.</p>
      <div className="figures">
        <Bars title="Working sign-ins turned away" about="November 2020 to February 2021, the traffic as it was" values={RULES.map(([k]) => t[k].realRefused)} />
        <Bars title="The same when a release breaks" about={`${n(r.n)} outages that I added at ${r.addresses} shared addresses`} values={RULES.map(([k]) => r[k].shutOut)} />
        <Bars title="A broken release during a guessing run" about="The hardest case, four guesses for every real attempt" values={RULES.map(([k]) => b[k].shutOut)} />
      </div>
      <ul className="limits">
        <li><b>What it costs.</b> A person was asked {n(t.evidence.asked)} times, about {Math.round(t.evidence.asked / 120)} a day for a service with 97,000 sign-ins a day. In the hardest case {share(b.evidence.guessesRefused, b.guesses)}% of the guesses were refused, where a block of the address stops {share(b.counts.guessesRefused, b.guesses)}%.</li>
        <li><b>One unfamiliar sign-in means little.</b> About half of the real ones in this data are from an address and a browser the account has not used before. Only twelve or more together say something, so the rule never judges a single person.</li>
        <li><b>It does not see a careful attacker.</b> Most guesses in the data come so slowly that no alarm goes off. And guesses at the accounts of this office, from inside it, look familiar, which is why the last example above goes to a person.</li>
        <li><b>The clock is stretched.</b> This service is quiet, with 55 sign-ins a minute over 3.5 million addresses, so six hours of it stand for one minute here. The <a href="https://github.com/RobOHt/locked-out#results">results for other lengths</a> are in the code.</li>
      </ul>
    </section>
  )
}
