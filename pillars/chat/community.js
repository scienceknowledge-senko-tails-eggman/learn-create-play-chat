/*
 * Chat Pillar — Community Rooms (Chat, Voice & Helper AI)
 * What it does: Lists shared, voice, direct, and helper rooms, streams
 * live messages, and manages microphone, camera, and captions.
 * Branch: pillar/chat (merges to main)
 * Connects to: /api/rooms, ./voice.js, ./helper-ai.js, ./api.js
 */

import { roomDrafts, insertAtCursor } from './room-drafts.js';
import { appLanguage, t } from './i18n.js';
import { request } from './api.js';
import { destinationFor, isElsewhere, readPublicRooms, savePublicRooms } from './public-rooms.js';
import { VoiceRoom } from './voice.js';
import { createHelperAi } from './helper-ai.js';
import { createDeviceBadge } from './device-badge.js';

const onVercel = document.documentElement.hasAttribute('data-vercel');
const byId = (id) => document.getElementById(id);
const status = byId('community-status');
const showHidden = byId('show-hidden');
const lists = { shared: byId('shared-rooms'), voice: byId('voice-rooms'), individual: byId('individual-rooms'), direct: byId('direct-rooms') };
const messageList = byId('messages');
function updateMessageFocus() {
  messageList.tabIndex = messageList.scrollHeight > messageList.clientHeight ? 0 : -1;
}
new ResizeObserver(updateMessageFocus).observe(messageList);
const emptyChat = byId('empty-chat');
const earlierButton = node('button', '↑ ' + t('Show more'), 'earlier-messages');
earlierButton.type = 'button';
earlierButton.hidden = true;
const messageInput = byId('message-input');
const helperMode = byId('helper-mode');
const composer = byId('composer');
const reply = createHelperAi(byId('ai-provider'));
const helperStatus = byId('helper-status');

const join = byId('join-voice');
const microphone = byId('enable-mic');
const camera = byId('enable-camera');
const cameraGrid = byId('camera-grid');
const cameraStatus = byId('camera-status');
const captionsButton = byId('toggle-captions');
const shareCaptions = byId('share-captions');
const captionsPanel = byId('voice-captions');
const captionLines = byId('caption-lines');
const playAudio = byId('play-audio');
const leave = byId('leave-voice');
const voiceStatus = byId('voice-status');
const participants = byId('voice-members');

const roomKinds = { shared: t('Shared chat'), voice: t('Voice room'), individual: t('Individual room'), direct: t('Direct message') };
const icons = { shared: '#', voice: '♪', individual: '•', direct: '✉' };
const time = new Intl.DateTimeFormat(appLanguage, { hour: 'numeric', minute: '2-digit' });

let rooms = [];
let hasAccount = false;
let current = null;
let messageCursor = 0;
let oldestShown = 0;
// The server sends at most this many messages at once (MESSAGES_PER_PAGE in server.py).
const MESSAGES_PER_PAGE = 100;
let version = 0;
let refreshTimer;
let voice = null;
let micEnabled = false;
let cameraEnabled = false;
let localCamera = null;
const remoteCameras = new Map();

function node(tag, value, className) {
  const result = document.createElement(tag);
  if (value !== undefined) result.textContent = value;
  if (className) result.className = className;
  return result;
}

function report(error) {
  const target = document.querySelector('dialog[open] [data-dialog-error]') || status;
  target.textContent = t(error.message || 'Community is temporarily unavailable.');
}

function launch(work) {
  return async (event) => {
    status.textContent = '';
    const dialogError = document.querySelector('dialog[open] [data-dialog-error]');
    if (dialogError) dialogError.textContent = '';
    try {
      await work(event);
    } catch (error) {
      report(error);
    }
  };
}

const hostNames = { discord: 'Discord', telegram: 'Telegram', site: t('Here') };
let hostFilter = 'all';

function selectHost(host) {
  hostFilter = host;
  for (const button of document.querySelectorAll('[data-host]')) {
    button.setAttribute('aria-pressed', String(button.dataset.host === host));
  }
  renderRoomList();
}

for (const button of document.querySelectorAll('[data-host]')) {
  button.addEventListener('click', () => selectHost(button.dataset.host));
}
byId('refresh-directory').addEventListener('click', launch(async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await loadRooms();
    if (current && !rooms.some(room => room.id === current.id)) openRoom(rooms.find(room => !room.hidden)?.id);
  } finally {
    button.disabled = false;
  }
}));

