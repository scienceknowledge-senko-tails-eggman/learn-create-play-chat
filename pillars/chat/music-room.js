/*
 * Chat Pillar — Shared Listening Room
 * What it does: Plays local audio tracks or synced music links together
 * inside a calm listening room overlay.
 * Branch: pillar/chat (merges to main)
 * Connects to: ./music.html, ./music-sources.js, ./i18n.js
 */

import { t } from './i18n.js';
import { musicFrame, musicTrackFor, savedMusicLinks } from './music-sources.js';

const byId = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const audio = byId('listening-local');
const listener = byId('listening-remote');
const overlay = byId('music-player-overlay');
const controls = all('[data-music-display]').map(display => ({
  display,
  title:display.querySelector('[data-music-title]'),
  state:display.querySelector('[data-music-state]'),
  play:display.querySelector('[data-music-play]'),
  listen:display.querySelector('[data-music-listen]'),
  timeline:display.querySelector('[data-music-timeline]'),
  time:display.querySelector('[data-music-time]'),
  duration:display.querySelector('[data-music-duration]'),
  seek:display.querySelector('[data-music-seek]'),
  volume:display.querySelector('[data-music-volume]'),
  message:display.querySelector('[data-music-message]'),
}));
const trackChoices = all('[data-listening-track]');
const providerMount = byId('listening-provider');
const shareTrack = byId('share-music');
const shareTab = byId('share-tab-audio');
const stopButton = byId('stop-music-share');
const blocked = () => document.documentElement.hasAttribute('data-music-off');

let room;
let selected;
let provider;
let fileUrl;
let graph;
let broadcast;
let pending = false;
let remoteTrack;
let remoteState;
let listening = false;
let volume = .65;

const guest = () => room && !room.host;
const canPlay = () => selected && !provider;
const nativePlaying = () => !!canPlay() && !audio.paused && !audio.ended;

function roomState() {
  if (!broadcast?.live) return null;
  const isTab = broadcast.kind === 'tab';
  return {
    title: (isTab ? provider?.name || t('Browser tab audio') : selected.title).slice(0, 80),
    kind: broadcast.kind,
    playing: isTab || nativePlaying(),
  };
}

function report(message) {
  for (const control of controls) control.message.textContent = t(message);
}

