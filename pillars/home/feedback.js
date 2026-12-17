/*
 * Home Pillar — Public Feedback & Requests
 * What it does: Lets people submit bug reports, ideas, and site feedback
 * and browse recent community submissions.
 * Branch: main (Home pillar)
 * Connects to: /api/feedback, ./api.js, ./i18n.js
 */

import { request } from './api.js';
import { t } from './i18n.js';

const byId = (id) => document.getElementById(id);
const form = byId('feedback-form');
const submit = byId('feedback-submit');
const list = byId('feedback-list');
const listStatus = byId('list-status');
const submitStatus = byId('submit-status');
const newer = byId('previous-feedback');
const older = byId('next-feedback');
const aiSelect = byId('feedback-ai');
const aiCustomWrap = byId('feedback-ai-custom-wrap');
const draftKey = 'one-step:feedback-draft';

let page = 1;
let sequence = 0;
let sending = false;
let haveSession = false;
let available = false;
let submission;
let confirmedIssue;
let firstPage = [];
const pendingIssues = new Map();

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function describe(node, message, failed = false) {
  node.textContent = t(message);
  node.toggleAttribute('data-error', failed);
}

function fields() {
  const raw = Object.fromEntries(new FormData(form));
  const aiName = raw.aiPreset === 'custom' ? (raw.aiCustom || '').trim() : (raw.aiPreset || '').trim();
  return {
    kind: raw.kind,
    title: raw.title,
    details: raw.details,
    privacy: raw.privacy || 'both',
    aiName,
    aiPreset: raw.aiPreset || '',
    aiCustom: raw.aiCustom || '',
  };
}

function syncAiCustomVisibility() {
  if (!aiCustomWrap || !aiSelect) return;
  aiCustomWrap.hidden = aiSelect.value !== 'custom';
}

function keepDraft() {
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({ ...fields(), submission }));
  } catch {
    // The active form can still be used if browser storage is blocked.
  }
}

function displayIssues(issues) {
  const safeIssues = Array.isArray(issues) ? issues : [];
  const kinds = { bug: t('Bug report'), feature: t('Feature request'), other: t('Other change'), issue: t('Issue') };
  const items = safeIssues.map((issue) => {
    const item = element('li');
    const meta = element('div', undefined, 'feedback-item-meta');
    meta.append(element('span', '#' + issue.number), element('span', kinds[issue.kind]),
      element('span', issue.state === 'closed' ? t('Closed') : t('Open')));
    const link = element('a', issue.title, 'feedback-item-title');
    link.href = issue.url;
    link.dir = 'auto';
    item.append(meta, link);
    if (issue.body) {
      const description = element('p', issue.body);
      description.dir = 'auto';
      if (issue.body.length <= 400) item.append(description);
      else {
        const details = element('details');
        details.append(element('summary', t('Read full feedback')), description);
        item.append(details);
      }
    }
    return item;
  });
  list.replaceChildren(...items);
}

function firstPageWithConfirmations() {
  return [...pendingIssues.values()].reverse().concat(firstPage);
}

function updateSubmit() {
  submit.disabled = !(available && haveSession && !sending);
}

async function refresh(nextPage = page, isManual = false) {
  const active = ++sequence;
  try {
    const result = await request('/api/feedback?page=' + nextPage);
    if (active !== sequence) return;
    page = nextPage;
    available = Boolean(result?.canSubmit);
    updateSubmit();
    newer.hidden = page <= 1;
    older.hidden = !result?.hasMore;
    let issues = Array.isArray(result?.issues) ? result.issues : [];
    if (page === 1 && result?.ready) {
      firstPage = issues;
      for (const issue of firstPage) pendingIssues.delete(issue.number);
      issues = firstPageWithConfirmations();
    }
    displayIssues(issues);
    if (!result?.ready) {
      describe(listStatus, 'Public feedback will appear here when the GitHub repository is ready.');
      if (!confirmedIssue) describe(submitStatus, 'The form will open for submissions when GitHub feedback is connected.');
    } else {
      describe(listStatus, issues.length ? '' : 'There are no issues on this page.');
      if (!available && !confirmedIssue) {
        describe(submitStatus, 'Feedback submissions are temporarily unavailable. Your draft stays on this page.');
      } else if (available && !sending && !confirmedIssue && !submitStatus.hasAttribute('data-error')) {
        describe(submitStatus, '');
      }
    }
    if (isManual) byId('public-feedback-title').focus({ preventScroll: true });
  } catch (error) {
    if (active === sequence) describe(listStatus, error.message, true);
  }
}

