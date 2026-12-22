/*
 * Create Pillar — Studio project
 * What it does: Describes a Studio project (layers over time) and every change that can be made to it. No drawing here.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio.js, ./studio-layers.js, ./studio-sound.js, ../learn/post-format.js
 */
export const SHAPES = {
  wide: { name: 'Wide', width: 1280, height: 720 },
  tall: { name: 'Tall', width: 720, height: 1280 },
  square: { name: 'Square', width: 960, height: 960 },
};
export const LAYERS = {
  picture: { icon: '🖼️', name: 'Photo' },
  video: { icon: '🎬', name: 'Video' },
  drawing: { icon: '🖌️', name: 'Drawing' },
  text: { icon: 'T', name: 'Text' },
  shape: { icon: '⬟', name: 'Shape' },
  world: { icon: '🌍', name: '3D world' },
  object: { icon: '🧊', name: '3D object' },
  particles: { icon: '✨', name: 'Sparkles' },
  music: { icon: '🎹', name: 'Music maker' },
  sound: { icon: '🎙️', name: 'Sound' },
};
export const SOUND_LAYERS = ['music', 'sound'];
export const isSound = (layer) => SOUND_LAYERS.includes(layer.type);
export const isPlaced = (layer) => !isSound(layer) && !['world', 'drawing', 'particles'].includes(layer.type);

export const MOVES = {
  none: 'Still', float: 'Float', spin: 'Spin', pulse: 'Pulse', shake: 'Shake', across: 'Move across', zoom: 'Slow zoom',
};
export const BLENDS = { 'source-over': 'Normal', multiply: 'Darken', screen: 'Lighten', overlay: 'Strong mix', difference: 'Invert mix' };
export const SOUND_EFFECTS = { none: 'No effect', echo: 'Echo', cave: 'Cave', radio: 'Old radio', robot: 'Robot', deep: 'Deep voice', high: 'High voice' };

// Music patterns: 16 steps across. Drums have 4 rows, notes have 8 rows from high to low.
export const STEPS = 16;
export const DRUM_ROWS = ['Kick', 'Snare', 'Hat', 'Clap'];
export const NOTE_ROWS = 8;
export const INSTRUMENTS = { keys: 'Piano', soft: 'Soft strings', chip: '8-bit', bell: 'Bells', bass: 'Bass', pluck: 'Guitar' };

export const MAX_SECONDS = 120;
const MAX_LAYERS = 40;
const SHORTEST = 0.2;
const COMMON = { x: 0.5, y: 0.5, size: 1, turn: 0, solid: 1, move: 'none', fade: 0, blend: 'source-over', style: '', settings: {} };

const newId = () => globalThis.crypto.randomUUID();
const keep = (low, value, high) => Math.min(high, Math.max(low, value));
const round = (value) => Math.round(value * 100) / 100;

export function newMusic() {
  const drums = Array(DRUM_ROWS.length * STEPS).fill(0);
  for (const step of [0, 8]) drums[step] = 1;
  for (const step of [4, 12]) drums[STEPS + step] = 1;
  for (let step = 0; step < STEPS; step += 2) drums[STEPS * 2 + step] = 1;
  const notes = Array(NOTE_ROWS * STEPS).fill(0);
  [[5, 0], [3, 3], [2, 6], [3, 8], [5, 11], [4, 14]].forEach(([row, step]) => { notes[row * STEPS + step] = 1; });
  return { drums, notes, instrument: 'keys', tempo: 100, mood: 'happy' };
}

const START = {
  picture: () => ({ file: '', key: { colour: '#00d84a', reach: 0 } }),
  video: () => ({ file: '', from: 0, volume: 1, effect: 'none', key: { colour: '#00d84a', reach: 0 } }),
  drawing: () => ({ marks: [], reveal: false }),
  text: () => ({ text: '', colour: '#ffffff', back: '', face: 'round', size: 1 }),
  shape: () => ({ shape: 'circle', colour: '#6d5bff', size: 0.4 }),
  world: () => ({ world: 'science', turning: 0.3, zoom: 1 }),
  object: () => ({ object: 'pip', colour: '#6d5bff', turning: 0.6, light: 'day' }),
  particles: () => ({ kind: 'snow', colour: '#ffffff', amount: 0.5 }),
  music: () => ({ ...newMusic(), volume: 0.8, effect: 'none' }),
  sound: () => ({ file: '', from: 0, volume: 1, effect: 'none' }),
};

export function newProject(kind = 'video') {
  return { version: 1, kind, shape: kind === 'picture' ? 'square' : 'wide', seconds: kind === 'picture' ? 1 : 10, back: '#15122b', style: 'natural', strength: 1, settings: {}, layers: [] };
}

export function newLayer(type, options = {}) {
  return { id: newId(), type, name: '', hidden: false, start: 0, length: 5, ...COMMON, ...START[type](), ...options };
}

