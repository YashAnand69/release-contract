export async function observeIdentities(adapter, checks) {
  const values = await adapter.evaluate(checks.map(check => check.id), { includeReason: true, allowPartial: true });
  return checks.map(check => {
    const observed = values[check.id];
    const enabled = typeof observed === 'object' ? observed?.enabled : observed;
    const actual = typeof enabled === 'boolean' ? enabled : null;
    return { ...check, actual, matches: actual === check.expected, reason: observed?.reason ?? null };
  });
}

export async function observeUnidentifiedVisitor(adapter) {
  try {
    const value = await adapter.evaluateDefault();
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}
