import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { validateChecks } from '../lib/contract.mjs';
import { observeIdentities, observeUnidentifiedVisitor } from '../lib/evaluation.mjs';
import { makeFlagsmithReader } from '../lib/flagsmith.mjs';
import { makeRehearsalAdapter } from '../lib/rehearsal.mjs';

const help = `Usage: npm run --silent check-rollout -- [--rehearsal] FILE

Check reviewed rollout expectations from a JSON export. Writes one JSON result to
stdout with mode, status, feature, defaultEnabled, rows and checkedAt.
Exit 0 means matched, 1 means mismatch, and 2 means incomplete or invalid.

Live checks require FLAGSMITH_ENVIRONMENT_KEY. FLAGSMITH_SDK_BASE defaults to
https://edge.api.flagsmith.com/api/v1/ and RC_FEATURE defaults to checkout_v2.
The project .env.local supplies defaults for unset environment variables.
Only SDK GET requests are sent. Pre-seed the three synthetic identities because
Flagsmith may register missing identities on a standard SDK identity read.
The unidentified visitor is recorded as a reference observation.

--rehearsal uses an isolated checkout_v2 fixture and needs no credentials.
--help prints this help.
`;

const args = process.argv.slice(2);
const rehearsal = args.includes('--rehearsal');
const mode = rehearsal ? 'rehearsal' : 'live';

async function run() {
  const paths = args.filter(arg => arg !== '--rehearsal');
  if (paths.length !== 1 || paths[0].startsWith('-') || args.length !== (rehearsal ? 2 : 1)) {
    throw new Error('Provide one contract file and optionally --rehearsal. Use --help for examples.');
  }

  let input;
  try {
    input = JSON.parse(await readFile(paths[0], 'utf8'));
  } catch {
    throw new Error('Could not read the contract as JSON. Supply the file exported from Release Contract.');
  }
  const checks = validateChecks(input?.checks);
  if (!rehearsal) {
    try {
      loadEnvFile(new URL('../.env.local', import.meta.url));
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('Could not read the project .env.local file.');
    }
    if (!process.env.FLAGSMITH_ENVIRONMENT_KEY) throw new Error('Live mode requires FLAGSMITH_ENVIRONMENT_KEY.');
  }

  const feature = rehearsal ? 'checkout_v2' : process.env.RC_FEATURE || 'checkout_v2';
  if (Object.hasOwn(input, 'feature') && input.feature !== feature) {
    throw new Error('The exported feature differs from the configured feature. Check the contract and RC_FEATURE.');
  }
  const adapter = rehearsal ? makeRehearsalAdapter() : makeFlagsmithReader({
    sdkBase: process.env.FLAGSMITH_SDK_BASE || 'https://edge.api.flagsmith.com/api/v1/',
    environmentKey: process.env.FLAGSMITH_ENVIRONMENT_KEY,
    featureName: feature,
  });
  const [rows, defaultEnabled] = await Promise.all([
    observeIdentities(adapter, checks),
    observeUnidentifiedVisitor(adapter),
  ]);
  let status = 'matched';
  if (defaultEnabled === null || rows.some(row => row.actual === null)) status = 'incomplete';
  else if (rows.some(row => !row.matches)) status = 'mismatch';
  console.log(JSON.stringify({ mode, status, feature, defaultEnabled, rows, checkedAt: new Date().toISOString() }, null, 2));
  return { matched: 0, mismatch: 1, incomplete: 2 }[status];
}

if (args.length === 1 && args[0] === '--help') {
  process.stdout.write(help);
} else {
  try {
    process.exitCode = await run();
  } catch (error) {
    console.log(JSON.stringify({ mode, status: 'error', defaultEnabled: null, rows: [], error: error.message }));
    process.exitCode = 2;
  }
}
