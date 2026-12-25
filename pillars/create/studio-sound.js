/*
 * Create Pillar — Studio sound
 * What it does: Plays, mixes and saves music patterns, recordings, sound files and the sound of videos.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio-project.js, ./studio-player.js, ./studio.js
 */
import { STEPS } from './studio-project.js';

const RATE = 44100;
// Eight notes that sound good together, from high to low, as steps above the root note.
const SCALES = { happy: [16, 14, 12, 9, 7, 4, 2, 0], calm: [19, 16, 14, 12, 9, 7, 4, 0], mystery: [15, 12, 10, 7, 5, 3, 2, 0] };
export const MOODS = { happy: 'Happy', calm: 'Calm', mystery: 'Mystery' };
const noteSpeed = (steps) => 2 ** (steps / 12);

let noiseBuffer;
function noise(context) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== context.sampleRate) {
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;
  return source;
}
function loudness(context, target, start, peak, attack, release) {
  const volume = context.createGain();
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(peak, start + attack);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + attack + release);
  volume.connect(target);
  return volume;
}
function playDrum(context, target, row, start) {
  if (row === 0) {
    const tone = context.createOscillator();
    tone.frequency.setValueAtTime(150, start);
    tone.frequency.exponentialRampToValueAtTime(42, start + 0.13);
    tone.connect(loudness(context, target, start, 0.9, 0.003, 0.32));
    tone.start(start);
    tone.stop(start + 0.4);
    return;
  }
  const source = noise(context);
  const filter = context.createBiquadFilter();
  filter.type = row === 2 ? 'highpass' : 'bandpass';
  filter.frequency.value = [0, 1800, 8000, 1300][row];
  filter.Q.value = row === 3 ? 1.6 : 0.7;
  source.connect(filter).connect(loudness(context, target, start, [0, 0.55, 0.22, 0.6][row], 0.002, [0, 0.16, 0.05, 0.12][row]));
  source.start(start, Math.random() * 0.3);
  source.stop(start + 0.3);
}
const VOICES = {
  keys: { waves: [['triangle', 1, 0.5], ['sine', 2, 0.16]], attack: 0.006, release: 0.7 },
  soft: { waves: [['sawtooth', 1, 0.1], ['sawtooth', 1.006, 0.1]], attack: 0.12, release: 0.9, cut: 1300 },
  chip: { waves: [['square', 1, 0.16]], attack: 0.003, release: 0.2 },
  bell: { waves: [['sine', 2, 0.3], ['sine', 5.42, 0.1]], attack: 0.002, release: 1.4 },
  bass: { waves: [['sawtooth', 0.25, 0.4], ['sine', 0.25, 0.4]], attack: 0.006, release: 0.4, cut: 700 },
  pluck: { waves: [['sawtooth', 1, 0.2], ['triangle', 1, 0.3]], attack: 0.002, release: 0.35, cut: 2400 },
};
function playNote(context, target, instrument, pitch, start) {
  const voice = VOICES[instrument] || VOICES.keys;
  let place = target;
  if (voice.cut) {
    place = context.createBiquadFilter();
    place.frequency.value = voice.cut;
    place.connect(target);
  }
  for (const [wave, times, peak] of voice.waves) {
    const tone = context.createOscillator();
    tone.type = wave;
    tone.frequency.value = pitch * times;
    tone.connect(loudness(context, place, start, peak, voice.attack, voice.release));
    tone.start(start);
    tone.stop(start + voice.attack + voice.release + 0.05);
  }
}
const stepSeconds = (tempo) => 60 / tempo / 4;

/* Plays one note or drum right away, so tapping a square makes a sound. */
export function previewStep(context, layer, kind, row) {
  const volume = context.createGain();
  volume.gain.value = layer.volume * 0.7;
  volume.connect(context.destination);
  if (kind === 'drums') playDrum(context, volume, row, context.currentTime);
  else playNote(context, volume, layer.instrument, 261.6 * noteSpeed((SCALES[layer.mood] || SCALES.happy)[row]), context.currentTime);
}

