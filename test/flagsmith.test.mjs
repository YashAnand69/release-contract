import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { makeFlagsmithAdapter } from '../lib/flagsmith.mjs';

const edgeIdentity = 'dd969b54-89c1-4e55-b18b-ea772cf2e1e3';
const edgeState = 'e20a7034-03f4-439f-a8e8-0e9a7e9a4394';

async function fixture(t, { edge = false } = {}) {
  const state = {
    id: 18,
    featurestate_uuid: edgeState,
    feature: 5,
    enabled: true,
    feature_state_value: 'retain-this',
    multivariate_feature_state_values: [],
  };
  const requests = [];
  const identities = edge ? 'edge-identities' : 'identities';
  const states = edge ? 'edge-featurestates' : 'featurestates';
  const base = '/api/v1/environments/sandbox/';
  const identityPath = base + identities + '/';
  const statesPath = identityPath + (edge ? edgeIdentity : '12') + '/' + states + '/';
  const updatePath = statesPath + (edge ? edgeState : '18') + '/';
  const control = { exists: true, badPagination: false, status: 200 };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
    requests.push({ method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body });

    function json(data, status = 200) {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    }

    if (url.pathname === '/api/v1/identities/') {
      if (url.searchParams.get('identifier') === control.unavailableIdentity) return json({}, 503);
      return json({ flags: [{ feature: { name: 'checkout_v2' }, enabled: url.searchParams.get('identifier') === 'guest' && state.enabled }] });
    }
    if (url.pathname === base) return json({ project: 4 });
    if (url.pathname === '/api/v1/projects/4/') return json({ use_edge_identities: edge });
    if (url.pathname === '/api/v1/projects/4/features/') {
      return json({
        results: [{ id: 5, type: 'STANDARD', name: 'checkout_v2' }],
        next: control.badPagination ? 'https://outside.invalid/collect' : null,
      });
    }
    if (url.pathname === identityPath) {
      return json({ results: [{ id: 12, identity_uuid: edgeIdentity, identifier: 'guest' }], next: null });
    }
    if (url.pathname === statesPath) return json(control.exists ? [state] : []);
    if (req.method === 'PUT' && url.pathname === updatePath) {
      if (control.status !== 200) return json({ detail: 'secret-key-must-not-leak' }, control.status);
      state.enabled = body.enabled;
      return json(state);
    }

    return json({ detail: 'unexpected route' }, 404);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());

  const origin = 'http://127.0.0.1:' + server.address().port;
  const adapter = makeFlagsmithAdapter({
    apiBase: origin + '/api/v1/',
    sdkBase: origin,
    environmentKey: 'sandbox',
    managementKey: 'secret-key-must-not-leak',
    featureName: 'checkout_v2',
  });

  return { adapter, control, requests, state, statesPath, updatePath };
}

test('evaluates SDK flags without transmitting the management key', async (t) => {
  const { adapter, requests } = await fixture(t);
  assert.deepEqual(await adapter.evaluate(['guest', 'internal']), { guest: true, internal: false });
  for (const { method, path, headers } of requests) {
    assert.equal(path, '/api/v1/identities/');
    assert.equal(method, 'GET');
    assert.equal(headers['x-environment-key'], 'sandbox');
    assert.equal(headers.authorization, undefined);
  }
});

test('partial identity reads retain successful evaluations and mark missing observations unknown', async (t) => {
  const { adapter, control } = await fixture(t);
  control.unavailableIdentity = 'internal';
  const ids = ['guest', 'internal'];
  assert.deepEqual(await adapter.evaluate(ids, { includeReason: true, allowPartial: true }), {
    guest: { enabled: true, reason: null },
    internal: null,
  });
  await assert.rejects(adapter.evaluate(ids), /HTTP 503/);
});

test('updates only the enabled bit of a scoped existing Core override', async (t) => {
  const { adapter, requests, state, statesPath, updatePath } = await fixture(t);
  const snapshot = await adapter.readOverride('guest');
  assert.equal(snapshot.enabled, true);
  assert.match(snapshot.token, /^[a-f0-9]{64}$/);
  await adapter.updateOverride('guest', false, snapshot);

  const writes = requests.filter((request) => request.method !== 'GET');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].method, 'PUT');
  assert.equal(writes[0].path, updatePath);
  assert.deepEqual(writes[0].body, { enabled: false });
  assert.equal(writes[0].headers.authorization, 'Api-Key secret-key-must-not-leak');
  assert.equal(requests.find((entry) => entry.path === statesPath).query.get('feature'), '5');
  assert.equal(requests.find((entry) => entry.path.endsWith('/identities/')).query.get('q'), '"guest"');
  assert.equal(state.feature_state_value, 'retain-this');
  assert.deepEqual(await adapter.evaluate(['guest']), { guest: false });
});

test('uses the existing Edge override detail route and preserves its stored value', async (t) => {
  const { adapter, requests, updatePath } = await fixture(t, { edge: true });
  const snapshot = await adapter.readOverride('guest');
  await adapter.updateOverride('guest', false, snapshot);
  const writes = requests.filter((request) => request.method !== 'GET');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].path, updatePath);
  assert.deepEqual(writes[0].body, { feature: 5, enabled: false, feature_state_value: 'retain-this' });
});

test('refuses stale and missing overrides without a mutation', async (t) => {
  const { adapter, control, requests, state } = await fixture(t);
  const snapshot = await adapter.readOverride('guest');
  state.feature_state_value = 'out-of-band change';
  await assert.rejects(adapter.updateOverride('guest', false, snapshot), /override changed/);
  control.exists = false;
  assert.equal(await adapter.readOverride('guest'), null);
  await assert.rejects(adapter.updateOverride('guest', false, snapshot), /override changed/);
  assert.equal(requests.filter((request) => request.method !== 'GET').length, 0);
});

test('never follows unsafe pagination or exposes credential-bearing errors', async (t) => {
  const { adapter, control, requests } = await fixture(t);
  control.badPagination = true;
  await assert.rejects(adapter.readOverride('guest'), /invalid pagination link/);
  assert.equal(requests.length, 3);
  control.badPagination = false;
  const snapshot = await adapter.readOverride('guest');
  control.status = 403;
  await assert.rejects(adapter.updateOverride('guest', false, snapshot), { message: 'Flagsmith returned HTTP 403.' });
});
