/*
 * Shared Core — Graphics settings
 * What it does: Remembers how rich the moving worlds should be, and picks a good level for each device.
 * Branch: main
 * Connects to: ./graphics-panel.js, ./living-background.js, ./art-engine.js, ./game-sounds.js
 */
import { ART_STYLES } from './art-styles.js';

const STORAGE_KEY = 'lcpc:graphics';
export const GRAPHICS_CHANGED = 'lcpc:graphics-changed';

// `ratio` is how many picture dots are drawn for each screen dot. 0 frames means one still picture.
export const QUALITY_LEVELS = [
  { id: 'ultra', name: 'Ultra', note: 'Sharpest picture, best shadows', ratio: 2, frames: 120, shadows: 2048, samples: 4 },
  { id: 'high', name: 'High', note: 'Rich and smooth', ratio: 1.5, frames: 60, shadows: 1024, samples: 4 },
  { id: 'medium', name: 'Medium', note: 'Lighter work for the device', ratio: 1, frames: 30, shadows: 512, samples: 2 },
  { id: 'low', name: 'Low', note: 'For older devices', ratio: 0.7, frames: 24, shadows: 0, samples: 0 },
  { id: 'still', name: 'Still picture', note: 'A 3D picture that does not move', ratio: 1, frames: 0, shadows: 512, samples: 2 },
  { id: 'off', name: 'Colours only', note: 'No 3D. Saves the most battery', ratio: 0, frames: 0, shadows: 0, samples: 0 },
];
const MOVING_LEVELS = ['ultra', 'high', 'medium', 'low'];

const START = { quality: 'auto', style: 'natural', volume: 60 };

export function cleanSettings(raw) {
  const given = raw && typeof raw === 'object' ? raw : {};
  const volume = Number(given.volume ?? START.volume);
  return {
    quality: QUALITY_LEVELS.some((level) => level.id === given.quality) ? given.quality : START.quality,
    style: ART_STYLES.some((style) => style.id === given.style) ? given.style : START.style,
    volume: Number.isFinite(volume) ? Math.min(100, Math.max(0, Math.round(volume))) : START.volume,
  };
}

/* The best level for a device. Browsers that hide a number get the benefit of the doubt. */
export function levelForDevice({ cores, memory, phone = false, softwareOnly = false, savesData = false } = {}) {
  if (softwareOnly) return 'still';
  if (cores <= 2 || memory <= 2) return 'low';
  if (savesData || cores <= 3 || memory < 4) return 'medium';
  return cores >= 8 && !phone ? 'ultra' : 'high';
}

export function lowerLevel(id) {
  const next = MOVING_LEVELS[MOVING_LEVELS.indexOf(id) + 1];
  return next || MOVING_LEVELS.at(-1);
}

let saved;
let deviceLevel = '';

function readSaved() {
  try { return cleanSettings(JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch { return cleanSettings(); }
}

export function graphicsSettings() {
  saved ||= readSaved();
  return saved;
}

export function changeGraphics(change) {
  saved = cleanSettings({ ...graphicsSettings(), ...change });
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* The choice still works on this page. */ }
  window.dispatchEvent(new Event(GRAPHICS_CHANGED));
}

function readDevice() {
  let softwareOnly = false;
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    const details = context?.getExtension('WEBGL_debug_renderer_info');
    const name = details ? String(context.getParameter(details.UNMASKED_RENDERER_WEBGL)) : '';
    // These names mean the processor draws everything because there is no graphics card to use.
    softwareOnly = !context || /swiftshader|llvmpipe|software|basic render/i.test(name);
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    softwareOnly = true;
  }
  return levelForDevice({
    cores: navigator.hardwareConcurrency,
    memory: navigator.deviceMemory,
    phone: matchMedia('(pointer: coarse)').matches,
    softwareOnly,
    savesData: Boolean(navigator.connection?.saveData),
  });
}

/* The level in use now: the person's choice, or the best one for this device. */
export function currentQuality() {
  const { quality } = graphicsSettings();
  if (quality !== 'auto') return QUALITY_LEVELS.find((level) => level.id === quality);
  if (!deviceLevel) {
    try { deviceLevel = sessionStorage.getItem(STORAGE_KEY) || ''; } catch { deviceLevel = ''; }
    if (!QUALITY_LEVELS.some((level) => level.id === deviceLevel)) deviceLevel = readDevice();
    rememberLevel(deviceLevel);
  }
  return QUALITY_LEVELS.find((level) => level.id === deviceLevel);
}

function rememberLevel(id) {
  try { sessionStorage.setItem(STORAGE_KEY, id); } catch { /* It is measured again on the next page. */ }
}

/* Called when moving pictures stutter. Only the automatic setting steps down by itself. */
export function stepDownQuality() {
  if (graphicsSettings().quality !== 'auto') return false;
  const now = currentQuality().id;
  const next = lowerLevel(now);
  if (next === now) return false;
  deviceLevel = next;
  rememberLevel(next);
  window.dispatchEvent(new Event(GRAPHICS_CHANGED));
  return true;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    saved = readSaved();
    window.dispatchEvent(new Event(GRAPHICS_CHANGED));
  });
}

// Leave room for input and scrolling on high-density displays. Text stays at full resolution.
const BACKGROUND_PIXELS = 1_440_000;
export function worldQuality(level, automatic, backdrop) {
  if (!automatic || !backdrop || !level.frames) return level;
  return {
    ...level,
    frames: Math.min(60, level.frames),
    shadows: Math.min(1024, level.shadows),
    samples: Math.min(2, level.samples),
    pixelLimit: BACKGROUND_PIXELS,
  };
}

export function worldRatio(quality, width, height, density) {
  const limit = quality.pixelLimit ? Math.sqrt(quality.pixelLimit / (width * height)) : Infinity;
  return Math.min(density, quality.ratio, limit);
}
