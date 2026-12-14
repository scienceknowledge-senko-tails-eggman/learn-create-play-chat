import { t } from '../../prototype/i18n.js';
import { createComputerInput, hasKey } from './computer-input.js';

const root = document.querySelector('[data-computer]');
const form = root.querySelector('#computer-boot');
const system = root.querySelector('#computer-system');
const fileFields = root.querySelector('#computer-files');
const stop = root.querySelector('#computer-stop');
const surface = root.querySelector('#computer-surface');
const local = root.querySelector('#computer-local');
const browserCanvas = local.querySelector('canvas');
let canvas = browserCanvas;
const desktop = root.querySelector('#remote-display');
const fields = root.querySelector('#remote-fields');
const address = root.querySelector('#remote-url');
const password = root.querySelector('#remote-pass');
const remoteHelp = {
  'remote-linux': 'Use a running Linux desktop such as Ubuntu 24.04 LTS with a VNC server behind a secure WebSocket gateway.',
  'remote-android': 'Use a running Android device or emulator with a VNC bridge. A tap maps to a click and a swipe to a drag.',
  'remote-windows': 'Use a licensed Windows 11 desktop with a VNC server and secure WebSocket gateway. An RDP address alone cannot connect.',
};
const watch = root.querySelector('#computer-watch');
const hints = root.querySelector('#computer-keys');
const cursorLayer = root.querySelector('#computer-cursors');
const setStatus = message => { root.querySelector('#computer-status').textContent = t(message); };
const colors = ['#6844a7', '#8c3d57', '#135968', '#35652c', '#98461e', '#3f56a5', '#815816'];
const assets = '/computer-assets/';
const localIdentity = Symbol('local');
const systems = {
  linux: {
    bzimage: { url: assets + 'buildroot-bzimage.bin' },
    cmdline: 'tsc=reliable random.trust_cpu=on',
  },
  android: {
    memory_size: 512 * 1024 * 1024,
    cdrom: {
      url: assets + 'android/.iso',
      size: 247463936,
      async: true,
      fixed_chunk_size: 1024 * 1024,
      use_parts: true,
    },
    boot_order: 0x123,
  },
  freedos: { fda: { url: assets + 'xcom144.img' } },
};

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
  local.hidden = !ready || canvas !== browserCanvas;
  desktop.hidden = !ready || canvas === browserCanvas;
  watch.hidden = !watching;
  surface.hidden = !ready && !watching;
  surface.tabIndex = canInput() ? 0 : -1;
  hints.hidden = !ready && !(watching && permission);
}

function selectSystem() {
  const help = remoteHelp[system.value];
  fields.hidden = fields.disabled = !help;
  fileFields.hidden = system.value !== 'custom';
  root.querySelector('#computer-storage').hidden = !!help || guest;
  root.querySelector('#remote-help').textContent = help || '';
  form.querySelector('button[type="submit"]').textContent = t(help ? 'Connect' : 'Start computer');
  stop.textContent = t(help ? 'Disconnect' : 'Stop computer');
  password.value = '';
  setStatus('');
}
system.addEventListener('change', selectSystem);
selectSystem();

async function startDesktop() {
  const url = new URL(address.value);
  if (url.protocol !== 'wss:' || url.username || url.password || url.hash) {
    setStatus('Enter a secure wss:// address and use the separate login fields.');
    return;
  }
  const { connectDesktop } = await import('./remote-desktop.js');
  const session = connectDesktop(desktop, url.href, {
    username: root.querySelector('#remote-user').value, password: password.value,
  }, () => {
    if (machine === session && ready) {
      void stopComputer();
      setStatus('Remote desktop disconnected.');
    }
  });
  password.value = '';
  machine = session;
  canvas = await session.connected;
  input = createComputerInput(session, canvas, session);
  ready = true;
  setStatus('Remote desktop connected.');
}

function waitForBoot(vm) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Computer startup timed out.')), 90000);
    const booted = () => finish();
    const failed = () => finish(new Error('The computer files could not be loaded.'));
    function finish(error) {
      clearTimeout(timeout);
      vm.remove_listener('emulator-started', booted);
      vm.remove_listener('download-error', failed);
      if (error) reject(error);
      else resolve();
    }
    vm.add_listener('emulator-started', booted);
    vm.add_listener('download-error', failed);
  });
}

async function stopComputer() {
  if (!machine) return;
  const vm = machine;
  input?.release(localIdentity);
  for (const identity of guestsWithInput.keys()) input?.release(identity);
  canvas = browserCanvas;
  machine = undefined;
  ready = false;
  input = undefined;
  guestsWithInput.clear();
  root.dispatchEvent(new Event('computer-stopped'));
  render();
  await vm.destroy().catch(() => {});
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (booting || machine || guest) return;
  const custom = system.value === 'custom';
  const iso = root.querySelector('#computer-iso').files[0];
  const disk = root.querySelector('#computer-disk').files[0];
  if (custom && !iso?.size && !disk?.size) {
    setStatus('Choose a bootable ISO or raw disk image first.');
    return;
  }
  booting = true;
  setStatus('Starting the virtual computer…');
  render();
  try {
    if (remoteHelp[system.value]) return await startDesktop();
    const library = assets + 'libv86.mjs';
    const { V86 } = await import(library);
    const media = custom ? {
      ...(iso?.size && { cdrom: { buffer: iso } }),
      ...(disk?.size && { hda: { buffer: disk } }),
      ...(iso?.size && { boot_order: 0x123 }), // CD, hard disk, floppy.
    } : systems[system.value];
    machine = new V86({
      wasm_path: assets + 'v86.wasm',
      bios: { url: assets + 'seabios.bin' },
      vga_bios: { url: assets + 'vgabios.bin' },
      memory_size: 256 * 1024 * 1024,
      vga_memory_size: 8 * 1024 * 1024,
      screen: { container: local, use_graphical_text: true },
      disable_mouse: true,
      disable_keyboard: true,
      disable_speaker: true,
      autostart: true,
      ...media,
    });
    await waitForBoot(machine);
    input = createComputerInput(machine, canvas);
    ready = true;
    if (system.value === 'android') {
      setStatus('Android loads over the internet. Click the display and press Enter to start the first Live CD option. Startup can take several minutes.');
    } else {
      setStatus('Computer is running.');
    }
  } catch {
    await stopComputer();
    setStatus(remoteHelp[system.value] ? 'Connection failed. Check the secure VNC WebSocket address and login.' :
      'Could not start the computer. Check the boot files and try again.');
  } finally {
    booting = false;
    render();
  }
});
stop.addEventListener('click', async () => {
  await stopComputer();
  setStatus(remoteHelp[system.value] ? 'Remote desktop disconnected.' : 'Computer stopped.');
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
    setStatus(options.host ? '' : 'Waiting for the host to share the computer.');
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
    if (!ready) throw new Error('Start the computer before sharing it.');
    if (!canvas.captureStream) throw new Error('This browser cannot share the computer display.');
    return canvas.captureStream(18).getVideoTracks()[0];
  },
  watch(video) {
    remoteVideo = video;
    if (video) watch.replaceChildren(video);
    else watch.replaceChildren();
    if (activity && !activity.host) {
      setStatus(video ? 'Viewing the host’s virtual computer.' : 'Waiting for the host to share the computer.');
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
form.querySelector('button[type="submit"]').disabled = false;