function timeLabel(value) {
  const seconds = Math.max(0, Math.floor(value || 0));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function updateClock() {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  for (const control of controls) {
    control.timeline.hidden = !!guest() || !canPlay();
    control.time.textContent = timeLabel(audio.currentTime);
    control.duration.textContent = timeLabel(duration);
    control.seek.disabled = !duration;
    control.seek.max = duration;
    control.seek.value = audio.currentTime;
  }
}

function displayStatus(shared, playing) {
  if (guest()) {
    if (!shared) return 'Waiting for the host to share music';
    if (!listening) return 'Room music is muted';
    if (shared.kind === 'tab') return 'Listening to shared tab audio';
    return shared.playing ? 'Listening live' : 'Host paused the track';
  }
  if (shared?.kind === 'tab') return 'Tab audio is shared';
  if (shared) return playing ? 'Sharing live' : 'Shared track paused';
  if (provider) return 'Use the provider player to play';
  return playing ? 'Playing on this device' : 'Ready to play';
}

function render() {
  const isGuest = !!guest();
  const shared = isGuest ? remoteState : roomState();
  const playing = isGuest ? !!(listening && remoteTrack && shared?.playing) : nativePlaying() || shared?.kind === 'tab';
  const title = isGuest ? shared?.title : shared?.title || provider?.name || selected?.title;
  const label = t(blocked() ? 'Background music is off' : displayStatus(shared, playing));
  for (const control of controls) {
    control.title.textContent = title || t(isGuest ? 'Room music' : 'Choose a track');
    control.state.textContent = label;
    control.display.toggleAttribute('data-music-playing', !!playing && !blocked());
    control.play.hidden = isGuest || !!provider;
    control.play.disabled = !canPlay() || blocked();
    control.play.textContent = t(nativePlaying() ? 'Pause' : 'Play music');
    control.listen.hidden = !isGuest;
    control.listen.disabled = !remoteTrack || blocked();
    control.listen.textContent = t(listening ? 'Mute room music' : 'Listen to room music');
    control.volume.disabled = !isGuest && !!provider;
    control.volume.value = Math.round(volume * 100);
  }
  byId('listening-sources').hidden = isGuest;
  byId('music-broadcast').hidden = !room?.host;
  shareTrack.hidden = shareTab.hidden = !!broadcast;
  shareTrack.disabled = !canPlay() || blocked() || pending;
  shareTab.disabled = !navigator.mediaDevices?.getDisplayMedia || blocked() || pending;
  stopButton.hidden = !broadcast;
  for (const button of trackChoices) button.setAttribute('aria-pressed', String(!provider && selected?.key === button.dataset.listeningTrack));
  updateClock();
}

function changed() {
  render();
  if (room?.host) room.send(roomState());
}

function applyVolume() {
  if (graph) graph.gain.gain.value = volume;
  else audio.volume = volume;
  listener.volume = volume;
}

function stopBroadcast() {
  const previous = broadcast;
  broadcast = undefined;
  if (previous) {
    if (previous.live) void previous.room.unpublish(previous.track).catch(() => {});
    previous.close();
  }
  changed();
}

function clearProvider() {
  provider = undefined;
  providerMount.replaceChildren();
}

function chooseTrack(title, path, key = '') {
  if (pending) return;
  if (broadcast?.kind === 'tab') stopBroadcast();
  clearProvider();
  audio.pause();
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = path.startsWith('blob:') ? path : undefined;
  selected = { title, key };
  audio.src = path;
  report('');
  changed();
}

function startLocal() {
  if (blocked()) throw new Error('Turn on background music in Accessibility to use the player.');
  if (!canPlay()) throw new Error('Choose a track first.');
  window.dispatchEvent(new Event('lcpc-listening-room-play'));
  if (graph) void graph.context.resume().catch(() => {});
  return audio.play();
}

async function toggleLocal() {
  try {
    report('');
    if (nativePlaying()) audio.pause();
    else await startLocal();
  } catch {
    report('The track could not start. Check your music settings or choose another file.');
  }
}

function localAudioSource() {
  if (!graph) {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    const context = new AudioContext();
    const source = context.createMediaElementSource(audio);
    const gain = context.createGain();
    source.connect(gain).connect(context.destination);
    audio.volume = 1;
    graph = { context, source, gain };
    applyVolume();
  }
  const mix = graph.context.createMediaStreamDestination();
  graph.source.connect(mix);
  const [track] = mix.stream.getAudioTracks();
  return {
    track,
    close() {
      graph.source.disconnect(mix);
      track.stop();
    },
  };
}

async function captureTab() {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    audio:{ suppressLocalAudioPlayback:false },
    video:true,
    preferCurrentTab:true,
    selfBrowserSurface:'include',
    monitorTypeSurfaces:'exclude',
    systemAudio:'exclude',
    surfaceSwitching:'exclude',
  });
  const [video] = stream.getVideoTracks();
  const [track] = stream.getAudioTracks();
  const close = () => stream.getTracks().forEach(item => item.stop());
  if (video?.getSettings().displaySurface !== 'browser' || !track) {
    close();
    throw new Error('Choose a browser tab and turn on tab audio in the sharing picker.');
  }
  return { track, video, close };
}

async function share(kind) {
  const active = room;
  if (!active?.host || pending || broadcast || blocked()) return;
  pending = true;
  report('');
  render();
  let state;
  try {
    const capture = kind === 'tab' ? await captureTab() : localAudioSource();
    state = { ...capture, kind, room:active, live:false };
    if (room !== active || blocked()) { state.close(); return; }
    broadcast = state;
    const stopped = () => {
      if (broadcast === state) stopBroadcast();
    };
    state.track.addEventListener('ended', stopped, { once:true });
    state.video?.addEventListener('ended', stopped, { once:true });
    if (kind === 'player') await startLocal();
    if (broadcast !== state || room !== active) return;
    await active.publish(state.track);
    if (broadcast !== state || room !== active) {
      await active.unpublish(state.track);
      return;
    }
    state.live = true;
  } catch (error) {
    if (state && broadcast === state) stopBroadcast();
    if (room === active && !blocked()) {
      report(kind === 'tab' && error.message === 'Choose a browser tab and turn on tab audio in the sharing picker.'
        ? error.message : 'Music sharing could not start. Try again.');
    }
  } finally {
    pending = false;
    changed();
  }
}

async function toggleListening() {
  if (!remoteTrack || blocked() || !guest()) return;
  listening = !listening;
  listener.muted = !listening;
  report('');
  if (listening) {
    window.dispatchEvent(new Event('lcpc-listening-room-play'));
    try {
      await listener.play();
    } catch {
      listening = false;
      listener.muted = true;
      report('Your browser blocked room audio. Select Listen to room music again.');
    }
  }
  render();
}

