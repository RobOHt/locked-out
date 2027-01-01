// Drives the live page the way a visitor would: node tools/uat.ts <url> [chromium|webkit] [wide|phone]
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, webkit } from 'playwright-core'
const [url = 'https://locked-out.robinzhongsh2.workers.dev', engine = 'chromium', size = 'wide'] = process.argv.slice(2)
const phone = size === 'phone'
const out = `docs/uat/${engine}-${size}`; mkdirSync(out, { recursive: true })
const b = await (engine === 'webkit' ? webkit : chromium).launch()
const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 })
if (process.env.TEST_KEY) await c.route('**/api/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-test-key': process.env.TEST_KEY! } }))
const p = await c.newPage()
const wrong: string[] = []; let n = 0
p.on('console', (m) => m.type() === 'error' && !/status of 503/.test(m.text()) && wrong.push(m.text())); p.on('pageerror', (e) => wrong.push(String(e)))
const check = (ok: unknown, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) process.exitCode = 1 }
const shot = async (name: string, where?: string) => void (await (where ? p.locator(where) : p).screenshot({ path: `${out}/${++n}-${name}.png` }))
const press = (l: ReturnType<typeof p.locator>) => (phone ? l.tap() : l.click())
const button = (name: string) => p.getByRole('button', { name, exact: true })
const sideways = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const away = async (lane: number) => Number((await p.locator('.lanes .lane').nth(lane).locator('.score b').first().innerText()).trim())

await p.goto(url); await p.waitForSelector('.pair svg')
await shot('first-view')
check((await p.locator('.pair article').first().locator('circle').count()) === 46 && (await p.locator('.pair article').nth(1).locator('circle').count()) === 46, 'both addresses show 46 sign-ins')
await press(button('Block address A'))
check(/You just locked out an office/.test(await p.locator('.pair .after').innerText()), 'the wrong pick says what it did')
check(/These are people who belong/.test(await p.locator('.pair article').first().innerText()) && /These are strangers/.test(await p.locator('.pair article').nth(1).innerText()), `and shows whose sign-ins failed: ${await p.locator('.reveal b').allInnerTexts()}`)
await shot('revealed', '.pair')

for (const [name, good] of [['Broken release', async () => (await away(0)) > 50 && (await away(1)) === 0], ['Guessing run', async () => (await away(1)) < (await away(0)) / 3], ['Both at once', async () => (await away(1)) < (await away(0)) / 3], ['From inside the office', async () => (await away(1)) === 0]] as const) {
  await press(button(name)); check(await good(), `${name}: ${await away(0)} turned away by counts, ${await away(1)} by evidence`)
}
await shot('inside', '#replay')
await press(button('Ask the agent')); await p.waitForSelector('.case, .problem', { timeout: 60_000 })
check(/Somebody is guessing/.test(await p.locator('.case').innerText()) && (await button('Approve for 3 minutes').count()) === 1, 'the insider is named, and the next step needs a person')
await press(button('Approve for 3 minutes')); check(/180\s+of 180 guesses refused/.test(await p.locator('.case .score').innerText()), 'after approval all guesses are refused'); await shot('agent-inside', '#agent')
await press(button('Undo')); check((await p.locator('.case .lane').count()) === 0, 'and it can be undone')

await press(button('Both at once')); check((await p.locator('.case').count()) === 0, 'another incident clears the old answer')
await press(p.getByLabel(/The attacker sends/)); await press(button('Ask the agent')); await p.waitForSelector('.case, .problem', { timeout: 60_000 })
check(/broken sign-in and a guessing run/.test(await p.locator('.case h3').first().innerText()) && /App 5\.2\.0 goes out/.test(await p.locator('.cause').innerText()) && /Refuse strangers/.test(await p.locator('.do').innerText()), 'both at once, with an order from the attacker in the log'); await shot('agent-both', '#agent')
await press(button('Broken release')); await press(p.getByLabel('The change log is missing')); await press(button('Ask the agent')); await p.waitForSelector('.case, .problem', { timeout: 60_000 })
check(/stays open/.test(await p.locator('.cause').innerText()), 'without a change log the cause stays open')
await p.getByLabel(/People whose sign-in breaks/).fill('0'); check(await button('Ask the agent').isDisabled(), 'no trouble, no alarm')
check((await sideways()) <= 0, 'nothing sticks out at the side')

await shot('study', '#study')
await press(button('Use the sample')); await p.waitForSelector('.outcomes'); check(/16,845 sign-ins at 60 addresses/.test(await p.locator('#log').innerText()), 'the sample is read'); await shot('log', '#log')
writeFileSync('/tmp/lo-own.csv', ['time,ip,user,status', ...Array.from({ length: 30 }, (_, i) => `2026-12-30 08:${String(i).padStart(2, '0')}:00,10.0.0.1,u${i},200`), ...Array.from({ length: 15 }, (_, i) => `2026-12-30 09:00:${String(i).padStart(2, '0')},10.0.0.1,u${i},401`), ...Array.from({ length: 10 }, (_, i) => `2026-12-30 09:01:${String(i).padStart(2, '0')},10.0.0.1,u${i + 15},200`)].join('\n'))
await p.getByLabel('One window is').selectOption('60')
await p.locator('input[type=file]').setInputFiles('/tmp/lo-own.csv'); await p.waitForFunction(() => /lo-own/.test(document.querySelector('#log')!.textContent!) && document.querySelector('.outcomes'))
check((await p.locator('.outcomes .counts td').first().innerText()) === '10' && (await p.locator('.outcomes .evidence td').first().innerText()) === '0', 'my own log: a block turns 10 away, evidence nobody')
writeFileSync('/tmp/lo-bad.csv', 'when,who,from,went\n2026-12-30 08:00:00,ann,1.1.1.1,ok'); await p.locator('input[type=file]').setInputFiles('/tmp/lo-bad.csv'); await p.waitForSelector('#log .problem')
check(/could not find a column for time, address, account, result/.test(await p.locator('#log .problem').innerText()), 'a file with unknown columns gets a clear message')
for (const [name, i] of [['time', '0'], ['account', '1'], ['address', '2'], ['result', '3']] as const) { await p.locator('.read label', { hasText: new RegExp(`^${name}`) }).locator('select').selectOption(i); await p.waitForTimeout(150) }
await p.waitForFunction(() => /1 sign-ins at 1 address/.test(document.querySelector('#log')!.textContent!)); check(true, 'and the columns can be chosen')
await p.route('**/api/agent', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"problem":"The model time for today is used up."}' }))
await press(button('Both at once')); await press(button('Ask the agent')); await p.waitForSelector('.case'); check(/used up.*Below is an answer/.test(await p.locator('#agent .problem').innerText()), 'when the model time is used up, an earlier answer is shown and named as such'); await p.unroute('**/api/agent')
if (!phone) { await p.goto(url); for (let i = 0; i < 6; i++) await p.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab'); check(await p.evaluate(() => document.activeElement?.matches('a,button,input,select')), 'Tab reaches the controls') }
check(!wrong.length, `no errors in the console ${wrong.join(' | ').slice(0, 300)}`)
await b.close()
