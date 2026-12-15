/*
 * Create Pillar — Browser Terminal & Playground
 * What it does: Runs safe built-in commands and sends supported tasks to
 * the backend playground from a clean command bar.
 * Branch: pillar/create (merges to main)
 * Connects to: ./terminal-commands.mjs, ./api.js, ./i18n.js
 */

import { request } from './api.js';
import { appLanguage, t } from './i18n.js';
import { askPlayground, commandHelp, parseTerminalInput, runTerminalCommand } from './terminal-commands.mjs';

const terminalRequest = (path, data) => request('/api/' + path, data);
const form = document.getElementById('terminal-form');
const input = form.elements.command;
const output = document.getElementById('terminal-output');
const status = document.getElementById('terminal-status');
const account = document.getElementById('terminal-account');
const login = document.getElementById('terminal-login');
const controls = [...document.querySelectorAll('[data-command]'), form.querySelector('button')];

function append(text, echo = false) {
  const line = document.createElement('pre');
  line.dir = 'auto';
  line.textContent = text;
  if (echo) line.className = 'terminal-echo';
  output.append(line);
  if (output.childElementCount > 80) output.firstElementChild?.remove();
  output.scrollTop = output.scrollHeight;
}

const display = {
  whoami: profile => profile.account
    ? t('Signed in as {name} (@{handle}).', profile)
    : t('Using a guest profile.'),
  library: data => data.entries.map(entry => `${entry.subject} · ${entry.topic}`).join('\n') || t('No topics match this search.'),
  notebooks: data => data.docs.map(doc => doc.name).join('\n') || t('This profile has no notebooks or whiteboards yet.'),
  progress: data => data.completed.map(step => step.join(' · ')).join('\n') || t('No lesson steps completed yet.'),
  ask: reply => reply,
};

async function session() {
  await terminalRequest('session', {});
  const [profile, options] = await Promise.all([terminalRequest('profile'), terminalRequest('account/options')]);
  account.textContent = display.whoami(profile);
  login.hidden = profile.account || !options.providers.github;
}
session().catch(() => { account.textContent = t('Connect to the playground to use your saved work.'); });

login.addEventListener('click', async () => {
  login.disabled = true;
  try {
    await terminalRequest('session', {});
    const { url } = await terminalRequest('account/provider', { provider:'github' });
    try { sessionStorage.setItem('lcpc:terminal-sign-in', '1'); }
    catch { /* The Account page still opens after sign-in. */ }
    location.assign(url);
  } catch (error) {
    status.textContent = t(error.message);
    login.disabled = false;
  }
});

let running = false;
async function run(line) {
  const [command, argument] = parseTerminalInput(line);
  if (!command || running) return;
  status.textContent = '';
  if (command === 'clear') {
    output.replaceChildren();
    return;
  }
  append('› ' + line, true);
  if (command === 'help') {
    append([...commandHelp, ['clear', 'Clear command output']].map(([usage, description]) => `${usage} — ${t(description)}`).join('\n'));
    return;
  }
  running = true;
  controls.forEach(button => { button.disabled = true; });
  status.textContent = t('Running command…');
  try {
    await terminalRequest('session', {});
    const result = await runTerminalCommand(terminalRequest, command, argument,
      question => askPlayground(terminalRequest, question, appLanguage));
    append(display[command](result));
    status.textContent = '';
  } catch (error) {
    status.textContent = t(error.message);
  } finally {
    running = false;
    controls.forEach(button => { button.disabled = false; });
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (running) return;
  const line = input.value.trim();
  input.value = '';
  input.focus();
  void run(line);
});
for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', () => {
    if (button.dataset.command === 'ask') input.value = 'ask ';
    else void run(button.dataset.command);
    input.focus();
  });
}

const viewButtons = [...document.querySelectorAll('[data-terminal-view]')];
const splitGrid = document.getElementById('terminal-ai-grid');
const terminalPanel = document.getElementById('terminal-panel');
const aiPanel = document.getElementById('ai-panel');
const ownTerminalSection = document.getElementById('own-terminal-section');

function setTerminalView(view, persist = false) {
  const mode = ['both', 'terminal', 'ai'].includes(view) ? view : 'both';
  if (splitGrid) splitGrid.dataset.view = mode;
  if (terminalPanel) terminalPanel.hidden = mode === 'ai';
  if (aiPanel) aiPanel.hidden = mode === 'terminal';
  if (ownTerminalSection) ownTerminalSection.hidden = mode === 'ai';
  for (const button of viewButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.terminalView === mode));
  }
  if (persist) {
    try { localStorage.setItem('lcpc:terminal-ai-view', mode); } catch { /* Keep view for this session. */ }
  }
}

for (const button of viewButtons) {
  button.addEventListener('click', () => setTerminalView(button.dataset.terminalView, true));
}

if (viewButtons.length) {
  let initialView = 'both';
  if (location.hash === '#ai') initialView = 'ai';
  else if (location.hash === '#terminal') initialView = 'terminal';
  else {
    try {
      const saved = localStorage.getItem('lcpc:terminal-ai-view');
      if (saved === 'both' || saved === 'terminal' || saved === 'ai') initialView = saved;
    } catch { /* Default to showing both together. */ }
  }
  setTerminalView(initialView, false);
}
