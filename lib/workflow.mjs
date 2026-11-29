import { randomUUID } from 'node:crypto';
import { observeIdentities, observeUnidentifiedVisitor } from './evaluation.mjs';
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

  async function readOverride(id) {
    try {
      return await adapter.readOverride(id);
    } catch {
      // An unavailable management read (undefined) differs from a confirmed absence (null).
      return undefined;
    }
  }

  return {
    evaluate(input) {
      return exclusive(async () => {
        const checks = validateChecks(input);
        proposals.clear();
        const [rows, defaultEnabled] = await Promise.all([
          observeIdentities(adapter, checks),
          observeUnidentifiedVisitor(adapter),
        ]);
        const mismatches = rows.filter(row => !row.matches);
        const result = { id: randomUUID(), rows, defaultEnabled, proposal: null };
        if (rows.some(row => row.actual === null)) {
          return { ...result, advice: 'One or more identity evaluations are unavailable. Check the SDK connection and run the contract again.' };
        }
        if (defaultEnabled === null) {
          return { ...result, advice: 'The unidentified visitor could not be evaluated. Check the SDK connection and run the contract again before approving a correction.' };
        }
        if (mismatches.length === 0) {
          const receipt = {
            id: result.id,
            kind: 'evaluation',
            checkedAt: new Date(now()).toISOString(),
            mode,
            feature,
            environment,
            rows,
            defaultEnabled,
          };
          return { ...result, receipt };
        }
        if (mismatches.length > 1) {
          return { ...result, advice: 'Several identities differ from the contract. Review the expected audience and shared targeting rules in Flagsmith before editing individual overrides.' };
        }

        const mismatch = mismatches[0];
        const snapshot = await readOverride(mismatch.id);
        if (snapshot === undefined) {
          return { ...result, advice: 'Identity evaluations succeeded, but the existing override could not be inspected. Check the management connection, permissions and flag type, then run the contract again.' };
        }
        if (!snapshot) {
          return { ...result, advice: `${mismatch.label} has no existing override for this flag. Inspect the flag default and segment targeting in Flagsmith.` };
        }
        if (snapshot.enabled !== mismatch.actual) {
          return { ...result, advice: 'The stored override differs from the SDK evaluation. Recheck after propagation and inspect targeting if the difference persists.' };
        }

        const created = now();
        const proposal = {
          id: randomUUID(),
          identity: mismatch.id,
          label: mismatch.label,
          before: snapshot.enabled,
          after: mismatch.expected,
          expiresAt: new Date(created + proposalLifetime).toISOString(),
        };
        proposals.set(proposal.id, { proposal, checks, rows, snapshot, defaultEnabled, created });
        return { ...result, proposal };
      });
    },
    apply(proposalId) {
      return exclusive(async () => {
        if (typeof proposalId !== 'string' || !proposals.has(proposalId)) {
          throw new InputError('This proposal is unavailable. Run the checks to review a new one.', 409);
        }
        const { proposal, checks, rows, snapshot, defaultEnabled, created } = proposals.get(proposalId);
        proposals.delete(proposalId);

        if (now() - created >= proposalLifetime) {
          return { outcome: 'stale', rows, defaultEnabled, message: 'Approval expired. No write was sent. Run the checks again.' };
        }

        const [current, currentDefault, currentOverride] = await Promise.all([
          observeIdentities(adapter, checks),
          observeUnidentifiedVisitor(adapter),
          readOverride(proposal.identity),
        ]);
        if (currentOverride === undefined || currentDefault === null || current.some(row => row.actual === null)) {
          return { outcome: 'unverified', rows: current, defaultEnabled: currentDefault, message: 'A fresh read was unavailable. No write was sent. Restore the connection and run the checks again.' };
        }
        if (!currentOverride || currentOverride.token !== snapshot.token
          || defaultEnabled !== currentDefault
          || current.some((row, index) => row.actual !== rows[index].actual)) {
          return { outcome: 'stale', rows: current, defaultEnabled: currentDefault, message: 'Flagsmith changed after review. No write was sent. Run the checks again.' };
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
        let verifiedDefault;
        try {
          [verified, verifiedOverride, verifiedDefault] = await Promise.all([
            observeIdentities(adapter, checks),
            readOverride(proposal.identity),
            observeUnidentifiedVisitor(adapter),
          ]);
        } catch {
          return {
            outcome: 'unverified',
            rows: [],
            message: 'Verification could not read Flagsmith. Inspect the live state before taking another action.',
          };
        }

        if (verifiedDefault !== defaultEnabled) {
          return {
            outcome: 'unverified',
            rows: verified,
            defaultEnabled: verifiedDefault,
            message: verifiedDefault === null
              ? 'The write was attempted, but the unidentified visitor could not be rechecked. Inspect the live state before taking another action.'
              : 'The unidentified visitor changed during the correction. Inspect the environment default and run a fresh contract.',
          };
        }
        if (!verified.every(row => row.matches) || verifiedOverride?.enabled !== proposal.after || !writeAcknowledged) {
          return {
            outcome: 'unverified',
            rows: verified,
            defaultEnabled: verifiedDefault,
            message: !writeAcknowledged
              ? 'Flagsmith did not confirm the write. Check the observed results before taking another action.'
              : 'Flagsmith acknowledged the write, but the readback is incomplete or differs from the contract. Recheck after propagation.',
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
          unidentifiedVisitor: { before: defaultEnabled, after: verifiedDefault },
        };
        return { outcome: 'verified', rows: verified, defaultEnabled: verifiedDefault, receipt, message: 'All three observed outcomes match the reviewed expectations.' };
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
