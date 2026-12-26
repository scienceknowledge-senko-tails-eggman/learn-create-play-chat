/*
 * Shared Core — Display settings
 * What it does: Keeps larger text, high contrast and reduced motion the same on every page, even on pages without those switches.
 * Branch: main
 * Connects to: ./accessibility.css, ./motion.js
 */
const CORE_SETTINGS = ['large-text', 'high-contrast', 'reduced-motion'];
const controlsBySetting = new Map();

for (const setting of CORE_SETTINGS) controlsBySetting.set(setting, []);
for (const control of document.querySelectorAll('[data-accessibility]')) {
  const setting = control.dataset.accessibility;
  if (!controlsBySetting.has(setting)) controlsBySetting.set(setting, []);
  controlsBySetting.get(setting).push(control);
}

for (const [setting, controls] of controlsBySetting) {
  const key = 'one-step:accessibility:' + setting;
  const system = setting === 'reduced-motion' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch {
    // The setting can still be used in this tab when storage is blocked.
  }

  function apply(enabled) {
    for (const control of controls) control.checked = enabled;
    document.documentElement.toggleAttribute('data-' + setting, enabled);
    window.dispatchEvent(new CustomEvent('lcpc-accessibility', { detail: setting }));
  }

  function restore() {
    const enabled = saved ? saved === 'on' : Boolean(system?.matches);
    apply(enabled);
  }

  restore();
  system?.addEventListener('change', restore);
  for (const control of controls) {
    control.addEventListener('change', () => {
      saved = control.checked ? 'on' : 'off';
      apply(control.checked);
      try {
        localStorage.setItem(key, saved);
      } catch {
        // Keep the active setting for the current page.
      }
    });
  }
  window.addEventListener('storage', (event) => {
    if (event.key === key) {
      saved = event.newValue;
      restore();
    }
  });
}

for (const details of document.querySelectorAll('.site-header :is(.preferences, .site-section-menu)')) {
  details.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && details.open) {
      details.open = false;
      details.querySelector('summary').focus();
    }
  });
}