/* Loads a saved project and fixes anything out of range, so a broken file cannot crash the page. */
export function readProject(saved) {
  const project = { ...newProject(), ...(saved && typeof saved === 'object' ? saved : {}) };
  if (!Object.hasOwn(SHAPES, project.shape)) project.shape = 'wide';
  project.seconds = keep(1, Number(project.seconds) || 10, MAX_SECONDS);
  project.layers = (Array.isArray(project.layers) ? project.layers : []).filter((layer) => layer && Object.hasOwn(LAYERS, layer.type)).slice(0, MAX_LAYERS).map((layer) => {
    const whole = { ...newLayer(layer.type), ...layer };
    whole.start = keep(0, Number(whole.start) || 0, project.seconds);
    whole.length = keep(SHORTEST, Number(whole.length) || 1, MAX_SECONDS);
    if (layer.type === 'drawing' && !Array.isArray(whole.marks)) whole.marks = [];
    if (layer.type === 'music') {
      const fresh = newMusic();
      if (!Array.isArray(whole.drums) || whole.drums.length !== fresh.drums.length) whole.drums = fresh.drums;
      if (!Array.isArray(whole.notes) || whole.notes.length !== fresh.notes.length) whole.notes = fresh.notes;
      whole.tempo = keep(50, Number(whole.tempo) || 100, 180);
    }
    return whole;
  });
  return project;
}

export const layerOf = (project, id) => project.layers.find((layer) => layer.id === id);

export function changeLayer(project, id, change) {
  return { ...project, layers: project.layers.map((layer) => (layer.id === id ? { ...layer, ...change } : layer)) };
}
export function addLayer(project, layer) {
  if (project.layers.length >= MAX_LAYERS) return project;
  // A longer clip makes the project longer.
  const seconds = project.kind === 'picture' ? project.seconds : keep(1, Math.max(project.seconds, layer.start + layer.length), MAX_SECONDS);
  return { ...project, seconds: round(seconds), layers: [...project.layers, layer] };
}
export const removeLayer = (project, id) => ({ ...project, layers: project.layers.filter((layer) => layer.id !== id) });

/* Up means closer to the front. */
export function reorderLayer(project, id, step) {
  const layers = [...project.layers];
  const from = layers.findIndex((layer) => layer.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= layers.length) return project;
  [layers[from], layers[to]] = [layers[to], layers[from]];
  return { ...project, layers };
}
export function copyLayer(project, id) {
  const layer = layerOf(project, id);
  if (!layer) return project;
  const copy = { ...structuredClone(layer), id: newId() };
  if (isPlaced(layer)) { copy.x = keep(0, layer.x + 0.05, 1); copy.y = keep(0, layer.y + 0.05, 1); }
  return addLayer(project, copy);
}
export function moveLayer(project, id, start) {
  const layer = layerOf(project, id);
  return changeLayer(project, id, { start: round(keep(0, start, Math.max(0, project.seconds - Math.min(layer.length, SHORTEST)))) });
}
/* Cuts time from one end. Clips keep showing the same moment of the video or sound. */
export function trimLayer(project, id, edge, time) {
  const layer = layerOf(project, id);
  const end = layer.start + layer.length;
  if (edge === 'end') return changeLayer(project, id, { length: round(keep(SHORTEST, time - layer.start, MAX_SECONDS)) });
  const earliest = 'from' in layer ? Math.max(0, layer.start - layer.from) : 0;
  const start = round(keep(earliest, time, end - SHORTEST));
  const change = { start, length: round(end - start) };
  if ('from' in layer) change.from = round(layer.from + start - layer.start);
  return changeLayer(project, id, change);
}
export function splitLayer(project, id, time) {
  const layer = layerOf(project, id);
  if (!layer || time <= layer.start + SHORTEST || time >= layer.start + layer.length - SHORTEST || project.layers.length >= MAX_LAYERS) return project;
  const first = trimLayer(project, id, 'end', time);
  const second = { ...structuredClone(layer), id: newId(), start: round(time), length: round(layer.start + layer.length - time) };
  if ('from' in layer) second.from = round(layer.from + time - layer.start);
  const position = first.layers.findIndex((item) => item.id === id);
  return { ...first, layers: [...first.layers.slice(0, position + 1), second, ...first.layers.slice(position + 1)] };
}

/* Where a layer is at one moment: place, size, turn and how solid it is. */
export function layerAt(layer, time) {
  const inside = time - layer.start;
  const share = layer.length ? keep(0, inside / layer.length, 1) : 0;
  let { x, y, size, turn, solid } = layer;
  if (layer.fade) solid *= keep(0, Math.min(inside / layer.fade, (layer.length - inside) / layer.fade), 1);
  if (layer.move === 'float') { y += Math.sin(inside * 2) * 0.025; turn += Math.sin(inside * 1.4) * 2; }
  else if (layer.move === 'spin') turn += inside * 90;
  else if (layer.move === 'pulse') size *= 1 + Math.sin(inside * 5) * 0.08;
  else if (layer.move === 'shake') { x += Math.sin(inside * 41) * 0.006; y += Math.cos(inside * 37) * 0.006; }
  else if (layer.move === 'across') x += (share - 0.5) * 1.2;
  else if (layer.move === 'zoom') size *= 1 + share * 0.25;
  return { x, y, size, turn, solid };
}
export const isShowing = (layer, time) => !layer.hidden && time >= layer.start && time < layer.start + layer.length;

/* Undo and redo. Quick changes to the same thing join into one step. */
export function createHistory(first, limit = 60) {
  let past = [];
  let present = first;
  let future = [];
  let lastLabel = '';
  return {
    get now() { return present; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    change(next, label = '') {
      if (next === present) return;
      if (!label || label !== lastLabel) past = [...past, present].slice(-limit);
      lastLabel = label;
      present = next;
      future = [];
    },
    endStep() { lastLabel = ''; },
    undo() { if (past.length) { future = [present, ...future]; present = past.at(-1); past = past.slice(0, -1); lastLabel = ''; } },
    redo() { if (future.length) { past = [...past, present]; [present, ...future] = future; lastLabel = ''; } },
  };
}
