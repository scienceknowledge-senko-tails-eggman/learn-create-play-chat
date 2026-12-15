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

function releaseLaunch() {
  if (!activeLaunch) return;
  const { name, token } = activeLaunch;
  activeLaunch = undefined;
  void appRequest({ app: 'close', name, token }).catch(() => {});
}
window.addEventListener('pagehide', releaseLaunch);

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
  desktop.hidden = !ready;
  watch.hidden = !watching;
  surface.hidden = !ready && !watching;
  surface.tabIndex = canInput() ? 0 : -1;
  hints.hidden = !ready && !(watching && permission);
}

async function stopComputer() {
  releaseLaunch();
  if (!machine) return;
  const session = machine;
  input?.release(localIdentity);
  for (const identity of guestsWithInput.keys()) input?.release(identity);
  canvas = undefined;
  machine = undefined;
  ready = false;
  input = undefined;
  guestsWithInput.clear();
  root.dispatchEvent(new Event('computer-stopped'));
  render();
  await session.destroy().catch(() => {});
}

function encodeApk(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (booting || machine || guest || !event.submitter?.value) return;
  const app = event.submitter.value;
  const file = root.querySelector('#apk-file').files[0];
  if (app === 'apk' && (!file?.size || !/\.apk$/i.test(file.name) || file.size > 3 * 1024 * 1024)) {
    setStatus('Choose a standalone APK up to 3 MiB.');
    return;
  }
  const title = app === 'apk' ? file.name : event.submitter.querySelector('strong').textContent;
  const network = form.querySelector('input[name="network"]:checked')?.value || 'auto';
  booting = true;
  activeTitle = title;
  setStatus('Opening ' + title + '…');
  render();
  try {
    const data = { app, network };
    if (app === 'apk') data.apk = await encodeApk(file);
    const response = await appRequest(data);
    const result = await response.json();
    if (!response.ok) {
      setStatus(result.error || 'Could not start the app.');
      return;
    }
    activeLaunch = result;
    const session = connectDesktop(desktop, result.url, result.token, () => {
      if (machine === session && ready) {
        void stopComputer();
        setStatus('App session ended.');
      }
    });
    machine = session;
    canvas = await session.connected;
    input = createComputerInput(session);
    ready = true;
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
  await stopComputer();
  setStatus('App closed.');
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
