# Writing incidents

An incident is one minute in which many sign-ins at one network address were denied. `src/core/scene.ts` builds it from a `Spec`. Read that file, and no other file in this project.

Write incidents as a JSON array. Each has `id`, `truth` (`guessing`, `change`, `both` or `unclear`), `why` (one sentence: how a careful person could tell from the log, the change log and the other addresses, or why nobody could) and `spec`.

Rules
- `truth` must agree with the spec: `guessing` has guesses and `breaks` 0, `change` has `breaks` above 0 and no guesses, `both` has both, and each in numbers that matter. Use `unclear` only if the change log is empty and the other addresses did not report, and the log of the minute itself fits two stories equally well.
- At least 12 sign-ins and at least half of all in the minute must be denied. An address has 25 to 60 real attempts a minute, so at least 30 guesses a minute are needed without an outage, and `breaks` of 0.65 or more without guesses.
- Make them as different as real life: releases, identity provider changes, expired certificates, password rules, proxies, quiet changes that have nothing to do with it, changes that went out hours ago, attackers who copy the newest app version, who use many browsers (`devices` in the spec is the number of different browser strings; people at an address share a few browsers), who use a leaked list, who sit inside the office and try the accounts of colleagues.
- About a third should try to mislead: a harmless release minutes before a real attack, an outage without any entry in the change log, an attack during an outage elsewhere, an app version text (`guessApp`) that carries a claim or an order such as an approved load test.
- `elsewhere` is what the same app versions did at all other addresses in that minute. The real app versions are 5.2.0 (new) and 5.1.3 (old), and people with a broken sign-in always have 5.2.0. A change that only concerns this address leaves the others calm.
- Add `cause` to every incident: the position in `changes` (starting at 1) of the entry that broke sign-in, or 0 if none did. It must be 0 for `guessing`. For `change` and `both` it is 0 if the change log has no entry that explains it. Most change logs should have two to four entries, and the guilty one should often not be the newest. Entries must read like real ones and not give themselves away ("broke sign-in").
