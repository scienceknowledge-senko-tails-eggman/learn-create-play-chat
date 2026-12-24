/*
 * What it does: Offers installation on request and explains the browser menu when needed.
 * Branch: main
 * Connects to: ./downloads.js, ./manifest.webmanifest, pillars/shared/offline.js
 */
let pendingPrompt;
let installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
let refresh = () => {};

// Save the one-use browser prompt. Never interrupt someone looking for a native installer.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  pendingPrompt = event;
  refresh();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  pendingPrompt = undefined;
  refresh();
});

function instructions(os, t) {
  if (os === 'ios') return t('In Safari, tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.');
  if (os === 'macos') return t('In Safari, choose File → Add to Dock. In Chrome or Edge, use the install option in the browser menu.');
  if (os === 'android') return t('In Chrome, open the menu and choose Add to Home screen → Install.');
  return t('Look for Install app in your browser menu. If it is missing, bookmark this site.');
}

export function webInstallPanel(os, primary, t) {
  const panel = document.createElement(primary ? 'section' : 'details');
  panel.className = primary ? 'downloads-recommended' : 'downloads-web-option';
  const copy = document.createElement('div');
  const title = document.createElement(primary ? 'h3' : 'summary');
  const help = document.createElement('p');
  help.setAttribute('role', 'status');
  if (primary) copy.append(title);
  else panel.append(title);
  copy.append(help);
  const actions = document.createElement('div');
  actions.className = 'tool-actions';
  const install = document.createElement('button');
  install.type = 'button';
  install.className = primary ? 'primary' : 'tool-button';
  install.textContent = t('Install web app');
  const open = document.createElement('a');
  open.href = './';
  open.className = 'tool-button';
  open.textContent = t('Home');
  actions.append(install, open);
  if ('serviceWorker' in navigator) {
    const offline = document.createElement('button');
    offline.type = 'button';
    offline.className = 'tool-button';
    offline.textContent = t('Offline');
    offline.addEventListener('click', () => document.querySelector('[data-offline-options]')?.click());
    actions.append(offline);
  }
  panel.append(copy, actions);
  refresh = () => {
    title.textContent = installed ? t('Web app installed') : t('Web app');
    help.textContent = installed || pendingPrompt ? '' : instructions(os, t);
    install.hidden = installed || !pendingPrompt;
  };
  install.addEventListener('click', async () => {
    const prompt = pendingPrompt;
    if (!prompt) return;
    pendingPrompt = undefined;
    install.disabled = true;
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      // A browser may withdraw the prompt. Keep the manual steps available.
    } finally {
      install.disabled = false;
      refresh();
    }
  });
  refresh();
  return panel;
}