form.addEventListener('input', () => {
  syncAiCustomVisibility();
  keepDraft();
});
form.addEventListener('change', () => {
  syncAiCustomVisibility();
  keepDraft();
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (sending || !available || !haveSession) return;
  sending = true;
  updateSubmit();
  confirmedIssue = undefined;
  describe(submitStatus, 'Submitting to GitHub and Live Community Voting…');
  try {
    if (!submission) submission = crypto.randomUUID();
    keepDraft();
    const current = fields();
    const payload = {
      kind: current.kind,
      title: current.title,
      details: current.details,
      privacy: current.privacy,
      aiName: current.aiName,
      submission,
    };
    form.elements.kind.disabled = true;
    form.elements.title.readOnly = true;
    form.elements.details.readOnly = true;
    const { issue } = await request('/api/feedback', payload);
    form.reset();
    syncAiCustomVisibility();
    submission = undefined;
    keepDraft();
    confirmedIssue = issue.number;
    if (issue.state === 'open' && !firstPage.some(item => item.number === issue.number)) {
      pendingIssues.set(issue.number, issue);
    }
    displayIssues(firstPageWithConfirmations());
    describe(listStatus, '');
    submitStatus.removeAttribute('data-error');
    submitStatus.textContent = t('Published on Learn Create Play Chat live voting and GitHub as issue #{number}.', { number: confirmedIssue });
    globalThis.dispatchEvent(new CustomEvent('lcpc:governance-refresh'));
    refresh(1).catch(error => describe(listStatus, error.message, true));
  } catch (error) {
    if (error.status === 400) submission = undefined;
    form.elements.kind.disabled = false;
    keepDraft();
    describe(submitStatus, error.message, true);
  } finally {
    sending = false;
    form.elements.kind.disabled = false;
    form.elements.title.readOnly = false;
    form.elements.details.readOnly = false;
    updateSubmit();
  }
});

byId('refresh-feedback').addEventListener('click', () => refresh(page, true));
newer.addEventListener('click', () => refresh(page - 1, true));
older.addEventListener('click', () => refresh(page + 1, true));
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('feedback-main').focus();
});

async function initialize() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey)) || {};
    form.elements.kind.value = ['bug', 'feature', 'other'].includes(saved.kind) ? saved.kind : 'bug';
    form.elements.title.value = saved.title || '';
    form.elements.details.value = saved.details || '';
    if (form.elements.privacy && ['both', 'user', 'ai', 'anonymous'].includes(saved.privacy)) {
      form.elements.privacy.value = saved.privacy;
    }
    if (form.elements.aiPreset && typeof saved.aiPreset === 'string') {
      form.elements.aiPreset.value = saved.aiPreset;
    }
    if (form.elements.aiCustom && typeof saved.aiCustom === 'string') {
      form.elements.aiCustom.value = saved.aiCustom;
    }
    syncAiCustomVisibility();
    submission = saved.submission;
  } catch {
    // Start with a clean form when no draft is available.
  }
  refresh().catch(error => describe(listStatus, error.message, true));
  try {
    await request('/api/session', {});
    haveSession = true;
    updateSubmit();
  } catch (error) {
    describe(submitStatus, error.message, true);
  }
  setInterval(() => { if (!document.hidden) refresh().catch(error => describe(listStatus, error.message, true)); }, 90000);
}
initialize().catch(error => describe(listStatus, error.message, true));
