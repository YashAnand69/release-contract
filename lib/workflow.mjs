import { randomUUID } from 'node:crypto';
import { InputError, validateChecks } from './contract.mjs';

const proposalLifetime = 5 * 60 * 1000;

export function makeWorkflow({ adapter, mode, feature, environment, now = Date.now }) {
  const proposals = new Map();
  let pending = Promise.resolve();

  function exclusive(action) {
    const result = pending.then(action);
    pending = result.catch(() => {});
    return result;
  }

  async function observations(checks) {
    const values = await adapter.evaluate(checks.map(check => check.id), { includeReason: true });
    return checks.map(check => {
      const observed = values[check.id];
      const enabled = typeof observed === 'object' ? observed?.enabled : observed;
      const actual = typeof enabled === 'boolean' ? enabled : null;
      return { ...check, actual, matches: actual === check.expected, reason: observed?.reason ?? null };
    });
  }

  return {
    evaluate(input) {
      return exclusive(async () => {
        const checks = validateChecks(input);
        proposals.clear();
        const rows = await observations(checks);
        const mismatches = rows.filter(row => !row.matches);
        const result = { id: randomUUID(), rows, proposal: null };
        if (mismatches.length !== 1 || rows.some(row => row.actual === null)) return result;

        const mismatch = mismatches[0];
        const snapshot = await adapter.readOverride(mismatch.id);
        if (!snapshot || snapshot.enabled !== mismatch.actual) return result;

        const proposal = {
          id: randomUUID(),
          identity: mismatch.id,
          label: mismatch.label,
          before: snapshot.enabled,
          after: mismatch.expected,
        };
        proposals.set(proposal.id, { proposal, checks, rows, snapshot, created: now() });
        return { ...result, proposal };
      });
    },
    apply(proposalId) {
      return exclusive(async () => {
        if (typeof proposalId !== 'string' || !proposals.has(proposalId)) {
          throw new InputError('This proposal is unavailable. Run the checks to review a new one.', 409);
        }
        const { proposal, checks, rows, snapshot, created } = proposals.get(proposalId);
        proposals.delete(proposalId);

        if (now() - created >= proposalLifetime) {
          return { outcome: 'stale', rows, message: 'Approval expired. No write was sent. Run the checks again.' };
        }

        const current = await observations(checks);
        const currentOverride = await adapter.readOverride(proposal.identity);
        if (!currentOverride || currentOverride.token !== snapshot.token
          || current.some((row, index) => row.actual !== rows[index].actual)) {
          return { outcome: 'stale', rows: current, message: 'Flagsmith changed after review. No write was sent. Run the checks again.' };
        }

        let writeAcknowledged = false;
        try {
          await adapter.updateOverride(proposal.identity, proposal.after, snapshot);
          writeAcknowledged = true;
        } catch {
          // A failed response may arrive after a remote write. Read only and avoid blind retries.
        }

        let verified;
        let verifiedOverride;
        try {
          verified = await observations(checks);
          verifiedOverride = await adapter.readOverride(proposal.identity);
        } catch {
          return {
            outcome: 'unverified',
            rows: [],
            message: 'Verification could not read Flagsmith. Inspect the live state before taking another action.',
          };
        }

        if (!verified.every(row => row.matches) || verifiedOverride?.enabled !== proposal.after || !writeAcknowledged) {
          return {
            outcome: 'unverified',
            rows: verified,
            message: writeAcknowledged
              ? 'Flagsmith acknowledged the write, but the observed results still differ. Recheck after propagation.'
              : 'Flagsmith did not confirm the write. Check the observed results before taking another action.',
          };
        }

        const receipt = {
          id: proposal.id,
          mode,
          feature,
          environment,
          checkedAt: new Date(now()).toISOString(),
          change: proposal,
          before: rows,
          after: verified,
        };
        return { outcome: 'verified', rows: verified, receipt, message: 'All three observed outcomes match the reviewed expectations.' };
      });
    },
    reset() {
      return exclusive(() => {
        if (mode !== 'rehearsal') throw new InputError('Reset is available in rehearsal only.', 403);
        proposals.clear();
        adapter.reset();
        return { ok: true };
      });
    },
  };
}
