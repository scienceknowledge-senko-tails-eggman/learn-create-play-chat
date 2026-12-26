/*
 * Home Pillar — Account & Device Privacy
 * What it does: Handles profile sign-in, avatar icon, account settings,
 * and device badge privacy choices.
 * Branch: main (Home pillar)
 * Connects to: /api/session, ./api.js, ./device-badge.js
 */

import { request } from './api.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';
import { renderDevicePrivacyForm } from './device-badge.js';

const byId = (id) => document.getElementById(id);
const status = byId('account-status');
const logos = ['🌱', '🪁', '🍊', '💎', '🌙', '🤖', '🎧', '🎨', '🎲', '🦋'];
const methods = {
  password: 'Password',
  pattern: 'Swipe pattern',
  pictures: 'Picture sequence',
  tones: 'Sound sequence',
  puzzle: 'Puzzle sequence',
};
const faces = {
  pictures: ['🌙', '🪁', '🍒', '🎨', '🌱', '🎲', '🦋', '🍉', '⭐'],
  puzzle: ['◈', '▲', '●', '⬟', '■', '⯪', '✦', '✚', '⬢'],
};
let sound;
function tone(index) {
  const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (document.documentElement.hasAttribute('data-quiet-effects') || !AudioContext) return;
  try {
    sound ||= new AudioContext();
    sound.resume();
    const pitch = sound.createOscillator();
    const volume = sound.createGain();
    pitch.frequency.value = [262, 294, 330, 349, 392, 440, 494, 523, 587][index];
    volume.gain.setValueAtTime(0.12, sound.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, sound.currentTime + 0.18);
    pitch.connect(volume).connect(sound.destination);
    pitch.start();
    pitch.stop(sound.currentTime + 0.2);
  } catch {
    /* The numbered keys are also usable silently. */
  }
}

function element(tag, label) {
  const node = document.createElement(tag);
  if (label) node.textContent = t(label);
  return node;
}
function button(label, callback) {
  const control = element('button', label);
  control.type = 'button';
  control.className = 'tool-button';
  control.addEventListener('click', callback);
  return control;
}
function report(message, error = false) {
  status.textContent = t(message);
  status.toggleAttribute('data-error', error);
}
function methodPicker(root) {
  const label = element('label', 'Sign-in method');
  const method = element('select');
  method.name = 'method';
  for (const [value, title] of Object.entries(methods)) method.add(new Option(t(title), value));
  label.append(method);
  const passwordLabel = element('label', 'Password');
  const password = element('input');
  password.type = 'password';
  password.autocomplete = 'current-password';
  password.minLength = 1;
  password.maxLength = 128;
  passwordLabel.append(password);

  const sequence = element('div');
  const progress = element('output');
  progress.setAttribute('role', 'status');
  const grid = element('div');
  grid.className = 'sign-in-grid';
  let steps = '';
  let swiping;
  let last;
  function append(tile) {
    const key = tile?.dataset.key;
    if (!key || steps.length >= 24) return;
    steps += key;
    if (method.value === 'tones') tone(Number(key) - 1);
    progress.textContent = t('{count} steps entered', { count: steps.length });
    tile.animate(
      [{ background: '#d1fbeb' }, { background: 'white' }],
      motionIsReduced() ? 0 : 350,
    );
  }
  grid.addEventListener('pointerdown', (event) => {
    if (method.value !== 'pattern' || event.button !== 0) return;
    swiping = event.pointerId;
    grid.setPointerCapture(swiping);
    last = event.target.closest('button');
    append(last);
    event.preventDefault();
  });
  grid.addEventListener('pointermove', (event) => {
    if (event.pointerId !== swiping) return;
    const tile = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-key]');
    if (tile && grid.contains(tile) && last !== tile) {
      append(tile);
      last = tile;
    }
  });
  grid.addEventListener('lostpointercapture', () => {
    swiping = undefined;
    last = null;
  });
  function clear() {
    steps = '';
    progress.textContent = t('{count} steps entered', { count: 0 });
  }
  sequence.append(grid, progress, button('Clear sequence', clear));
  root.append(label, passwordLabel, sequence);
  function render() {
    clear();
    const custom = method.value !== 'password';
    sequence.hidden = !custom;
    passwordLabel.hidden = custom;
    password.required = !custom;
    grid.replaceChildren();
    if (!custom) return;
    for (let i = 1; i <= 9; i++) {
      const tile = button(faces[method.value]?.[i - 1] || String(i), (event) => {
        if (method.value !== 'pattern' || event.detail === 0) append(tile);
      });
      tile.dataset.key = i;
      tile.setAttribute('aria-label', t('Tile {number}', { number: i }));
      grid.append(tile);
    }
  }
  method.addEventListener('change', render);
  render();
  return () => ({ method: method.value, secret: method.value === 'password' ? password.value : steps });
}