const patternKey = (layer) => [layer.length, layer.tempo, layer.instrument, layer.mood, layer.drums.join(''), layer.notes.join('')].join('|');
const madeMusic = new Map();
/* Turns a pattern into sound for the whole length of its layer. */
async function renderMusic(layer) {
  const key = patternKey(layer);
  if (madeMusic.has(key)) return madeMusic.get(key);
  const context = new OfflineAudioContext(2, Math.ceil((layer.length + 1.5) * RATE), RATE);
  const total = context.createDynamicsCompressor();
  total.connect(context.destination);
  const scale = SCALES[layer.mood] || SCALES.happy;
  const seconds = stepSeconds(layer.tempo);
  for (let step = 0; step * seconds < layer.length; step++) {
    const column = step % STEPS;
    for (let row = 0; row < layer.drums.length / STEPS; row++) if (layer.drums[row * STEPS + column]) playDrum(context, total, row, step * seconds);
    for (let row = 0; row < layer.notes.length / STEPS; row++) if (layer.notes[row * STEPS + column]) playNote(context, total, layer.instrument, 261.6 * noteSpeed(scale[row]), step * seconds);
  }
  const made = await context.startRendering();
  if (madeMusic.size > 12) madeMusic.delete(madeMusic.keys().next().value);
  madeMusic.set(key, made);
  return made;
}

// The same two-second echo can serve every layer at this sample rate.
let echoBuffer;
function caveEcho(context) {
  const room = context.createConvolver();
  if (echoBuffer?.sampleRate === context.sampleRate) {
    room.buffer = echoBuffer;
    return room;
  }
  const buffer = context.createBuffer(2, context.sampleRate * 2, context.sampleRate);
  for (const channel of [0, 1]) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
  }
  echoBuffer = buffer;
  room.buffer = buffer;
  return room;
}
/* Connects source → effect → target. */
function addEffect(context, effect, source, target) {
  const dry = context.createGain();
  source.connect(dry);
  if (effect === 'echo') {
    const wait = context.createDelay(1);
    wait.delayTime.value = 0.28;
    const again = context.createGain();
    again.gain.value = 0.42;
    source.connect(wait);
    wait.connect(again).connect(wait);
    again.connect(target);
  } else if (effect === 'cave') {
    const wet = context.createGain();
    wet.gain.value = 0.4;
    source.connect(caveEcho(context)).connect(wet).connect(target);
  } else if (effect === 'radio') {
    dry.gain.value = 0;
    const low = context.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 500;
    const high = context.createBiquadFilter();
    high.type = 'lowpass';
    high.frequency.value = 2600;
    const rough = context.createWaveShaper();
    rough.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 4));
    source.connect(low).connect(high).connect(rough).connect(target);
  } else if (effect === 'robot') {
    dry.gain.value = 0.15;
    const ring = context.createGain();
    ring.gain.value = 0;
    const buzz = context.createOscillator();
    buzz.type = 'square';
    buzz.frequency.value = 48;
    buzz.connect(ring.gain);
    buzz.start();
    source.connect(ring).connect(target);
  }
  dry.connect(target);
}
const playbackSpeed = (layer) => ({ deep: 0.78, high: 1.4 })[layer.effect] || 1;

const decoded = new WeakMap();
/* The sound inside a file. Gives null for a silent video. */
export async function readSound(blob) {
  if (!decoded.has(blob)) {
    const context = new OfflineAudioContext(1, 1, RATE);
    decoded.set(blob, blob.arrayBuffer().then((bytes) => context.decodeAudioData(bytes)).catch(() => null));
  }
  return decoded.get(blob);
}

const makesSound = (layer) => !layer.hidden && ['music', 'sound', 'video'].includes(layer.type) && layer.volume > 0;
/* Gets every sound ready. `getBlob(fileId)` gives the file. */
async function prepareSounds(project, getBlob) {
  const made = await Promise.all(project.layers.filter(makesSound).map(async (layer) => {
    if (layer.type === 'music') return { layer, buffer: await renderMusic(layer) };
    const blob = await Promise.resolve(getBlob(layer.file)).catch(() => null);
    return { layer, buffer: blob && await readSound(blob) };
  }));
  return made.filter((item) => item.buffer);
}
// On a short clip the two fades meet in the middle, even after trimming.
export function fadeTimes(layer, begin, end) {
  const peak = Math.min(layer.fade, layer.length / 2);
  const times = new Set([layer.start + peak, layer.start + layer.length - peak, end]);
  return [...times].filter(time => time > begin && time <= end);
}

