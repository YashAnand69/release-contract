import { personas } from './contract.mjs';

export function makeRehearsalAdapter() {
  const overrides = new Map();
  let revision = 0;

  function reset() {
    for (const { id } of personas) overrides.set(id, { enabled: true, token: String(++revision) });
  }
  reset();

  return {
    reset,
    async evaluateDefault() { return false; },
    async evaluate(ids, { includeReason = false } = {}) {
      return Object.fromEntries(ids.map(id => {
        const override = overrides.get(id);
        const enabled = override?.enabled ?? false;
        const reason = override ? 'TARGETING_MATCH; segment=identity_overrides' : null;
        return [id, includeReason ? { enabled, reason } : enabled];
      }));
    },
    async readOverride(id) {
      return overrides.get(id) ?? null;
    },
    async updateOverride(id, enabled, snapshot) {
      if (overrides.get(id)?.token !== snapshot.token) throw new Error('The override changed.');
      overrides.set(id, { enabled, token: String(++revision) });
    },
  };
}
