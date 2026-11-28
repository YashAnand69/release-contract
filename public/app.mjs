const sampleIntent = 'Give the new checkout to both QA testers. Leave the regular customer on classic checkout.';
const byId = (id) => document.getElementById(id);
const elements = {
  mode: byId('mode'),
  note: byId('mode-note'),
  environment: byId('environment'),
  feature: byId('feature'),
  engine: byId('engine'),
  form: byId('intent-form'),
  intent: byId('intent'),
  generate: byId('contract-button'),
  sample: byId('sample-button'),
  manual: byId('manual-button'),
  error: byId('intent-error'),
  contract: byId('contract'),
  source: byId('source'),
  checklist: byId('checklist'),
  evaluate: byId('evaluate-button'),
  saveChecks: byId('save-checks'),
  loadChecks: byId('load-checks'),
  defaultObservation: byId('default-observation'),
  evaluationState: byId('evaluation-state'),
  resultBody: byId('results-body'),
  summary: byId('evaluation-summary'),
  preview: byId('checkout-preview'),
  previewIdentity: byId('preview-identity'),
  checkoutCard: byId('checkout-card'),
  reviewState: byId('review-state'),
  placeholder: byId('review-placeholder'),
  proposal: byId('proposal'),
  target: byId('proposal-target'),
  context: byId('proposal-context'),
  before: byId('before'),
  after: byId('after'),
  approval: byId('approval'),
  approvalLabel: byId('approval-label'),
  apply: byId('apply-button'),
  result: byId('apply-result'),
  receipt: byId('receipt-panel'),
  receiptPreview: byId('receipt-preview'),
  copy: byId('copy-button'),
  download: byId('download-button'),
  reset: byId('reset-button'),
  announcements: byId('announcements'),
};
const steps = [...document.querySelectorAll('.workflow li')];
const state = {
  config: null,
  checks: [],
  source: null,
  rows: null,
  defaultEnabled: null,
  proposal: null,
  outcome: null,
  receipt: null,
  busy: false,
  previewIdentity: 'rc-customer',
};

async function request(path, data) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
  const response = await fetch(path, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const detail = result?.error ?? result?.message;
    throw new Error(typeof detail === 'string' ? detail : `Request failed (${response.status}).`);
  }
  return result;
}

function enableControls() {
  const ready = state.config !== null && !state.busy;
  elements.generate.disabled = !ready;
  elements.sample.disabled = state.busy;
  elements.manual.disabled = !ready;
  elements.intent.readOnly = state.busy;
  elements.evaluate.disabled = !ready || state.checks.length === 0;
  elements.checklist.disabled = state.busy;
  elements.saveChecks.disabled = !ready || state.checks.length === 0;
  elements.loadChecks.disabled = !ready;
  elements.loadChecks.hidden = readSavedChecks() === null;
  elements.reset.disabled = !ready;
  elements.apply.disabled = !ready || !state.proposal || !elements.approval.checked;
  elements.approval.disabled = !ready;
}

function announce(message) {
  elements.announcements.textContent = message;
}

function showError(message = '') {
  elements.error.textContent = message;
  elements.error.hidden = message === '';
}

function showEvaluationMessage(message, tone = '') {
  elements.summary.textContent = message;
  elements.summary.className = `result-summary ${tone}`;
}

function badge(element, text, tone = '') {
  element.textContent = text;
  element.className = `small-badge panel-status ${tone}`;
}

function flagValue(value) {
  if (value === true || value === 'on') return 'On';
  if (value === false || value === 'off') return 'Off';
  if (value === undefined || value === null) return 'Unknown';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className !== undefined) element.className = className;
  return element;
}

function showStep(index, finished = false) {
  for (const [position, step] of steps.entries()) {
    if (!finished && position === index) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
    step.classList.toggle('done', finished || position < index);
  }
}

function renderContract() {
  elements.contract.hidden = state.checks.length === 0;
  const legend = node('legend', 'Expected outcomes by identity', 'sr-only');
  elements.checklist.replaceChildren(legend);
  if (state.checks.length === 0) return;
  elements.source.textContent = { model: 'Model draft', rules: 'Rules draft', manual: 'Manual checks', saved: 'Saved checks' }[state.source];
  for (const check of state.checks) {
    const label = node('label', undefined, 'check-row');
    label.append(node('span', check.label));
    const select = document.createElement('select');
    for (const value of [true, false]) {
      const option = node('option', flagValue(value));
      option.value = String(value);
      select.append(option);
    }
    select.value = String(check.expected === true || check.expected === 'on');
    select.addEventListener('change', () => {
      check.expected = select.value === 'true';
      clearEvaluation();
      renderEvaluation();
      showStep(1);
    });
    label.append(select);
    elements.checklist.append(label);
  }
}

