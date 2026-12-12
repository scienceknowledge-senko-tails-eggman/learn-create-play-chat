import { request } from './api.js';
import { t } from './i18n.js';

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
  if (document.documentElement.hasAttribute('data-quiet-effects') || !window.AudioContext) return;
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
function methodPicker(root, creating) {
  const label = element('label', 'Sign-in method');
  const method = element('select');
  method.name = 'method';
  for (const [value, title] of Object.entries(methods)) method.add(new Option(t(title), value));
  label.append(method);
  const passwordLabel = element('label', 'Password');
  const password = element('input');
  password.type = 'password';
  password.autocomplete = creating ? 'new-password' : 'current-password';
  password.minLength = creating ? 10 : 1;
  password.maxLength = 128;
  passwordLabel.append(password);

  const sequence = element('div');
  const hint = element('p', 'Choose at least 10 steps using four or more different tiles.');
  hint.hidden = !creating;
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
      document.documentElement.hasAttribute('data-reduced-motion') ? 0 : 350,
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
  sequence.append(hint, grid, progress, button('Clear sequence', clear));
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

const createMethod = methodPicker(byId('register').querySelector('[data-method-picker]'), true);
const loginMethod = methodPicker(byId('login').querySelector('[data-method-picker]'), false);
for (const [id, path, values] of [
  ['register', 'create', createMethod],
  ['login', 'login', loginMethod],
]) {
  byId(id).addEventListener(
    'submit',
    run(async () => {
      await request('/api/session', {});
      const fields = Object.fromEntries(new FormData(byId(id)));
      await request('/api/account/' + path, { ...fields, ...values() });
      location.replace('./account.html');
    }),
  );
}

byId('sign-out').addEventListener(
  'click',
  run(async () => {
    await request('/api/account/logout', {});
    location.replace('./');
  }),
);

const newMethod = methodPicker(byId('method-settings').querySelector('[data-method-picker]'), true);
byId('method-settings').addEventListener(
  'submit',
  run(async () => {
    await request('/api/account/method', newMethod());
    byId('method-settings').reset();
    byId('method-settings').querySelector('select').dispatchEvent(new Event('change'));
    byId('additional-method').open = false;
    report('Sign-in method saved.');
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
      allowDm: form.elements.allowDm.checked,
    });
    report('Profile saved.');
  }),
);

function binary(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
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
async function passkey(creating) {
  await request('/api/session', {});
  const { state, options } = await request('/api/account/passkey/' + (creating ? 'enroll' : 'begin'), {});
  options.challenge = binary(options.challenge);
  if (creating) options.user.id = binary(options.user.id);
  const credential = creating
    ? await navigator.credentials.create({ publicKey: options })
    : await navigator.credentials.get({ publicKey: options });
  await request('/api/account/passkey/' + (creating ? 'save' : 'finish'), {
    state,
    credential: credentialJSON(credential),
  });
  if (creating) report('Passkey added.');
  else location.replace('./account.html');
}
byId('add-passkey').addEventListener(
  'click',
  run(() => passkey(true)),
);
byId('use-passkey').addEventListener(
  'click',
  run(() => passkey(false)),
);
const passkeyAvailable =
  window.isSecureContext && window.PublicKeyCredential && !/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname);
for (const id of ['add-passkey', 'use-passkey']) byId(id).hidden = !passkeyAvailable;

async function load() {
  const args = new URLSearchParams(location.search);
  if (args.has('error')) report('The provider did not finish signing in. Try again.', true);
  if (args.has('connected')) report('Provider account connected.');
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
    form.elements.allowDm.checked = profile.allowDm;
  }
  if (profile.account) {
    const contacts = byId('contact-checks');
    for (const kind of ['email', 'phone']) {
      if (!profile[kind]) continue;
      const title = element('p');
      title.textContent = profile[kind] + (profile.verified.includes(kind) ? ' · ' + t('Verified') : '');
      contacts.append(title);
      if (!profile.verified.includes(kind)) {
        if (!options.verification) {
          contacts.append(element('p', 'This deployment has not connected contact verification.'));
          continue;
        }
        contacts.append(
          button(
            kind === 'email' ? 'Verify email' : 'Verify phone',
            run(async () => {
              await request('/api/account/contact', { kind });
              const code = prompt(t('Enter the verification code'));
              if (!code) return;
              await request('/api/account/contact', { kind, code });
              location.reload();
            }),
          ),
        );
      }
    }
  }
  const providers = { google: 'Google', microsoft: 'Microsoft', apple: 'Apple', github: 'GitHub' };
  for (const [id, name] of Object.entries(providers)) {
    const connected = options.connected.includes(id);
    const link = button(
      connected ? t('{provider} connected', { provider: name }) : name,
      run(async () => {
        const { url } = await request('/api/account/provider', { provider: id });
        location.assign(url);
      }),
    );
    link.disabled = connected || !options.providers[id];
    if (!options.providers[id]) link.title = t('This provider has not been configured.');
    byId('account-providers').append(link);
  }
}
void run(load)();
