/*
 * Create Pillar — Cloud Apps page
 * What it does: Starts a cloud computer, shows its screen, and shares it with friends.
 * Branch: pillar/create (merges to main)
 * Connects to: ./remote-desktop.js, ./computer-input.js, ./activity.js, api/launch.mjs
 */
import { request } from '../../pillars/shared/api.js';
import { t } from '../../pillars/shared/i18n.js';
import { connectDesktop } from './remote-desktop.js';
import { createComputerInput, hasKey } from './computer-input.js';

const root = document.querySelector('[data-computer]');
const form = root.querySelector('#computer-boot');
const stop = root.querySelector('#computer-stop');
const networkLive = root.querySelector('#computer-network-live');
const networkSelect = root.querySelector('#computer-network-select');
const surface = root.querySelector('#computer-surface');
let canvas;
const desktop = root.querySelector('#remote-display');
let activeLaunch;
let activeTitle = '';
const androidKeys = root.querySelector('#android-keys');
// Uploads go in 60 KB pieces; the app session accepts messages up to 64 KB.
const UPLOAD_CHUNK_BYTES = 60 * 1024;
const MAX_APK_BYTES = 200 * 1024 * 1024;
// Wait for the socket to send most of what is queued before adding more.
const UPLOAD_QUEUE_BYTES = 1024 * 1024;
const UPLOAD_SECONDS = 180;
let activePlatform = '';
const networkLabels = {
  offline: 'Offline',
  allowlist: 'Safe allowlist',
  online: 'Public internet',
};

function appRequest(data) {
  return fetch('/app-session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), keepalive: data.app === 'close',
  });
}

const savedFiles = form.querySelector('[value="saved"]');
const fileStatus = root.querySelector('#file-status');
const WARNING_MS = 5 * 60 * 1000;
let warningTimer;
let storageChosen = false;
form.addEventListener('change', event => {
  if (event.target.name === 'storage') storageChosen = true;
});

async function checkStorage() {
  const session = await request('/api/session', {}).catch(() => null);
  if (!session) {
    // A failed account check must never silently turn a saved session into a temporary one.
    if (!storageChosen) form.querySelector('[value="temporary"]').checked = false;
    root.querySelector('#storage-login').textContent = t('Could not check your account. Reload or choose Temporary.');
    return;
  }
  const signedIn = session.account === true;
  savedFiles.disabled = !signedIn;
  if (signedIn && !storageChosen) savedFiles.checked = true;
  root.querySelector('#storage-login').hidden = signedIn;
  root.querySelector('#storage-help').hidden = !signedIn;
}
const storageReady = checkStorage();

function showStorage(launch) {
  fileStatus.hidden = false;
  const hint = launch.saved
    ? t('My files · Save in Documents on Linux or Windows, or internal storage on Android.')
    : t('Temporary · Files disappear when this session ends.');
  fileStatus.textContent = hint;
  warningTimer = setTimeout(() => {
    fileStatus.textContent = t('Less than five minutes left. Save your work now.') + ' ' + hint;
  }, Math.max(0, launch.remainingMs - WARNING_MS));
}

async function releaseLaunch() {
  clearTimeout(warningTimer);
  fileStatus.hidden = true;
  if (!activeLaunch) return true;
  const { name, token } = activeLaunch;
  activeLaunch = undefined;
  const response = await appRequest({ app: 'close', name, token }).catch(() => null);
  return response?.ok || response?.status === 404;
}
window.addEventListener('pagehide', releaseLaunch);
window.addEventListener('storage', event => {
  if (event.key === 'lcpc:account-change') location.reload();
});

const watch = root.querySelector('#computer-watch');
const hints = root.querySelector('#computer-keys');
const cursorLayer = root.querySelector('#computer-cursors');
const setStatus = message => { root.querySelector('#computer-status').textContent = t(message); };
const colors = ['#6844a7', '#8c3d57', '#135968', '#35652c', '#98461e', '#3f56a5', '#815816'];
const localIdentity = Symbol('local');
let machine;
let booting = false;
let ready = false;
let input;
let activity;
let remoteVideo;
let permission;
let guest = new URL(location.href).searchParams.has('together');
let lastMove = 0;
let lastCursor = 0;
const cursors = new Map();
const guestsWithInput = new Map();

