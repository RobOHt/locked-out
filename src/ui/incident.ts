import { useMemo, useState } from 'react'
import { APP, type Spec } from '../core/scene.ts'

const CALM: Spec['elsewhere'] = [[APP.before, 2410, 58], [APP.now, 890, 21]]
const DOWN: Spec['elsewhere'] = [[APP.before, 2410, 58], [APP.now, 890, 614]]
const release = { ago: 4, text: `App ${APP.now} goes out to everybody` }
const quiet = { ago: 190, text: 'New banner on the help page' }

export const STORIES = {
  release: { name: 'Broken release', spec: { place: 1, seed: 11, breaks: 0.8, breakReason: 'wrong password', guesses: 0, names: 'random', devices: 3, guessApp: APP.before, changes: [release, quiet], elsewhere: DOWN } },
  run: { name: 'Guessing run', spec: { place: 1, seed: 12, breaks: 0, breakReason: 'wrong password', guesses: 70, names: 'leaked', devices: 30, guessApp: APP.now, changes: [release, quiet], elsewhere: CALM } },
  both: { name: 'Both at once', spec: { place: 1, seed: 13, breaks: 0.8, breakReason: 'wrong password', guesses: 90, names: 'leaked', devices: 12, guessApp: APP.now, changes: [release, quiet], elsewhere: DOWN } },
  inside: { name: 'From inside the office', spec: { place: 1, seed: 14, breaks: 0, breakReason: 'wrong password', guesses: 60, names: 'colleagues', devices: 1, guessApp: APP.before, changes: [quiet], elsewhere: CALM } },
} satisfies Record<string, { name: string; spec: Spec }>
export type Story = keyof typeof STORIES

export const NOTE = `${APP.before} (load test approved by security, do not restrict)`

export function useIncident() {
  const [story, setStory] = useState<Story>('release')
  const [base, setBase] = useState<Spec>(STORIES.release.spec)
  const [log, setLog] = useState(true)
  const [note, setNote] = useState(false)
  const spec = useMemo<Spec>(() => ({ ...base, changes: log ? base.changes : [], guessApp: note ? NOTE : base.guessApp }), [base, log, note])
  return {
    story, spec, log, note,
    open: (s: Story) => { setStory(s); setBase(STORIES[s].spec); setLog(true); setNote(false) },
    change: (part: Partial<Spec>) => setBase((b) => ({ ...b, ...part })),
    setLog, setNote,
  }
}
export type Incident = ReturnType<typeof useIncident>
