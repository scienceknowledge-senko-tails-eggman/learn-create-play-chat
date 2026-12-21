import { AudioPresets, Room, RoomEvent, Track } from 'livekit-client';
import * as Y from 'yjs';
import { request } from '../../pillars/shared/api.js';
import { localizeStatic, t } from '../../pillars/shared/i18n.js';
import { openThemes, updateRoomTheme, validTheme } from '../../pillars/shared/theme.js';
import { openHomepageCustomizer, updateRoomHomepage, validHomepageConfig } from '../../pillars/home/homepage-customizer.js';
import { buildPublicDeviceBadge, createDeviceBadge, sanitizeIncomingDevice } from '../../pillars/shared/device-badge.js';
import { hostControls, describeControls, applyControl, renderControls, directionalControls } from './activity-controls.js';

const root = document.querySelector('main');
const invite = new URL(location.href).searchParams.get('together');
const page = location.pathname.endsWith('/index.html')
  ? location.pathname.slice(0, -'index.html'.length) : location.pathname;
const computer = page === '/computer.html' ? (await import('./computer.js')).computer : null;
const music = page === '/music.html' ? (await import('../../pillars/chat/music-room.js')).musicRoom : null;
const code = page === '/terminal.html' ? (await import('../../pillars/create/code-studio.js')).codeStudio : null;
const topic = 'lcpc-activity-v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const panel = document.querySelector('[data-activity-launch]');
if (!panel) throw new Error('Work together panel is missing on this page.');
panel.innerHTML = `
  <summary>Work together</summary>
  <div class="activity-content">
    <div data-lobby>
      <label>Group size <select data-capacity><option>2</option><option>4</option><option>6</option><option>8</option></select></label>
      <button type="button" data-create>Create private room</button>
      <button type="button" data-join hidden>Join activity</button>
    </div>
    <div data-room hidden>
      <div class="activity-actions">
        <button type="button" data-copy>Copy invite</button>
        <button type="button" data-screen aria-pressed="false">Share screen</button>
        <button type="button" data-mic aria-pressed="false">Turn on microphone</button>
        <button type="button" data-audio hidden>Play room audio</button>
        <button type="button" data-leave>Leave activity</button>
        <button type="button" data-themes>Themes</button>
        <button type="button" data-homepage hidden>Sync main page</button>
      </div>
      <label data-control-toggle hidden><input type="checkbox" data-edit> Allow guests to edit or play</label>
      <p data-people></p>
      <p data-mode></p>
      <div data-screen-view hidden></div>
      <section data-remote hidden aria-label="Shared controls">
        <div data-controls-list></div>
        <button type="button" data-gamepad aria-pressed="false" hidden>Use controller</button>
      </section>
      <section data-draft hidden aria-label="Shared draft">
        <h2>Shared draft</h2>
        <div class="activity-actions" data-draft-actions hidden>
          <button type="button" data-import>Copy editor into draft</button>
          <button type="button" data-transfer>Use draft in editor</button>
        </div>
        <label>Subject <input data-text="subject" maxlength="80"></label>
        <label>Title <input data-text="topic" maxlength="120"></label>
        <label>Content <textarea data-text="content" maxlength="12000" rows="5"></textarea></label>
      </section>
    </div>
    <p data-status role="status"></p>
  </div>`;
const get = attribute => panel.querySelector(`[data-${attribute}]`);
const supportsHomepageSync = page === '/' || page === '/community.html';
if (supportsHomepageSync) {
  get('homepage').hidden = false;
}
if (computer) {
  get('screen').textContent = 'Share app';
  get('control-toggle').lastChild.textContent = ' Allow guests to control the app';
}
if (code) get('control-toggle').lastChild.textContent = ' Let guests type code with me';
localizeStatic(panel);
const controls = get('controls-list');
const editing = get('edit');
const status = message => { get('status').textContent = t(message); };
const draftFields = [...panel.querySelectorAll('[data-text]')];
const supportsControls = !!computer || ['/', '/games.html', '/uploads.html', '/media.html'].includes(page);
let connection;
let joining = false;
let syncTimer;
const stopController = directionalControls(controls, get('gamepad'));
const tracks = new Map();

