// Display preferences follow the browser between Learn and Community.
for (const control of document.querySelectorAll('[data-accessibility]')) {
  const setting = control.dataset.accessibility;
  const key = 'one-step:accessibility:' + setting;
  function apply() {
    document.documentElement.toggleAttribute('data-' + setting, control.checked);
  }
  try {
    control.checked = localStorage.getItem(key) === 'on';
  } catch {
    // The setting can still be used in this tab when storage is blocked.
  }
  apply();
  control.addEventListener('change', () => {
    apply();
    try {
      localStorage.setItem(key, control.checked ? 'on' : 'off');
    } catch {
      // Keep the active setting for the current page.
    }
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key) {
      control.checked = event.newValue === 'on';
      apply();
    }
  });
  const details = control.closest('details');
  if (control === details.querySelector('[data-accessibility]')) {
    details.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && details.open) {
        details.open = false;
        details.querySelector('summary').focus();
      }
    });
  }
}
