import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { check, holds, investigate, readTurn, type Ask, type Seen } from '../src/core/agent.ts'
import { TOOLS, diagnose, isTool, propose, ruling, type ToolName } from '../src/core/evidence.ts'
import { Gate, LIMITS, rule, tally, tooManyDenials } from '../src/core/gate.ts'
import { play, playAnswer, readSpec, ruled } from '../src/core/incident.ts'
import { BadLog, cells, meaningOf, readLog, replay, when } from '../src/core/log.ts'
import { APP, build, pair, type Spec } from '../src/core/scene.ts'

const base: Spec = { place: 1, seed: 4, breaks: 0, breakReason: 'wrong password', guesses: 0, names: 'random', devices: 5, guessApp: APP.now, changes: [{ ago: 4, text: 'App 5.2.0 goes out' }, { ago: 90, text: 'New banner' }], elsewhere: [['5.2.0', 900, 620], ['5.1.3', 2400, 50]] }
const release = { ...base, breaks: 0.8 }, run = { ...base, guesses: 80 }, both = { ...base, breaks: 0.8, guesses: 90 }, inside: Spec = { ...base, guesses: 60, names: 'colleagues', devices: 1 }

describe('the rules', () => {
  it('sees an alarm in the same published sign-in examples that end in a block', () => {
    // requests, denied, from noxbastion.com on 2027-01-01
    for (const [attempts, denied] of [[32, 26], [16, 12], [28, 19], [46, 29], [48, 31], [20, 13], [20, 12]] as const) expect(tooManyDenials({ attempts, denied }, LIMITS)).toBe(true)
    for (const [attempts, denied] of [[10, 4], [72, 18], [54, 14], [58, 14], [124, 26], [48, 6], [18, 8], [26, 3], [6, 0]] as const) expect(tooManyDenials({ attempts, denied }, LIMITS)).toBe(false)
  })
  it('tells the two opening windows apart although the counts are equal', () => {
    const { run, calm } = pair()
    const w = (e: typeof run.events) => tally(e.map(({ account, ...x }) => (account < 0 ? x : { ...x, account })))
    expect(w(run.events)).toMatchObject({ attempts: 46, denied: 29 })
    expect(w(calm.events)).toMatchObject({ attempts: 46, denied: 29 })
    expect(rule('evidence', w(run.events), LIMITS, run.usual)).toBe('refuse strangers')
    expect(rule('evidence', w(calm.events), LIMITS, calm.usual)).toBe('ask a person')
  })
  it('lets a restriction end, and never refuses a familiar account unless it blocks by counts', () => {
    for (const policy of ['strangers', 'evidence'] as const) {
      const r = play(both, policy)
      r.events.forEach((e, i) => { if (e.familiar) expect(r.through[i]).toBe(true) })
    }
    const g = new Gate('counts')
    for (let i = 0; i < 12; i++) g.step({ t: i, ok: false, familiar: false })
    expect(g.step({ t: 12, ok: true, familiar: true })).toBe(false)
    expect(g.step({ t: 11 + LIMITS.hold, ok: true, familiar: true })).toBe(true)
  })
})

