import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { personas, sampleIntent } from '../lib/contract.mjs';
import { makeRehearsalAdapter } from '../lib/rehearsal.mjs';
import { makeWorkflow } from '../lib/workflow.mjs';
import { createApp } from '../server.mjs';

const customer = 'rc-customer';

function setup(overrides = {}) {
  const adapter = { ...makeRehearsalAdapter(), ...overrides };
  return { adapter, workflow: makeWorkflow({ adapter, mode: 'rehearsal' }) };
}

test('finds one mismatch, verifies an approved repair and issues exactly one receipt', async () => {
  const { workflow } = setup();
  const initial = await workflow.evaluate(personas);
  assert.deepEqual(initial.rows.map(row => row.matches), [true, true, false]);
  assert.equal(initial.proposal.identity, customer);
  assert.equal(initial.proposal.before, true);
  assert.equal(initial.proposal.after, false);
  const [first, second] = await Promise.allSettled([
    workflow.apply(initial.proposal.id),
    workflow.apply(initial.proposal.id),
  ]);
  assert.equal(first.value.outcome, 'verified');
  assert.deepEqual(first.value.receipt.after.map(row => row.matches), [true, true, true]);
  assert.equal(second.reason.status, 409);
});

test('out-of-band changes invalidate approval without sending any write', async () => {
  const base = makeRehearsalAdapter();
  let writes = 0;
  const adapter = { ...base, updateOverride: async (...args) => { writes++; await base.updateOverride(...args); } };
  const { workflow } = setup(adapter);
  const { proposal } = await workflow.evaluate(personas);
  await base.updateOverride('rc-qa', false, await base.readOverride('rc-qa'));
  const result = await workflow.apply(proposal.id);
  assert.equal(result.outcome, 'stale');
  assert.equal(writes, 0);
});

test('a new contract invalidates a previously issued proposal', async () => {
  const { workflow } = setup();
  const { proposal } = await workflow.evaluate(personas);
  await workflow.evaluate(personas.map(check => ({ ...check, expected: true })));
  await assert.rejects(workflow.apply(proposal.id), { status: 409 });
});

test('expired approval performs no update', async () => {
  const base = makeRehearsalAdapter();
  let instant = 0;
  const workflow = makeWorkflow({ adapter: base, mode: 'rehearsal', now: () => instant });
  const { proposal } = await workflow.evaluate(personas);
  instant += 300_000;
  assert.equal((await workflow.apply(proposal.id)).outcome, 'stale');
  assert.equal((await base.readOverride(customer)).enabled, true);
});

test('an uncertain write is never retried or reported as verified', async () => {
  const base = makeRehearsalAdapter();
  let tries = 0;
  const { workflow } = setup({
    async updateOverride(...args) {
      tries++;
      await base.updateOverride(...args);
      throw new Error('Timeout after update');
    },
    evaluate: base.evaluate,
    readOverride: base.readOverride,
  });
  const { proposal } = await workflow.evaluate(personas);
  const result = await workflow.apply(proposal.id);
  assert.equal(result.outcome, 'unverified');
  assert.equal(result.receipt, undefined);
  assert.equal(result.rows.find(row => row.id === customer).actual, false);
  assert.equal(tries, 1);
});

test('a mismatch without an existing override remains advisory', async () => {
  const { workflow } = setup({ readOverride: async () => null });
  const result = await workflow.evaluate(personas);
  assert.equal(result.proposal, null);
});

test('live HTTP endpoints exercise a complete rehearsal and block other origins', async (t) => {
  const server = createApp({ adapter: makeRehearsalAdapter() });
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const send = (path, body, headers = {}) => fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const status = await (await fetch(base + '/api/status')).json();
  assert.equal(status.mode, 'rehearsal');
  const contract = await (await send('/api/contract', { intent: sampleIntent })).json();
  assert.equal(contract.source, 'rules');
  assert.equal((await send('/api/contract', { intent: 'Make changes everywhere' })).status, 400);
  assert.equal((await send('/api/evaluate', { checks: contract.checks }, { origin: 'https://example.net' })).status, 403);
  const check = await (await send('/api/evaluate', { checks: contract.checks })).json();
  const result = await (await send('/api/apply', { proposalId: check.proposal.id })).json();
  assert.equal(result.outcome, 'verified');
  assert.equal((await send('/api/reset', {})).status, 200);
  assert.equal((await (await send('/api/evaluate', { checks: contract.checks })).json()).proposal.identity, customer);
});

test('optional model drafting validates all identities and rejects invented ones', async () => {
  const { draftContract, makeIntentModel } = await import('../lib/contract.mjs');
  const mockResponse = checks => async () => Response.json({
    choices: [{ message: { content: JSON.stringify({ checks }) } }],
  });
  const config = { base: 'http://localhost:8080/v1', name: 'local' };
  const model = makeIntentModel(config, mockResponse(personas));
  assert.equal((await draftContract('QA only', model)).source, 'model');
  const bad = makeIntentModel(config, mockResponse([{ id: 'production', expected: true }]));
  await assert.rejects(draftContract('QA only', bad), { status: 400 });
});

test('a changed environment default invalidates the reviewed repair', async () => {
  let defaultEnabled = false;
  const { workflow, adapter } = setup({ evaluateDefault: async () => defaultEnabled });
  const initial = await workflow.evaluate(personas);
  assert.equal(initial.defaultEnabled, false);
  defaultEnabled = true;
  const result = await workflow.apply(initial.proposal.id);
  assert.equal(result.outcome, 'stale');
  assert.equal(result.defaultEnabled, true);
  assert.equal((await adapter.readOverride(customer)).enabled, true);
});
