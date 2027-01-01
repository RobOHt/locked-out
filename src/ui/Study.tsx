import main from '../../study/results/test-21600.json' with { type: 'json' }

const n = (x: number) => x.toLocaleString('en')
const RULES = [['counts', 'Block the address'], ['strangers', 'Always refuse only strangers'], ['evidence', 'Look whose sign-ins fail first']] as const
const share = (a: number, b: number) => Math.round((100 * a) / b)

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
  const t = main.traffic, r = main.release, one = main.releaseAndRun, four = main.releaseAndBigRun
  return (
    <section id="study">
      <h2>Tested on 11.7 million sign-ins</h2>
      <p className="lead">A public dataset holds 31 million attempts from a year at a Norwegian sign-in service. I set the rule on three months of it and ran it over the next four. It turns away half as many working sign-ins as a block of the address, and when a release breaks, {share(r.evidence.shutOut.median, r.counts.shutOut.median)} where a block turns away 100.</p>
      <div className="figures">
        <Bars title="Working sign-ins turned away" about="November 2020 to February 2021, the traffic as it was" values={RULES.map(([k]) => t[k].realRefused)} />
        <Bars title="The same when a release breaks" about={`${n(r.n)} outages that I added at ${r.addresses} shared addresses, median of ${r.draws} draws`} values={RULES.map(([k]) => r[k].shutOut.median)} />
        <Bars title="A broken release and a guessing run" about="One guess for every real attempt at the same address" values={RULES.map(([k]) => one[k].shutOut.median)} />
      </div>
      <ul className="limits">
        <li><b>Where the gain comes from.</b> On normal traffic nearly all of it comes from refusing strangers and not the whole address. To look whose sign-ins fail first pays off when a release breaks. The dataset has no outages, so that part rests on the ones I made.</li>
        <li><b>What a block does better.</b> With an outage and a guessing run of the same size, the rule often only asks a person. It refused {share(one.evidence.guessesRefused, one.guesses)}% of the guesses, and a block {share(one.counts.guessesRefused, one.guesses)}%. With four times as many guesses it was {share(four.evidence.guessesRefused, four.guesses)}% and {share(four.counts.guessesRefused, four.guesses)}%.</li>
        <li><b>What is stopped.</b> Of the attempts on accounts that do not exist, it refuses almost as many as a block does, {n(t.evidence.unknownRefused)} and {n(t.counts.unknownRefused)}. Those could not have got in anyway. Of the wrong passwords on real accounts it refuses {n(t.evidence.wrongRefused)}, and a block {n(t.counts.wrongRefused)}. None of the three stopped any of the {t.counts.takeovers} marked account takeovers.</li>
        <li><b>What fools it.</b> Somebody who knows the browser an account uses can pass as familiar. Somebody inside the office who tries colleagues on the usual browser looks like an outage, and the page says so. When a customer changes the identity provider and everybody gets a new account number, they are all strangers and are refused until a person looks. And a slow attacker sets off no alarm.</li>
        <li><b>One unfamiliar sign-in means little.</b> In this data 47 of 100 sign-ins that work are on an address and a browser new to the account. Part of that are new accounts, and for accounts that had been there before it is 28 of 100. That is why new colleagues are still refused during a guessing run.</li>
        <li><b>The clock is stretched.</b> This service is quiet, with 55 sign-ins a minute over 3.5 million addresses, so six hours of it stand for one minute here. The <a href="https://github.com/RobOHt/locked-out#results">results for other lengths</a> are in the code.</li>
      </ul>
    </section>
  )
}
