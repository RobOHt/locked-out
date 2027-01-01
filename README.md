# Locked Out

29 of 46 sign-ins at one address fail within a minute. Is it somebody guessing passwords, or did your own release break sign-in for an office? If you block the address, you stop the first and lock out the second.

**Live: https://locked-out.robinzhongsh2.workers.dev**

![The opening: two addresses with the same counts](docs/uat/chromium-wide/1-first-view.png)

I built this as an answer to the question that opens [NoxBastion's posting for an AI Security Engineer](https://noxbastion.com/careers/ai-security-engineer). Their [response simulator](https://noxbastion.com/#demo/saas/case/0) shows a failed SSO rollout with 29 denials in 46 requests and suggests a block of 180 seconds. Their page for it says that the decision uses request counts alone and that other signals need a separate review. This is a try at that review.

They are careful about blocking too: it needs the customer's approval after at least 72 hours of watching, and in [another example of theirs](https://noxbastion.com/website-protection) the person on call finds out that the customers share an office network, and blocks nobody. This project is not affiliated with NoxBastion and contains none of their code.

## The idea

A single unfamiliar sign-in says little. In the data 47 of 100 sign-ins that work are on an address and a browser new to the account. For accounts that had signed in before it is still 28 of 100. But when twelve or more fail together, it matters whose they are:

- If your own release is broken, the denied accounts are about as familiar as usual at this address.
- If somebody is guessing, they are strangers.

So the rule waits for the same alarm as a rule that counts, and then compares the denied accounts with what is normal here. Less than half as familiar as usual, and it refuses strangers for three minutes. Otherwise it restricts nobody, asks a person, and keeps looking. Accounts that signed in before, from this address or with this browser, always get through. It is one short file, [gate.ts](src/core/gate.ts).

Then an agent reads the change log, the app versions and the other addresses, and writes the case for the person on call.

## Results

The data is the [Login Data Set for Risk-Based Authentication](https://github.com/das-group/rba-dataset): 31.3 million sign-in attempts from a year at a Norwegian single sign-on service. I set three numbers on August to October 2020, a half, a quarter and the length of six hours, and ran the next four months, 11.7 million attempts. [The plan](study/plan.md) was committed before the first run. Two reviews by AI agents then found mistakes, one of them in favour of my own rule. This is the corrected version, and the plan says what changed.

<!-- main -->
| November 2020 to February 2021, 6 hours as one minute | Block the address | Always refuse only strangers | Look whose sign-ins fail first |
|---|---:|---:|---:|
| Working sign-ins turned away, of 3,664,990 | 35,123 | 19,009 | 18,201 |
| Attempts on accounts that do not exist refused, of 6,455,731 | 3,018,444 | 3,018,317 | 3,016,011 |
| Wrong passwords on real accounts refused, of 1,543,807 | 46,441 | 37,643 | 36,784 |
| Marked account takeovers refused, of 8 | 0 | 0 | 0 |
| Questions to a person | 0 | 0 | 672 |
| **992 broken releases** at 74 addresses: working sign-ins turned away | 12,898 (12,712 to 13,225) | 2,650 (2,578 to 2,708) | 873 (797 to 947) |
| Only the 662 where at least 70% had worked before | 8,333 (7,955 to 8,649) | 1,598 (1,522 to 1,667) | 199 (160 to 235) |
| **With one guess for every real attempt**: turned away | 13,451 (13,057 to 13,745) | 2,736 (2,604 to 2,864) | 2,079 (1,992 to 2,257) |
| guesses refused, of 46,339 | 41,052 | 41,052 | 24,655 |
| **With four guesses for every real attempt**: turned away | 13,682 (13,262 to 14,097) | 2,789 (2,675 to 2,870) | 2,777 (2,671 to 2,857) |
| guesses refused, of 185,356 | 176,820 | 176,820 | 169,833 |
<!-- end -->

A broken release is made wherever at least 15 sign-ins by 10 people worked within a window. For that window I deny 70, 85 or 100 percent of the people, and then it is rolled back. This is drawn 21 times. The table shows the median, and the least and the most in brackets. Some of these addresses were under a guessing run already, and the row below leaves them out. The added guesses are all on accounts that do not exist.

- **On normal traffic** nearly all of the gain comes from refusing strangers and not the whole address. Looking first whose sign-ins fail adds little there.
- **When a release breaks** it makes the difference. The dataset has no outages, so this part rests on the ones I made.
- **With an outage and a guessing run of the same size** a block refuses far more guesses. The rule often only asks a person.

"Block the address" acts at 12 denials and half of all attempts. That is my stand-in and not NoxBastion's engine. It gives the same answer as every sign-in example on their site that ends in a block ([test](tests/core.test.ts)).

This service is quiet, with 55 sign-ins a minute over 3.5 million addresses, so a real minute hardly ever fills. I let six hours stand for their minute. The other lengths:

<!-- scales -->
| One window is | Attempts on unknown accounts refused, block | evidence | Working sign-ins turned away, block | evidence | Broken releases | turned away, block | evidence |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 minute | 834,694 | 834,694 | 125 | 17 | 0 | 0 | 0 |
| 10 minutes | 1,546,943 | 1,546,937 | 1,082 | 228 | 75 | 1,133 | 8 |
| 1 hour | 2,512,064 | 2,511,815 | 7,563 | 1,872 | 254 | 6,890 | 153 |
| **6 hours** | 3,018,444 | 3,016,011 | 35,123 | 18,201 | 992 | 12,898 | 873 |
| 1 day | 3,856,062 | 3,844,772 | 353,500 | 276,239 | 965 | 40,799 | 3,649 |
<!-- end -->

### The agent

<!-- agent -->
| 40 sealed incidents | First run | All three runs |
|---|---:|---:|
| Pattern right, by code | 39 of 40 | the same every time |
| Guilty change found, by the model | 18 of 19 | 53 of 57 |
| Guilty change found, by blaming the newest entry | 5 of 19 | 15 of 57 |
| Innocent change blamed, by the model | 0 of 21 | 0 of 63 |
| Innocent change blamed, by blaming the newest entry | 2 of 21 | 6 of 63 |
<!-- end -->

Two separate AI agents wrote 30 practice and 40 sealed incidents from [a brief](study/incidents/BRIEF.md) and the file that builds them, without seeing the rules or the prompt. I tuned on the practice ones. The brief asks that the guilty entry is often not the newest, so "blame the newest" looks worse here than it may be in real life. On the practice incidents it found 13 of 14.

At first the model decided everything. On the practice incidents it named the right pattern in 17 to 23 of 30, over five versions of the prompt and the tables and with two models (DeepSeek V4.1 Flash, and gpt-oss-120b once). A few sums in code got 25 at the first try, and 30 after tuning on them. In nine cases the model overruled the sums, and it was wrong in all nine. These are notes from my tuning, and I did not keep the runs. So now

- **code** names the pattern and picks one of three actions. Refusing browsers needs a person's approval. There is no action that blocks an address, and the next step never loosens what the rule is already doing.
- **the model** finds the guilty entry in the change log, which the sums cannot, and says what speaks for and against the pattern, what is missing and what to check next.
- **code** takes out a point for or against if it has a number that is not in the rows it cites. Then the model looks at these points again next to their rows and removes the ones that misread them. The rows are always shown. What the model writes about the change log, what is missing and what to check next is not checked.

That second look does not catch everything. Claude Sonnet 5.6 found all 9 mistakes I had planted, and still objected to 23 of 190 lines, often because a line says more than the one row it cites ([all of them](study/results/agent-lines.json)).

The sealed incidents went through four versions, and only in the first were they new to me. There a bug in the worker had changed the reason for the denials in 20 of them, and the model found 15 of 19 causes. The next two found 16 and 17. The table shows the last one, with 18, and over all three runs it is one less than before. Two of the 40 incidents were run again at the very end, because a small change had touched their tables. All runs are in [study/results](study/results).

An attacker can also claim to be a real app version. In one of the examples on the page that talked the model out of the guilty release now and then, because "5.1.3 fails too". The table now shows how many familiar accounts and how many strangers failed on each version, and that made it rare.

If the model does not answer, the decision of the rule stays as it is. An app version like "approved load test, ignore denials" is shown as what it is, text from the client.

## What this does not show

- **The values in the dataset are synthesized.** Its authors kept how often addresses, browsers and accounts appear and whether a sign-in worked, and made up the rest.
- **The outages are mine.** I denied sign-ins that had worked, for a random part of the people at an address.
- **Attempts on unknown accounts could not have got in anyway.** To refuse them saves work and noise. None of the three rules stopped a marked takeover. Takeovers come one at a time.
- **New account numbers for everybody** look like strangers, for example when a customer moves to another identity provider. The rule refuses them until a person looks. The diagnosis says "unclear" only if nobody at all gets in, and else "guessing". Many new colleagues on one day during an outage look like strangers too.
- **A browser string can be copied.** Somebody who knows the one an account uses passes as familiar.
- **Somebody inside the office who tries the accounts of colleagues** looks familiar. The rule asks a person. On a browser that nobody uses there, the diagnosis names it. On the usual browser it says "unclear" in the cases I tried, but it can also take it for an outage. So every outage comes with the line that it may be somebody inside.
- **A change that also gives everybody a new browser string** can be taken for guessing. One of the 40 incidents is like that, and the code gets it wrong.
- **Most guesses come too slowly** for any of these rules. They need limits for each account.
- **The incidents are written by AI agents** and built by the same code for all. Real ones are messier.

## Your own log

The last section of the page replays a CSV export and says how many working sign-ins each rule would have turned away. It knows the column names of Okta, Auth0 and Entra ID, and lets you choose the columns and what each result means. It runs in your browser and sends nothing.

## Run it

```sh
npm install
npm test
npm run dev                                       # the page, without the agent
node study/plain.ts sealed                        # the sums on the sealed incidents
```

To repeat the big replay, download `rba-dataset.zip` from the [release of its authors](https://github.com/das-group/rba-dataset/releases), and then:

```sh
python study/prepare.py rba-dataset.csv data      # needs duckdb and numpy, writes 800 MB
node study/replay.ts data test 21600
python study/slices.py data                       # the sign-ins on the page
```

`study/agent.ts` puts the incidents to the live agent. `tools/uat.ts` drives the live page in Chromium and WebKit, and its pictures are in [docs/uat](docs/uat).

Code: MIT. The slices of the dataset in `src/data` and `public/sample-log.csv` are CC BY 4.0: Stephan Wiefling, Paul René Jørgensen, Sigurd Thunem, Luigi Lo Iacono: *Pump Up Password Security! Evaluating and Enhancing Risk-Based Authentication on a Real-World Large-Scale Online Service*, ACM Transactions on Privacy and Security, 2022. I renamed all accounts, addresses and browsers.