function renderRows() {
  elements.resultBody.replaceChildren();
  const placeholders = state.checks.length > 0
    ? state.checks
    : (state.config?.personas ?? []).map(({ id, label }) => ({ id, label }));
  const rows = state.rows ?? placeholders;
  if (rows.length === 0) {
    const row = node('tr');
    const cell = node('td', 'Identity results will appear here.', 'empty-table');
    cell.colSpan = 4;
    row.append(cell);
    elements.resultBody.append(row);
    return;
  }
  for (const row of rows) {
    const tr = node('tr');
    const header = node('th', row.label);
    header.scope = 'row';
    header.append(node('span', row.id));
    tr.append(header);
    for (const [index, value] of [row.expected, row.actual].entries()) {
      const td = node('td');
      td.append(value === undefined ? node('span', '—') : node('span', flagValue(value), 'signal'));
      if (index === 1 && row.reason?.includes('segment=identity_overrides')) {
        td.append(node('small', 'Identity override', 'observed-reason'));
      }
      tr.append(td);
    }
    const outcome = node('td');
    const unknown = state.rows && (row.actual === undefined || row.actual === null);
    if (state.rows) {
      const label = unknown ? 'Unknown' : row.matches ? 'Match' : 'Mismatch';
      const tone = unknown ? 'unknown' : row.matches ? 'match' : 'mismatch';
      outcome.append(node('span', label, `signal ${tone}`));
    } else {
      outcome.append(node('span', 'Pending', 'signal'));
    }
    tr.append(outcome);
    elements.resultBody.append(tr);
  }
}

function renderCheckout() {
  const rows = state.rows?.filter(row => typeof row.actual === 'boolean') ?? [];
  elements.preview.hidden = rows.length === 0;
  if (rows.length === 0) return;
  if (!rows.some(row => row.id === state.previewIdentity)) state.previewIdentity = rows[0].id;
  elements.previewIdentity.replaceChildren(...rows.map(row => {
    const option = node('option', row.label);
    option.value = row.id;
    return option;
  }));
  elements.previewIdentity.value = state.previewIdentity;
  const selected = rows.find(row => row.id === state.previewIdentity);
  elements.checkoutCard.classList.toggle('new-checkout', selected.actual);
  elements.checkoutCard.replaceChildren(
    node('strong', selected.actual ? 'New checkout' : 'Classic checkout'),
    node('span', selected.actual ? 'Review and pay on one page' : 'Review and payment are separate steps'),
  );
}

elements.previewIdentity.addEventListener('change', () => {
  state.previewIdentity = elements.previewIdentity.value;
  renderCheckout();
  elements.previewIdentity.focus();
});

function renderEvaluation() {
  renderRows();
  renderCheckout();
  elements.defaultObservation.hidden = typeof state.defaultEnabled !== 'boolean';
  if (!elements.defaultObservation.hidden) {
    elements.defaultObservation.textContent = 'Unidentified visitor · New checkout ' + flagValue(state.defaultEnabled);
  }
  elements.proposal.hidden = !state.proposal;
  elements.placeholder.hidden = Boolean(state.proposal) || Boolean(state.outcome);
  elements.approval.checked = false;
  elements.result.hidden = !state.outcome;
  elements.receipt.hidden = !state.receipt;
  if (state.receipt) elements.receiptPreview.textContent = serializeReceipt(state.receipt);

  if (state.rows) {
    const missing = state.rows.filter(({ actual }) => actual === undefined || actual === null).length;
    const matches = state.rows.filter(({ matches, actual }) => matches && actual !== undefined && actual !== null).length;
    const total = state.rows.length;
    const tone = missing ? 'warn' : matches === total ? 'good' : 'bad';
    badge(elements.evaluationState, missing ? 'Incomplete' : `${matches}/${total} matched`, tone);
    showEvaluationMessage(`${matches} of ${total} identities matched.${missing ? ` ${missing} could not be verified.` : ''}`, tone);
  } else {
    badge(elements.evaluationState, 'Awaiting checks');
    showEvaluationMessage(state.checks.length ? 'Review the expected outcomes, then run the checks.' : 'Generate checks from your intent to get started.');
  }

  if (state.proposal) {
    const { identity, label, before, after } = state.proposal;
    badge(elements.reviewState, 'Approval needed', 'warn');
    elements.target.textContent = label || identity || 'Flag correction';
    elements.context.textContent = [identity, state.config?.feature, state.config?.environment].filter(Boolean).join(' · ') + ' · Existing identity override';
    elements.before.textContent = flagValue(before);
    elements.after.textContent = flagValue(after);
    elements.approvalLabel.textContent = state.config?.mode === 'live'
      ? 'I approve this exact change in the configured Flagsmith environment.'
      : 'I approve this exact correction in the rehearsal.';
  } else if (state.outcome) {
    const status = {
      verified: ['Verified', 'good'],
      stale: ['Stale approval', 'warn'],
      unverified: ['Unverified', 'warn'],
    }[state.outcome.status] ?? ['Unverified', 'warn'];
    badge(elements.reviewState, ...status);
    elements.result.className = `inline-message ${status[1]}`;
    elements.result.textContent = state.outcome.message;
  } else if (state.rows) {
    const allMatched = state.rows.length > 0 && state.rows.every(({ matches, actual }) => matches && actual !== undefined && actual !== null);
    badge(elements.reviewState, allMatched ? 'No change needed' : 'No correction proposed', allMatched ? 'good' : '');
    elements.placeholder.textContent = allMatched
      ? 'Every checked identity matched. There is no change to approve.'
      : 'There is no supported correction for these results. Review the mismatches before changing anything.';
  } else {
    badge(elements.reviewState, 'Awaiting checks');
    elements.placeholder.textContent = 'A proposed correction will appear here if a check finds a mismatch it can address.';
  }
  enableControls();
}

