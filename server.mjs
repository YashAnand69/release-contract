import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { pathToFileURL } from 'node:url';
import { draftContract, makeIntentModel, InputError, personas } from './lib/contract.mjs';
import { makeRehearsalAdapter } from './lib/rehearsal.mjs';
import { makeWorkflow } from './lib/workflow.mjs';
import { evidencePage } from './lib/evidence-page.mjs';

const assets = new Map([
  ['/favicon.png', ['favicon.png', 'image/png']],
  ['/rollout-model.mjs', ['rollout-model.mjs', 'text/javascript; charset=utf-8']],
  ['/evidence.css', ['evidence.css', 'text/css; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
]);

function json(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new InputError('Send a JSON request.', 415);
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 4096) throw new InputError('This request is too large.', 413);
    chunks.push(chunk);
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new InputError('The request contains invalid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new InputError('Send a JSON object.');
  return parsed;
}

export function createApp({ adapter, mode = 'rehearsal', feature = 'checkout_v2', environment = 'Release Contract QA', model }) {
  const workflow = makeWorkflow({ adapter, mode, feature, environment });
  return createServer(async (request, response) => {
    response.setHeader('cache-control', 'no-store');
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('referrer-policy', 'no-referrer');
    response.setHeader('content-security-policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; style-src 'self'; form-action 'self'");
    try {
      const { host, origin } = request.headers;
      if (!host || !/^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host)
        || (origin && origin !== 'http://' + host)) {
        throw new InputError('Open the local Release Contract address directly.', 403);
      }

      const path = new URL(request.url, 'http://' + host).pathname;
      if (request.method === 'GET' && (path === '/evidence' || path === '/evidence/receipt.json')) {
        const raw = await readFile(new URL('./docs/live-verification.json', import.meta.url), 'utf8');
        const html = path === '/evidence';
        response.writeHead(200, { 'content-type': html ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8' });
        response.end(html ? evidencePage(JSON.parse(raw)) : raw);
        return;
      }
      if (request.method === 'GET' && assets.has(path)) {
        const [name, mime] = assets.get(path);
        const bytes = await readFile(new URL('./public/' + name, import.meta.url));
        response.writeHead(200, { 'content-type': mime });
        response.end(bytes);
        return;
      }
      if (request.method === 'GET' && path === '/api/status') {
        json(response, 200, { mode, feature, environment, personas, model: !!model });
        return;
      }
      if (request.method === 'POST' && ['/api/contract', '/api/evaluate', '/api/apply', '/api/reset'].includes(path)) {
        const body = await readJson(request);
        const result = {
          '/api/contract': () => draftContract(body.intent, model),
          '/api/evaluate': () => workflow.evaluate(body.checks),
          '/api/apply': () => workflow.apply(body.proposalId),
          '/api/reset': () => workflow.reset(),
        };
        json(response, 200, await result[path]());
        return;
      }
      throw new InputError('Page or action not found.', 404);
    } catch (error) {
      if (error instanceof InputError) json(response, error.status, { error: error.message });
      else json(response, 502, { error: 'Could not complete this step. Check the connection and run the checks again before approving a change.' });
    }
  });
}

async function start() {
  const forceRehearsal = process.argv.includes('--rehearsal');
  try {
    if (!forceRehearsal) loadEnvFile(new URL('./.env.local', import.meta.url));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const env = process.env;
  const live = !forceRehearsal && !!(env.FLAGSMITH_ENVIRONMENT_KEY || env.FLAGSMITH_MANAGEMENT_KEY);
  if (live && !(env.FLAGSMITH_ENVIRONMENT_KEY && env.FLAGSMITH_MANAGEMENT_KEY && env.RC_ALLOW_SANDBOX_WRITES === 'yes')) {
    throw new Error('Live mode needs both Flagsmith keys and RC_ALLOW_SANDBOX_WRITES=yes for a disposable environment.');
  }
  if (!forceRehearsal && !!env.RC_MODEL_BASE !== !!env.RC_MODEL_NAME) throw new Error('Set RC_MODEL_BASE and RC_MODEL_NAME together.');
  const feature = env.RC_FEATURE || 'checkout_v2';
  const environment = env.RC_ENVIRONMENT || 'Release Contract QA';
  const adapter = live
    ? (await import('./lib/flagsmith.mjs')).makeFlagsmithAdapter({
      apiBase: env.FLAGSMITH_API_BASE || 'https://api.flagsmith.com/api/v1/',
      sdkBase: env.FLAGSMITH_SDK_BASE || 'https://edge.api.flagsmith.com/api/v1/',
      environmentKey: env.FLAGSMITH_ENVIRONMENT_KEY,
      managementKey: env.FLAGSMITH_MANAGEMENT_KEY,
      featureName: feature,
    })
    : makeRehearsalAdapter();
  const model = !forceRehearsal && env.RC_MODEL_BASE && makeIntentModel({ base: env.RC_MODEL_BASE, name: env.RC_MODEL_NAME, key: env.RC_MODEL_KEY });
  const mode = live ? 'live' : 'rehearsal';
  const port = Number(env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT must be a number between 1024 and 65535.');
  createApp({ adapter, mode, feature, environment, model }).listen(port, '127.0.0.1', () => {
    console.log(`Release Contract · ${mode} · http://127.0.0.1:${port}/`);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await start();
}
