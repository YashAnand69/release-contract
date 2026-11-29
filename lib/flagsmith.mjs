import { createHash } from 'node:crypto';

const positiveId = (value) => Number.isSafeInteger(value) && value > 0;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function apiRoot(value) {
  const root = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(root.hostname);
  if ((root.protocol !== 'https:' && !(loopback && root.protocol === 'http:')) ||
      root.username || root.password || root.search || root.hash) {
    throw new Error('Configure Flagsmith with an HTTPS URL or a local HTTP URL.');
  }

  const path = root.pathname.replace(/\/+$/, '');
  root.pathname = path.endsWith('/api/v1') ? path + '/' : path + '/api/v1/';
  return root;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort()
      .map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function unique(items, predicate, label) {
  const matches = items.filter(predicate);
  if (matches.length > 1) throw new Error('Flagsmith returned multiple matches for ' + label + '.');
  return matches[0];
}

function safeIdentity(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_.@-]{1,120}$/.test(value)) {
    throw new Error('Use a configured synthetic identity.');
  }
}

async function request(url, headers, method = 'GET', body) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...headers,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new Error('Flagsmith request did not complete.');
  }

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Flagsmith returned HTTP ' + response.status + '.');
  }
  if (method === 'PUT' || response.status === 204) {
    await response.body?.cancel();
    return;
  }

  try {
    return await response.json();
  } catch {
    throw new Error('Flagsmith returned invalid JSON.');
  }
}

function endpoint(base, path, query = {}) {
  const url = new URL(path, base);
  url.search = new URLSearchParams(query);
  return url;
}

export function makeFlagsmithReader({ sdkBase, environmentKey, featureName }) {
  const sdk = apiRoot(sdkBase);
  if (!environmentKey || !featureName) throw new Error('A Flagsmith SDK key and feature name are required.');
  const sdkHeaders = { 'X-Environment-Key': environmentKey };

  function evaluatedFlag(entries) {
    if (!Array.isArray(entries)) throw new Error('Flagsmith returned an invalid evaluation.');
    const flag = unique(entries, (item) => item.feature?.name === featureName, 'the evaluated flag');
    if (typeof flag?.enabled !== 'boolean') throw new Error('Flagsmith did not evaluate the requested flag.');
    return flag;
  }

  return {
    async evaluateDefault() {
      const result = await request(endpoint(sdk, 'flags/'), sdkHeaders);
      return evaluatedFlag(result).enabled;
    },
    async evaluate(ids, { includeReason = false, allowPartial = false } = {}) {
      // The standard SDK read can register missing identities. Pre-seed the
      // configured synthetic personas in the disposable environment.
      ids.forEach(safeIdentity);
      return Object.fromEntries(await Promise.all(ids.map(async (id) => {
        try {
          const result = await request(endpoint(sdk, 'identities/', { identifier: id }), sdkHeaders);
          const flag = evaluatedFlag(result?.flags);
          const reason = typeof flag.reason === 'string' ? flag.reason.slice(0, 300) : null;
          return [id, includeReason ? { enabled: flag.enabled, reason } : flag.enabled];
        } catch (error) {
          if (!allowPartial) throw error;
          return [id, null];
        }
      })));
    },
  };
}

