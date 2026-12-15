// Display preferences follow the browser across pages.
for (const control of document.querySelectorAll('[data-accessibility]')) {
  const setting = control.dataset.accessibility;
  const key = 'one-step:accessibility:' + setting;
  function apply() {
    document.documentElement.toggleAttribute('data-' + setting, control.checked);
    window.dispatchEvent(new CustomEvent('lcpc-accessibility', { detail: setting }));
  }
  const system = setting === 'reduced-motion' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch {
    // The setting can still be used in this tab when storage is blocked.
  }
  function restore() {
    control.checked = saved ? saved === 'on' : Boolean(system?.matches);
    apply();
  }
  restore();
  system?.addEventListener('change', restore);
  control.addEventListener('change', () => {
    saved = control.checked ? 'on' : 'off';
    apply();
    try {
      localStorage.setItem(key, saved);
    } catch {
      // Keep the active setting for the current page.
    }
  });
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