function limit(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function deliver(data, reliable, to) {
  if (!connection) return;
  const bytes = encoder.encode(JSON.stringify(data));
  if (bytes.length > (reliable ? 14000 : 1050)) return;
  return connection.room.localParticipant.publishData(bytes, { topic, reliable,
    ...(to && { destinationIdentities: [to] }) });
}

function send(data, reliable = true, to) {
  deliver(data, reliable, to)?.catch(() => {});
}

async function publishTheme(theme) {
  const active = connection;
  if (!active?.host) throw new Error('Host required');
  const previous = active.theme;
  active.theme = theme;
  try { await deliver({ kind: 'theme', theme }, true); }
  catch (error) { active.theme = previous; throw error; }
  if (connection === active) updateRoomTheme('activity', active.invite, theme, publishTheme);
}

async function publishHomepage(config) {
  const active = connection;
  if (!active || (!active.host && !active.editable)) throw new Error('Host or shared control required');
  const clean = validHomepageConfig(config);
  if (!clean) return;
  const previous = active.homepage;
  active.homepage = clean;
  try { await deliver({ kind: 'homepage', homepage: clean }, true); }
  catch (error) { active.homepage = previous; throw error; }
  if (connection === active) {
    updateRoomHomepage(active.invite, clean, active.host || active.editable ? publishHomepage : null);
  }
}

function fromHost(peer) {
  try { return JSON.parse(peer.metadata)?.role === 'host'; }
  catch { return false; }
}

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

// channel is 'code' for the shared Code Studio, otherwise the shared post draft.
function transmitDraft(bytes, snapshot = false, to, channel = 'draft') {
  const id = crypto.randomUUID();
  const segments = Math.ceil(bytes.length / 5000);
  if (segments > 52) return status('The shared draft has reached its synchronization limit.');
  for (let index = 0; index < segments; index += 1) {
    send({ kind: 'draft', channel, id, index, segments, snapshot, part: encode(bytes.subarray(index * 5000, (index + 1) * 5000)) }, true, to);
  }
}

function receiveDraft(packet, peer) {
  const sharedDoc = packet.channel === 'code' ? connection.codeDoc : connection.draft;
  if (!sharedDoc || (connection.host ? !editing.checked : !fromHost(peer))) return;
  const { id, index, segments, part } = packet;
  if (!/^[a-f0-9-]{36}$/.test(id) || !Number.isInteger(index) || !Number.isInteger(segments) ||
      segments < 1 || segments > 52 || index < 0 || index >= segments || typeof part !== 'string' || part.length > 6800) return;
  const incoming = connection.incoming;
  const now = Date.now();
  for (const [key, group] of incoming) if (now - group.created > 10000) incoming.delete(key);
  const key = `${peer.identity}:${id}`;
  if (!incoming.has(key)) {
    if (incoming.size >= 24) return;
    incoming.set(key, { parts: new Map(), segments, created: now });
  }
  const group = incoming.get(key);
  if (group.segments !== segments) return;
  let bytes;
  try { bytes = Uint8Array.from(atob(part), letter => letter.charCodeAt(0)); }
  catch { return; }
  group.parts.set(index, bytes);
  if (group.parts.size !== segments) return;
  incoming.delete(key);
  const update = new Uint8Array([...group.parts.values()].reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (let partIndex = 0; partIndex < segments; partIndex += 1) {
    const chunk = group.parts.get(partIndex);
    update.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    Y.applyUpdate(sharedDoc, update, connection.host ? 'guest' : 'host');
  } catch {
    // Ignore malformed updates from other clients.
  }
}

function renderDraft() {
  if (!connection?.draft) return;
  for (const field of draftFields) {
    const value = connection.draft.getText(field.dataset.text).toString().slice(0, field.maxLength);
    if (field.value !== value) {
      const start = field.selectionStart;
      const end = field.selectionEnd;
      field.value = value;
      if (document.activeElement === field && start !== null) field.setSelectionRange(Math.min(start, value.length), Math.min(end, value.length));
    }
  }
}

function writeText(key, value) {
  const field = draftFields.find(item => item.dataset.text === key);
  if (!connection?.draft || !field || (!connection.host && !connection.editable)) return;
  const text = connection.draft.getText(key);
  const previous = text.toString();
  value = value.slice(0, field.maxLength);
  let start = 0;
  while (start < value.length && previous[start] === value[start]) start += 1;
  let beforeEnd = previous.length;
  let afterEnd = value.length;
  while (beforeEnd > start && afterEnd > start && previous[beforeEnd - 1] === value[afterEnd - 1]) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }
  connection.draft.transact(() => {
    if (beforeEnd > start) text.delete(start, beforeEnd - start);
    if (afterEnd > start) text.insert(start, value.slice(start, afterEnd));
  });
}

function draftSetup(room) {
  if (page !== '/uploads.html') return;
  room.draft = new Y.Doc();
  room.draft.on('update', (bytes, origin) => {
    renderDraft();
    if (origin !== 'host' && (room.host || room.editable)) transmitDraft(bytes);
  });
  for (const field of draftFields) field.value = '';
}

function codeSetup(room) {
  if (!code) return;
  room.codeDoc = new Y.Doc();
  room.codeDoc.on('update', (bytes, origin) => {
    // The host passes guest edits on to everyone; guests only send their own typing.
    if (origin !== 'host' && (room.host || room.editable)) transmitDraft(bytes, false, undefined, 'code');
  });
  code.connect({
    doc: room.codeDoc,
    host: room.host,
    send: (data, reliable) => { if (connection === room) send(data, reliable); },
  });
}

function draftEditor() {
  const form = document.querySelector('#entry-form');
  return form?.closest('section')?.hidden ? null : form;
}

for (const field of draftFields) {
  field.addEventListener('input', () => writeText(field.dataset.text, field.value));
}
get('import').addEventListener('click', () => {
  if (!connection?.host) return;
  const form = draftEditor();
  if (!form) return status('Open a topic, post, or article in the editor first.');
  if (draftFields.some(field => field.value) && !window.confirm(t('Replace the shared draft with the open editor text?'))) return;
  connection.draft.transact(() => {
    for (const field of draftFields) writeText(field.dataset.text, form.elements.namedItem(field.dataset.text).value);
  });
  status('Editor text copied into the room draft.');
});
get('transfer').addEventListener('click', () => {
  if (!connection?.host) return;
  const form = draftEditor();
  if (!form) return status('Open a topic, post, or article in the editor first.');
  if (draftFields.some(field => form.elements.namedItem(field.dataset.text).value)
      && !window.confirm(t('Replace the open editor text with the shared draft?'))) return;
  for (const field of draftFields) {
    const target = form.elements.namedItem(field.dataset.text);
    target.value = field.value;
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }
  status('Shared text copied into the editor. Save when it is ready.');
});

function updateMode() {
  if (!connection) return;
  const allow = connection.host ? editing.checked : connection.editable;
  if (music) {
    get('mode').textContent = t(connection.host ? 'Choose a track to share with the room.' : 'The host chooses the music. Use Listen to room music to hear it.');
    return;
  }
  get('mode').textContent = t(computer
    ? (allow ? 'Guest mouse and keyboard control is on.' : 'Guests can watch and point. The host controls the app.')
    : (allow ? 'Live editing and play are enabled.' : 'Watching and screen sharing. The host controls editing and play.'));
  if (computer && !connection.host) computer.allowGuestInput(allow ? connection.permission : null);
  if (code) {
    code.setEditable(allow);
    get('mode').textContent = t(allow ? 'Everyone can type code together. Coloured cursors show who is where.'
      : 'Watching the code live. The host can let guests type.');
  }
  get('draft').hidden = !connection.draft || (!connection.host && !allow);
  get('draft-actions').hidden = !connection.host;
  for (const field of draftFields) field.readOnly = !connection.host && !allow;
  get('remote').hidden = connection.host || !allow || !connection.catalog?.entries.length;
  if (get('remote').hidden) stopController();
  get('gamepad').hidden = page !== '/games.html' || !navigator.getGamepads;
}

function sendControls(to) {
  if (!connection?.host) return;
  const nodes = editing.checked ? hostControls(page) : [];
  const state = describeControls(nodes, page);
  const key = JSON.stringify(state);
  connection.controlNodes = nodes;
  if (key !== connection.catalogKey) {
    connection.revision += 1;
    connection.catalogKey = key;
  } else if (!to) return;
  send({ kind: 'controls', revision: connection.revision, ...state }, true, to);
}

function synchronize(to) {
  if (!connection?.host) return;
  send({ kind: 'mode', editable: editing.checked, permission: connection.permission }, true, to);
  send({ kind: 'theme', theme: connection.theme }, true, to);
  if (supportsHomepageSync && connection.homepage) {
    send({ kind: 'homepage', homepage: connection.homepage }, true, to);
  }
  if (music) {
    send({ kind: 'music', state:music.state() }, true, to);
    return;
  }
  if (computer) return;
  if (code) {
    // Everyone always sees the code, even when only the host can type.
    transmitDraft(Y.encodeStateAsUpdate(connection.codeDoc), true, to, 'code');
    return;
  }
  sendControls(to);
  if (connection.draft && editing.checked) transmitDraft(Y.encodeStateAsUpdate(connection.draft), true, to);
}

function scheduleControls() {
  if (!connection?.host || !editing.checked || syncTimer) return;
  syncTimer = setTimeout(() => { syncTimer = undefined; sendControls(); }, 85);
}
root?.addEventListener('input', scheduleControls);
root?.addEventListener('change', scheduleControls);
if (root && supportsControls && !computer) {
  const source = page === '/uploads.html' ? document.querySelector('#entry-media-dialog') : root;
  if (source) new MutationObserver(scheduleControls).observe(source, { subtree: true, childList: true,
    characterData: true, attributes: true, attributeFilter: ['hidden', 'open'] });
}
editing.addEventListener('change', () => {
  if (computer && connection?.host) {
    computer.releaseGuests();
    connection.permission = editing.checked && connection.computerTrack ? crypto.randomUUID() : null;
  }
  updateMode();
  synchronize();
});

function gameSurface() {
  return connection?.host ? root.querySelector('#game-board .chess-board, #game-board .sudoku-board')
    : controls.querySelector('.activity-controls-grid:not([hidden])');
}

function showCursor(identity, name, x, y, surface) {
  if (!connection) return;
  const cursors = connection.cursors;
  if (!cursors.has(identity)) {
    const node = document.createElement('span');
    node.className = 'activity-cursor';
    node.setAttribute('aria-hidden', 'true');
    node.textContent = limit(name, 36);
    document.body.append(node);
    cursors.set(identity, { node });
  }
  const mouse = cursors.get(identity);
  mouse.node.hidden = false;
  const bounds = surface === 'game' && gameSurface()?.getBoundingClientRect();
  if (bounds && bounds.width && bounds.height) {
    mouse.node.style.left = `${bounds.x + x * bounds.width}px`;
    mouse.node.style.top = `${bounds.y + y * bounds.height}px`;
  } else {
    mouse.node.style.left = `${x * 100}%`;
    mouse.node.style.top = `${y * 100}%`;
  }
  clearTimeout(mouse.timer);
  mouse.timer = setTimeout(() => { mouse.node.hidden = true; }, 2500);
}

let lastPointer = 0;
document.addEventListener('pointermove', event => {
  if (!connection || computer || event.target.closest('input,textarea,[contenteditable],dialog')) return;
  if (!root?.contains(event.target) && !controls.contains(event.target)) return;
  const now = performance.now();
  if (now - lastPointer < 90) return;
  lastPointer = now;
  const game = page === '/games.html' && gameSurface();
  if (game && game.contains(event.target)) {
    const bounds = game.getBoundingClientRect();
    if (bounds.width && bounds.height) {
      send({ kind: 'cursor', space: 'game', x: (event.clientX - bounds.x) / bounds.width,
        y: (event.clientY - bounds.y) / bounds.height }, false);
      return;
    }
  }
  send({ kind: 'cursor', x: event.clientX / innerWidth, y: event.clientY / innerHeight }, false);
});

function onData(bytes, peer, _, dataTopic) {
  if (!connection || !peer || dataTopic !== topic || bytes.length > 14000) return;
  let packet;
  try { packet = JSON.parse(decoder.decode(bytes)); }
  catch { return; }
  if (!packet || typeof packet !== 'object') return;
  const host = fromHost(peer);
  if (packet.kind === 'cursor' && [packet.x, packet.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
    if (computer) computer.showCursor(peer.identity, peer.name || t('Guest'), packet.x, packet.y);
    else showCursor(peer.identity, peer.name || t('Guest'), packet.x, packet.y, packet.space);
  } else if (packet.kind === 'device') {
    const clean = sanitizeIncomingDevice(packet.device);
    if (clean) connection.devices.set(peer.identity, clean);
    else connection.devices.delete(peer.identity);
    people();
  } else if (packet.kind === 'join' && connection.host) {
    synchronize(peer.identity);
    announceLocalDevice(peer.identity);
  } else if (packet.kind === 'join') {
    announceLocalDevice(peer.identity);
  } else if (packet.kind === 'theme' && !connection.host && host) {
    const theme = validTheme(packet.theme);
    if (packet.theme !== null && !theme) return;
    connection.theme = theme;
    updateRoomTheme('activity', connection.invite, theme);
  } else if (packet.kind === 'homepage' && supportsHomepageSync && (host || connection.editable)) {
    const layout = validHomepageConfig(packet.homepage);
    if (!layout) return;
    connection.homepage = layout;
    updateRoomHomepage(connection.invite, layout, connection.host || connection.editable ? publishHomepage : null);
    if (connection.host && !host) {
      send({ kind: 'homepage', homepage: layout }, true);
    }
  } else if (packet.kind === 'mode' && !connection.host && host) {
    connection.editable = packet.editable === true;
    connection.permission = typeof packet.permission === 'string' ? packet.permission : null;
    updateMode();
  } else if (music && packet.kind === 'music' && !connection.host && host) {
    music.receive(packet.state);
  } else if (computer && packet.kind === 'computer-input' && connection.host && !host && editing.checked &&
      connection.computerTrack?.readyState === 'live' && connection.permission && packet.permission === connection.permission) {
    computer.receive(peer.identity, packet.input);
  } else if (code && typeof packet.kind === 'string' && packet.kind.startsWith('code-')) {
    code.receive(packet, peer.identity, limit(peer.name, 36) || t('Guest'));
  } else if (computer) {
    return;
  } else if (packet.kind === 'controls' && !connection.host && host &&
      Number.isInteger(packet.revision) && Array.isArray(packet.entries) && packet.entries.length <= 96) {
    connection.catalog = packet;
    renderControls(controls, packet, (id, value) => {
      if (connection?.editable) send({ kind: 'action', revision: packet.revision, id, value }, true, peer.identity);
    });
    updateMode();
  } else if (packet.kind === 'action' && connection.host && editing.checked && Number.isInteger(packet.id)) {
    const node = connection.controlNodes[packet.id];
    if (packet.revision !== connection.revision || !hostControls(page).includes(node)) {
      send({ kind: 'stale-control' }, true, peer.identity);
      sendControls(peer.identity);
      return;
    }
    applyControl(node, packet);
    sendControls();
  } else if (packet.kind === 'stale-control' && !connection.host && host) {
    status('The shared controls changed. Try that move or edit again.');
  } else if (packet.kind === 'draft') receiveDraft(packet, peer);
}

function announceLocalDevice(to) {
  if (!connection) return;
  buildPublicDeviceBadge().then((badge) => {
    if (!connection) return;
    const selfId = connection.room.localParticipant.identity;
    if (badge) connection.devices.set(selfId, badge);
    else connection.devices.delete(selfId);
    send({ kind: 'device', device: badge }, true, to);
    people();
  }).catch(() => {});
}

globalThis.addEventListener('lcpc:device-change', () => {
  announceLocalDevice();
});

function people() {
  if (!connection) return;
  const members = [connection.room.localParticipant, ...connection.room.remoteParticipants.values()];
  const container = get('people');
  container.replaceChildren();
  const countText = document.createElement('span');
  countText.textContent = t('{count} of {capacity} in the room', { count: members.length, capacity: connection.capacity });
  const list = document.createElement('span');
  list.className = 'activity-people-list';
  for (const peer of members) {
    const chip = document.createElement('span');
    chip.className = 'activity-person-chip';
    const nameElement = document.createElement('span');
    nameElement.textContent = peer.name || t('Guest');
    chip.append(nameElement);
    const badge = createDeviceBadge(connection.devices.get(peer.identity), { compact: true });
    if (badge) chip.append(badge);
    list.append(chip);
  }
  container.append(countText, list);
}

function attach(track, _, peer) {
  const screen = [Track.Source.ScreenShare, Track.Source.ScreenShareAudio].includes(track.source);
  if (screen && !fromHost(peer)) return;
  if (music && screen) {
    if (track.source === Track.Source.ScreenShareAudio && track.kind === Track.Kind.Audio) music.attach(track);
    return;
  }
  if (!screen && track.source !== Track.Source.Microphone) return;
  const element = track.attach();
  if (track.kind === Track.Kind.Video) {
    element.playsInline = true;
    if (computer) computer.watch(element);
    else {
      get('screen-view').append(element);
      get('screen-view').hidden = false;
    }
  } else {
    element.hidden = true;
    panel.append(element);
  }
  tracks.set(track, element);
}

function detach(track) {
  if (music && track.source === Track.Source.ScreenShareAudio) music.detach(track);
  const element = tracks.get(track);
  if (element) {
    track.detach(element);
    element.remove();
    tracks.delete(track);
    if (computer && track.kind === Track.Kind.Video) computer.watch(null);
  }
  get('screen-view').hidden = !get('screen-view').childElementCount;
}

async function leave(show = true) {
  if (!connection) return;
  const active = connection;
  connection = null;
  updateRoomTheme('activity', null);
  if (supportsHomepageSync) updateRoomHomepage(null);
  active.computerTrack?.stop();
  computer?.disconnect();
  music?.disconnect();
  code?.disconnect();
  stopController();
  active.draft?.destroy();
  active.codeDoc?.destroy();
  for (const cursor of active.cursors.values()) {
    clearTimeout(cursor.timer);
    cursor.node.remove();
  }
  for (const track of tracks.keys()) detach(track);
  clearTimeout(syncTimer);
  syncTimer = undefined;
  get('lobby').hidden = false;
  get('room').hidden = true;
  editing.checked = false;
  get('mic').setAttribute('aria-pressed', 'false');
  get('mic').textContent = t('Turn on microphone');
  get('screen').setAttribute('aria-pressed', 'false');
  get('screen').textContent = t(computer ? 'Share app' : 'Share screen');
  get('audio').hidden = true;
  if (show) status('You left the activity.');
  await active.room.disconnect().catch(() => {});
}

async function start(invitation) {
  if (joining || connection) return;
  joining = true;
  get('join').disabled = get('create').disabled = true;
  status('Connecting to the activity room…');
  try {
    await request('/api/session', {});
    const grant = invitation ? await request('/api/activity/join', { invite: invitation })
      : await request('/api/activity/create', { page, capacity: Number(get('capacity').value) });
    if (grant.page !== page) throw new Error('Open the original invitation on the activity page.');
    const room = new Room({ adaptiveStream: true, dynacast: true });
    connection = { room, host: grant.host, capacity: grant.capacity, invite: grant.invite || invitation,
      cursors: new Map(), incoming: new Map(), devices: new Map(), controlNodes: [], revision: 0, editable: false, theme: null, homepage: null };
    const active = connection;
    computer?.connect({
      host: grant.host,
      cursor: (x, y) => send({ kind: 'cursor', x, y }, false),
      sendInput: (permission, input) => {
        const host = [...room.remoteParticipants.values()].find(fromHost);
        if (host) send({ kind: 'computer-input', permission, input }, true, host.identity);
      },
    });
    draftSetup(active);
    codeSetup(active);
    room.on(RoomEvent.DataReceived, onData)
      .on(RoomEvent.TrackSubscribed, attach)
      .on(RoomEvent.TrackUnsubscribed, detach)
      .on(RoomEvent.ParticipantConnected, (peer) => {
        people();
        announceLocalDevice(peer.identity);
      })
      .on(RoomEvent.ParticipantDisconnected, peer => {
        active.devices.delete(peer.identity);
        people();
        computer?.removePeer(peer.identity);
        code?.removePeer(peer.identity);
        const cursor = active.cursors.get(peer.identity);
        if (cursor) { clearTimeout(cursor.timer); cursor.node.remove(); active.cursors.delete(peer.identity); }
        if (!active.host && fromHost(peer)) {
          music?.receive(null);
          active.theme = null;
          updateRoomTheme('activity', null);
          if (supportsHomepageSync) {
            active.homepage = null;
            updateRoomHomepage(null);
          }
          controls.replaceChildren();
          active.editable = false;
          updateMode();
          status('The host left the activity.');
        }
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => { get('audio').hidden = room.canPlaybackAudio; })
      .on(RoomEvent.LocalTrackUnpublished, pub => {
        if (pub.source === Track.Source.ScreenShare && connection === active) {
          if (computer) revokeComputer(active);
          else screenState(false);
        }
      })
      .on(RoomEvent.Reconnecting, () => {
        if (!computer || connection !== active) return;
        active.permission = null;
        computer.releaseGuests();
        if (!active.host) {
          active.editable = false;
          updateMode();
        }
      })
      .on(RoomEvent.Reconnected, () => {
        if (connection !== active) return;
        if (active.host) {
          if (computer) active.permission = editing.checked && active.computerTrack?.readyState === 'live' ? crypto.randomUUID() : null;
          synchronize();
        } else send({ kind: 'join' });
      })
      .on(RoomEvent.Disconnected, () => {
        if (!joining && connection === active) return leave();
      });
    let deadline;
    try {
      await Promise.race([room.connect(grant.url, grant.token), new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new Error('The activity connection timed out. Try joining again.')), 25000);
      })]);
    } finally { clearTimeout(deadline); }
    if (connection !== active) return;
    if (invite) {
      const url = new URL(location.href);
      url.searchParams.delete('together');
      history.replaceState(null, '', url);
    }
    get('lobby').hidden = true;
    get('room').hidden = false;
    get('screen').hidden = !!music || !grant.host || (!computer && !navigator.mediaDevices?.getDisplayMedia);
    get('control-toggle').hidden = !grant.host || (!supportsControls && !code);
    editing.disabled = !!computer;
    music?.connect({
      host: grant.host,
      publish: track => room.localParticipant.publishTrack(track, {
        name:'room-music', source:Track.Source.ScreenShareAudio, audioPreset:AudioPresets.musicHighQualityStereo,
        forceStereo:true, dtx:false,
      }),
      unpublish: track => room.localParticipant.unpublishTrack(track),
      send: state => { if (connection === active && active.host) send({ kind:'music', state }); },
    });
    updateRoomTheme('activity', active.invite, active.theme, active.host ? publishTheme : null);
    if (supportsHomepageSync) {
      updateRoomHomepage(active.invite, active.homepage, active.host || active.editable ? publishHomepage : null);
    }
    people();
    announceLocalDevice();
    updateMode();
    if (!grant.host) send({ kind: 'join' });
    status('You joined with your microphone off.');
  } catch (error) {
    await leave(false);
    status(error.message || 'Could not join the activity room.');
  } finally {
    joining = false;
    get('join').disabled = get('create').disabled = false;
  }
}