function clearEvaluation() {
  state.rows = null;
  state.defaultEnabled = null;
  state.proposal = null;
  state.outcome = null;
  state.receipt = null;
}

function clearContract() {
  state.checks = [];
  state.source = null;
  clearEvaluation();
  renderContract();
  renderEvaluation();
  showStep(0);
}

async function perform(button, busyText, callback, handleError = (error) => showError(error.message)) {
  if (state.busy || !state.config) return;
  const original = button.innerHTML;
  state.busy = true;
  button.textContent = busyText;
  enableControls();
  showError();
  try {
    await callback();
  } catch (error) {
    handleError(error);
  } finally {
    state.busy = false;
    button.innerHTML = original;
    enableControls();
  }
}

function serializeReceipt(receipt) {
  return typeof receipt === 'string' ? receipt : JSON.stringify(receipt, null, 2);
}

elements.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const intent = elements.intent.value.trim();
  if (intent.length === 0) {
    showError('Enter a rollout brief before generating checks.');
    elements.intent.focus();
    return;
  }
  void perform(elements.generate, 'Generating…', async () => {
    clearContract();
    const { checks, source } = await request('/api/contract', { intent });
    state.checks = checks.map((check) => ({ ...check }));
    state.source = source;
    renderContract();
    renderEvaluation();
    showStep(1);
    announce('Check the draft expectations for each identity, then run the checks.');
  });
});

elements.intent.addEventListener('input', () => {
  if (state.checks.length > 0) clearContract();
  showError();
});

elements.sample.addEventListener('click', () => {
  if (elements.intent.value !== sampleIntent) {
    elements.intent.value = sampleIntent;
    clearContract();
    showError();
  }
  elements.intent.focus();
});

elements.manual.addEventListener('click', () => {
  if (!state.config?.personas?.length) return;
  clearEvaluation();
  showError();
  state.checks = state.config.personas.map((persona) => ({ ...persona }));
  state.source = 'manual';
  renderContract();
  renderEvaluation();
  showStep(1);
  elements.checklist.querySelector('select')?.focus();
  announce('Manual checks loaded. Edit each expected outcome before evaluating.');
});

function savedChecksKey() {
  const { mode, environment, feature } = state.config;
  return 'release-contract/checks/' + JSON.stringify([mode, environment, feature]);
}

function readSavedChecks() {
  if (!state.config) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(savedChecksKey()));
    if (!saved || !state.config.personas.every(({ id }) => typeof saved[id] === 'boolean')) return null;
    return state.config.personas.map(persona => ({ ...persona, expected: saved[persona.id] }));
  } catch {
    return null;
  }
}

elements.saveChecks.addEventListener('click', () => {
  try {
    const values = Object.fromEntries(state.checks.map(({ id, expected }) => [id, expected]));
    localStorage.setItem(savedChecksKey(), JSON.stringify(values));
    showError();
    elements.saveChecks.textContent = 'Checks saved';
    announce('Expected outcomes saved in this browser.');
    enableControls();
    setTimeout(() => { elements.saveChecks.textContent = 'Save checks'; }, 1600);
  } catch {
    showError('This browser could not save your checks.');
  }
});