function renderRoomList() {
  for (const list of Object.values(lists)) list.replaceChildren();
  for (const room of rooms) {
    if (room.hidden && !showHidden.checked) continue;
    if (hostFilter !== 'all' && (room.provider || 'site') !== hostFilter) continue;
    const button = node('button', undefined, 'room-item');
    button.type = 'button';
    const icon = node('span', room.logo || icons[room.kind], 'room-icon');
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon, node('span', room.kind === 'individual' ? room.name : t(room.name)));
    if (room.provider) {
      const badge = node('span', hostNames[room.provider], 'host-badge');
      badge.dataset.provider = room.provider;
      button.append(badge);
    }
    if (room.presence) button.append(node('span', t(room.presence === 'online' ? 'Online' : 'Offline'), 'room-hidden-label'));
    if (room.interface) {
      button.append(node('span', t(room.interface === 'cli' ? 'CLI outside the website' : 'Website GUI'), 'room-hidden-label'));
    }
    const roomBadge = createDeviceBadge(room.device, { compact: true });
    if (roomBadge) button.append(roomBadge);
    if (room.hidden) button.append(node('span', t('Hidden'), 'room-hidden-label'));
    button.setAttribute('aria-current', String(room.id === current?.id));
    button.addEventListener('click', () => openRoom(room.id, true));
    lists[room.kind].append(button);
  }
  const external = ['discord', 'telegram'].includes(hostFilter);
  const note = byId('directory-note');
  note.hidden = !external;
  if (external) {
    const count = lists.shared.childElementCount + lists.voice.childElementCount;
    note.textContent = count ? t('Choose a room to see its invite. Your current room stays open until you switch.')
      : t('No rooms listed for this host yet. Create a group or server there first, then add its public invite here.');
  }
  for (const list of [lists.shared, lists.voice]) list.parentElement.hidden = external && !list.childElementCount;
  lists.individual.parentElement.hidden = external;
  byId('people-section').hidden = external || !hasAccount;
}

function resetVoice() {
  voice?.close();
  voice = null;
  micEnabled = false;
  cameraEnabled = false;
  participants.replaceChildren();
  delete participants.dataset.names;
  join.hidden = false;
  microphone.hidden = true;
  camera.hidden = true;
  camera.textContent = t('Turn on camera');
  cameraStatus.textContent = '';
  localCamera = null;
  remoteCameras.clear();
  cameraGrid.replaceChildren();
  captionsButton.hidden = true;
  shareCaptions.hidden = true;
  shareCaptions.setAttribute('aria-pressed', 'false');
  showCaptions(false);
  captionLines.replaceChildren();
  byId('caption-partial').textContent = '';
  playAudio.hidden = true;
  leave.hidden = true;
  microphone.textContent = t('Unmute microphone');
  voiceStatus.textContent = '';
}

function updateRoomHeader() {
  byId('room-title').textContent = current ? current.kind === 'individual' ? current.name : t(current.name) : t('Choose a room');
  byId('room-kind').textContent = current ? roomKinds[current.kind] : '';
  const detail = {
    shared: t('Everyone with access to Community can read messages in this room.'),
    voice: t('Join the call or use the text chat. The microphone and camera start off.'),
    direct: t('Only the two people in this conversation can read its messages.'),
    individual: t('Only room members can read this conversation. Guests see messages from when they join.'),
  };
  byId('room-description').textContent = current ? detail[current.kind] : t('Open a room from the list to get started.');
  const destination = current && destinationFor(current);
  byId('external-room').hidden = !isElsewhere(current);
  const hostApp = byId('open-host-app');
  hostApp.hidden = !current?.bridged || !destination;
  if (!hostApp.hidden) {
    hostApp.href = destination;
    hostApp.textContent = t('Open in') + ' ' + hostNames[current.provider] + ' ↗';
    byId('room-description').textContent = t('Messages here also appear in our {host} community. Anyone can read them.', { host: hostNames[current.provider] });
  }
  byId('copy-result').textContent = '';
  const link = byId('destination-link');
  link.removeAttribute('href');
  if (isElsewhere(current)) {
    const host = hostNames[current.provider];
    byId('room-description').textContent = t('Messages and calls stay on the host platform.');
    byId('destination-title').textContent = host;
    byId('destination-address').textContent = destination || t('This invite is unavailable.');
    byId('copy-destination').hidden = !destination;
    link.hidden = !destination;
    if (destination) {
      link.href = destination;
      link.textContent = t('Open in') + ' ' + host + ' ↗';
    }
  }
  const isPrivate = current?.kind === 'individual';
  byId('invite-room').hidden = !current?.owned || !isPrivate;
  byId('delete-room').hidden = !current?.owned || !isPrivate;
  byId('vote-room').hidden = !hasAccount || !['shared','voice'].includes(current?.kind);
  if (!byId('vote-room').hidden) refreshVotes(current.id).catch(() => {});
  byId('hide-room').hidden = !current;
  byId('hide-room').textContent = current?.hidden ? t('Restore room') : t('Hide room');
}

byId('copy-destination').addEventListener('click', async () => {
  const room = current;
  const link = destinationFor(room);
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    if (current === room) byId('copy-result').textContent = t('Invite copied.');
  } catch {
    if (current === room) byId('copy-result').textContent = t('Select the link above to copy it.');
  }
});

