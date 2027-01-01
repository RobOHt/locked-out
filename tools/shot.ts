// A picture of the agent section after a run: node tools/shot.ts <url> <story> <file> [wide|phone]
import { chromium } from 'playwright-core'
const [url = '', story = '', file = '', size = 'wide'] = process.argv.slice(2)
const b = await chromium.launch()
const p = await (await b.newContext({ viewport: size === 'phone' ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: size === 'phone' ? 2 : 1 })).newPage()
await p.goto(url)
await p.getByRole('button', { name: story, exact: true }).click()
await p.getByRole('button', { name: 'Ask the agent' }).click()
await p.waitForSelector('.case, .problem', { timeout: 60_000 })
await p.locator('#agent').screenshot({ path: file })
await b.close()
