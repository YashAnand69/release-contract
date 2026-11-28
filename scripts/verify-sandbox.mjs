import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { personas } from '../lib/contract.mjs';
import { makeFlagsmithAdapter } from '../lib/flagsmith.mjs';

if (process.argv[2] !== '--disposable-only') {
  throw new Error('Run with --disposable-only against the seeded local Flagsmith fixture.');
}
const env = process.env;
const local = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/?$/;
if (!local.test(env.FLAGSMITH_API_BASE || '') || !local.test(env.FLAGSMITH_SDK_BASE || '')
  || env.RC_FEATURE !== 'checkout_v2' || env.RC_ENVIRONMENT !== 'Release Contract QA'
  || env.RC_ALLOW_SANDBOX_WRITES !== 'yes') {
  throw new Error('This verifier requires the exact loopback demo fixture.');
}
const app = new URL(process.argv[3] || 'http://127.0.0.1:4173');
if (!local.test(app.href)) throw new Error('The app URL must be a loopback origin.');

const flags = makeFlagsmithAdapter({
  apiBase: env.FLAGSMITH_API_BASE,
  sdkBase: env.FLAGSMITH_SDK_BASE,
  environmentKey: env.FLAGSMITH_ENVIRONMENT_KEY,
  managementKey: env.FLAGSMITH_MANAGEMENT_KEY,
  featureName: env.RC_FEATURE,
});
const customer = 'rc-customer';
const backup = 'rc-qa-backup';
const ids = personas.map(({ id }) => id);
const original = new Map();
for (const id of ids) {
  const snapshot = await flags.readOverride(id);
  assert.ok(snapshot, 'The verifier only edits pre-existing synthetic overrides.');
  original.set(id, snapshot.enabled);
}

async function writeOverride(id, enabled) {
  const current = await flags.readOverride(id);
  if (current.enabled !== enabled) await flags.updateOverride(id, enabled, current);
}

async function call(path, body) {
  const reply = await fetch(new URL('/api/' + path, app), body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.ok(reply.ok, path + ' returned HTTP ' + reply.status);
  return reply.json();
}

const status = await call('status');
assert.equal(status.mode, 'live');
assert.equal(status.feature, env.RC_FEATURE);
assert.equal(status.environment, env.RC_ENVIRONMENT);
let result;
try {
  for (const id of ids) await writeOverride(id, true);
  const before = await call('evaluate', { checks: personas });
  assert.deepEqual(before.rows.map(({ matches }) => matches), [true, true, false]);
  assert.equal(before.proposal.identity, customer);

  await writeOverride(backup, false);
  const stale = await call('apply', { proposalId: before.proposal.id });
  assert.equal(stale.outcome, 'stale');
  assert.equal((await flags.readOverride(customer)).enabled, true);

  await writeOverride(backup, true);
  const fresh = await call('evaluate', { checks: personas });
  result = await call('apply', { proposalId: fresh.proposal.id });
  assert.equal(result.outcome, 'verified');
  assert.deepEqual(await flags.evaluate(ids), { 'rc-qa': true, 'rc-qa-backup': true, 'rc-customer': false });
  console.log('PASS: stale approval left the customer unchanged. Fresh approval verified 3 of 3 identities.');
} finally {
  for (const [id, enabled] of original) await writeOverride(id, enabled);
}

if (process.argv[4]) {
  const output = new URL(process.argv[4], import.meta.url);
  // Fail if the destination already exists so an earlier receipt is preserved.
  await writeFile(output, JSON.stringify(result.receipt, null, 2) + '\n', { flag: 'wx' });
}