elements.loadChecks.addEventListener('click', () => {
  const saved = readSavedChecks();
  if (!saved) return;
  clearEvaluation();
  state.checks = saved;
  state.source = 'saved';
  renderContract();
  renderEvaluation();
  showStep(1);
  announce('Saved expectations loaded. Run fresh checks before reviewing any correction.');
});

elements.evaluate.addEventListener('click', () => {
  void perform(elements.evaluate, 'Checking…', async () => {
    clearEvaluation();
    renderEvaluation();
    showEvaluationMessage('Checking the configured flag for each identity…');
    const { rows, proposal, defaultEnabled } = await request('/api/evaluate', {
      checks: state.checks.map(({ id, expected }) => ({ id, expected })),
    });
    state.rows = rows;
    state.defaultEnabled = defaultEnabled;
    state.proposal = proposal;
    renderEvaluation();
    showStep(2, !proposal && rows.length > 0 && rows.every(({ matches }) => matches));
    if (proposal) {
      byId('review-panel').focus({ preventScroll: true });
      announce('Review the exact proposed correction before approving it.');
    }
  }, (error) => {
    showEvaluationMessage(`Could not complete the identity checks. ${error.message}`, 'bad');
    announce('Identity checks failed.');
  });
});

elements.approval.addEventListener('change', enableControls);
elements.apply.addEventListener('click', () => {
  if (!elements.approval.checked || !state.proposal) return;
  const proposalId = state.proposal.id;
  void perform(elements.apply, 'Applying…', async () => {
    const { outcome, rows, message, receipt, defaultEnabled } = await request('/api/apply', { proposalId });
    state.rows = Array.isArray(rows) && rows.length > 0 ? rows : null;
    state.defaultEnabled = defaultEnabled;
    state.outcome = { status: outcome, message };
    state.receipt = receipt ?? null;
    state.proposal = null;
    renderEvaluation();
    showStep(outcome === 'verified' ? 2 : 1, outcome === 'verified');
  }, (error) => {
    state.rows = null;
    state.defaultEnabled = null;
    state.proposal = null;
    state.outcome = { status: 'unverified', message: `The server did not confirm the outcome. Re-run the identity checks before trying another change. ${error.message}` };
    renderEvaluation();
    showStep(1);
  });
});

elements.reset.addEventListener('click', () => {
  if (state.config?.mode !== 'rehearsal') return;
  void perform(elements.reset, 'Resetting…', async () => {
    await request('/api/reset', {});
    elements.intent.value = sampleIntent;
    clearContract();
    announce('Rehearsal reset. The sample brief is ready.');
  });
});

elements.copy.addEventListener('click', async () => {
  if (!state.receipt) return;
  try {
    await navigator.clipboard.writeText(serializeReceipt(state.receipt));
    elements.copy.textContent = 'Copied';
    announce('Receipt copied.');
    setTimeout(() => { elements.copy.textContent = 'Copy receipt'; }, 1600);
  } catch {
    elements.receiptPreview.focus();
    const range = document.createRange();
    range.selectNodeContents(elements.receiptPreview);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    announce('Receipt selected. Use your browser’s copy command.');
  }
});

elements.download.addEventListener('click', () => {
  if (!state.receipt) return;
  const asText = typeof state.receipt === 'string';
  const data = new Blob([serializeReceipt(state.receipt)], { type: asText ? 'text/plain' : 'application/json' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `release-contract-receipt.${asText ? 'txt' : 'json'}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

async function initialize() {
  try {
    state.config = await request('/api/status');
    const { mode, environment, feature, model } = state.config;
    const live = mode === 'live';
    elements.mode.className = `mode ${live ? 'live' : 'rehearsal'}`;
    elements.mode.querySelector('span').textContent = live ? 'Live Flagsmith' : 'Rehearsal';
    elements.environment.textContent = environment;
    elements.feature.textContent = feature;
    elements.engine.textContent = model ? 'Model available' : 'Deterministic rules';
    elements.note.textContent = live
      ? 'Checks query Flagsmith. Approval can change the configured test flag.'
      : 'Uses local fixture data. No Flagsmith changes are made.';
    elements.reset.hidden = live;
    renderEvaluation();
  } catch (error) {
    elements.mode.querySelector('span').textContent = 'Unavailable';
    elements.note.textContent = 'Reload after the application server is running.';
    showError(`Could not load the run configuration. ${error.message}`);
  }
}

void initialize();