function run(work) {
  return async (event) => {
    event?.preventDefault();
    const submitter = event?.submitter || event?.currentTarget;
    if (submitter instanceof HTMLButtonElement) submitter.disabled = true;
    try {
      await work();
    } catch (error) {
      report(
        error.name === 'NotAllowedError' ? 'The passkey request was canceled or timed out.' : error.message,
        true,
      );
    } finally {
      if (submitter instanceof HTMLButtonElement) submitter.disabled = false;
    }
  };
}

// GitHub refuses to open inside a frame, so signing in uses the whole window. The open things come back afterwards.
function openSignIn(url) {
  window.top.location.assign(url);
}

function finishLegacy(result) {
  if (result.url) openSignIn(result.url);
  else location.replace('./account.html');
}

const loginForm = byId('login');
const loginMethod = methodPicker(loginForm.querySelector('[data-method-picker]'));
loginForm.addEventListener('submit', run(async () => {
  renderDevicePrivacyForm(byId('device-privacy-root')).catch(() => {});
  await request('/api/session', {});
  const fields = Object.fromEntries(new FormData(loginForm));
  finishLegacy(await request('/api/account/login', { ...fields, ...loginMethod() }));
}));

// The native apps show web pages in their own window, where Google and some other
// GitHub sign-in options refuse to work. There, sign in with a GitHub device code
// in the real browser instead.
// The apps keep github.com/login* inside the app, so open www.github.com, which the
// apps send to the real browser and GitHub redirects to github.com/login/device.
// (github.com/device is a user profile, not the sign-in page.)
const GITHUB_DEVICE_PAGE = 'https://www.github.com/login/device';
let deviceSignInEnabled = false;
let appSignInRun = 0;

function inDesktopApp() {
  return typeof window.lcpcNative === 'object' && window.lcpcNative !== null;
}

// Waits, but stops early when the person comes back to the app from the browser,
// so sign-in finishes right away instead of after the next timer.
function wait(milliseconds) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      resolve();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') finish(); };
    const timer = setTimeout(finish, milliseconds);
    document.addEventListener('visibilitychange', onVisible);
  });
}

// Phones pause the app while the browser is open, so a check can fail. Keep waiting then.
function isPassingProblem(error) {
  return error.network === true || error.status === 408 || error.status >= 500;
}

async function appSignIn() {
  const attempt = ++appSignInRun;
  const panel = byId('app-sign-in');
  const status = byId('app-sign-in-status');
  const start = await request('/api/account/device/start', {});
  byId('app-sign-in-code').textContent = start.userCode;
  status.textContent = t('Waiting for GitHub…');
  panel.hidden = false;
  window.open(GITHUB_DEVICE_PAGE, '_blank', 'noopener');
  const endsAt = Date.now() + start.expiresIn * 1000;
  let interval = start.interval;
  while (attempt === appSignInRun && Date.now() < endsAt) {
    await wait(interval * 1000);
    if (attempt !== appSignInRun) return;
    let result;
    try {
      result = await request('/api/account/device/poll', { state: start.state, app: true });
    } catch (error) {
      if (!isPassingProblem(error)) throw error;
      status.textContent = t('Waiting for GitHub…');
      continue;
    }
    if (attempt !== appSignInRun) return;
    if (!result.pending) {
      status.textContent = t('Signed in. Loading your account…');
      location.replace('./account.html?connected=1');
      return;
    }
    interval = Math.max(1, result.interval || interval);
  }
  if (attempt === appSignInRun) {
    panel.hidden = true;
    throw new Error(t('The GitHub code expired. Press Sign in with GitHub to get a new one.'));
  }
}