export function makeFlagsmithAdapter({ apiBase, sdkBase, environmentKey, managementKey, featureName }) {
  const admin = apiRoot(apiBase);
  if (!environmentKey || !managementKey || !featureName) {
    throw new Error('Configure the Flagsmith environment, management key, and feature name.');
  }

  const environment = 'environments/' + encodeURIComponent(environmentKey) + '/';
  const managementHeaders = { Authorization: 'Api-Key ' + managementKey };

  async function list(path, query) {
    const start = endpoint(admin, path, query);
    let next = start;
    const items = [];

    for (let page = 0; page < 10; page++) {
      const data = await request(next, managementHeaders);
      if (Array.isArray(data)) return items.concat(data);
      if (!Array.isArray(data?.results)) throw new Error('Flagsmith returned an invalid list.');
      items.push(...data.results);
      if (!data.next) return items;
      next = new URL(data.next, next);
      if (next.origin !== start.origin || next.pathname !== start.pathname ||
          next.username || next.password || next.hash ||
          Object.entries(query).some(([key, value]) => next.searchParams.get(key) !== String(value))) {
        throw new Error('Flagsmith returned an invalid pagination link.');
      }
    }

    throw new Error('Flagsmith result exceeded the page limit.');
  }

  // These routes follow the official Flagsmith CLI and vendor identity viewsets.
  async function findOverride(id) {
    safeIdentity(id);
    const environmentInfo = await request(endpoint(admin, environment), managementHeaders);
    if (!positiveId(environmentInfo?.project)) {
      throw new Error('Flagsmith did not identify the project for this environment.');
    }

    const project = await request(endpoint(admin, 'projects/' + environmentInfo.project + '/'), managementHeaders);
    if (typeof project?.use_edge_identities !== 'boolean') {
      throw new Error('Flagsmith did not identify the project identity storage mode.');
    }

    const features = await list('projects/' + environmentInfo.project + '/features/', { search: featureName });
    const feature = unique(features, (item) => item.name === featureName, 'the feature');
    if (!positiveId(feature?.id) || feature.type !== 'STANDARD') {
      throw new Error('The configured Flagsmith feature must be a standard flag.');
    }

    const edge = project.use_edge_identities;
    const identityPath = environment + (edge ? 'edge-identities/' : 'identities/');
    const identities = await list(identityPath, { q: '"' + id + '"' });
    const identity = unique(identities, (item) => item.identifier === id, 'the identity');
    if (!identity) return null;

    const upstreamId = edge ? identity.identity_uuid : identity.id;
    if (edge ? !uuid.test(upstreamId) : !positiveId(upstreamId)) {
      throw new Error('Flagsmith did not identify the matching identity.');
    }

    const statesPath = identityPath + upstreamId + '/' + (edge ? 'edge-featurestates/' : 'featurestates/');
    const rows = await list(statesPath, { feature: feature.id });
    const state = unique(rows, (item) => item.feature === feature.id, 'the identity override');
    if (!state) return null;

    const stateId = edge ? state.featurestate_uuid : state.id;
    if (typeof state.enabled !== 'boolean' || (edge ? !uuid.test(stateId) : !positiveId(stateId))) {
      throw new Error('Flagsmith returned an incomplete identity override.');
    }
    if (edge && (!Object.hasOwn(state, 'feature_state_value') ||
        ![null, 'string', 'boolean', 'number'].includes(state.feature_state_value === null
          ? null : typeof state.feature_state_value) ||
        !Array.isArray(state.multivariate_feature_state_values) ||
        state.multivariate_feature_state_values.length > 0)) {
      throw new Error('This Edge override cannot be updated without risking other flag settings.');
    }

    const path = statesPath + stateId + '/';
    return {
      path,
      state,
      edge,
      token: createHash('sha256').update(path + '\n' + canonicalJson(state)).digest('hex'),
    };
  }

  return {
    ...makeFlagsmithReader({ sdkBase, environmentKey, featureName }),
    async readOverride(id) {
      const current = await findOverride(id);
      return current ? { enabled: current.state.enabled, token: current.token } : null;
    },

    async updateOverride(id, enabled, snapshot) {
      if (typeof enabled !== 'boolean' || typeof snapshot?.token !== 'string' ||
          typeof snapshot.enabled !== 'boolean') {
        throw new Error('An approved Flagsmith override snapshot is required.');
      }
      const current = await findOverride(id);
      if (!current || current.token !== snapshot.token || current.state.enabled !== snapshot.enabled) {
        throw new Error('The Flagsmith override changed. Run a fresh check before approving.');
      }
      // This final read narrows the race; Flagsmith does not document an
      // atomic conditional write for these existing-override endpoints.
      if (current.state.enabled === enabled) return;
      const body = current.edge
        ? { feature: current.state.feature, feature_state_value: current.state.feature_state_value, enabled }
        : { enabled };
      await request(endpoint(admin, current.path), managementHeaders, 'PUT', body);
    },
  };
}
