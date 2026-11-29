import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { personas } from '../lib/contract.mjs';

const contract = {
  feature: 'checkout_v2',
  checks: personas.map(({ id, expected }) => ({ id, expected })),
};

async function setup(t) {
  // Keep the operator's untracked .env.local and real SDK key out of every test.
  const dir = await mkdtemp(join(tmpdir(), 'release-contract-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'scripts'));
  await cp(new URL('../lib/', import.meta.url), join(dir, 'lib'), { recursive: true });
  const command = join(dir, 'scripts', 'check-rollout.mjs');
  await cp(new URL('../scripts/check-rollout.mjs', import.meta.url), command);
  const file = join(dir, 'reviewed checks.json');
  await writeFile(file, JSON.stringify(contract));

  const calls = [];
  const values = new Map(contract.checks.map(({ id, expected }) => [id, expected]));
  values.set(null, false);
  const server = createServer((req, res) => {
    calls.push({ method: req.method, url: req.url, headers: req.headers });
    const url = new URL(req.url, 'http://localhost');
    const id = url.searchParams.get('identifier');
    const enabled = values.get(id);
    const feature = { enabled, feature: { name: contract.feature } };
    const data = id === null ? [feature] : { flags: [feature] };
    res.writeHead(typeof enabled === 'boolean' ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const env = {
    FLAGSMITH_ENVIRONMENT_KEY: 'example-sdk-key',
    FLAGSMITH_SDK_BASE: 'http://127.0.0.1:' + server.address().port,
    FLAGSMITH_API_BASE: 'http://127.0.0.1:' + server.address().port + '/management',
  };

  function run(args = [file], config = env) {
    return new Promise((resolve, reject) => {
      execFile(process.execPath, [command, ...args], { cwd: dir, env: config, timeout: 5000 }, (error, stdout, stderr) => {
        if (error && (error.signal || typeof error.code !== 'number')) return reject(error);
        try {
          resolve({ code: error?.code ?? 0, result: JSON.parse(stdout), stderr });
        } catch (failure) { reject(failure); }
      });
    });
  }
  return { file, calls, values, env, run };
}

test('read-only CLI checks every audience with the SDK key alone and exits 0 for a match', async t => {
  const { run, calls } = await setup(t);
  const { code, result, stderr } = await run();
  assert.equal(code, 0);
  assert.equal(stderr, '');
  assert.equal(result.status, 'matched');
  assert.equal(result.mode, 'live');
  assert.equal(result.feature, contract.feature);
  assert.equal(result.defaultEnabled, false);
  assert.deepEqual(result.rows.map(({ id, actual }) => [id, actual]), personas.map(p => [p.id, p.expected]));
  assert.deepEqual(calls.map(call => call.url).sort(), [
    '/api/v1/flags/', ...personas.map(p => '/api/v1/identities/?identifier=' + p.id),
  ].sort());
  for (const call of calls) {
    assert.equal(call.method, 'GET');
    assert.equal(call.headers['x-environment-key'], 'example-sdk-key');
    assert.equal(call.headers.authorization, undefined);
  }
});

test('read-only CLI reports a mismatch with exit 1 and gives incomplete reads exit 2', async t => {
  const { run, values } = await setup(t);
  values.set('rc-customer', true);
  const mismatch = await run();
  assert.equal(mismatch.code, 1);
  assert.equal(mismatch.result.status, 'mismatch');
  assert.deepEqual(mismatch.result.rows.map(row => row.matches), [true, true, false]);
  values.delete('rc-qa');
  const partial = await run();
  assert.equal(partial.code, 2);
  assert.equal(partial.result.status, 'incomplete');
  assert.deepEqual(partial.result.rows.map(row => row.actual), [null, true, true]);
  values.set('rc-qa', true);
  values.delete(null);
  const noVisitor = await run();
  assert.equal(noVisitor.code, 2);
  assert.equal(noVisitor.result.defaultEnabled, null);
  assert.equal(noVisitor.result.status, 'incomplete');
});

test('rehearsal reads an isolated fixture and invalid inputs fail before network access', async t => {
  const { run, file, calls, env } = await setup(t);
  const rehearsal = await run(['--rehearsal', file], env);
  assert.equal(rehearsal.code, 1);
  assert.equal(rehearsal.result.mode, 'rehearsal');
  assert.equal(rehearsal.result.status, 'mismatch');
  const missingKey = await run([file], {});
  assert.equal(missingKey.code, 2);
  assert.match(missingKey.result.error, /FLAGSMITH_ENVIRONMENT_KEY/);
  await writeFile(file, JSON.stringify({ ...contract, feature: 'another_flag' }));
  const wrongFeature = await run();
  assert.equal(wrongFeature.code, 2);
  assert.match(wrongFeature.result.error, /feature/);
  await writeFile(file, '[]');
  const invalid = await run();
  assert.equal(invalid.code, 2);
  assert.equal(invalid.result.status, 'error');
  assert.deepEqual(calls, []);
});