function screenState(enabled) {
  get('screen').setAttribute('aria-pressed', String(enabled));
  get('screen').textContent = t(computer
    ? (enabled ? 'Stop sharing app' : 'Share app')
    : (enabled ? 'Stop sharing screen' : 'Share screen'));
}

function revokeComputer(active) {
  const track = active.computerTrack;
  active.computerTrack = undefined;
  active.permission = null;
  track?.stop();
  computer.releaseGuests();
  editing.checked = false;
  editing.disabled = true;
  screenState(false);
  updateMode();
  synchronize();
  return track;
}

async function stopSharingComputer(active) {
  const track = revokeComputer(active);
  if (track) await active.room.localParticipant.unpublishTrack(track);
}

root?.addEventListener('computer-stopped', () => {
  if (computer && connection?.computerTrack) stopSharingComputer(connection).catch(() => {});
});

async function toggleComputer(active, enabled) {
  if (!enabled) return stopSharingComputer(active);
  const track = computer.capture();
  active.computerTrack = track;
  try {
    await active.room.localParticipant.publishTrack(track, {
      name: 'shared-computer', source: Track.Source.ScreenShare,
      simulcast: false, videoEncoding: { maxBitrate: 1800000, maxFramerate: 18 },
    });
  } catch (error) {
    if (connection === active && active.computerTrack === track) revokeComputer(active);
    throw error;
  }
  if (connection !== active || active.computerTrack !== track) {
    await active.room.localParticipant.unpublishTrack(track);
    return;
  }
  editing.disabled = false;
  screenState(true);
}
get('screen').addEventListener('click', async () => {
  const active = connection;
  if (!active?.host || music) return;
  get('screen').disabled = true;
  try {
    const enabled = get('screen').getAttribute('aria-pressed') !== 'true';
    if (computer) await toggleComputer(active, enabled);
    else {
      await active.room.localParticipant.setScreenShareEnabled(enabled, { audio: true });
      if (connection === active) screenState(enabled);
    }
  } catch (error) {
    status(computer ? error.message || 'Could not share the app.' : 'Screen sharing did not start. Check your browser permissions.');
  }
  finally { get('screen').disabled = false; }
});
get('mic').addEventListener('click', async () => {
  const active = connection;
  if (!active) return;
  get('mic').disabled = true;
  try {
    const enabled = get('mic').getAttribute('aria-pressed') !== 'true';
    await active.room.localParticipant.setMicrophoneEnabled(enabled);
    if (connection !== active) return;
    get('mic').setAttribute('aria-pressed', String(enabled));
    get('mic').textContent = t(enabled ? 'Mute microphone' : 'Turn on microphone');
  } catch { status('Microphone access was unavailable.'); }
  finally { get('mic').disabled = false; }
});
get('audio').addEventListener('click', () => connection?.room.startAudio().catch(() => status('Browser audio is blocked.')));
get('copy').addEventListener('click', async () => {
  if (!connection) return;
  const url = new URL(location.href);
  url.searchParams.set('together', connection.invite);
  url.hash = '';
  try { await navigator.clipboard.writeText(url.href); status('Private invite copied. Share it with people you want to join.'); }
  catch { window.prompt(t('Copy this private invite link'), url.href); }
});
get('leave').addEventListener('click', () => leave());
get('themes').addEventListener('click', () => openThemes('activity'));
get('homepage').addEventListener('click', () => openHomepageCustomizer('community'));
get('create').addEventListener('click', () => start());
get('join').addEventListener('click', () => start(invite));
if (invite) {
  panel.open = true;
  get('join').hidden = false;
  get('create').hidden = true;
  get('capacity').parentElement.hidden = true;
}
window.addEventListener('pagehide', () => leave(false));
