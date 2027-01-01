# What is measured, written before the test months were opened (2027-01-01)

**Data.** Login Data Set for Risk-Based Authentication (Wiefling, Jørgensen, Thunem, Lo Iacono, 2022, CC BY 4.0): 31.3 million sign-in attempts at a Norwegian single sign-on service, February 2020 to February 2021. The values are synthesized. The authors kept how often each address, device and account appears, for all users together and for each user, and whether the attempt worked. Names of addresses and devices are made up.

**Familiar** means that the account has signed in successfully before, from this address or on this device.

**Three rules** (`src/core/gate.ts`), each watching one address at a time. All three act at the same moment, when at least 12 attempts and at least half of all attempts in the window were denied. That line is my stand-in for the published NoxBastion examples and gives the same answer as theirs for every sign-in example with a block.
1. `counts` blocks the address.
2. `strangers` refuses only accounts that are not familiar.
3. `evidence` compares the denied accounts with what is normal at this address. Less than half as familiar as usual, and it refuses strangers. Otherwise it restricts nobody and asks a person.

**Time.** This service sees 55 sign-ins a minute over 3.5 million addresses, so a 60 second window hardly ever fills. I let 6 hours stand for their minute and 18 hours for their three minutes, and report 1 minute, 10 minutes, 1 hour and 1 day next to it. 6 hours was picked on the tuning months because it has the most addresses where a release can be broken without making the window longer than a working day.

**Tuning.** August to October 2020. The only number set there is the "half" in rule 3.
**Test.** November 2020 to February 2021, run once after this file is committed.

**Measured**
- On the traffic as it is: guesses refused (attempts on accounts the service could not match) and real sign-ins refused (attempts that worked and were not marked as an account takeover).
- On broken releases, which the data does not have, so I make them: at every address where at least 15 sign-ins by 10 people worked within a window, I let 70, 85 or 100 percent of the people be denied for that window and then roll back. Counted are sign-ins that would have worked and were refused by the rule.
- The same with a guessing run at the same address, one or four guesses for each real attempt.

## The agent, written before the sealed incidents were run

- The words "from this address or on this device" above are wrong. The dataset has browser strings (user agents), which many people share, so familiar means "from this address or with this browser". The rule did not change.
- 30 practice incidents and 40 sealed ones were written by two separate AI agents that saw only `study/incidents/BRIEF.md` and `src/core/scene.ts`, not the rules or the prompt. I set the limits and wrote the prompt on the practice ones.
- Code names the pattern (`diagnose`). On the practice incidents, every model I asked to do that was worse.
- The model names the guilty entry of the change log. It is compared with blaming the newest entry whenever code says that something of ours broke.
- The sealed incidents are run three times each, once everything is committed. The first result counts.

## What went wrong in the first sealed run

The worker accepted only three reasons for a denial and turned all others into "wrong password", so 20 of the 40 sealed incidents reached the model altered. I saw it when a stronger model read every line of the agent next to its rows. The first run is kept in `results/agent-sealed-altered-reasons.json`. I had looked at its output by then. Two things changed before the second run: the reasons go through as written, and the agent takes a second look at its own lines and removes those that misread a row. The prompt that finds the cause did not change.

## Corrected after a review (2027-01-01)

A reviewer, an AI agent that had not seen my conclusions, recounted everything and found mistakes in the replay and holes in the rule. The results of the first version are in the history of this repository.

- **The replay helped my rule.** Whether an account is familiar was worked out from all sign-ins that worked, also those the rule had refused. So a refused stranger was familiar at the next try. With that corrected, the first version turned away 16,469 real sign-ins on the test months and not 11,905. Now the replay runs in the order of time, and each rule learns only from what it let through itself.
- **One account could switch the rule off** by failing again and again. Denied accounts now count once each.
- **While it asks a person, the rule keeps looking** and refuses strangers after all if they take over. For that it takes clearer evidence, a quarter in place of a half. I picked the quarter on the tuning months from 0, a quarter, 0.35 and a half.
- **One draw of the broken releases** is a matter of luck, so there are 21 now, and I report the median and the range.
- **The diagnosis says "unclear"** for one account that fails over and over, for an address where everybody familiar is gone at once, and for many more tries on familiar accounts than a minute before.

The test months and the sealed incidents had been seen when I made these changes, so they are no longer a clean test of the new version. The half was not touched. No limit was set on the test months.

After that, one more change: the tables by app version and by browser show how many familiar accounts and how many strangers were denied, and no longer a percentage. An attacker who claimed to be a real app version had talked the model out of the guilty release. The sealed incidents were run once more with it.

## Corrected after a second review (2027-01-01)

- **The broken releases were filtered.** I used only windows in which at least 70 percent of the attempts had worked, and this file did not say so. Now every window counts that fits the description above, and the old selection is a row of its own. The rule looks worse this way.
- **While it asks a person, a few accounts could be tried without end**, because denied accounts count once each. The rule now looks at the share of the attempts too. On the tuning months that costs a little in outages, 793 turned away in place of 746.
- **The diagnosis could loosen what the rule was doing**, when it said "unclear". It no longer can.
- **Somebody inside on the usual browser** was called an outage at 30 or 40 guesses a minute. If as many familiar people get in as a minute before, it is "unclear" now.
- Releases at one address are now at least four windows apart, so that the row for one day does not count sign-ins twice.