export const musicRoom = {
  connect(services) {
    room = services;
    report('');
    if (guest()) {
      audio.pause();
      clearProvider();
    }
    render();
  },
  disconnect() {
    room = undefined;
    stopBroadcast();
    this.detach(remoteTrack);
    remoteState = undefined;
    listening = false;
    listener.muted = true;
    report('');
    render();
  },
  state: roomState,
  receive(state) {
    if (state === null) remoteState = undefined;
    else if (state && typeof state.title === 'string' && state.title.length <= 80 &&
      ['player','tab'].includes(state.kind) && typeof state.playing === 'boolean') {
      remoteState = { title:state.title, kind:state.kind, playing:state.playing };
    }
    render();
  },
  attach(track) {
    if (track === remoteTrack) return;
    this.detach(remoteTrack);
    remoteTrack = track;
    listener.muted = !listening || blocked();
    applyVolume();
    // Keep the music element under the listener's controls, including autoplay and mute.
    listener.srcObject = new MediaStream([track.mediaStreamTrack]);
    if (listening && !blocked()) {
      listener.play().catch(() => {
        listening = false;
        listener.muted = true;
        render();
      });
    }
    render();
  },
  detach(track) {
    if (!remoteTrack || track !== remoteTrack) return;
    listener.pause();
    listener.srcObject = null;
    remoteTrack = undefined;
    render();
  },
};

for (const control of controls) {
  control.volume.addEventListener('input', () => {
    volume = Number(control.volume.value) / 100;
    applyVolume();
    for (const copy of controls) copy.volume.value = control.volume.value;
  });
  control.seek.addEventListener('input', () => { audio.currentTime = Number(control.seek.value); });
  control.play.addEventListener('click', toggleLocal);
  control.listen.addEventListener('click', toggleListening);
}
for (const event of ['playing','pause','ended']) audio.addEventListener(event, changed);
for (const event of ['timeupdate','loadedmetadata','durationchange']) audio.addEventListener(event, updateClock);
audio.addEventListener('error', () => report('This audio file could not be played in your browser.'));
shareTrack.addEventListener('click', () => share('player'));
shareTab.addEventListener('click', () => share('tab'));
stopButton.addEventListener('click', stopBroadcast);
byId('open-music-overlay').addEventListener('click', () => overlay.showModal());

for (const button of trackChoices) button.addEventListener('click', () => {
  const key = button.dataset.listeningTrack;
  chooseTrack(button.querySelector('strong').textContent, './media/' + key, key);
});
byId('listening-file').addEventListener('change', event => {
  const file = event.target.files[0];
  if (!file || pending) return;
  if (!file.size || (!file.type.startsWith('audio/') && !/\.(?:mp3|m4a|wav|ogg|opus|flac|aac|webm)$/i.test(file.name))) {
    report('Choose a supported audio file.');
    return;
  }
  const title = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 80) || t('Audio file');
  chooseTrack(title, URL.createObjectURL(file));
});

function openProvider(value) {
  if (pending) return;
  const track = musicTrackFor(value);
  if (!track) return report('Use a Spotify, SoundCloud, or Apple Music link.');
  if (blocked()) return report('Turn on background music in Accessibility to use the player.');
  stopBroadcast();
  audio.pause();
  window.dispatchEvent(new Event('lcpc-listening-room-play'));
  provider = track;
  providerMount.replaceChildren(musicFrame(track));
  report('');
  changed();
}

const providerForm = byId('listening-provider-form');
providerForm.addEventListener('submit', event => {
  event.preventDefault();
  openProvider(providerForm.elements.link.value);
});
const saved = byId('listening-saved');
function loadSaved() {
  saved.options.length = 1;
  for (const link of savedMusicLinks()) {
    const item = musicTrackFor(link);
    if (item) saved.add(new Option(item.name + ' · ' + new URL(item.url).pathname.split('/').at(-1), item.url));
  }
  byId('listening-saved-label').hidden = saved.options.length === 1;
}
loadSaved();
window.addEventListener('lcpc-music-library', loadSaved);
window.addEventListener('storage', loadSaved);
saved.addEventListener('change', () => {
  if (saved.value) openProvider(saved.value);
});

window.addEventListener('lcpc-accessibility', event => {
  if (event.detail !== 'music-off') return;
  if (blocked()) {
    audio.pause();
    listening = false;
    listener.muted = true;
    clearProvider();
    stopBroadcast();
  }
  render();
});
window.addEventListener('pagehide', event => {
  if (!event.persisted && fileUrl) URL.revokeObjectURL(fileUrl);
});
applyVolume();
trackChoices[0].click();