const directoryButton = byId('choose-room');
const latest = byId('latest');
const idea = byId('idea');
const campfire = byId('campfire');
const prompts = [
  'What game would you love to play together?',
  'What made you smile today?',
  'If we built a world together, what would you add first?',
  'What song would you play around the fire?',
  'What’s something you’d like to learn this week?',
];
let nextPrompt = 0;
// Keep unfinished text in this tab only, separate for each conversation.
const drafts = roomDrafts(messageInput);
const gestures = new Set();

function showDirectory(open) {
  directoryButton.setAttribute('aria-expanded', String(open));
  byId('room-directory').classList.toggle('is-open', open);
}
directoryButton.addEventListener('click', () => showDirectory(directoryButton.getAttribute('aria-expanded') !== 'true'));

function insertText(text) {
  messageInput.focus();
  if (!insertAtCursor(messageInput, text)) {
    helperStatus.textContent = t('Make space in your message first.');
  }
}

function suggestIdea() {
  byId('use-idea').textContent = t(prompts[nextPrompt]);
  nextPrompt = (nextPrompt + 1) % prompts.length;
  idea.hidden = false;
  byId('use-idea').focus();
}

for (const button of [campfire, byId('suggest'), byId('next-idea')]) button.addEventListener('click', suggestIdea);
byId('close-idea').addEventListener('click', () => {
  idea.hidden = true;
  byId('suggest').focus();
});
byId('use-idea').addEventListener('click', () => {
  insertText(byId('use-idea').textContent);
  idea.hidden = true;
});
for (const button of composer.querySelectorAll('[data-gesture]')) {
  gestures.add(button.dataset.gesture);
  button.addEventListener('click', () => insertText(button.dataset.gesture));
}
messageInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    composer.requestSubmit();
  }
});

// Longer posts need the full height of the scene on a phone.
const SHORT_POST_LENGTH = 90;
const FOLLOW_DISTANCE = 85;
function nearLatest() {
  return messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight < FOLLOW_DISTANCE;
}
function catchUp() {
  messageList.scrollTop = messageList.scrollHeight;
  latest.hidden = true;
}
latest.addEventListener('click', () => {
  catchUp();
  messageList.focus({ preventScroll: true });
});
messageList.addEventListener('scroll', () => {
  if (!latest.hidden && nearLatest()) latest.hidden = true;
}, { passive: true });

function focusRoom() {
  showDirectory(false);
  const title = byId('room-title');
  title.focus({ preventScroll: true });
  if (isElsewhere(current) || matchMedia('(max-width: 760px)').matches) {
    title.closest('.room-panel').scrollIntoView({ block: 'start' });
  }
}

function openRoom(id, moveFocus = false) {
  const room = rooms.find((item) => item.id === id);
  if (moveFocus && (room?.provider || location.hash.startsWith('#room='))) {
    const fragment = room?.provider ? '#room=' + encodeURIComponent(room.id) : '';
    history.replaceState(history.state, '', location.pathname + location.search + fragment);
  }
  if (current?.id === room?.id) {
    if (!room) showDirectory(true);
    else if (moveFocus) focusRoom();
    return;
  }
  latest.hidden = true;
  idea.hidden = true;
  resetVoice();
  clearTimeout(refreshTimer);
  idleMessagePolls = 0;
  version += 1;
  current = room;
  document.documentElement.dataset.experienceMode = current?.kind || 'rooms';
  messageCursor = 0;
  oldestShown = 0;
  earlierButton.hidden = true;
  messageList.replaceChildren(earlierButton, emptyChat);
  messageList.scrollTop = 0;
  updateMessageFocus();
  emptyChat.hidden = false;
  updateRoomHeader();
  renderRoomList();

  const individual = current?.kind === 'individual';
  const hasVoice = Boolean(current?.bridged) || (current?.kind === 'voice' && !current.provider);
  byId('text-room').hidden = !current || isElsewhere(current);
  byId('host-call-note').hidden = !current?.bridged;
  const needsSignIn = Boolean(current?.bridged) && !hasAccount;
  byId('bridge-sign-in').hidden = !needsSignIn;
  composer.hidden = needsSignIn;
  byId('voice-room').hidden = !hasVoice;
  byId('room-chat-heading').hidden = !hasVoice;
  byId('helper-modes').hidden = !individual;
  helperMode.value = individual ? 'step' : '';
  drafts.open(current?.id);
  campfire.hidden = needsSignIn || individual;
  byId('suggest').hidden = individual;
  messageInput.placeholder = individual ? t('What are you trying to do?') : t('Write a message…');
  emptyChat.textContent = individual ? t('Ask for a small first step or a question to help you get started.') : t('Start the conversation.');
  updateComposerNote();
  helperStatus.textContent = '';
  if (current && !isElsewhere(current)) refreshMessages(version).catch(report);
  if (!room) showDirectory(true);
  else if (moveFocus) focusRoom();
}

