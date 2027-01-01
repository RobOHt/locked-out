import { Agent } from './Agent.tsx'
import { Log } from './Log.tsx'
import { Pair } from './Pair.tsx'
import { Replay } from './Replay.tsx'
import { Study } from './Study.tsx'
import { useIncident } from './incident.ts'

export function App() {
  const incident = useIncident()
  return (
    <>
      <header className="top">
        <a className="name" href="#top"><i aria-hidden /><i aria-hidden />Locked Out</a>
        <nav><a href="#replay">Replay</a><a href="#study">The test</a><a href="#log">Your log</a><a href="https://github.com/RobOHt/locked-out">Code</a></nav>
      </header>
      <main id="top">
        <Pair />
        <Replay {...incident} />
        <Agent {...incident} />
        <Study />
        <Log />
      </main>
      <footer>
        <p>Built by <a href="https://github.com/RobOHt">Robin Zhong</a> as an answer to the question in NoxBastion's job posting for an AI Security Engineer. Not affiliated with NoxBastion, and nothing here comes from their code.</p>
        <p>Sign-ins from the <a href="https://github.com/das-group/rba-dataset">Login Data Set for Risk-Based Authentication</a> by Wiefling, Jørgensen, Thunem and Lo Iacono, CC BY 4.0. Its authors rebuilt the values from real behaviour, so no row is a real person.</p>
      </footer>
    </>
  )
}
