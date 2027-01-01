import { BadLog, readLog, replay } from './log.ts'

self.onmessage = async (m: MessageEvent<{ file: Blob; window: number }>) => {
  try {
    const { rows, skipped } = readLog(await m.data.file.text())
    const window = m.data.window
    self.postMessage({ result: { ...replay(rows, { window, hold: 3 * window, denied: 12, share: 0.5 }), skipped } })
  } catch (e) {
    self.postMessage({ problem: e instanceof BadLog ? e.message : 'The file could not be read.' })
  }
}
