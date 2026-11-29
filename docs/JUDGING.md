# Toggle Wars Track 2 evidence and demo

Release Contract takes a release engineer from an intended audience to a reviewed correction and a fresh check of what Flagsmith actually serves. The showcase uses one disposable environment, one flag and three synthetic identities.

## What a judge can verify

The organizer gives the demo video **25% of the score** and recommends roughly 15 seconds on the problem in a two- to three-minute demo. Track 2 accepts the Flagsmith API, CLI or MCP server and asks for time saved, a human approval and clear output. The live **API** integration is the sponsor mechanism in this entry. [Official scorecard](https://www.wemakedevs.org/hackathons/flagsmith#judging) · [Organizer’s judging guide](https://www.wemakedevs.org/blogs/how-to-win-toggle-wars)

| Criterion | An observable test | Evidence and its limits |
| --- | --- | --- |
| Use of Flagsmith | Compare an unidentified checkout with the customer test identity; approve the named override and ask Flagsmith for all outcomes again. | The [live receipt](live-verification.json) shows the customer changing from On to Off, both QA identities staying On, and the unidentified visitor staying Off. The SDK evaluations and the Management API handle different parts of the task. |
| Impact | A release engineer can answer “Who receives the new checkout despite the rollout brief?” and correct that existing override in the same review. | One unintended recipient was found in this deliberately seeded fixture. The three machine-timing trials quantify local processing. Measuring the time a person saves still requires observing a person do the task. |
| Creativity | Let the model turn intent into editable expectations. Inspect one row where model intent and actual behavior differ. | The reusable expectation table, the reviewed single-identity change and readback of the **same** audience are the contribution. A model draft, a configured value and an observed SDK result are three distinct sources of information. |
| Demo video | A new viewer can name the affected identity, point to the exact write and predict what the checkout should look like afterwards. | Keep the live-mode label readable. Pause on the approval and the post-change evidence. The video should stand on its own with sound muted. |

### The open impact question

An operator study would answer the weakest remaining judging question. Give a release engineer the same brief and two equivalent seeded environments. Time them from reading the brief to correctly reporting the three identities, the anonymous result and the corrected override. One route uses the official Flagsmith dashboard or CLI; the other uses Release Contract. Allow the operator to choose an efficient native workflow. Include review and checking time on both paths. Alternate the order across participants where possible.

Record each elapsed time, the route, which outcomes the person verified, outside help and any unsuccessful attempt. A single paired trial supports a claim about that operator and fixture. Until a trial exists, the concrete impact claim is the discovery and verified correction of a seeded exposure, and the numeric comparison is limited to the machine benchmark below.

## Measured sandbox results

The [live receipt](live-verification.json) records the actual customer correction and all three outcomes before and after. Safari showed the same flow, including the disabled approval button, the approved change, the classic checkout for the customer, and the receipt. A separate live run exercised stale approval rejection.

The [timing record](sandbox-timings.json) compares machine work on the same local fixture over three runs per path. It was recorded before the audit added a separate evaluation for the unidentified visitor. With the contract expectations already set, the median was **1.64 seconds** through Release Contract and **2.39 seconds** through the deliberately sequential official CLI baseline. The app parallelizes identity reads. The comparison excludes model drafting, human review, typing, setup, and fixture resets. It gives no estimate of human time saved or production performance.

The current build also exports the same expectations for an SDK-only CI check. [Nine read-only trials per path](ci-check-timings.json) returned the same four observations on every run. Median elapsed times were 87 ms for Release Contract, 65 ms for four sequential official CLI calls, and 25 ms for the same calls in parallel. The official tools were faster for raw reads on this machine. Release Contract adds the reviewed expectations, automatic comparison and a single release-job exit status. This exercise measures a different task from the earlier repair benchmark.

## What we learned from previous winners

WeMakeDevs named Dibs and CareCircle as winners of Flip the Switch. These are observations from their public submissions and repositories. We do not have access to judges' scores. [Organizer announcement](https://t.me/WeMakeDevs/2875)

- **Dibs, Best Business Workflow.** Its pitch is fair access to learning opportunities for junior developers. A project ledger and GitHub check enforce the reservation while agents coach. The repository includes a scripted demonstration and links the workflow to concrete external consequences. Release Contract should likewise show one consequence an operator can verify in the sponsor product after the human decision. [Dibs repository](https://github.com/vivekyarra/dibs)
- **CareCircle, Best Personal or Creative Workflow.** Its story begins with one family deciding who will take their parent to an appointment. The repository makes the approval boundary visible and distinguishes its offline replay from live Switch integration. Release Contract should open on one concrete rollout problem, show the approval on screen, and label local rehearsal and live evidence explicitly. [CareCircle repository](https://github.com/abhi-0404/carecircle)

- **Insidious, Festive Hacks runner-up for Best Use of Flagsmith.** The organizer’s write-up describes Flagsmith controlling load shedding during a checkout slowdown, with infrastructure scaling requiring approval. The relevant pattern is a sponsor flag changing an observable application behavior. Release Contract shows that behavior in the checkout preview for a named test identity. [Organizer result](https://x.com/WeMakeDevs/status/2126001571184116029)

Flagsmith already supports per-identity evaluation, overrides and change requests. OpenFeature treats evaluation reasons as best-effort metadata. Release Contract shows the reason when available and checks the stored override separately before a repair can be proposed. The useful output here is the evaluated expectation table and a fresh before-and-after record of the same named identities. [Flagsmith CLI evaluation](https://flagsmith.github.io/flagsmith-cli/evaluate/) · [Flagsmith governance](https://www.flagsmith.com/role-based-access-change-control-security) · [OpenFeature evaluation details](https://openfeature.dev/specification/sections/flag-evaluation/#14-detailed-flag-evaluation)

## Art direction for the recording

Awwwards recognized Terminal Industries for a site whose award entry identifies scroll-based storytelling and interaction design. Lusion v3’s award entry highlights a reactive cursor and specific interactive scenes. The transferable idea is to connect an action with a visible change in one object. For this workflow, the object is the named audience: identify the regular customer, change that override and watch that same customer return to classic checkout. Keep the table and exact values legible throughout the transition. [Terminal Industries award entry](https://www.awwwards.com/sites/terminal-industries) · [Lusion v3 award entry](https://www.awwwards.com/sites/lusion-v3)

## Demo storyboard · 2 minutes 10 seconds

This is a capture plan. Use a disposable live environment and a synthetic identity. If showing a scripted operator action, label it on screen. To demonstrate a person approving the change, film a person reading the target, selecting the checkbox and applying it. An automated click can demonstrate the control, while a human approval claim requires the person’s own action.

| Time | Shot | What to say |
| --- | --- | --- |
| 0:00–0:15 | Start on the customer mismatch beside the unidentified visitor. Keep the live indicator and flag name on screen. | “The checkout is meant for QA. A visitor gets the classic checkout, yet this customer sees the new one. An identity override survived the rollout.” |
| 0:15–0:37 | Show the original brief and generated checks. Hold on the source label and the three editable expectations. | “The release engineer describes the intended audience. The assistant drafts expectations for these named test identities. I can edit any value before running it.” |
| 0:37–0:58 | Run the check. Read the customer row and show the sample checkout next to the result. | “Two QA identities match. Flagsmith’s SDK endpoint says the customer gets new checkout too. Release Contract found an existing override that explains the discrepancy.” |
| 0:58–1:21 | In one continuous shot, show the environment, customer, On → Off and the disabled action before the checkbox. Read the proposed change before applying. | “The proposed write is confined to this existing customer override. Approving this exact change allows the app to recheck the source state and send the update to Flagsmith.” |
| 1:21–1:46 | Show the verified outcome and switch the checkout preview between customer and QA. | “The customer now gets classic checkout. Both QA identities still get the new version. The unidentified visitor is still off. These are fresh reads from the same test environment.” |
| 1:46–2:10 | Show before and after for the customer in the receipt. Finish on the reproducible run instructions. | “The receipt preserves what we expected and what Flagsmith served on each side of the change. You can try the rehearsal locally or reproduce the live check on disposable Flagsmith.” |

Keep credentials out of the frame and show the live model label only on a run that actually used the model. If the model is unavailable, identify the draft source shown by the app. If using locally simulated data, label that footage **Rehearsal**. An engineer trying to interpret a stale or uncertain response should see the actual status and run fresh checks before taking another action.

## Completed recording

The 1 minute 49 second narrated cut follows a real local model draft, the seeded customer mismatch, the approval control, a verified correction and the SDK-only CI check. The approval interaction was scripted and is labeled on screen. [Live receipt from the recording](live-verification.json) · [Result from the exported checks](demo-ci-result.json)

## Submission readiness

The official rules require a public GitHub repository, setup and Flagsmith integration instructions in the README, and a short video showing the project working. Check the final repository and video links from a signed-out browser. A local source archive or recording script still needs an accessible public link for the submission. One project may enter multiple tracks; the evidence above targets Track 2. The published rules give **November 29, 2026 at 8:00 PM IST** as the end of hacking. [Official rules](https://www.wemakedevs.org/hackathons/flagsmith/rules) · [Submission form](https://www.wemakedevs.org/hackathons/flagsmith/submit)