function render() {
  const watching = !!remoteVideo && !!activity && !activity.host;
  form.hidden = guest || !!machine || booting;
  stop.hidden = !machine;
  stop.disabled = booting;
  if (networkLive) {
    networkLive.hidden = !ready || !activeLaunch;
    if (networkSelect && activeLaunch?.network && !networkSelect.disabled) {
      networkSelect.value = activeLaunch.network;
    }
  }
  androidKeys.hidden = !(activePlatform === 'android' && (ready || (watching && permission)));
  surface.classList.toggle('portrait', activePlatform === 'android');
  desktop.hidden = !ready;
  watch.hidden = !watching;
  surface.hidden = !ready && !watching;
  surface.tabIndex = canInput() ? 0 : -1;
  hints.hidden = !ready && !(watching && permission);
}

async function stopComputer() {
  const closing = releaseLaunch();
  if (!machine) return closing;
  const session = machine;
  input?.release(localIdentity);
  for (const identity of guestsWithInput.keys()) input?.release(identity);
  canvas = undefined;
  machine = undefined;
  activePlatform = '';
  ready = false;
  input = undefined;
  guestsWithInput.clear();
  root.dispatchEvent(new Event('computer-stopped'));
  render();
  await session.destroy().catch(() => {});
  return closing;
}

const waitFor = milliseconds => new Promise(resolve => { setTimeout(resolve, milliseconds); });

// Send the APK to the running Android session, then wait for its answer.
async function uploadApk(url, token, file) {
  const socket = new WebSocket(url + '/install');
  socket.binaryType = 'arraybuffer';
  const answer = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The upload took too long.')), UPLOAD_SECONDS * 1000);
    socket.addEventListener('message', message => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(message.data));
      } catch {
        reject(new Error('The app session sent an unreadable answer.'));
      }
    }, { once: true });
    socket.addEventListener('close', () => {
      clearTimeout(timer);
      reject(new Error('The upload stopped.'));
    }, { once: true });
  });
  answer.catch(() => {});
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.send(token);
  for (let start = 0; start < file.size; start += UPLOAD_CHUNK_BYTES) {
    while (socket.bufferedAmount > UPLOAD_QUEUE_BYTES) await waitFor(50);
    socket.send(await file.slice(start, start + UPLOAD_CHUNK_BYTES).arrayBuffer());
    setStatus(`Uploading ${file.name}… ${Math.min(100, Math.round(((start + UPLOAD_CHUNK_BYTES) / file.size) * 100))}%`);
  }
  socket.send('done');
  setStatus('Installing ' + file.name + '…');
  try {
    return await answer;
  } finally {
    socket.close();
  }
}

