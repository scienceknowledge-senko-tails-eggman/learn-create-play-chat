/*
 * Shared Pillar — Activity loader
 * What it does: Loads the live activity code only when its panel is opened.
 * Branch: main
 * Connects to: ./activity-live.js (built from deploy/vercel/activity.js)
 */
import { t } from './i18n.js';

const panel = document.querySelector('[data-activity-launch]');
let loading;
function load() {
  if (!panel.open || loading) return;
  loading = import('./activity-live.js').catch(() => {
    panel.querySelector('[data-activity-loading]').textContent = t('The activity room could not load. Close and reopen this panel to try again.');
    loading = null;
  });
}
panel.addEventListener('toggle', load);
for (const button of document.querySelectorAll('[data-open-activity]')) {
  button.addEventListener('click', () => {
    panel.open = true;
    panel.querySelector('summary').focus();
  });
}
if (new URL(location.href).searchParams.has('together')) panel.open = true;
load();