function makeMessage(message) {
  const entry = node('article', undefined, message.kind === 'helper' ? 'message helper' : 'message');
  const meta = node('div', undefined, 'message-meta');
  const stamp = node('time', time.format(message.created));
  stamp.dateTime = new Date(message.created).toISOString();
  const author = message.handle ? [message.logo, message.author + ' (@' + message.handle + ')'].filter(Boolean).join(' ')
    : message.kind === 'helper' ? t(message.author) : message.author;
  const avatar = node('span', undefined, 'buddy');
  avatar.setAttribute('aria-hidden', 'true');
  avatar.dataset.colour = String((author.codePointAt(0) + author.length) % 4);
  meta.append(avatar, node('strong', author));
  if (['discord', 'telegram'].includes(message.kind)) {
    const badge = node('span', hostNames[message.kind], 'host-badge');
    badge.dataset.provider = message.kind;
    meta.append(badge);
  }
  if (message.kind !== 'helper') {
    const deviceBadge = createDeviceBadge(message.device);
    if (deviceBadge) meta.append(deviceBadge);
  }
  meta.append(stamp);
  if (message.presence) meta.append(node('span', t(message.presence === 'online' ? 'Online' : 'Offline'), 'room-hidden-label'));
  const body = message.kind === 'helper' && message.author === 'Task helper' ? t(message.body) : message.body;
  if (!composer.hidden && current.kind !== 'individual') {
    const respond = node('button', t('Reply'), 'respond');
    respond.type = 'button';
    respond.addEventListener('click', () => insertText('@' + (message.handle || message.author) + ' '));
    meta.append(respond);
  }
  entry.append(meta, node('p', body, 'message-body'));
  if (body.length > SHORT_POST_LENGTH || body.includes('\n')) entry.classList.add('long-message');
  if (gestures.has(body)) entry.classList.add('gesture');
  return entry;
}

function showMessages({ messages, hasEarlier }) {
  if (!messages.length) return;
  const nearBottom = nearLatest();
  const incoming = document.createDocumentFragment();
  const initial = !messageCursor;
  if (initial) {
    oldestShown = messages[0].id;
    earlierButton.hidden = !hasEarlier;
  }
  for (const message of messages) {
    if (message.id <= messageCursor) continue;
    messageCursor = message.id;
    emptyChat.hidden = true;
    const entry = makeMessage(message);
    if (!initial) entry.classList.add('arriving');
    incoming.append(entry);
  }
  if (!incoming.childElementCount) return;
  messageList.append(incoming);
  updateMessageFocus();
  if (nearBottom) catchUp();
  else latest.hidden = false;
}

earlierButton.addEventListener('click', launch(async () => {
  if (earlierButton.getAttribute('aria-busy') === 'true') return;
  const activeVersion = version;
  earlierButton.setAttribute('aria-busy', 'true');
  try {
    const params = new URLSearchParams({ room: current.id, before: oldestShown });
    const { messages, hasEarlier } = await request(messagePath(current) + '?' + params);
    if (version !== activeVersion) return;
    const buttonHadFocus = document.activeElement === earlierButton;
    const heightBefore = messageList.scrollHeight;
    const placeBefore = messageList.scrollTop;
    if (messages.length) oldestShown = messages[0].id;
    // Screen readers read new messages aloud by themselves. Old ones should stay quiet.
    messageList.setAttribute('aria-live', 'off');
    setTimeout(() => messageList.removeAttribute('aria-live'), 1000);
    earlierButton.after(...messages.map(makeMessage));
    earlierButton.hidden = !hasEarlier;
    // Keep the message the person was reading in the same place.
    messageList.scrollTop = placeBefore + messageList.scrollHeight - heightBefore;
    if (buttonHadFocus && earlierButton.hidden) messageList.focus({ preventScroll: true });
  } finally {
    earlierButton.removeAttribute('aria-busy');
  }
}));

let pollFailures = 0;
let idleMessagePolls = 0;
let pollingVersion;

document.addEventListener('visibilitychange', () => {
  if (document.hidden || !current || pollingVersion === version) return;
  clearTimeout(refreshTimer);
  idleMessagePolls = 0;
  refreshMessages(version).catch(report);
});

function messagePath(room) {
  return room.bridged ? '/api/bridge/messages' : '/api/messages';
}

