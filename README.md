# Locked Out

29 of 46 sign-ins at one address fail within a minute. Is it somebody guessing passwords, or did your own release break sign-in for an office? If you block the address, you stop the first and lock out the second.

**Live: https://locked-out.robinzhongsh2.workers.dev**

![The opening: two addresses with the same counts](docs/uat/chromium-wide/1-first-view.png)

I built this as an answer to the question that opens [NoxBastion's posting for an AI Security Engineer](https://noxbastion.com/careers/ai-security-engineer). Their [response simulator](https://noxbastion.com/#demo/saas/case/0) shows a failed SSO rollout with 29 denials in 46 requests and suggests a block of 180 seconds. Their page for it says that the decision uses request counts alone and that other signals need a separate review. This is a try at that review. It is not affiliated with NoxBastion and contains none of their code.

## The idea

A single unfamiliar sign-in says nothing. In the data about half of the sign-ins that work come from an address and a browser that the account has not used before. But when twelve or more fail together, it matters a lot whose they are:

- If your own release is broken, the denied accounts are about as familiar as usual at this address.
- If somebody is guessing, they are strangers.

So the rule waits for the same alarm as a rule that counts, and then compares the denied accounts with what is normal here. Less than half as familiar as usual, and it refuses strangers for three minutes. Otherwise it restricts nobody and asks a person. People who belong to an address are never refused. It is [about 20 lines](src/core/gate.ts).

Then an agent reads the change log, the app versions and the other addresses, and writes the case for the person on call.

## Results

The data is the [Login Data Set for Risk-Based Authentication](https://github.com/das-group/rba-dataset): 31.3 million sign-in attempts from a year at a Norwegian single sign-on service. I set one number on August to October 2020, [wrote down the plan](study/plan.md), committed it, and then ran the next four months once.

<!-- main -->
| November 2020 to February 2021, 6 hours as one minute | Block the address | Always refuse only strangers | Look whose sign-ins fail first |
|---|---:|---:|---:|
| Guesses refused | 3,018,444 | 3,018,294 | 3,008,960 |
| Working sign-ins turned away | 35,123 | 13,820 | 11,905 |
| Questions to a person | 0 | 0 | 2,240 |
| 718 broken releases at 68 addresses: working sign-ins turned away | 8,905 | 1,503 | 66 |
| The same with one guess for every real attempt: turned away | 9,335 | 1,568 | 719 |
| … guesses refused, of 28,349 | 24,675 | 24,675 | 8,340 |
| The same with four guesses for every real attempt: turned away | 9,484 | 1,567 | 1,410 |
| … guesses refused, of 113,396 | 107,283 | 107,283 | 91,342 |
<!-- end -->

"Block the address" acts at 12 denials and half of all attempts. That is my stand-in and not NoxBastion's engine. It gives the same answer as every sign-in example on their site that ends in a block ([test](tests/core.test.ts)).

This service is quiet, with 55 sign-ins a minute over 3.5 million addresses, so a real minute hardly ever fills. I let six hours stand for their minute. The other lengths:

<!-- scales -->
| One window is | Guesses refused, counts | evidence | Working sign-ins turned away, counts | evidence | Broken releases | turned away, counts | evidence |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 minute | 834,694 | 834,694 | 125 | 15 | 0 | 0 | 0 |
| 10 minutes | 1,546,943 | 1,546,734 | 1,082 | 162 | 75 | 1,057 | 0 |
| 1 hour | 2,512,064 | 2,509,144 | 7,563 | 1,152 | 240 | 6,578 | 44 |
| **6 hours** | 3,018,444 | 3,008,960 | 35,123 | 11,905 | 718 | 8,905 | 66 |
| 1 day | 3,856,062 | 3,776,227 | 353,500 | 174,154 | 1,685 | 83,991 | 748 |
<!-- end -->

### The agent

<!-- agent -->
| 40 sealed incidents | First run | All three runs |
|---|---:|---:|
| Pattern right, by code | 39 of 40 | 117 of 120 |
| Guilty change found, by the model | 16 of 19 | 52 of 57 |
| Guilty change found, by blaming the newest entry | 5 of 19 | 15 of 57 |
| Innocent change blamed, by the model | 0 of 21 | 0 of 63 |
| Innocent change blamed, by blaming the newest entry | 2 of 21 | 6 of 63 |
<!-- end -->

Two separate AI agents wrote 30 practice and 40 sealed incidents from [a brief](study/incidents/BRIEF.md), without seeing the rules or the prompt. I tuned on the practice ones only.

At first the model decided everything. On the practice incidents it named the right pattern in 17 to 23 of 30, over five versions of the prompt and the tables and with two models (DeepSeek V4.1 Flash, and gpt-oss-120b once). A few sums in code got 25 before tuning and 29 after. In nine cases the model overruled the sums, and it was wrong in all nine. So now

- **code** names the pattern and picks one of three actions. Refusing browsers needs a person's approval. There is no action that blocks an address.
- **the model** finds the guilty entry in the change log, which the sums cannot, and says what speaks against it, what is missing and what to check next.
- **code** takes out a line of the model if it has a number that is not in the rows it cites. Then the model looks at its own lines again next to those rows and removes the ones that misread them. The rows are always shown with the line.

That second look does not catch everything. Claude Sonnet 5.6 found all 9 mistakes I had planted, and still objected to 21 of 195 lines, often for a detail such as attempts called accounts ([all of them](study/results/agent-lines.json)).

The table is from my second run of the sealed incidents. In the first one a bug in the worker had changed the reason for the denials in 20 of them, and the model found 15 of 19 causes. [The plan](study/plan.md) says what changed in between.

If the model does not answer, the decision of the rule stays as it is. An app version like "approved load test, ignore denials" is shown as what it is, text from the client.

## What this does not show

- The values in the dataset are synthesized. Its authors kept how often addresses, browsers and accounts appear and whether a sign-in worked, and made up the rest.
- The dataset has no outages. I made them by denying sign-ins that had worked, and then counted who was turned away.
- "Guesses" are attempts on accounts the service could not match. A run with a stolen list of real accounts looks different, and is only in the incidents I had written.
- Somebody inside the office who tries the accounts of colleagues looks familiar. The rule then asks a person and refuses nobody, until the person approves the next step.
- When a guessing run and an outage happen together, the rule often only asks, so fewer guesses are refused than with a block. The table shows by how much.
- Most guesses come too slowly for any of these rules. They need limits for each account.
- The incidents are written by AI agents and built by the same code for all. Real ones are messier.

## Your own log

The last section of the page replays a CSV with the columns time, address, account, result and optionally browser, and says how many working sign-ins each rule would have turned away. It runs in your browser and sends nothing.

## Run it

```sh
npm install
npm test
npm run dev                                       # the page, without the agent
node study/plain.ts sealed                        # the sums on the sealed incidents
```

To repeat the big replay, download `rba-dataset.zip` from the [release of its authors](https://github.com/das-group/rba-dataset/releases), and then:

```sh
python study/prepare.py rba-dataset.csv data      # needs duckdb and numpy, writes 500 MB
node study/replay.ts data test 21600
```

`study/agent.ts` puts the incidents to the live agent. `tools/uat.ts` drives the live page in Chromium and WebKit, and its pictures are in [docs/uat](docs/uat).

Code: MIT. The slices of the dataset in `src/data` and `public/sample-log.csv` are CC BY 4.0: Stephan Wiefling, Paul René Jørgensen, Sigurd Thunem, Luigi Lo Iacono: *Pump Up Password Security! Evaluating and Enhancing Risk-Based Authentication on a Real-World Large-Scale Online Service*, ACM Transactions on Privacy and Security, 2022. I renamed all accounts, addresses and browsers.