byId('app-sign-in-copy').addEventListener('click', () => {
  navigator.clipboard?.writeText(byId('app-sign-in-code').textContent)
    .then(() => { byId('app-sign-in-status').textContent = t('Code copied. Waiting for GitHub…'); })
    .catch(() => {});
});
byId('app-sign-in-open').addEventListener('click', () => window.open(GITHUB_DEVICE_PAGE, '_blank', 'noopener'));
byId('app-sign-in-cancel').addEventListener('click', () => {
  appSignInRun++;
  byId('app-sign-in').hidden = true;
});

byId('github-sign-in').addEventListener('click', run(async () => {
  renderDevicePrivacyForm(byId('device-privacy-root')).catch(() => {});
  const session = await request('/api/session', {});
  if (inDesktopApp() && deviceSignInEnabled && !session.account) {
    await appSignIn();
    return;
  }
  const { url } = await request('/api/account/provider', { provider: 'github' });
  openSignIn(url);
}));

byId('sign-out').addEventListener(
  'click',
  run(async () => {
    await request('/api/account/logout', {});
    // Every open thing still shows the old account, so the whole window starts again.
    window.top.location.replace('./');
  }),
);

byId('profile-settings').addEventListener(
  'submit',
  run(async () => {
    const form = byId('profile-settings');
    await request('/api/profile/settings', {
      name: form.elements.name.value,
      logo: form.elements.logo.value,
      presence: form.elements.presence.value,
      discoverable: form.elements.discoverable.checked,
      shareInterface: form.elements.shareInterface.checked,
      allowDm: form.elements.allowDm.checked,
    });
    report('Profile saved.');
  }),
);

function binary(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0));
}
function encoded(value) {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
function credentialJSON(credential) {
  if (!credential) throw new Error('A passkey was not selected.');
  if (credential.toJSON) return credential.toJSON();
  const response = {};
  for (const key of ['clientDataJSON', 'attestationObject', 'authenticatorData', 'signature', 'userHandle']) {
    if (credential.response[key]) response[key] = encoded(credential.response[key]);
  }
  return {
    id: credential.id,
    rawId: encoded(credential.rawId),
    type: credential.type,
    response,
    clientExtensionResults: credential.getClientExtensionResults(),
  };
}
async function usePasskey() {
  renderDevicePrivacyForm(byId('device-privacy-root')).catch(() => {});
  await request('/api/session', {});
  const { state, options } = await request('/api/account/passkey/begin', {});
  options.challenge = binary(options.challenge);
  const credential = await navigator.credentials.get({ publicKey: options });
  finishLegacy(await request('/api/account/passkey/finish', {
    state,
    credential: credentialJSON(credential),
  }));
}
byId('use-passkey').addEventListener('click', run(usePasskey));
const passkeyAvailable =
  window.isSecureContext && window.PublicKeyCredential && !/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname);
byId('use-passkey').hidden = !passkeyAvailable;

function showInterface(profile) {
  const label = profile.currentInterface === 'cli' ? 'Active in CLI outside the website'
    : profile.currentInterface === 'gui' ? 'Active on the website' : 'No recent activity';
  if (byId('profile-interface').textContent !== t(label)) byId('profile-interface').textContent = t(label);
}