function schedule(context, target, sounds, project, from, startAt) {
  const sources = [];
  for (const { layer, buffer } of sounds) {
    const end = Math.min(layer.start + layer.length, project.seconds);
    if (end <= from) continue;
    const begin = Math.max(layer.start, from);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const speed = playbackSpeed(layer);
    source.playbackRate.value = speed;
    const volume = context.createGain();
    const when = startAt + begin - from;
    const last = startAt + end - from;
    volume.gain.setValueAtTime(layer.volume, when);
    // Fades use straight lines from wherever playing starts.
    if (layer.fade) {
      const levelAt = (time) => layer.volume * Math.max(0, Math.min(1, (time - layer.start) / layer.fade, (layer.start + layer.length - time) / layer.fade));
      volume.gain.setValueAtTime(levelAt(begin), when);
      for (const corner of fadeTimes(layer, begin, end)) {
        volume.gain.linearRampToValueAtTime(levelAt(corner), startAt + corner - from);
      }
    }
    addEffect(context, layer.effect, source, volume);
    volume.connect(target);
    source.start(when, ((layer.from || 0) + begin - layer.start) * speed, (last - when) * speed);
    sources.push(source, volume);
  }
  return sources;
}

/* Live playing. Pictures follow `time()` so sound and picture stay together. */
export function createSoundPlayer(getBlob) {
  let context;
  let master;
  let sources = [];
  let startedAt = 0;
  let startedFrom = 0;
  function stop() {
    for (const source of sources) {
      try { source.stop?.(); } catch { /* It had not started yet. */ }
      source.disconnect();
    }
    sources = [];
  }
  return {
    ready() {
      context ||= new AudioContext({ sampleRate: RATE });
      if (!master) {
        master = context.createGain();
        master.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      return context;
    },
    async play(project, from) {
      this.ready();
      stop();
      const sounds = await prepareSounds(project, getBlob);
      startedAt = context.currentTime + 0.06;
      startedFrom = from;
      sources = schedule(context, master, sounds, project, from, startedAt);
    },
    time: () => startedFrom + Math.max(0, context.currentTime - startedAt),
    stop,
    /* A copy of the sound for recording a video. */
    stream() {
      const copy = context.createMediaStreamDestination();
      master.connect(copy);
      return { stream: copy.stream, close: () => master.disconnect(copy) };
    },
    destroy() {
      stop();
      context?.close().catch(() => {});
    },
  };
}

/* Mixes the whole project into one sound file. */
export async function renderSound(project, getBlob) {
  const context = new OfflineAudioContext(2, Math.ceil(project.seconds * RATE), RATE);
  schedule(context, context.destination, await prepareSounds(project, getBlob), project, 0, 0);
  return writeWave(await context.startRendering());
}

/* A WAV file: a 44-byte description, then the sound samples. */
export function writeWave(buffer) {
  const channels = buffer.numberOfChannels;
  const bytes = buffer.length * channels * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const write = (position, text) => { for (let i = 0; i < text.length; i++) view.setUint8(position + i, text.charCodeAt(i)); };
  write(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, bytes, true);
  const samples = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  let position = 44;
  for (let i = 0; i < buffer.length; i++) {
    // Avoid creating an iterator for each of the 44,100 frames per second.
    for (let channel = 0; channel < channels; channel++) {
      view.setInt16(position, Math.max(-1, Math.min(1, samples[channel][i])) * 32767, true);
      position += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}

/* Records the microphone. Returns { stop } which gives the finished file. */
export async function recordVoice() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const parts = [];
  recorder.addEventListener('dataavailable', (event) => { if (event.data.size) parts.push(event.data); });
  const finished = new Promise((resolve) => {
    recorder.addEventListener('stop', () => {
      for (const track of stream.getTracks()) track.stop();
      const type = recorder.mimeType.split(';')[0];
      const ending = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
      resolve(new File(parts, 'recording.' + ending, { type }));
    });
  });
  recorder.start();
  return { stop() { if (recorder.state !== 'inactive') recorder.stop(); return finished; } };
}
