/*
 * Create Pillar — Studio player
 * What it does: Plays a finished Studio project and saves it as a picture, video or sound file.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio-layers.js, ./studio-sound.js, ./studio.js, ../learn/post-viewer.js
 */
import { fullscreenControl } from './fullscreen.js';
import { t } from './i18n.js';
import { makeButton, makeElement } from './learn-stage.js';
import { motionIsReduced } from './motion.js';
import { fileBlob } from './post-files.js';
import { createCompositor } from './studio-layers.js';
import { isSound, readProject } from './studio-project.js';
import { createSoundPlayer, renderSound } from './studio-sound.js';

const SOUND_TYPES = ['audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm;codecs=opus'];
const VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/* Runs time forward and keeps picture and sound together. */
export function createTransport({ getProject, compositor, sound, onTime = () => {}, onStop = () => {} }) {
  let time = 0;
  let playing = false;
  let frameRequest = 0;
  let round = 0;
  function paint() {
    compositor.paint(getProject(), Math.min(time, getProject().seconds - 0.001));
    onTime(time);
  }
  function stop() {
    if (!playing) return;
    playing = false;
    round += 1;
    cancelAnimationFrame(frameRequest);
    sound.stop();
    compositor.syncVideos(getProject(), time, false);
    onStop();
  }
  function frame() {
    if (!playing) return;
    time = sound.time();
    const project = getProject();
    if (time >= project.seconds) {
      time = project.seconds;
      paint();
      stop();
      return;
    }
    compositor.syncVideos(project, time, true);
    paint();
    frameRequest = requestAnimationFrame(frame);
  }
  return {
    get time() { return time; },
    get playing() { return playing; },
    paint,
    seek(next) {
      const wasPlaying = playing;
      stop();
      time = Math.max(0, Math.min(next, getProject().seconds));
      compositor.syncVideos(getProject(), time, false);
      paint();
      if (wasPlaying) this.play().catch(stop);
    },
    async play() {
      if (playing) return;
      playing = true;
      const mine = ++round;
      if (time >= getProject().seconds - 0.05) time = 0;
      await sound.play(getProject(), time);
      if (mine === round && playing) frame();
    },
    stop,
  };
}

/* Records the project while it plays. `bits` sets the file size per second. `onlySound` leaves the picture out. */
export async function recordVideo(project, getBlob, { bits = 5_000_000, sharpness = 1, onlySound = false, onProgress = () => {}, signal } = {}) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('This browser cannot save videos. Try Chrome, Edge or Firefox.');
  const canvas = makeElement('canvas');
  const compositor = createCompositor(canvas, { getBlob });
  const sound = createSoundPlayer(getBlob);
  compositor.setShape(project.shape, sharpness);
  sound.ready();
  const audio = sound.stream();
  try {
    await compositor.ready(project);
    compositor.paint(project, 0);
    const picture = canvas.captureStream(30);
    const stream = new MediaStream([...(onlySound ? [] : picture.getVideoTracks()), ...audio.stream.getAudioTracks()]);
    const type = (onlySound ? SOUND_TYPES : VIDEO_TYPES).find((name) => MediaRecorder.isTypeSupported(name));
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bits, audioBitsPerSecond: Math.min(128_000, Math.max(32_000, bits / 4)) });
    const parts = [];
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) parts.push(event.data); });
    const finished = new Promise((resolve, reject) => { recorder.addEventListener('stop', resolve); recorder.addEventListener('error', reject); });
    const transport = createTransport({ getProject: () => project, compositor, sound, onTime: (time) => onProgress(time / project.seconds), onStop: () => { if (recorder.state !== 'inactive') recorder.stop(); } });
    signal?.addEventListener('abort', () => transport.stop());
    recorder.start(500);
    await transport.play();
    await finished;
    for (const track of stream.getTracks()) track.stop();
    if (signal?.aborted) throw new Error('Stopped.');
    const plainType = recorder.mimeType.split(';')[0];
    let blob = new Blob(parts, { type: plainType });
    if (plainType.includes('webm')) {
      // Browsers leave the length out of WebM files, so players could not skip forward.
      await import('./vendor/fix-webm-duration.js');
      blob = await window.ysFixWebmDuration(blob, project.seconds * 1000, { logger: false });
    }
    const ending = plainType.includes('mp4') ? (onlySound ? 'm4a' : 'mp4') : plainType.includes('ogg') ? 'ogg' : 'webm';
    return new File([blob], (onlySound ? 'sound.' : 'video.') + ending, { type: plainType });
  } finally {
    audio.close();
    sound.destroy();
    compositor.destroy();
  }
}

