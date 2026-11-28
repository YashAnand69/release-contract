# Toggle Wars Track 2 evidence and demo

Release Contract takes a release engineer from an intended audience to a reviewed correction and a fresh check of what Flagsmith actually serves. The showcase uses one disposable environment, one flag and three synthetic identities.

## What to prove

The organizer scores meaningful use of Flagsmith, impact, creativity and demo quality. For Track 2 it also asks for real time saved, readable output and visible human approval. The organizer recommends a short demo focused on the working flow. [Official event](https://www.wemakedevs.org/hackathons/flagsmith) · [Organizer’s judging guide](https://www.wemakedevs.org/blogs/how-to-win-toggle-wars)

| Criterion | Evidence to capture |
| --- | --- |
| Use of Flagsmith | Show the configured environment and flag. Record the actual per-identity evaluations and an approved correction through the Management API, then rerun the same evaluations. |
| Impact | Demonstrate one unintended recipient. Compare the same task manually and in Release Contract: diagnose the mismatch, review the correction and verify all three identities. |
| Creativity | Show the editable contract and separate expected, observed and proposed values. Flagsmith already has individual flag evaluation and change requests. The contribution is assembling those steps into a checkable audience contract. |
| Demo and clarity | Lead with the mismatch. Show the named identity and the approval before the write. Finish with before-and-after evidence and the setup command. |

For timing, start each path from the same seeded mismatch and stop when the three results have been verified. Include dashboard navigation, corrective action and verification in the manual path. Include the confirmation and verification in the assisted path. Reset the sample between runs, alternate the order where practical, and record time, operator actions, API mode and any failed or uncertain attempt. Report observed results only. If there is only one trial, label it as such.

## Measured sandbox results

The [live receipt](live-verification.json) records the actual customer correction and all three outcomes before and after. Safari showed the same flow, including the disabled approval button, the approved change, the classic checkout for the customer, and the receipt. A separate live run exercised stale approval rejection.

The [timing record](sandbox-timings.json) compares machine work on the same local fixture over three runs per path. It was recorded before the audit added a separate evaluation for the unidentified visitor. With the contract expectations already set, the median was **1.64 seconds** through Release Contract and **2.39 seconds** through the deliberately sequential official CLI baseline. The app parallelizes identity reads. The comparison excludes model drafting, human review, typing, setup, and fixture resets. It gives no estimate of human time saved or production performance.

## What we learned from previous winners

WeMakeDevs named Dibs and CareCircle as winners of Flip the Switch. These are observations from their public submissions and repositories. We do not have access to judges' scores. [Organizer announcement](https://t.me/WeMakeDevs/2875)

- **Dibs, Best Business Workflow.** Its pitch is fair access to learning opportunities for junior developers. A project ledger and GitHub check enforce the reservation while agents coach. The repository includes a scripted demonstration and links the workflow to concrete external consequences. Release Contract should likewise show one consequence an operator can verify in the sponsor product after the human decision. [Dibs repository](https://github.com/vivekyarra/dibs)
- **CareCircle, Best Personal or Creative Workflow.** Its story begins with one family deciding who will take their parent to an appointment. The repository makes the approval boundary visible and distinguishes its offline replay from live Switch integration. Release Contract should open on one concrete rollout problem, show the approval on screen, and label local rehearsal and live evidence explicitly. [CareCircle repository](https://github.com/abhi-0404/carecircle)

- **Insidious, Festive Hacks runner-up for Best Use of Flagsmith.** The organizer’s write-up describes Flagsmith controlling load shedding during a checkout slowdown, with infrastructure scaling requiring approval. The relevant pattern is a sponsor flag changing an observable application behavior. Release Contract shows that behavior in the checkout preview for a named test identity. [Organizer result](https://x.com/WeMakeDevs/status/2126001571184116029)

Flagsmith already supports per-identity evaluation, overrides and change requests. OpenFeature treats evaluation reasons as best-effort metadata. Release Contract shows the reason when available and checks the stored override separately before a repair can be proposed. The useful output here is the evaluated expectation table and a fresh before-and-after record of the same named identities. [Flagsmith CLI evaluation](https://flagsmith.github.io/flagsmith-cli/evaluate/) · [Flagsmith governance](https://www.flagsmith.com/role-based-access-change-control-security) · [OpenFeature evaluation details](https://openfeature.dev/specification/sections/flag-evaluation/#14-detailed-flag-evaluation)

## Demo script · 2 minutes 25 seconds

Use this sequence after the live test has passed. If the live path is unavailable, label the entire recording **Rehearsal** and describe the limitation plainly. Keep the Management API key, personal data and unrelated dashboards out of the recording.

| Time | On screen | Suggested narration |
| --- | --- | --- |
| 0:00–0:15 | Unidentified visitor Off, customer unexpectedly On, two QA identities On | “New checkout is off for an unidentified visitor, yet this regular customer sees it. The team can verify exactly who gets a rollout before accepting it.” |
| 0:15–0:35 | Enter the request and confirm the editable expectations | “The assistant drafts the expected result for each named test identity. I review that contract before running it.” |
| 0:35–0:55 | Evaluate the contract and show the actual Flagsmith setting for the customer | “Flagsmith serves the new checkout to both QA identities and to this customer test identity. Here is the customer override in the real test environment.” |
| 0:55–1:20 | Read the current and proposed value, then take the approval action | “This proposal changes only the customer's existing override in the sandbox. I can see exactly what the app will write before I approve it.” |
| 1:20–1:45 | Rerun the same three checks and show the live readback | “We ask Flagsmith again. Both QA identities still see the new checkout. The customer test identity now sees the old version.” |
| 1:45–2:05 | Show the new evidence next to the original mismatch | “Here is the approved change and what Flagsmith served afterwards. This check covers these three test identities.” |
| 2:05–2:25 | Show observed timings if measured, then repository setup | “On this local fixture, the app ran the checks about three quarters of a second faster than my sequential CLI replay. That measures the software only. The repository includes instructions for repeating the live run.” |

The final submission needs a public GitHub repository, a README explaining setup and Flagsmith usage, and a short working demo video. The organizer accepts one project per team and allows that project in multiple tracks. This build is scoped to Track 2. [Official rules](https://www.wemakedevs.org/hackathons/flagsmith/rules) · [Submission form](https://www.wemakedevs.org/hackathons/flagsmith/submit)
