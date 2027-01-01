import { useMemo, useState } from 'react'
import { APP, type Spec } from '../core/scene.ts'
import { STORIES, type Story } from './stories.ts'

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