export async function savePicture(project, getBlob, { time = 0, type = 'image/png', sharpness = 1.5, quality } = {}) {
  const canvas = makeElement('canvas');
  const compositor = createCompositor(canvas, { getBlob });
  try {
    compositor.setShape(project.shape, sharpness);
    await compositor.ready(project);
    compositor.paint(project, time);
    return await new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });
  } finally { compositor.destroy(); }
}

export const saveSound = renderSound;

/* A small player for posts: picture, play button, time line and full view. */
export function createScenePlayer(root, saved, files) {
  const project = readProject(saved);
  const getBlob = (id) => {
    const file = files.find((item) => item.id === id);
    if (!file) throw new Error('This file is unavailable.');
    return fileBlob(file);
  };
  const box = makeElement('section', undefined, 'scene-player');
  const canvas = makeElement('canvas');
  canvas.setAttribute('role', 'img');
  const words = project.layers.filter((layer) => layer.type === 'text' && layer.text).map((layer) => layer.text);
  canvas.setAttribute('aria-label', [t('Studio scene'), ...words].join('. '));
  const onlySound = project.layers.length > 0 && project.layers.every(isSound);
  const still = project.kind === 'picture';
  let transport;
  let moved = false;
  const compositor = createCompositor(canvas, { getBlob, onReady: () => { if (transport && !transport.playing) transport.paint(); } });
  compositor.setShape(project.shape);
  const sound = createSoundPlayer(getBlob);
  const play = makeButton('▶', () => {
    if (transport.playing) transport.stop();
    else {
      if (!moved) transport.seek(0);
      moved = true;
      play.textContent = '⏸';
      play.setAttribute('aria-label', t('Pause'));
      transport.play().catch(() => transport.stop());
    }
  }, 'scene-play');
  play.setAttribute('aria-label', t('Play'));
  const line = makeElement('input');
  Object.assign(line, { type: 'range', min: 0, max: project.seconds, step: 0.05, value: 0 });
  line.setAttribute('aria-label', t('Time'));
  line.addEventListener('input', () => { moved = true; transport.seek(Number(line.value)); });
  const now = makeElement('span', '0:00');
  const full = makeButton(t('Fill the window'), () => {}, 'stage-icon is-wide');
  const bar = makeElement('div', undefined, 'scene-bar');
  bar.append(play, line, now, full);
  box.append(canvas, bar);
  if (still) bar.hidden = true;
  if (onlySound) {
    canvas.hidden = true;
    full.hidden = true;
    box.classList.add('is-sound');
  }
  root.append(box);
  fullscreenControl(box, full);
  transport = createTransport({
    getProject: () => project, compositor, sound,
    onTime(time) { line.value = time; now.textContent = `${clock(time)} / ${clock(project.seconds)}`; },
    onStop() { play.textContent = '▶'; play.setAttribute('aria-label', t('Play')); },
  });
  // A still from the middle says more than an empty first frame.
  if (still) transport.paint();
  else transport.seek(Math.min(1, project.seconds / 2));
  // Pictures with moving 3D parts stay alive, unless less motion was asked for.
  let alive = 0;
  if (still && !motionIsReduced() && project.layers.some((layer) => layer.type === 'world' || layer.move !== 'none')) {
    let last = 0;
    const loop = (moment) => {
      alive = requestAnimationFrame(loop);
      if (document.hidden || moment - last < 40) return;
      last = moment;
      compositor.paint({ ...project, layers: project.layers.map((layer) => ({ ...layer, start: 0, length: 1e6 })) }, moment / 1000);
    };
    alive = requestAnimationFrame(loop);
  }
  return {
    destroy() {
      cancelAnimationFrame(alive);
      transport.stop();
      sound.destroy();
      compositor.destroy();
      box.remove();
    },
  };
}
