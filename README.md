# Release Contract

Release Contract checks who actually receives a feature flag before a team accepts a rollout. Describe the intended audience, confirm the resulting expectations, and compare them with evaluations for named test identities. If an override breaks the contract, review the exact correction, approve it, and rerun the same checks.

Built for [Toggle Wars Track 2 — AI Agents and Feature Flags](https://www.wemakedevs.org/hackathons/flagsmith). The example uses a checkout feature flag that two QA identities should receive and one customer test identity should not receive.

## Try the rehearsal

Use Node.js 20.18 or newer. The app has no npm dependencies.

```sh
npm run rehearsal
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Rehearsal mode uses local fixture data. Start with this request:

> Give the new checkout to both QA testers. Leave the regular customer on classic checkout.

Confirm the three expectations, then evaluate the audience. Save checks to reuse them in the same browser. A saved contract contains only expected outcomes. Each run fetches fresh results and needs a new approval for any correction. The rehearsal lets you practice the review and correction workflow without touching a Flagsmith account. A rehearsal result is simulated.

```sh
npm test
```

## Start a disposable local Flagsmith

With Docker and Compose installed, use a fresh checkout and run:

```sh
docker compose up -d
curl --fail http://127.0.0.1:4180/health/liveness/
node scripts/seed-sandbox.mjs
npm start
```

Wait for the health request to succeed before seeding. The seed refuses an initialized Flagsmith or an existing local config. It creates the exact checkout fixture below and saves generated credentials in ignored local files. The app and the sandbox listen on loopback. Use `docker compose stop` to stop the sandbox and keep its data. The supplied settings are for local development.

## Connect an existing live test environment

1. Create a disposable Flagsmith project with an environment named **Release Contract QA**. If your Management key has organisation-wide permissions, use a separate test organisation. Create an environment flag called `checkout_v2` with its default **off**.
2. Create the synthetic identities below and give each an existing **on** identity override for the flag. The customer override is an intentional mismatch for the demo.

   | Synthetic identity | Required result | Starting override |
   | --- | --- | --- |
   | `rc-qa` | On | On |
   | `rc-qa-backup` | On | On |
   | `rc-customer` | Off | On |

3. Copy `.env.example` to the untracked `.env.local` at the repository root. Use the environment SDK key from Environment Settings and a Management API key from Organisation Settings → API Access. Keep the Management key server-side and out of screenshots, logs and source control. [Flagsmith key setup](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview/management-api/authentication)

   ```dotenv
   FLAGSMITH_API_BASE=https://api.flagsmith.com/api/v1/
   FLAGSMITH_SDK_BASE=https://edge.api.flagsmith.com/api/v1/
   FLAGSMITH_ENVIRONMENT_KEY=
   FLAGSMITH_MANAGEMENT_KEY=
   RC_FEATURE=checkout_v2
   RC_ENVIRONMENT="Release Contract QA"
   RC_ALLOW_SANDBOX_WRITES=
   ```

4. Set `RC_ALLOW_SANDBOX_WRITES=yes` only for the disposable environment. Restart `npm start`. Confirm the live mode indicator before running the contract. Incomplete Flagsmith configuration fails so a credentials mistake cannot be mistaken for a verified run.
5. Evaluate the three identities. Review the proposed correction for `rc-customer` and check that the two QA identities remain on. Approve the correction only after reading the target and expected effect. The app checks the stored override and evaluates the three identities again. Use the sample checkout to inspect the version served for each identity and download the verified result.

The live path uses the [Flagsmith Management API](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview/management-api) to inspect and update an existing override. The [Flags SDK API](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview) evaluates the effective flag for each identity. Those are separate checks: a configuration update can succeed before the updated behavior is observed.

## Verified on the local sandbox

- The real Flagsmith 2.295.2 check observed two matches and one unexpected customer exposure. The approved write changed the existing customer override. A Management API readback and fresh SDK evaluations confirmed that both QA identities remained on and the customer was off. See the [verification receipt](docs/live-verification.json).
- A fresh checkout was connected to the pinned Flagsmith Docker image and passed the seeded verification sequence. The first attempt hit a transport timeout on an independent read, and a rerun passed. The local preview also passed against the same Flagsmith source release running directly on this Mac.
- A separate test changed the backup QA outcome after a proposal was reviewed. The tool rejected the stale approval and left the proposed customer target unchanged. To replay both paths on the disposable local fixture, run `node --env-file=.env.local scripts/verify-sandbox.mjs --disposable-only` while the app is running.
- A local Gemma 4 E2B endpoint drafted the expected checks for two distinct synthetic briefs and returned no draft for an ambiguous brief. The results cover those three cases.

## Optional model

Set `RC_MODEL_BASE`, `RC_MODEL_NAME` and, when required by the provider, `RC_MODEL_KEY` for an OpenAI-compatible chat completions endpoint. The base URL ends with `/v1`. Without model configuration, use the example intent above or edit the three expectations directly. The parsed result is a draft: check and edit the identity expectations before evaluating them. Model output cannot authorize a Flagsmith write. Use synthetic inputs, especially when sending a request to an external model.

## Scope

This is a local, single-operator tool for a disposable environment. The demo covers one feature flag and three synthetic identities. Results give evidence for the identities evaluated at that time. If a source state has changed when an approval is applied, re-review the proposal. A final reread can detect drift visible before the write. Concurrent edits between the read and write are outside that guarantee unless the Flagsmith endpoint provides an atomic conditional write.

The [judging notes and demo script](docs/JUDGING.md) include the prior-winner research, the observed machine timings, and the recording plan.