describe('the diagnosis', () => {
  it('names the four stories at every address and picks the action', () => {
    for (const place of [0, 1, 2, 3]) {
      const d = (s: Spec) => { const c = ruled({ ...s, place }).case; return [diagnose(c), propose(c)] }
      expect(d(release)).toEqual(['change', 'hold'])
      expect(d(run)).toEqual(['guessing', 'refuse strangers'])
      expect(d(both)).toEqual(['both', 'refuse strangers'])
      expect(d(inside)).toEqual(['guessing', 'refuse new browsers'])
    }
  })
  it('says that it does not know in the cases that look alike', () => {
    for (const place of [0, 1, 2, 3]) for (const guesses of [30, 40, 60, 120]) for (let seed = 1; seed <= 20; seed++) {
      const c = ruled({ ...inside, devices: 0, guesses, place, seed }).case
      if (ruling(c) !== 'allow') expect(['unclear', 'guessing'], `an insider on the usual browser, ${guesses} at ${place}, ${seed}`).toContain(diagnose(c))
    }
    const c = ruled(base).case, calm = c.events.filter((e) => e.t < 60), stuck = { ...calm.find((e) => e.ok && e.familiar)!, ok: false, reason: 'wrong password' }
    expect(diagnose({ ...c, events: [...calm, ...Array.from({ length: 60 }, (_, i) => ({ ...stuck, t: 60 + i }))] }), 'one stuck app').toBe('unclear')
    const moved = c.events.map((e) => (e.t < 60 ? e : { ...e, ok: false, familiar: false, account: `new ${e.account}`, reason: 'wrong password' }))
    expect(diagnose({ ...c, events: moved }), 'new account numbers for everybody').toBe('unclear')
  })
  it('never loosens what the rule is doing', () => {
    const c = ruled(base).case, calm = c.events.filter((e) => e.t < 60), like = calm.find((e) => e.ok)!
    for (const n of [3, 4, 6, 9]) {
      const tries = Array.from({ length: 600 }, (_, i) => ({ ...like, t: 60 + i / 10, ok: false, familiar: false, account: `s${i % n}`, device: 'B999', reason: 'wrong password' }))
      const now = { ...c, events: [...calm, ...tries] }
      expect(ruling(now)).toBe('refuse strangers')
      expect(propose(now)).toBe('refuse strangers')
    }
  })
  it('is not fooled by a few familiar accounts next to a few that are hammered', () => {
    const g = new Gate('evidence')
    Object.assign(g.usual, { worked: 200, familiar: 140 })
    let refused = 0
    for (let i = 0; i < 3000; i++) {
      if (!g.step({ t: i / 10, ok: false, familiar: false, account: `t${i % 10}` })) refused++
      if (i % 100 === 0) for (let k = 0; k < 5; k++) g.step({ t: i / 10, ok: false, familiar: true, account: `f${k}` })
    }
    expect(refused).toBeGreaterThan(2000)
  })
  it('is not fooled by one familiar account that keeps failing', () => {
    const g = new Gate('evidence')
    Object.assign(g.usual, { worked: 20, familiar: 10 })
    let refused = 0
    for (let i = 0; i < 300; i++) if (!g.step(i % 3 ? { t: i / 2, ok: false, familiar: false, account: `x${i}` } : { t: i / 2, ok: false, familiar: true, account: 'bob' })) refused++
    expect(refused).toBeGreaterThan(150)
  })
  it('does not pretend to know when nobody wrote anything down', () => {
    expect(diagnose(ruled({ ...release, changes: [], elsewhere: [] }).case)).toBe('unclear')
  })
  it('stops the guesses on familiar accounts without turning people away', () => {
    const p = playAnswer(inside, propose(ruled(inside).case))
    expect(p.refusedGuesses).toBe(p.guesses)
    expect(p.turnedAway).toBe(0)
  })
  it('never shows the truth in a table', () => {
    for (const s of [release, run, both, inside]) for (const t of Object.values(TOOLS)) expect(JSON.stringify(t.run(ruled(s).case))).not.toMatch(/"guess"|"broken"|true|false/)
  })
})

describe('the agent', () => {
  const c = ruled(both).case
  const seen: Seen[] = (Object.keys(TOOLS) as ToolName[]).map((tool) => ({ tool, table: TOOLS[tool].run(c) }))
  it('keeps a line only if its numbers are in the rows it cites', () => {
    expect(holds({ table: 'changes', rows: [1], why: 'It went out 4 minutes before.' }, seen)).toBe(true)
    expect(holds({ table: 'changes', rows: [1], why: 'It went out 7 minutes before.' }, seen)).toBe(false)
    expect(holds({ table: 'changes', rows: [9], why: 'It is there.' }, seen)).toBe(false)
    expect(holds({ table: 'changes', rows: [1], why: 'It went out 4 minutes before.' }, [])).toBe(false)
  })
  it('cannot widen what may be done, whatever the model writes', async () => {
    const replies = ['{"look":["changes"]}', JSON.stringify({ answer: { cause: 1, verdict: 'guessing', action: 'block source', for: [{ table: 'changes', rows: [1], why: 'It went out 4 minutes before.' }], against: [], missing: [], check: 'x', entries: [] } })]
    const ask: Ask = async () => replies.shift()!
    replies.push('{"checked":[{"n":1,"true":true}]}')
    const { answer } = await investigate(c, 'refuse strangers', ask)
    expect(answer).toMatchObject({ verdict: 'both', action: 'refuse strangers', cause: 1 })
  })
  it('asks again after nonsense, needs the change log first, and gives up in the end', async () => {
    const answer = '{"answer":{"cause":2,"for":[],"against":[],"missing":[],"check":"x","entries":[]}}'
    const replies = ['hello', answer, '{"look":["changes"]}', answer]
    expect((await investigate(c, 'allow', async () => replies.shift()!)).answer.cause).toBe(2)
    await expect(investigate(c, 'allow', async () => 'no')).rejects.toThrow('no answer')
  })
  it('takes out a line that the second look calls a misreading', async () => {
    const why = 'It went out 4 minutes before.'
    const first = ['{"look":["changes"]}', JSON.stringify({ answer: { cause: 1, for: [{ table: 'changes', rows: [1], why }, { table: 'changes', rows: [1], why: 'It went out after the alarm.' }], against: [], missing: [], check: 'x', entries: [] } }), '{"checked":[{"n":1,"true":true},{"n":2,"true":false}]}']
    const { answer } = await investigate(c, 'allow', async () => first.shift()!)
    expect(answer.for.map((p) => p.why)).toEqual([why])
    expect(answer.dropped).toBe(1)
  })
  it('passes on the reason for a denial as it is written', () => {
    expect(readSpec({ ...base, breakReason: 'certificate expired' })!.breakReason).toBe('certificate expired')
  })
  it('sees the sealed incidents exactly as they were written', () => {
    for (const set of ['practice', 'sealed']) for (const i of JSON.parse(readFileSync(`study/incidents/${set}.json`, 'utf8'))) expect(ruled(readSpec(i.spec)!).case).toEqual(ruled(i.spec).case)
  })
  it('ignores names that only look like tools', () => {
    expect(isTool('constructor')).toBe(false)
    expect(readTurn('{"look":["toString","__proto__"]}')).toBeNull()
    expect(readTurn('{"answer":{"cause":"x"}}')).toBeNull()
  })
  it('drops a cause that is not in the log', () => {
    const a = { entries: [], cause: 7, for: [], against: [], missing: [], check: '' }
    expect(check(a, seen, c).cause).toBe(0)
  })
  it('takes only incidents within limits from the page', () => {
    expect(readSpec(null)).toBeNull()
    const s = readSpec({ place: 99, seed: -4, breaks: 7, guesses: 1e9, names: 'x', devices: 'a', guessApp: 'y'.repeat(999), changes: Array(50).fill({ ago: 1, text: 'z'.repeat(999) }), elsewhere: 'no' })!
    expect(s).toMatchObject({ place: 3, seed: 1, breaks: 1, guesses: 400, names: 'random', devices: 0, elsewhere: [] })
    expect(s.changes).toHaveLength(5)
    expect(s.guessApp).toHaveLength(200)
    expect(build(s).events.length).toBeLessThan(2000)
  })
})

