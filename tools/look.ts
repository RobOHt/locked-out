// A quick look at a page: node tools/look.ts <url> <file.png> [wide|phone] [full]
import { chromium } from 'playwright-core'
const [url = '', file = '/tmp/look.png', size = 'wide', full] = process.argv.slice(2)
const b = await chromium.launch()
const p = await (await b.newContext({ viewport: size === 'phone' ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: size === 'phone' ? 2 : 1 })).newPage()
p.on('console', (m) => m.type() === 'error' && console.log('console', m.text())); p.on('pageerror', (e) => console.log('error', String(e)))
await p.goto(url); await p.waitForTimeout(700)
console.log('sideways', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth))
await p.screenshot({ path: file, fullPage: full === 'full' }); await b.close()
