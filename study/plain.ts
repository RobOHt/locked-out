// How often the sums alone name the pattern: node study/plain.ts practice|sealed
import { readFileSync } from 'node:fs'
import { diagnose, propose, sums } from '../src/core/evidence.ts'
import { playAnswer, ruled } from '../src/core/incident.ts'
const items = JSON.parse(readFileSync(`study/incidents/${process.argv[2] ?? 'practice'}.json`, 'utf8'))
let right = 0, newest = 0, away = 0, guesses = 0, refused = 0
for (const i of items) {
  const c = ruled(i.spec).case, p = diagnose(c)
  if (p === i.truth) right++
  else console.log('-', i.id, '|', i.truth, '→', p, propose(c), JSON.stringify(sums(c)), i.spec.names, i.spec.devices)
  const ago = c.changes.map((x) => x.ago)
  if ((i.truth === 'guessing' ? 0 : ago.indexOf(Math.min(...ago)) + 1) === i.cause) newest++
  const r = playAnswer(i.spec, propose(c)); away += r.turnedAway; guesses += r.guesses; refused += r.refusedGuesses
}
console.log('pattern right', right, 'of', items.length, '| blaming the newest change would be right', newest, '| guesses refused', refused, 'of', guesses, '| working sign-ins turned away', away)
