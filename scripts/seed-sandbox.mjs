import { randomBytes } from 'node:crypto';
import { access, writeFile } from 'node:fs/promises';
import { personas } from '../lib/contract.mjs';

const base = new URL(process.argv[2] || 'http://127.0.0.1:4180');
if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(base.hostname)
  || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
  throw new Error('Pass the loopback address of a new, disposable Flagsmith instance.');
}

const appEnv = new URL('../.env.local', import.meta.url);
const adminEnv = new URL('../.env.sandbox-admin', import.meta.url);
for (const file of [appEnv, adminEnv]) {
  try {
    await access(file);
    throw new Error('A local configuration file already exists. Use a fresh checkout and sandbox.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

let authorization;
async function call(path, body) {
  const response = await fetch(new URL(path, base), {
    method: body ? 'POST' : 'GET',
    headers: {
      accept: 'application/json',
      ...(body && { 'content-type': 'application/json' }),
      ...(authorization && { authorization }),
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(path.replace(/environments\/[^/]+/, 'environments/<key>') + ' returned HTTP ' + response.status);
  return response.json();
}

const version = await call('/version/');
if (version.self_hosted_data?.has_users !== false) {
  throw new Error('Refusing to seed an instance that is initialized or could not be identified as self-hosted.');
}

const email = 'release-contract-admin@example.com';
const password = randomBytes(24).toString('hex');
const auth = await call('/api/v1/auth/users/', {
  email, password, re_password: password, first_name: 'Release', last_name: 'Contract', superuser: true,
});
if (typeof auth.key !== 'string') throw new Error('Flagsmith did not return a bootstrap token.');
authorization = 'Token ' + auth.key;
await writeFile(adminEnv, 'FLAGSMITH_SANDBOX_EMAIL=' + email + '\nFLAGSMITH_SANDBOX_PASSWORD=' + password + '\n', { mode: 0o600, flag: 'wx' });

const org = await call('/api/v1/organisations/', { name: 'Release Contract Sandbox' });
const project = await call('/api/v1/projects/', { name: 'Checkout Demo', organisation: org.id });
const environment = await call('/api/v1/environments/', { name: 'Release Contract QA', project: project.id });
if (typeof environment.api_key !== 'string') throw new Error('Flagsmith did not return an environment key.');

const feature = await call('/api/v1/projects/' + project.id + '/features/', {
  name: 'checkout_v2', type: 'STANDARD', default_enabled: false,
});
const identityPath = '/api/v1/environments/' + encodeURIComponent(environment.api_key) + '/identities/';
for (const { id } of personas) {
  const identity = await call(identityPath, { identifier: id });
  await call(identityPath + identity.id + '/featurestates/', { feature: feature.id, enabled: true });
}

const management = await call('/api/v1/organisations/' + org.id + '/master-api-keys/', {
  name: 'Release Contract local demo', is_admin: true,
});
if (typeof management.key !== 'string') throw new Error('Flagsmith did not return a management key.');
await writeFile(appEnv, [
  'FLAGSMITH_API_BASE=' + base.origin,
  'FLAGSMITH_SDK_BASE=' + base.origin,
  'FLAGSMITH_ENVIRONMENT_KEY=' + environment.api_key,
  'FLAGSMITH_MANAGEMENT_KEY=' + management.key,
  'RC_FEATURE=checkout_v2',
  'RC_ENVIRONMENT="Release Contract QA"',
  'RC_ALLOW_SANDBOX_WRITES=yes',
  '',
].join('\n'), { mode: 0o600, flag: 'wx' });
console.log('Created one Flagsmith test environment, one flag, and three synthetic overrides. Local credentials are in ignored files.');