function pressAndroidKey(code) {
  sendInput(['key', code, true]);
  sendInput(['key', code, false]);
}
androidKeys.addEventListener('click', event => {
  const code = event.target.closest('[data-android-key]')?.dataset.androidKey;
  if (code && canInput()) pressAndroidKey(code);
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (booting || machine || guest || !event.submitter?.value) return;
  const choice = event.submitter.value;
  const file = root.querySelector('#apk-file').files[0];
  // The file name must end in .apk (any capital letters).
  if (choice === 'apk' && (!file?.size || !/\.apk$/i.test(file.name) || file.size > MAX_APK_BYTES)) {
    setStatus('Choose an APK file up to 200 MB.');
    return;
  }
  // Your own APK installs on the Android home screen session.
  const app = choice === 'apk' ? 'android-home' : choice;
  const title = choice === 'apk' ? file.name : event.submitter.querySelector('strong').textContent;
  const network = form.querySelector('input[name="network"]:checked')?.value || 'auto';
  booting = true;
  activeTitle = title;
  activePlatform = event.submitter.dataset.platform || '';
  setStatus('Opening ' + title + '…');
  render();
  try {
    await storageReady;
    const storage = form.querySelector('input[name="storage"]:checked')?.value;
    if (!storage) {
      setStatus('Reload to check your account or choose Temporary.');
      return;
    }
    const response = await appRequest({ app, network, storage });
    const result = await response.json();
    if (!response.ok) {
      setStatus(result.error || 'Could not start the app.');
      return;
    }
    activeLaunch = result;
    showStorage(result);
    const session = connectDesktop(desktop, result.url, result.token, () => {
      if (machine === session && ready) {
        void stopComputer();
        setStatus(result.saved ? 'Session ended. Reopen with My files to continue.' : 'Temporary session ended.');
      }
    });
    machine = session;
    canvas = await session.connected;
    input = createComputerInput(session);
    ready = true;
    render();
    if (choice === 'apk') {
      const installed = await uploadApk(result.url, result.token, file).catch(error => ({ error: error.message }));
      if (installed.error) {
        setStatus(installed.error);
        return;
      }
    }
    const modeLabel = networkLabels[result.network];
    setStatus(modeLabel ? `${title} · ${modeLabel}` : title);
  } catch {
    await stopComputer();
    setStatus('The app connection failed. Try opening it again.');
  } finally {
    booting = false;
    render();
  }
});
networkSelect?.addEventListener('change', async () => {
  if (!activeLaunch || !ready) return;
  const previous = activeLaunch.network || 'offline';
  const next = networkSelect.value;
  networkSelect.disabled = true;
  setStatus('Updating network access…');
  try {
    const response = await appRequest({
      app: 'network',
      name: activeLaunch.name,
      token: activeLaunch.token,
      network: next,
    });
    const result = await response.json();
    if (!response.ok) {
      networkSelect.value = previous;
      setStatus(result.error || 'Could not update network access.');
      return;
    }
    activeLaunch.network = result.network;
    const modeLabel = networkLabels[result.network] || result.network;
    setStatus(`${activeTitle} · ${modeLabel}`);
  } catch {
    networkSelect.value = previous;
    setStatus('Could not update network access.');
  } finally {
    networkSelect.disabled = false;
  }
});
stop.addEventListener('click', async () => {
  const saved = activeLaunch?.saved;
  booting = true;
  setStatus('Closing app…');
  const closed = await stopComputer();
  booting = false;
  render();
  if (!closed) setStatus('Could not confirm closing. The session may still be running.');
  else if (saved) setStatus('App closed. Reopen with My files to continue.');
  else setStatus('Temporary session closed.');
});

function canInput() {
  return ready || (!!remoteVideo && !!activity && !activity.host && !!permission);
}

function sendInput(action) {
  if (ready) input.receive(localIdentity, action);
  else if (canInput()) activity.sendInput(permission, action);
}

function releaseLocal() {
  sendInput(['release']);
}

function coordinates(event) {
  const view = ready ? canvas : remoteVideo;
  const rect = view?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  const limit = value => Math.min(1, Math.max(0, value));
  return [limit((event.clientX - rect.x) / rect.width), limit((event.clientY - rect.y) / rect.height)];
}

surface.addEventListener('pointermove', event => {
  const point = coordinates(event);
  if (!point) return;
  const now = performance.now();
  if (activity && now - lastCursor >= 70) {
    activity.cursor(...point);
    lastCursor = now;
  }
  if (canInput() && now - lastMove >= 22) {
    sendInput(['pointer', ...point, event.buttons & 7]);
    lastMove = now;
  }
});

function pointerButton(event) {
  if (!canInput() || event.button > 2) return;
  const point = coordinates(event);
  if (!point) return;
  event.preventDefault();
  surface.focus({ preventScroll: true });
  if (event.type === 'pointerdown' && !surface.hasPointerCapture(event.pointerId)) {
    surface.setPointerCapture(event.pointerId);
  }
  sendInput(['pointer', ...point, event.buttons & 7]);
}
surface.addEventListener('pointerdown', pointerButton);
surface.addEventListener('pointerup', pointerButton);
surface.addEventListener('pointercancel', releaseLocal);
surface.addEventListener('contextmenu', event => { if (canInput()) event.preventDefault(); });
surface.addEventListener('wheel', event => {
  if (document.activeElement !== surface || !canInput() || !event.deltaY) return;
  event.preventDefault();
  sendInput(['wheel', -Math.sign(event.deltaY)]);
}, { passive: false });

function keyboard(event) {
  if (!canInput()) return;
  if (event.type === 'keydown' && event.ctrlKey && event.code === 'Escape') {
    event.preventDefault();
    releaseLocal();
    surface.blur();
    return;
  }
  if (!hasKey(event.code)) return;
  event.preventDefault();
  sendInput(['key', event.code, event.type === 'keydown']);
}
surface.addEventListener('keydown', keyboard);
surface.addEventListener('keyup', keyboard);
surface.addEventListener('blur', releaseLocal);
window.addEventListener('blur', releaseLocal);

