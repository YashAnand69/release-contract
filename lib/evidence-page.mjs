const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const flag = value => value === true ? 'On' : value === false ? 'Off' : 'Unknown';

export function evidencePage(receipt) {
  const rows = receipt.after.map(row => {
    const prior = receipt.before.find(item => item.id === row.id);
    return `<tr><th scope="row">${escape(row.label)}<span>${escape(row.id)}</span></th><td>${flag(row.expected)}</td><td>${flag(prior?.actual)}</td><td>${flag(row.actual)}</td></tr>`;
  }).join('');
  const target = receipt.after.find(row => row.id === receipt.change.identity);
  const matched = receipt.after.filter(row => row.matches).length;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.png" type="image/png"><title>Recorded live run · Release Contract</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/evidence.css"></head>
<body><main class="shell evidence-page"><a href="/#intent-panel">← Open the workspace</a>
<h1>Recorded live run</h1>
<p class="lede">Two QA testers were supposed to see the new checkout. One customer test account also received it. This saved run shows what Flagsmith served before and after correcting that account’s override.</p>
<dl><dt>Source</dt><dd>Live Flagsmith · disposable sandbox</dd><dt>Captured</dt><dd><time datetime="${escape(receipt.checkedAt)}">${escape(receipt.checkedAt.replace('T',' ').replace(/\.\d+Z$/, ' UTC'))}</time></dd>
<dt>Environment</dt><dd>${escape(receipt.environment)}</dd><dt>Feature</dt><dd>${escape(receipt.feature)}</dd></dl>
<section class="panel evidence-card"><h2>Who got the new checkout?</h2>
<table><caption class="sr-only">Expected checkout compared with the Flagsmith reads before and after the correction</caption><thead><tr><th scope="col">Test identity</th><th scope="col">Expected</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>${rows}</tbody></table>
<p>Unidentified visitor · ${flag(receipt.unidentifiedVisitor.before)} before, ${flag(receipt.unidentifiedVisitor.after)} after.</p></section>
<h2>What changed</h2><p>The scripted approval in this sandbox demonstration set the existing override for <strong>${escape(target.label)}</strong> from ${flag(receipt.change.before)} to ${flag(receipt.change.after)}. The app read the stored override back and checked the audience again. ${matched} of ${receipt.after.length} named identities matched their expected result.</p>
<p class="lede">This is a historical snapshot of synthetic accounts. Open the workspace to check the current environment.</p>
<footer><a href="/evidence/receipt.json" download="release-contract-live-receipt.json">Download original receipt (JSON)</a><a href="/#intent-panel">Run your own checks →</a></footer>
</main></body></html>`;
}