function wirePresencePrivacy(profile, linkedGithub) {
  const group = byId('account-presence-mode');
  const note = byId('account-presence-note');
  if (!group) return;
  const buttons = [...group.querySelectorAll('[data-presence-mode]')];
  const valid = new Set(['anonymous', 'guest', 'account']);

  const readMode = () => {
    try {
      const saved = localStorage.getItem('lcpc:presence-mode');
      if (valid.has(saved)) return saved;
    } catch { /* Ignore storage restrictions. */ }
    if (!profile.account) return 'guest';
    return profile.presence === 'online' ? 'account' : 'anonymous';
  };

  const renderState = (mode) => {
    for (const presenceButton of buttons) {
      presenceButton.setAttribute('aria-pressed', String(presenceButton.dataset.presenceMode === mode));
    }
    if (!note) return;
    if (mode === 'anonymous') {
      note.textContent = t('Other people only see "Anonymous" — your name, handle, and device stay hidden.');
    } else if (mode === 'guest') {
      note.textContent = t('Other people see your guest display name without your account handle or GitHub tag.');
    } else if (linkedGithub) {
      note.textContent = t('Other people see your display name, @handle, and GitHub badge.');
    } else if (profile.account) {
      note.textContent = t('Other people see your playground account name and @handle.');
    } else {
      note.textContent = t('Sign in with GitHub above to show your GitHub account. Until then, you appear as Guest.');
    }
  };

  renderState(readMode());
  window.addEventListener('lcpc-presence-privacy', (event) => renderState(event.detail));
  window.addEventListener('storage', (event) => {
    if (event.key === 'lcpc:presence-mode') renderState(readMode());
  });

  for (const presenceButton of buttons) {
    presenceButton.addEventListener('click', () => {
      const chosen = presenceButton.dataset.presenceMode;
      try {
        localStorage.setItem('lcpc:presence-mode', chosen);
      } catch { /* Ignore storage restrictions. */ }
      window.dispatchEvent(new CustomEvent('lcpc-presence-privacy', { detail: chosen }));
      renderState(chosen);
      report('Online privacy updated.');
    });
  }
}

async function load() {
  const args = new URLSearchParams(location.search);
  if (args.get('error') === 'linked') {
    report('That GitHub account is already linked to another playground account.', true);
  } else if (args.has('error')) report('GitHub did not finish signing in. Try again.', true);
  if (args.has('connected') || args.has('error')) {
    let returnToTerminal;
    try {
      returnToTerminal = sessionStorage.getItem('lcpc:terminal-sign-in') === '1';
      sessionStorage.removeItem('lcpc:terminal-sign-in');
    } catch { /* The Account page still works without session storage. */ }
    if (args.has('connected')) {
      if (returnToTerminal) {
        location.replace('./terminal.html');
        return;
      }
      report('GitHub account connected.');
    }
  }
  renderDevicePrivacyForm(byId('device-privacy-root')).catch(() => {});
  await request('/api/session', {});
  const [profile, options] = await Promise.all([request('/api/profile'), request('/api/account/options')]);
  byId('account-forms').hidden = profile.account;
  byId('profile-card').hidden = !profile.account;
  if (profile.account) {
    byId('profile-handle').textContent = '@' + profile.handle;
    const form = byId('profile-settings');
    for (const logo of logos) form.elements.logo.add(new Option(logo, logo));
    for (const field of ['name', 'logo', 'presence']) form.elements[field].value = profile[field];
    form.elements.discoverable.checked = profile.discoverable;
    form.elements.shareInterface.checked = profile.shareInterface;
    showInterface(profile);
    setInterval(() => {
      if (!document.hidden) request('/api/profile').then(showInterface).catch(() => {});
    }, 60000);
    form.elements.allowDm.checked = profile.allowDm;
  }
  byId('terminal-setup-status').hidden = options.device;
  deviceSignInEnabled = Boolean(options.device);
  const configured = options.providers.github;
  const linked = options.connected.includes('github');
  wirePresencePrivacy(profile, linked);
  const github = byId('github-sign-in');
  github.disabled = !configured || linked;
  if (linked) github.textContent = t('GitHub account connected.');
  else if (profile.account) github.textContent = t('Link GitHub');
  byId('github-setup-status').hidden = configured;
  byId('account-link-help').hidden = !configured;
  byId('legacy-continue').textContent = t(configured ? 'Continue to GitHub' : 'Sign in to existing account');
}
void run(load)();