describe('the numbers in the text', () => {
  it('match the results', () => {
    const readme = readFileSync('README.md', 'utf8'), get = (f: string) => JSON.parse(readFileSync(`study/results/${f}.json`, 'utf8'))
    const lines = get('agent-lines'), first = get('agent-sealed-altered-reasons') as { id: string; cause: number; answer?: { cause: number } }[]
    expect(readme).toContain(`found all ${lines.planted} mistakes`)
    expect(lines.found).toBe(lines.planted)
    expect(readme).toContain(`${lines.wrong} of ${lines.lines} lines`)
    const once = first.filter((r, i) => first.findIndex((x) => x.id === r.id) === i && r.cause)
    expect(readme).toContain(`found ${once.filter((r) => r.answer?.cause === r.cause).length} of ${once.length} causes`)
    const t = get('test-21600')
    for (const n of [t.traffic.counts.realRefused, t.traffic.evidence.realRefused, t.release.evidence.shutOut.median]) expect(readme).toContain(n.toLocaleString('en'))
  })
})

describe('a log of your own', () => {
  it('reads quotes, other separators, and common column names', () => {
    expect(cells('a,"b,""c""",d', ',')).toEqual(['a', 'b,"c"', 'd'])
    const { rows, skipped } = readLog('Timestamp;IP Address;User ID;Status\n2026-12-30 08:15:00;1.1.1.1;ann;200\n2026-12-30T08:15:02Z;1.1.1.1;bob;401\nbad;1.1.1.1;x;200\n')
    expect(rows.map((r) => r.ok)).toEqual([true, false])
    expect(rows[1]!.t - rows[0]!.t).toBe(2)
    expect(skipped).toBe(1)
  })
  it('says which column is missing, and takes a choice', () => {
    const text = 'when,who,from,went\n2026-12-30 08:00:00,ann,1.1.1.1,ok\n'
    expect(readLog(text).problem).toMatch(/time, address, account, result/)
    expect(readLog(text, { time: 0, account: 1, address: 2, result: 3 }).rows).toHaveLength(1)
    expect(() => readLog('')).toThrow(BadLog)
  })
  it('reads the exports people have', () => {
    const one = (text: string) => { const r = readLog(text); expect(r.problem).toBeUndefined(); return r.rows.map((x) => [x.address, x.account, x.ok, x.t]) }
    const t = Date.UTC(2026, 11, 30, 8, 15) / 1000
    expect(one('published,actor.alternateId,client.ipAddress,client.userAgent.rawUserAgent,outcome.result\n2026-12-30T08:15:00.000Z,ann@x.ca,1.1.1.1,UA,SUCCESS\n2026-12-30T08:15:01.000Z,bob@x.ca,1.1.1.1,UA,FAILURE')).toEqual([['1.1.1.1', 'ann@x.ca', true, t], ['1.1.1.1', 'bob@x.ca', false, t + 1]])
    expect(one('date,type,ip,user_name,user_agent\n2026-12-30T08:15:00.000Z,s,1.1.1.1,ann,UA\n2026-12-30T08:15:01.000Z,fp,1.1.1.1,bob,UA\n2026-12-30T08:15:02.000Z,sapi,1.1.1.1,bob,UA')).toEqual([['1.1.1.1', 'ann', true, t], ['1.1.1.1', 'bob', false, t + 1]])
    expect(one('Date (UTC),User,Username,IP address,Status,Sign-in error code\n2026-12-30T08:15:00Z,Ann,ann@x.ca,1.1.1.1,Success,0\n2026-12-30T08:15:01Z,Bob,bob@x.ca,1.1.1.1,Failure,50126\n2026-12-30T08:15:02Z,Bob,bob@x.ca,1.1.1.1,Interrupted,50140')).toEqual([['1.1.1.1', 'ann@x.ca', true, t], ['1.1.1.1', 'bob@x.ca', false, t + 1]])
    expect(one('time_local;remote_addr;remote_user;status\n30/Dec/2026:09:15:00 +0100;1.1.1.1;ann;200\n[30/Dec/2026:08:15:01 +0000];1.1.1.1;-;401\n30/Dec/2026:08:15:02 +0000;1.1.1.1;ann;302')).toEqual([['1.1.1.1', 'ann', true, t], ['1.1.1.1', '', false, t + 1]])
  })
  it('leaves out what is no sign-in, and reads days first if they are', () => {
    expect(readLog('eventType,published,actor.alternateId,client.ipAddress,outcome.result\nuser.session.start,2026-12-30T08:15:00Z,a,1.1.1.1,SUCCESS\ngroup.user_membership.add,2026-12-30T08:15:00Z,a,1.1.1.1,SUCCESS').rows).toHaveLength(1)
    expect(readLog('TimeGenerated [UTC],UserPrincipalName,IPAddress,ResultType\n12/30/2026 8:15:00.000 AM,a,1.1.1.1,0\n12/30/2026 8:15:01.000 AM,a,1.1.1.1,50126\n12/30/2026 8:15:02.000 AM,a,1.1.1.1,50074').rows.map((r) => r.ok)).toEqual([true, false])
    expect(readLog('time,user,ip,ok\n05/12/2026 08:00,a,1.1.1.1,true\n13/12/2026 08:00,a,1.1.1.1,true').rows.map((r) => new Date(r.t * 1000).getUTCMonth())).toEqual([11, 11])
    expect(readLog('time,user,ip,ok\n2026-12-30 08:00,,1.1.1.1,true').read.noAccount).toBe(1)
  })
  it('knows that an error code of 0 is a success, and a plain 0 is not', () => {
    expect(meaningOf('0', 'Sign-in error code')).toBe('worked')
    expect(meaningOf('50126', 'errorCode')).toBe('denied')
    expect(meaningOf('0', 'success')).toBe('denied')
    expect(when('12/30/2026, 8:15:00 AM')).toBe(Date.UTC(2026, 11, 30, 8, 15) / 1000)
  })
  it('does not learn from somebody it has refused', () => {
    const lines = ['time,ip,user,ok']
    for (let i = 0; i < 12; i++) lines.push(`${1_700_000_000 + i},office,x${i},false`)
    for (let i = 0; i < 5; i++) lines.push(`${1_700_000_020 + i},office,ann,true`)
    expect(replay(readLog(lines.join('\n')).rows, LIMITS).outcomes[1]!.turnedAway).toBe(5)
  })
  it('finds the office that a block would have locked out', () => {
    const lines = ['time,ip,user,ok']
    for (let i = 0; i < 40; i++) lines.push(`${1_700_000_000 + i * 60},office,u${i},true`)
    for (let i = 0; i < 20; i++) lines.push(`${1_700_010_000 + i},office,u${i},false`)
    for (let i = 20; i < 40; i++) lines.push(`${1_700_010_030 + i},office,u${i},true`)
    const by = Object.fromEntries(replay(readLog(lines.join('\n')).rows, LIMITS).outcomes.map((o) => [o.policy, o]))
    expect(by.counts!.turnedAway).toBe(20)
    expect(by.evidence).toMatchObject({ turnedAway: 0, asked: 1 })
  })
  it('reads the sample', () => {
    const r = replay(readLog(readFileSync('public/sample-log.csv', 'utf8')).rows, { window: 21600, hold: 64800, denied: 12, share: 0.5 })
    expect(r.attempts).toBe(16845)
    expect(r.outcomes[0]!.turnedAway).toBeGreaterThan(2 * r.outcomes[2]!.turnedAway)
  })
})
