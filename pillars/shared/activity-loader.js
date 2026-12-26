/*
 * Shared Pillar — Activity loader
 * What it does: Loads the live Work together panel inside Community chat space,
 * or mounts it on demand when opening a ?together= invite link on an activity page.
 * Branch: main
 * Connects to: ./activity-live.js (built from deploy/vercel/activity.js)
 */
import { revealPanel } from './scroll-panel.js';
import { t } from './i18n.js';

function ensurePanel() {
  let panel = document.querySelector('[data-activity-launch]');
  if (panel) {
    panel.hidden = false;
    return panel;
  }
  const main = document.querySelector('main');
  if (!main) return null;
  panel = document.createElement('details');
  panel.className = 'shell activity-panel';
  panel.id = 'work-together';
  panel.setAttribute('data-activity-launch', '');
  const summary = document.createElement('summary');
  summary.textContent = t('Work together');
  const note = document.createElement('p');
  note.className = 'activity-content';
  note.setAttribute('data-activity-loading', '');
  note.setAttribute('role', 'status');
  note.textContent = t('Loading activity room…');
  panel.append(summary, note);
  main.insertAdjacentElement('beforebegin', panel);
  return panel;
}

let loading;
function loadPanel(panel) {
  if (!panel || !panel.open || loading) return;
  loading = import('./activity-live.js').catch(() => {
    const note = panel.querySelector('[data-activity-loading]');
    if (note) note.textContent = t('The activity room could not load. Close and reopen this panel to try again.');
    loading = null;
  });
}

function attachPanel(panel) {
  if (!panel || panel.dataset.activityWired) return;
  panel.dataset.activityWired = '1';
  panel.hidden = false;
  panel.addEventListener('toggle', () => loadPanel(panel));
  if (panel.open) loadPanel(panel);
}

const existing = document.querySelector('[data-activity-launch]');
if (existing) attachPanel(existing);

for (const button of document.querySelectorAll('[data-open-activity]')) {
  button.addEventListener('click', () => {
    const panel = ensurePanel();
    if (!panel) return;
    attachPanel(panel);
    panel.open = true;
    panel.querySelector('summary')?.focus();
    loadPanel(panel);
  });
}

// "Work together" in the Tools menu opens the Room Hub with this address.
function openFromAddress() {
  if (location.hash !== '#work-together' || !existing) return;
  existing.open = true;
  loadPanel(existing);
  revealPanel(existing);
}

const url = new URL(location.href);
if (url.searchParams.has('together')) {
  const panel = ensurePanel();
  if (panel) {
    attachPanel(panel);
    panel.open = true;
    loadPanel(panel);
  }
} else openFromAddress();
window.addEventListener('hashchange', openFromAddress);
