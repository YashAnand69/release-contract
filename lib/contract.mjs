const labels = [
  { id: 'rc-qa', label: 'QA engineer', expected: true },
  { id: 'rc-qa-backup', label: 'Backup QA engineer', expected: true },
  { id: 'rc-customer', label: 'Regular customer', expected: false },
];

export const personas = Object.freeze(labels.map(Object.freeze));
export const sampleIntent = 'Give the new checkout to both QA testers. Leave the regular customer on classic checkout.';

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function validateChecks(checks) {
  if (!Array.isArray(checks) || checks.length !== personas.length) {
    throw new InputError('Review an expectation for all three test personas.');
  }
  const unique = new Map();
  for (const check of checks) {
    if (!check || !personas.some(persona => persona.id === check.id)
      || typeof check.expected !== 'boolean' || unique.has(check.id)) {
      throw new InputError('Each test persona needs one valid checkout expectation.');
    }
    unique.set(check.id, check.expected);
  }
  return personas.map(persona => ({ ...persona, expected: unique.get(persona.id) }));
}

export async function draftContract(intent, model) {
  if (typeof intent !== 'string' || !intent.trim() || intent.length > 800) {
    throw new InputError('Enter a rollout intent of 1–800 characters.');
  }
  if (model) {
    const checks = await model(intent);
    if (Array.isArray(checks) && checks.length === 0) {
      throw new InputError('The model needs a clearer rollout brief. Specify who should see the new checkout, or edit the checks manually.');
    }
    return { checks: validateChecks(checks), source: 'model' };
  }
  const clean = intent.trim().replace(/\s+/g, ' ').toLowerCase().replace(/[.!]$/, '');
  const example = sampleIntent.toLowerCase().replace(/[.!]$/, '');
  if (clean !== example) {
    throw new InputError('In rule mode, use the example intent or edit the three expectations directly.');
  }
  return { checks: personas, source: 'rules' };
}

export function makeIntentModel({ base, key, name }, fetcher = fetch) {
  const url = new URL(base.endsWith('/') ? base : base + '/');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
    || (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
    throw new Error('RC_MODEL_BASE must be HTTPS or local HTTP, with no credentials or query string.');
  }
  const endpoint = new URL('chat/completions', url);
  return async intent => {
    try {
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: name,
          temperature: 0,
          messages: [
            { role: 'system', content: 'Convert the user rollout intent into JSON only: {"checks":[{"id":"rc-qa","expected":true},{"id":"rc-qa-backup","expected":true},{"id":"rc-customer","expected":false}]}. The ids are QA engineer, backup QA engineer, regular customer, respectively. References to QA as a group include both QA identities. References to regular customers refer to the regular customer identity. Booleans mean new checkout visible. Change the booleans to match the user intent. If unclear, return {"checks":[]}. You cannot perform any action.' },
            { role: 'user', content: intent },
          ],
        }),
      });
      if (!response.ok) throw new Error('Provider response failed');
      const payload = await response.json();
      const draft = payload.choices[0].message.content.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, '');
      return JSON.parse(draft).checks;
    } catch {
      throw new InputError('The model could not draft a contract. Edit the expectations directly or try again.', 502);
    }
  };
}