async function refreshMessages(activeVersion) {
  if (!current || isElsewhere(current) || activeVersion !== version) return;
  pollingVersion = activeVersion;
  let received = false;
  let moreIsWaiting = false;
  try {
    if (onVercel && document.hidden) return;
    const params = new URLSearchParams({ room: current.id, after: messageCursor });
    const wasFirstLoad = !messageCursor;
    const response = await request(messagePath(current) + '?' + params);
    const { messages, reachable } = response;
    pollFailures = 0;
    if (version === activeVersion) {
      received = messages.length > 0;
      moreIsWaiting = !wasFirstLoad && messages.length >= MESSAGES_PER_PAGE;
      idleMessagePolls = received ? 0 : Math.min(idleMessagePolls + 1, 4);
      showMessages(response);
      if (status.textContent && !status.querySelector('button')) status.textContent = '';
      if (reachable === false) status.textContent = t('New messages from the other app may be delayed.');
    }
  } catch (error) {
    if (version === activeVersion && error.status === 404) {
      try {
        await loadRooms();
        openRoom(rooms.find(item => !item.hidden)?.id);
      } catch (failure) { report(failure); }
    } else if (version === activeVersion) {
      pollFailures += 1;
      // Ignore single transient background poll hiccups; only alert after repeated failures.
      if (pollFailures >= 3) report(error);
    }
  } finally {
    if (version === activeVersion) {
      pollingVersion = undefined;
      let baseDelay = 1050;
      if (onVercel) {
        // Stay snappy during active chat, then ease off when a room is quiet to save serverless usage.
        baseDelay = received ? 3500 : Math.min(18000, 5000 + idleMessagePolls * 3000);
      }
      // After a long break, get the next messages right away instead of waiting for the next turn.
      if (moreIsWaiting) baseDelay = 100;
      const backoff = pollFailures ? Math.min(20000, baseDelay * (pollFailures + 1)) : baseDelay;
      refreshTimer = setTimeout(() => refreshMessages(activeVersion), backoff);
    }
  }
}

function updateComposerNote() {
  byId('composer-note').textContent = current?.kind === 'individual' && helperMode.value
    ? t('The selected AI receives only your current prompt. Room members can read your prompt and reply.')
    : current?.bridged ? t('Your display name and message will be sent to {host}.', { host: hostNames[current.provider] })
    : current?.kind === 'voice' ? t('Room chat is visible to people who have access to this room.') : '';
}
helperMode.addEventListener('change', updateComposerNote);

composer.addEventListener('submit', launch(async (event) => {
  event.preventDefault();
  const message = messageInput.value.trim();
  if (!current || !message) return;
  const activeVersion = version;
  const button = composer.querySelector('button[type="submit"]');
  if (button.disabled) return;
  const submittedValue = messageInput.value;
  const mode = current.kind === 'individual' ? helperMode.value : '';
  const roomDetails = { room: current.id, after: messageCursor };
  helperStatus.textContent = mode ? t('Getting an AI reply…') : '';
  button.disabled = true;
  try {
    const response = await (mode ? reply(message, mode, roomDetails)
      : request(messagePath(current), { ...roomDetails, message }));
    drafts.sent(roomDetails.room, submittedValue);
    if (version === activeVersion) {
      showMessages(response);
      catchUp();
      messageInput.focus();
    }
  } catch (error) {
    if (version === activeVersion) throw error;
  } finally {
    if (version === activeVersion) helperStatus.textContent = '';
    button.disabled = false;
  }
}));

showHidden.addEventListener('change', () => {
  if (current?.hidden && !showHidden.checked) {
    openRoom(rooms.find((room) => !room.hidden)?.id);
  } else {
    renderRoomList();
  }
});

byId('hide-room').addEventListener('click', launch(async () => {
  const room = current;
  const result = await request('/api/hidden', { room: room.id, hidden: !room.hidden });
  rooms = result.rooms;
  if (current?.id !== room.id) {
    renderRoomList();
    return;
  }
  const updated = rooms.find((item) => item.id === room.id);
  if (updated.hidden && !showHidden.checked) {
    openRoom(rooms.find((item) => !item.hidden)?.id, true);
  } else {
    current = updated;
    renderRoomList();
    updateRoomHeader();
  }
}));

async function loadRooms() {
  rooms = (await request('/api/rooms')).rooms;
  renderRoomList();
  savePublicRooms(rooms);
}

byId('profile-button').addEventListener('click', () => {
  byId('profile-input').value = byId('profile-button').textContent;
  byId('profile-dialog').showModal();
});

byId('profile-form').addEventListener('submit', launch(async (event) => {
  event.preventDefault();
  const { name } = await request('/api/name', { name: byId('profile-input').value });
  byId('profile-button').textContent = name;
  byId('profile-dialog').close();
}));

byId('new-room').addEventListener('click', () => byId('new-dialog').showModal());
byId('new-form').addEventListener('submit', launch(async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { room } = await request('/api/individual', { name: byId('room-name').value });
    await loadRooms();
    byId('new-dialog').close();
    openRoom(room, true);
  } finally {
    button.disabled = false;
  }
}));

byId('invite-room').addEventListener('click', launch(async () => {
  const room = current.id;
  const { invite } = await request('/api/invites', { room });
  if (room !== current?.id) return;
  const url = new URL('./community.html', location.href);
  url.hash = 'invite=' + invite;
  byId('invite-link').value = url.href;
  byId('invite-status').textContent = '';
  byId('invite-dialog').showModal();
}));

