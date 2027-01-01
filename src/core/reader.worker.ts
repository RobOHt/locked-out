import { BadLog, readLog, replay, type Columns, type Meaning } from './log.ts'

self.onmessage = async (m: MessageEvent<{ file: Blob; window: number; columns: Partial<Columns>; meanings: Record<string, Meaning> }>) => {
  const { file, window, columns, meanings } = m.data
  try {
    const { rows, skipped, read, problem } = readLog(await file.text(), columns, meanings)
    self.postMessage({ read, problem, ...(problem ? {} : { result: { ...replay(rows, { window, hold: 3 * window, denied: 12, share: 0.5 }), skipped } }) })
  } catch (e) {
    self.postMessage({ problem: e instanceof BadLog ? e.message : 'The file could not be read.' })
  }
}