export const computer = {
  connect(options) {
    activity = options;
    guest = !options.host;
    setStatus(options.host ? '' : 'Waiting for the host to share the app.');
    render();
  },
  disconnect() {
    activity = undefined;
    permission = undefined;
    this.releaseGuests();
    for (const identity of cursors.keys()) this.removePeer(identity);
    this.watch(null);
  },
  allowGuestInput(value) {
    permission = value;
    render();
  },
  capture() {
    if (!ready) throw new Error('Start the app before sharing it.');
    if (!canvas.captureStream) throw new Error('This browser cannot share the app display.');
    const source = canvas;
    const track = source.captureStream(18).getVideoTracks()[0];
    // A quiet VNC display may never paint a first frame for a new viewer.
    const refresh = setInterval(() => {
      if (source !== canvas || track.readyState === 'ended') {
        clearInterval(refresh);
        return;
      }
      if (source.width && source.height) {
        source.getContext('2d').drawImage(source, 0, 0, 1, 1, 0, 0, 1, 1);
      }
    }, 1000);
    return track;
  },
  watch(video) {
    remoteVideo = video;
    if (video && !ready) {
      video.addEventListener('loadedmetadata', () => {
        activePlatform = video.videoHeight > video.videoWidth ? 'android' : 'windows';
        render();
      }, { once: true });
    }
    if (video) watch.replaceChildren(video);
    else watch.replaceChildren();
    if (activity && !activity.host) {
      setStatus(video ? 'Viewing the host’s app.' : 'Waiting for the host to share the app.');
    }
    render();
  },
  receive(identity, action) {
    if (!input) return;
    const now = performance.now();
    let rate = guestsWithInput.get(identity);
    if (!rate || now >= rate.expires) {
      rate = { expires: now + 1000, count: 0 };
      guestsWithInput.set(identity, rate);
    }
    if (++rate.count <= 140 || action?.[0] === 'release' || (action?.[0] === 'key' && action[2] === false)) {
      input.receive(identity, action);
    } else {
      input.release(identity);
    }
  },
  releaseGuests() {
    for (const identity of guestsWithInput.keys()) input?.release(identity);
    guestsWithInput.clear();
  },
  removePeer(identity) {
    input?.release(identity);
    guestsWithInput.delete(identity);
    const cursor = cursors.get(identity);
    if (!cursor) return;
    clearTimeout(cursor.timer);
    cursor.node.remove();
    cursors.delete(identity);
  },
  showCursor(identity, name, x, y) {
    if (surface.hidden) return;
    if (!cursors.has(identity)) {
      const node = document.createElement('span');
      node.className = 'activity-cursor';
      node.textContent = name.slice(0, 36);
      const color = colors.find(value => ![...cursors.values()].some(cursor => cursor.color === value));
      node.style.setProperty('--cursor-color', color || colors[0]);
      cursorLayer.append(node);
      cursors.set(identity, { node, color });
    }
    const cursor = cursors.get(identity);
    cursor.node.hidden = false;
    cursor.node.style.left = `${x * 100}%`;
    cursor.node.style.top = `${y * 100}%`;
    clearTimeout(cursor.timer);
    cursor.timer = setTimeout(() => { cursor.node.hidden = true; }, 2500);
  },
};
render();

// Keep both panels mounted so switching views preserves the session and unfinished code.
const workspace = root.querySelector('.cloud-workspace');
const editor = root.querySelector('#cloud-editor');
const views = root.querySelectorAll('[data-workspace-view]');
function showWorkspace(view) {
  workspace.dataset.view = view;
  workspace.querySelector('.computer-card').hidden = view === 'code';
  root.querySelector('#cloud-code').hidden = view === 'apps';
  if (view !== 'apps' && !editor.hasAttribute('src')) editor.src = './terminal.html?workspace=cloud';
  for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.workspaceView === view));
}
for (const button of views) button.addEventListener('click', () => showWorkspace(button.dataset.workspaceView));
if (location.hash === '#together') showWorkspace('both');