byId('copy-invite').addEventListener('click', async () => {
  const link = byId('invite-link');
  try {
    await navigator.clipboard.writeText(link.value);
    byId('invite-status').textContent = t('Link copied.');
  } catch {
    link.select();
    byId('invite-status').textContent = t('The link is selected. Copy it to share.');
  }
});

for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}

function showCaptions(show) {
  captionsPanel.hidden = !show;
  captionsButton.setAttribute('aria-expanded', String(show));
  captionsButton.textContent = show ? t('Hide live captions') : t('Show live captions');
}

captionsButton.addEventListener('click', () => showCaptions(captionsPanel.hidden));
shareCaptions.addEventListener('click', () => {
  const enabled = shareCaptions.getAttribute('aria-pressed') !== 'true';
  voice?.setCaptionSharing(enabled);
  shareCaptions.setAttribute('aria-pressed', String(enabled));
});

function addCaptionLines(lines, partial) {
  const nearBottom = captionLines.scrollHeight - captionLines.scrollTop - captionLines.clientHeight < 55;
  for (const { name, text } of lines) {
    const line = node('p');
    line.append(node('strong', name + ': '), document.createTextNode(text));
    captionLines.append(line);
  }
  while (captionLines.childElementCount > 30) captionLines.firstElementChild.remove();
  if (nearBottom) captionLines.scrollTop = captionLines.scrollHeight;
  const preview = partial.map(({ name, text }) => name + ': ' + text).join(' · ');
  if (byId('caption-partial').textContent !== preview) byId('caption-partial').textContent = preview;
}

function updateCameras(cameras) {
  const active = new Set(cameras.map(({ id }) => id));
  for (const [id, item] of remoteCameras) {
    if (!active.has(id)) {
      item.tile.remove();
      remoteCameras.delete(id);
    }
  }
  for (const { id, name, image, video } of cameras) {
    const previous = remoteCameras.get(id);
    if (previous && video && previous.preview !== video) {
      previous.preview.replaceWith(video);
      previous.preview = video;
    }
    if (!previous) {
      const tile = node('figure');
      const preview = video || node('img');
      if (!video) preview.alt = '';
      const label = node('figcaption', t('{name} — camera on', { name }));
      tile.append(preview, label);
      remoteCameras.set(id, { tile, preview, label });
      cameraGrid.append(tile);
    }
    const { preview, label } = remoteCameras.get(id);
    if (image) preview.src = 'data:image/jpeg;base64,' + image;
    if (label.textContent !== t('{name} — camera on', { name })) label.textContent = t('{name} — camera on', { name });
  }
}

join.addEventListener('click', launch(async () => {
  const Transport = onVercel ? (await import('./voice-live.js')).VoiceRoom : VoiceRoom;
  const session = new Transport(request, {
    participants(peers, self) {
      const snapshot = JSON.stringify(peers.map(({ id, name, device }) => [id, name, device || null]));
      if (snapshot !== participants.dataset.names) {
        participants.replaceChildren(...peers.map(({ id, name, device }) => {
          const listItem = node('li');
          listItem.append(node('span', name + (id === self ? ' ' + t('(you)') : '')));
          const badge = createDeviceBadge(device, { compact: true });
          if (badge) listItem.append(' ', badge);
          return listItem;
        }));
        participants.dataset.names = snapshot;
      }
    },
    audioBlocked() { if (voice === session) playAudio.hidden = false; },
    captionsAvailable(available, speechAvailable) {
      captionsButton.hidden = !available;
      shareCaptions.hidden = !onVercel || !speechAvailable;
      if (!available) {
        byId('caption-help').textContent = t('Live captions are currently unavailable. You can use room chat below.');
        captionsPanel.hidden = false;
      } else {
        byId('caption-help').textContent = t(onVercel
          ? (speechAvailable ? 'If you share captions, your browser may process speech while your microphone is on.'
            : 'Captions appear when a speaker’s browser supports speech recognition.')
          : 'Automatic English captions appear while people speak.');
      }
    },
    captions: addCaptionLines,
    cameras: updateCameras,
    localCamera(video) {
      localCamera?.remove();
      localCamera = null;
      if (video && voice === session) {
        localCamera = node('figure');
        localCamera.append(video, node('figcaption', t('Your camera — on')));
        cameraGrid.prepend(localCamera);
      }
    },
    connectionError() {
      if (voice === session) voiceStatus.textContent = t('A voice connection is delayed. You can leave and rejoin.');
    },
    expired(message) {
      if (voice === session) {
        resetVoice();
        voiceStatus.textContent = t(message);
      }
    },
  });
  voice = session;
  join.disabled = true;
  voiceStatus.textContent = t('Connecting to voice. Room chat is available.');
  try {
    await session.join(current.id);
    if (voice !== session) return;
    join.hidden = true;
    microphone.hidden = false;
    camera.hidden = false;
    leave.hidden = false;
    voiceStatus.textContent = t('You joined muted.');
    if (document.documentElement.hasAttribute('data-prefer-captions')) showCaptions(true);
  } catch (error) {
    if (voice === session) {
      resetVoice();
      voiceStatus.textContent = t(error.message);
    }
  } finally {
    join.disabled = false;
  }
}));

microphone.addEventListener('click', async () => {
  const session = voice;
  const turnOn = !micEnabled;
  microphone.disabled = true;
  try {
    await session.setMicrophone(turnOn);
    if (voice !== session) return;
    micEnabled = turnOn;
    microphone.textContent = micEnabled ? t('Mute microphone') : t('Unmute microphone');
    voiceStatus.textContent = micEnabled ? t('Your microphone is on.') : t('Your microphone is muted.');
  } catch {
    if (voice === session) voiceStatus.textContent = t('Could not turn on your microphone. Check your browser permissions.');
  } finally {
    microphone.disabled = false;
  }
});

camera.addEventListener('click', async () => {
  const session = voice;
  if (!session) return;
  const turnOn = !cameraEnabled;
  camera.disabled = true;
  try {
    await session.setCamera(turnOn);
    if (voice !== session) return;
    cameraEnabled = turnOn;
    camera.textContent = cameraEnabled ? t('Turn off camera') : t('Turn on camera');
    cameraStatus.textContent = cameraEnabled ? t('Your camera is on.') : t('Your camera is off.');
  } catch {
    if (voice === session) {
      cameraEnabled = false;
      camera.textContent = t('Turn on camera');
      cameraStatus.textContent = turnOn ? t('Could not turn on your camera. Check your browser permissions.') : t('Your camera is off.');
    }
  } finally {
    camera.disabled = false;
  }
});

playAudio.addEventListener('click', async () => {
  try {
    await voice?.playAudio();
    playAudio.hidden = true;
  } catch {
    voiceStatus.textContent = t('Your browser blocked room audio.');
  }
});

leave.addEventListener('click', () => {
  resetVoice();
  voiceStatus.textContent = t('You left the voice room.');
  join.focus();
});
window.addEventListener('pagehide', resetVoice);

async function refreshVotes(id) {
  const votes = await request('/api/rooms/votes?room=' + encodeURIComponent(id));
  if (current?.id !== id) return;
  const button = byId('vote-room');
  button.dataset.voted = String(Boolean(votes.voted));
  button.textContent = t(votes.voted ? 'Withdraw vote ({count}/10)' : 'Vote to delete ({count}/10)', { count:votes.votes });
}
byId('delete-room').addEventListener('click', launch(async () => {
  const room = current?.id;
  if (!room || !confirm(t('Delete this private room and its messages?'))) return;
  const result = await request('/api/rooms/delete', { room });
  rooms = result.rooms;
  openRoom(rooms.find(item => !item.hidden)?.id, true);
  report(new Error('Room deleted.'));
}));
byId('vote-room').addEventListener('click', launch(async () => {
  const id = current?.id;
  if (!id) return;
  const result = await request('/api/rooms/delete', {room:id, remove:byId('vote-room').dataset.voted === 'true'});
  if (result.deleted) {
    rooms = result.rooms;
    openRoom(rooms.find(item=>!item.hidden)?.id,true);
  } else await refreshVotes(id);
}));
const provider = byId('room-provider');
function updateDestination() {
  const external = provider.value !== 'site';
  byId('destination-fields').hidden = !external;
  const link = byId('room-link');
  link.disabled = !external;
  link.required = external;
  byId('invite-help').textContent = provider.value === 'discord'
    ? t('Create a Discord server and channel first. Copy its discord.gg invite or discord.com channel link.')
    : t('Create a Telegram group or call first. Copy the t.me invite. For a call link, choose Voice room.');
}
provider.addEventListener('change', updateDestination);
byId('new-public').addEventListener('click', () => {
  byId('public-form').reset();
  provider.value = hostFilter === 'all' ? 'site' : hostFilter;
  updateDestination();
  byId('public-dialog').showModal();
});
byId('close-public').addEventListener('click', () => byId('public-dialog').close());
byId('public-form').addEventListener('submit', launch(async event => {
  event.preventDefault();
  const {room} = await request('/api/rooms/create', Object.fromEntries(new FormData(event.currentTarget)));
  await loadRooms();
  byId('public-dialog').close();
  selectHost(provider.value);
  openRoom(room, true);
}));
let activeSearch = '';
let searchSequence = 0;

async function findPeople(query) {
  activeSearch = query;
  const revision = ++searchSequence;
  const result = await request('/api/people/search?' + new URLSearchParams({q:query}));
  if (revision !== searchSequence) return;
  const list = byId('people-results');
  if (list.contains(document.activeElement)) return;
  const rendered = JSON.stringify(result.people);
  if (list.dataset.profiles === rendered) return;
  list.dataset.profiles = rendered;
  list.replaceChildren();
  for (const person of result.people) {
    const item = node('li', person.logo + ' ' + person.name + ' (@' + person.handle + ')');
    if (person.status) item.append(node('span', ' · ' + t(person.status === 'online' ? 'Online' : 'Offline')));
    if (person.interface) {
      item.append(node('span', ' · ' + t(person.interface === 'cli' ? 'CLI outside the website' : 'Website GUI')));
    }
    const personBadge = createDeviceBadge(person.device);
    if (personBadge) item.append(' ', personBadge);
    if (person.canMessage) {
      const message = node('button',t('Message'),'secondary');
      message.type='button';
      message.addEventListener('click', launch(async () => {
        const {room} = await request('/api/direct/start',{handle:person.handle});
        await loadRooms();
        openRoom(room,true);
      }));
      item.append(message);
    }
    list.append(item);
  }
  if (!result.people.length) list.append(node('li',t('No matching profiles.')));
}
setInterval(() => {
  if (document.hidden) return;
  if (activeSearch) findPeople(activeSearch).catch(() => {});
  if (rooms.some(room => room.kind === 'direct') && !lists.direct.contains(document.activeElement)) {
    request('/api/rooms').then(result => {
      const old = JSON.stringify(rooms);
      rooms = result.rooms;
      if (old !== JSON.stringify(rooms)) renderRoomList();
    }).catch(() => {});
  }
}, 25000);
byId('find-people').addEventListener('submit', launch(async event => {
  event.preventDefault();
  await findPeople(event.currentTarget.elements.query.value);
}));

async function openFromLink() {
  const fragment = location.hash.slice(1);
  const listing = new URLSearchParams(fragment).get('room');
  if (listing) {
    const room = rooms.find(item => item.id === listing && item.provider && !item.hidden);
    if (room) {
      selectHost(room.provider);
      openRoom(room.id, true);
      return;
    }
    report(new Error('This room listing is hidden or no longer available.'));
    return;
  }
  const invite = new URLSearchParams(fragment).get('invite');
  if (invite) {
    history.replaceState(null, '', location.pathname);
    try {
      const { room } = await request('/api/invites/accept', { invite });
      await loadRooms();
      openRoom(room, true);
      return;
    } catch (error) {
      report(error);
    }
  }

  const person = new URLSearchParams(fragment).get('person');
  if (person && hasAccount) {
    byId('find-people').elements.query.value = person;
    await findPeople(person);
    if (!window.matchMedia('(pointer: coarse)').matches) {
      byId('find-people').elements.query.focus({ preventScroll: true });
    }
    return;
  }
  if (fragment === 'helper') {
    const own = rooms.find((room) => room.kind === 'individual' && room.owned && !room.hidden);
    if (own) openRoom(own.id);
    else if (!byId('new-dialog').open) byId('new-dialog').showModal();
  } else if (!current) {
    openRoom(rooms.find((room) => !room.hidden)?.id);
  }
}

function applyBootstrap(sessionInfo, nextRooms) {
  hasAccount = Boolean(sessionInfo.account);
  byId('people-section').hidden = !hasAccount;
  byId('new-public').hidden = !hasAccount;
  byId('room-sign-in').hidden = hasAccount;
  byId('profile-button').textContent = sessionInfo.name;
  byId('profile-button').disabled = false;
  byId('new-room').disabled = false;
  if (Array.isArray(nextRooms)) {
    rooms = nextRooms;
    renderRoomList();
  }
}

function showStartupRetry(error) {
  status.replaceChildren(document.createTextNode(t(error?.message || 'Community is temporarily unavailable. Try again.') + ' '));
  const retryButton = node('button', t('Try again'), 'secondary');
  retryButton.type = 'button';
  retryButton.style.marginInlineStart = '8px';
  retryButton.addEventListener('click', () => {
    status.textContent = t('Connecting to Community…');
    startup().catch(showStartupRetry);
  });
  status.append(retryButton);
}

const cachedRooms = readPublicRooms();
if (cachedRooms.length) {
  rooms = cachedRooms;
  renderRoomList();
  byId('new-room').disabled = false;
}
status.textContent = t('Loading rooms…');

window.addEventListener('storage', event => {
  if (event.key === 'lcpc:account-change') location.reload();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

let hashBound = false;

async function startup() {
  const retryDelays = [900, 2200];
  let data = null;
  let lastError = null;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      data = await request('/api/session', { includeRooms: true });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      const retryable = error?.network || !error?.status || error.status >= 500;
      if (!retryable || attempt === retryDelays.length) break;
      status.textContent = t('Connecting to Community…');
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]));
    }
  }
  if (lastError || !data) throw lastError || new Error('Community is temporarily unavailable. Try again.');
  status.textContent = '';
  const initialRooms = Array.isArray(data.rooms) ? data.rooms : null;
  applyBootstrap(data, initialRooms);
  if (!initialRooms) {
    await loadRooms();
  }
  savePublicRooms(rooms);
  if (!hashBound) {
    hashBound = true;
    window.addEventListener('hashchange', launch(openFromLink));
  }
  await openFromLink();
}
startup().catch(showStartupRetry);
