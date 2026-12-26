/*
 * Shared Core — Color Themes & Room Theme Sync
 * What it does: Applies built-in and custom color themes across every pillar
 * and lets rooms share a synced theme together.
 * Branch: main (Shared core used by all 5 pillars)
 * Connects to: ./workspace.js, ./custom-look.js, /api/themes
 */

import { localizeStatic, t } from './i18n.js';
import { request } from './api.js';
import { themeLibrarySession } from './theme-library-session.js';

// Each preset belongs to one group so the theme pickers can show short, sorted lists.
// Keep ids and colors in step with boot-appearance.js and workspace.js (tests/test_site_guardrails.py checks this).
const PRESET_GROUPS = ['Arcade & retro', 'Game consoles', 'Game heroes', 'Simple colors'];
const presets = {
  'arcade-night': { group: 'Arcade & retro', label: 'Arcade Night (Dark · Neon Cabinet)', canvas: '#0c1022', surface: '#161c38', accent: '#38e8ff', secondary: '#ff4fd8', extra: '#ffd447', rail: '#080b18' },
  'pixel-day': { group: 'Arcade & retro', label: '16-Bit Day (Light · Cartridge)', canvas: '#edf1ff', surface: '#ffffff', accent: '#2448d8', secondary: '#e03549', extra: '#d99b00', rail: '#dfe6ff' },
  'handheld-green': { group: 'Arcade & retro', label: 'Handheld LCD (Light · Classic)', canvas: '#d7e8c4', surface: '#eef6e2', accent: '#1d5a32', secondary: '#347a44', rail: '#c7ddb0' },
  'crt-synth': { group: 'Arcade & retro', label: 'CRT Synth (Dark · Gold & Cyan)', canvas: '#130b20', surface: '#201436', accent: '#ffcb3d', secondary: '#38e4ff', extra: '#ff5eb8', rail: '#0b0614' },
  ps1: { group: 'Game consoles', label: 'PS1 Gray (Light · Gray console)', canvas: '#d9d6cf', surface: '#eceae5', accent: '#1f4ea8', secondary: '#d4202c', extra: '#e8a800', rail: '#cac6bd' },
  ps2: { group: 'Game consoles', label: 'PS2 Black (Dark · Blue glow)', canvas: '#0b0c10', surface: '#17191f', accent: '#3d7bff', secondary: '#8ea6ff', extra: '#b8c0cc', rail: '#050608' },
  ps3: { group: 'Game consoles', label: 'PS3 Piano Black (Dark · Silver)', canvas: '#0a0a0c', surface: '#1a1b1f', accent: '#c9ced6', secondary: '#d6282e', extra: '#5d8fd8', rail: '#040405' },
  ps4: { group: 'Game consoles', label: 'PS4 Night Blue (Dark · Light bar)', canvas: '#071225', surface: '#0f1f3a', accent: '#1f8fff', secondary: '#4fc3ff', extra: '#e7eef9', rail: '#040a17' },
  ps5: { group: 'Game consoles', label: 'PS5 White (Light · Two-tone)', canvas: '#eef1f6', surface: '#ffffff', accent: '#0060d0', secondary: '#12141a', extra: '#4a8cff', rail: '#e1e6ee' },
  xbox: { group: 'Game consoles', label: 'Original Xbox (Dark · Green jewel)', canvas: '#0d120b', surface: '#172015', accent: '#7bd11d', secondary: '#2f7d1c', extra: '#c6e9a0', rail: '#070a06' },
  'xbox-360': { group: 'Game consoles', label: 'Xbox 360 (Light · White & green)', canvas: '#eceff1', surface: '#ffffff', accent: '#367a0f', secondary: '#9aa3ab', extra: '#6fcf2a', rail: '#dde2e6' },
  'xbox-one': { group: 'Game consoles', label: 'Xbox One (Dark · Matte black)', canvas: '#101010', surface: '#1d1d1d', accent: '#1fae1f', secondary: '#9bf00b', extra: '#e8e8e8', rail: '#080808' },
  'xbox-series': { group: 'Game consoles', label: 'Xbox Series X|S (Dark · Carbon)', canvas: '#0c0d0c', surface: '#191b19', accent: '#9bf00b', secondary: '#1fae1f', extra: '#e8e8e8', rail: '#060706' },
  gamecube: { group: 'Game consoles', label: 'GameCube (Dark · Indigo & orange)', canvas: '#1a1538', surface: '#272052', accent: '#a597ff', secondary: '#ff9a1f', extra: '#c9c3ff', rail: '#110d27' },
  wii: { group: 'Game consoles', label: 'Wii (Light · White & sky blue)', canvas: '#f2f5f7', surface: '#ffffff', accent: '#0a77ab', secondary: '#8a959e', extra: '#34beed', rail: '#e5eaee' },
  'wii-u': { group: 'Game consoles', label: 'Wii U (Dark · Gamepad cyan)', canvas: '#101418', surface: '#1c232a', accent: '#00b4e4', secondary: '#8fd7ea', extra: '#f2f4f6', rail: '#090c0f' },
  switch: { group: 'Game consoles', label: 'Switch (Dark · Neon red & blue)', canvas: '#1b1c1f', surface: '#2a2b2f', accent: '#ff4554', secondary: '#00c3e3', extra: '#f5f5f5', rail: '#121315' },
  genesis: { group: 'Game consoles', label: 'Sega Genesis (Dark · 16-bit red)', canvas: '#0b0b0d', surface: '#1a1a1e', accent: '#f0313c', secondary: '#f2c418', extra: '#3c6fd8', rail: '#050506' },
  saturn: { group: 'Game consoles', label: 'Sega Saturn (Dark · Gray & rings)', canvas: '#1e2126', surface: '#2c3138', accent: '#5b98f0', secondary: '#e9b730', extra: '#e54b4b', rail: '#15171b' },
  dreamcast: { group: 'Game consoles', label: 'Dreamcast (Light · White & orange)', canvas: '#f4f2ef', surface: '#ffffff', accent: '#b8410f', secondary: '#1f62b8', extra: '#f4a31c', rail: '#e9e5df' },
  sonic: { group: 'Game heroes', label: 'Sonic (Dark · Blue & gold rings)', canvas: '#0a1d4d', surface: '#13307a', accent: '#f8c51c', secondary: '#e4262c', extra: '#3fa535', rail: '#061237' },
  mario: { group: 'Game heroes', label: 'Mario (Light · Red & blue)', canvas: '#fff4e0', surface: '#ffffff', accent: '#d3201c', secondary: '#1b4fbb', extra: '#fbd000', rail: '#f9e6c4' },
  'master-chief': { group: 'Game heroes', label: 'Master Chief (Dark · Olive & gold visor)', canvas: '#14170f', surface: '#252b1c', accent: '#e8a93a', secondary: '#7d8f45', extra: '#4fb3d9', rail: '#0b0d08' },
  samus: { group: 'Game heroes', label: 'Samus (Dark · Power suit orange)', canvas: '#1a0f0c', surface: '#2c1a14', accent: '#ff6a1f', secondary: '#f7c628', extra: '#5ee05a', rail: '#100806' },
  metroid: { group: 'Game heroes', label: 'Metroid (Dark · Green & red cores)', canvas: '#0b1410', surface: '#13241b', accent: '#7ce35f', secondary: '#e2343f', extra: '#b9f5a8', rail: '#060c09' },
  original: { group: 'Simple colors', label: 'White & Blue (Light · 3 colors)', canvas: '#f5f7fb', surface: '#ffffff', accent: '#2855c7', rail: '#ebf0f8' },
  'black-white': { group: 'Simple colors', label: 'Black & White (Dark · 3 colors)', canvas: '#111214', surface: '#1c1d21', accent: '#f2f3f5', rail: '#0a0b0d' },
  'white-red': { group: 'Simple colors', label: 'White & Red (Light · 3 colors)', canvas: '#fbf5f5', surface: '#ffffff', accent: '#be2b3a', rail: '#f4e8e9' },
  green: { group: 'Simple colors', label: 'Green (Light · 3 colors)', canvas: '#e8f3ec', surface: '#f7fcf9', accent: '#226d49', rail: '#d8eadf' },
  'yellow-black': { group: 'Simple colors', label: 'Yellow & Black (Dark · 3 colors)', canvas: '#131310', surface: '#201f19', accent: '#ebc348', rail: '#0b0b09' },
  'blue-black': { group: 'Simple colors', label: 'Blue & Black (Dark · 3 colors)', canvas: '#0e1118', surface: '#181e2b', accent: '#5ba2f7', rail: '#090b10' },
  'yellow-white': { group: 'Simple colors', label: 'Yellow & White (Light · 3 colors)', canvas: '#fbf2d0', surface: '#ffffff', accent: '#e6b92e', rail: '#f5e6b3' },
  'black-red': { group: 'Simple colors', label: 'Black & Red (Dark · 3 colors)', canvas: '#130e0f', surface: '#21181a', accent: '#e65560', rail: '#0b0809' },
  'pink-white': { group: 'Simple colors', label: 'Pink & White (Light · 3 colors)', canvas: '#fbeff5', surface: '#ffffff', accent: '#bc3173', rail: '#f5dfea' },
  'purple-black': { group: 'Simple colors', label: 'Purple & Black (Dark · 3 colors)', canvas: '#110e17', surface: '#1e182a', accent: '#a97cf5', rail: '#0a080f' },
};
const legacyAliases = {
  'purple-white': 'pink-white',
  'black-grey': 'purple-black',
  'yellow-brown': 'yellow-white',
  'pink-purple-white': 'pink-white',
  'blue-purple': 'blue-black',
  'green-yellow': 'black-red',
  red: 'white-red',
  'red-yellow': 'yellow-black',
  'blue-green': 'blue-black',
  'pink-blue': 'pink-white',
  'black-orange-blue': 'purple-black',
  'synth-dusk': 'purple-black',
  'forest-hearth': 'black-red',
  'obsidian-gold': 'black-white',
  'nordic-aurora': 'blue-black',
  'terracotta-night': 'yellow-black',
  'bauhaus-pop': 'original',
  'matcha-zen': 'green',
  'pastel-candy': 'pink-white',
  'retro-paper': 'yellow-white',
  'nordic-fjord': 'blue-black',
  'kyoto-matcha': 'green',
  'espresso-vinyl': 'yellow-black',
  'plum-velvet': 'purple-black',
  'abyssal-coral': 'purple-black',
  'deep-slate': 'blue-black',
  'forest-dusk': 'black-red',
  'warm-cocoa': 'yellow-black',
  'soft-dusk': 'purple-black',
  midnight: 'purple-black',
  'warm-sand': 'yellow-white',
  'misty-sage': 'green',
  ocean: 'original',
  orchard: 'green',
  sunset: 'pink-white',
};
const original = { id: 'original' };
const storageKey = 'lcpc:themes';
const colors = ['canvas', 'surface', 'accent'];
// Look Studio can add these two. This dialog has no fields for them, but keeps them.
const optionalColors = ['secondary', 'extra'];
const MAX_CUSTOM_THEMES = 12;
const html = document.documentElement;
if (!document.querySelector('[data-accessibility="high-contrast"]')) {
  try { html.toggleAttribute('data-high-contrast', localStorage.getItem('one-step:accessibility:high-contrast') === 'on'); }
  catch { /* A blocked preference store starts with the default contrast. */ }
}

export function validTheme(value) {
  if (typeof value?.id === 'string') {
    if (Object.hasOwn(presets, value.id)) return { id: value.id };
    if (Object.hasOwn(legacyAliases, value.id)) return { id: legacyAliases[value.id] };
  }
  if (value?.id !== 'custom' || typeof value.name !== 'string' || !value.name.trim() ||
      [...value.name.trim()].length > 40 || !colors.every(key => typeof value[key] === 'string' && /^#[0-9a-f]{6}$/i.test(value[key]))) return null;
  const clean = { id: 'custom', name: value.name.trim(), canvas: value.canvas, surface: value.surface, accent: value.accent };
  if (typeof value.secondary === 'string' && /^#[0-9a-f]{6}$/i.test(value.secondary)) {
    clean.secondary = value.secondary;
  }
  if (typeof value.extra === 'string' && /^#[0-9a-f]{6}$/i.test(value.extra)) {
    clean.extra = value.extra;
  }
  return clean;
}

function readPreferences() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || {}; }
  catch { return {}; }
}

let personal = original;
let customs = [];
function loadPreferences() {
  const saved = readPreferences();
  personal = validTheme(saved.personal) || original;
  customs = (Array.isArray(saved.customs) ? saved.customs : []).slice(0, MAX_CUSTOM_THEMES)
    .map(validTheme).filter(value => value?.id === 'custom');
}
loadPreferences();
const rooms = new Map();
let editing;
let applying = false;
let preferredRoom = 'activity';
let libraryId;
let draftId;
let savingLibrary = false;
let editorVersion = 0;
let keptColors = {};

function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify({ personal, customs })); }
  catch { /* The current page can keep the theme in memory. */ }
}

function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map(value => {
    const channel = Number.parseInt(value, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
const contrast = (first, second) => (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
const foreground = light => contrast(light, 0) >= contrast(light, 1) ? '#141418' : '#f7f7fa';

function mixHex(base, accent, weight) {
  return '#' + base.slice(1).match(/../g).map((channel, index) => {
    const target = Number.parseInt(accent.slice(1 + 2 * index, 3 + 2 * index), 16);
    return Math.round(Number.parseInt(channel, 16) * (1 - weight) + target * weight).toString(16).padStart(2, '0');
  }).join('');
}

export function paintTheme(target, palette) {
  const canvasLight = luminance(palette.canvas);
  const surfaceLight = luminance(palette.surface);
  const accentLight = luminance(palette.accent);
  const surfaceInk = foreground(surfaceLight);
  const tint = mixHex(palette.surface, palette.accent, 0.14);
  const secondary = palette.secondary || mixHex(palette.accent, surfaceInk, 0.25);
  const extra = palette.extra || secondary;
  const rail = palette.rail || mixHex(palette.canvas, palette.surface, 0.35);
  const values = {
    canvas: palette.canvas, surface: palette.surface, accent: palette.accent,
    secondary, extra, rail,
    'canvas-ink': foreground(canvasLight),
    'surface-ink': surfaceInk,
    'accent-ink': foreground(accentLight),
    'canvas-link': contrast(canvasLight, accentLight) >= 4.5 ? palette.accent : foreground(canvasLight),
    'surface-link': contrast(surfaceLight, accentLight) >= 4.5 ? palette.accent : surfaceInk,
    tint: contrast(luminance(tint), luminance(surfaceInk)) >= 4.5 ? tint : palette.surface,
    bg: tint,
    scheme: contrast(canvasLight, 0) < contrast(canvasLight, 1) ? 'dark' : 'light',
  };
  for (const [property, value] of Object.entries(values)) target.style.setProperty('--theme-' + property, value);
  if (target === html) {
    html.style.backgroundColor = palette.canvas;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.canvas);
  }
}

const hasUnifiedLook = Boolean(document.getElementById('workspace-look'));
const button = document.createElement('button');
button.type = 'button';
button.className = 'site-theme-button';
button.textContent = t('Themes');
button.setAttribute('aria-haspopup', 'dialog');
if (!hasUnifiedLook) {
  const headerTools = document.querySelector('[data-header-tools]') || document.querySelector('.site-header nav');
  headerTools?.append(button);
}

const dialog = document.createElement('dialog');
dialog.className = 'site-theme-dialog';
dialog.setAttribute('aria-labelledby', 'site-theme-title');
dialog.innerHTML = `
  <h2 id="site-theme-title">Themes</h2>
  <label data-choice-row>Choose a theme <select data-choice></select></label>
  <fieldset data-custom>
    <legend>Design your theme</legend>
    <label>Theme name <input data-name maxlength="40" autocomplete="off" dir="auto"></label>
    <div class="site-theme-colors">
      <label>Page color <input type="color" data-color="canvas"></label>
      <label>Panel color <input type="color" data-color="surface"></label>
      <label>Accent color <input type="color" data-color="accent"></label>
    </div>
    <div class="site-theme-actions">
      <button type="button" data-save>Save custom theme</button>
      <button type="button" data-delete hidden>Delete saved theme</button>
      <button type="button" data-library-save>Save to library</button>
    </div>
  </fieldset>
  <div class="site-theme-preview" aria-hidden="true"><span>Preview</span><b>Accent color</b></div>
  <label class="site-theme-follow" data-follow-row hidden><input type="checkbox" data-follow> Follow the room theme automatically</label>
  <div class="site-theme-actions">
    <button type="button" data-personal>Apply to me</button>
    <button type="button" data-room-apply hidden>Apply to everyone</button>
    <button type="button" data-room-clear hidden>Restore personal themes</button>
    <a class="site-theme-library-link" href="/themes.html">Theme Library</a>
    <form method="dialog"><button type="submit">Close</button></form>
  </div>
  <p class="site-theme-status" role="status"></p>`;
localizeStatic(dialog);
document.body.append(dialog);

const find = name => dialog.querySelector('[data-' + name + ']');
const choice = find('choice');
const name = find('name');
const preview = dialog.querySelector('.site-theme-preview');
const status = dialog.querySelector('[role="status"]');
const roomApply = find('room-apply');
const roomClear = find('room-clear');
const followed = find('follow');
const colorFields = Object.fromEntries(colors.map(key => [key, dialog.querySelector('[data-color="' + key + '"]')]));
const activeRoom = () => rooms.get(preferredRoom) || rooms.get('activity') || rooms.get('learning');
const paletteFor = theme => presets[theme.id] || theme;
const optionFor = theme => theme.id === 'custom' ? 'custom:' + theme.name : theme.id;

const THEME_PROPS = [
  'canvas', 'surface', 'accent', 'secondary', 'extra', 'rail',
  'canvas-ink', 'surface-ink', 'accent-ink', 'canvas-link', 'surface-link',
  'tint', 'bg', 'scheme',
];

function clearThemeProps(target) {
  for (const prop of THEME_PROPS) target.style.removeProperty('--theme-' + prop);
  if (target === html) {
    html.style.removeProperty('background-color');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', presets.original.canvas);
  }
}

function refresh() {
  const room = activeRoom();
  const theme = room?.follow && room.theme ? room.theme : personal;
  if (theme.id !== 'original') {
    html.dataset.siteTheme = theme.id;
    paintTheme(html, paletteFor(theme));
  } else {
    delete html.dataset.siteTheme;
    clearThemeProps(html);
  }
  find('follow-row').hidden = !room;
  followed.checked = room?.follow ?? true;
  roomApply.hidden = !room?.publish;
  roomClear.hidden = !room?.publish || !room.theme;
  roomApply.disabled = roomClear.disabled = applying;
}

export function updateRoomTheme(source, id, value, publish) {
  const previous = rooms.get(source);
  if (!id) rooms.delete(source);
  else rooms.set(source, {
    id, theme: validTheme(value), publish,
    follow: previous?.id === id ? previous.follow : true,
  });
  refresh();
}

function presetGroup(groupName) {
  const group = document.createElement('optgroup');
  group.label = t(groupName);
  for (const [id, value] of Object.entries(presets)) {
    if (value.group === groupName) group.append(new Option(t(value.label), id));
  }
  return group;
}

function options() {
  const savedGroup = document.createElement('optgroup');
  savedGroup.label = t('Your themes');
  savedGroup.append(...customs.map(palette => new Option(palette.name, optionFor(palette))),
    new Option(t('Design your theme'), 'design'));
  choice.replaceChildren(...PRESET_GROUPS.map(presetGroup), savedGroup);
}

function show(theme, option = optionFor(theme)) {
  choice.value = option;
  editing = theme.id === 'custom' || option === 'design';
  find('custom').hidden = !editing;
  find('delete').hidden = !customs.some(item => optionFor(item) === option);
  name.value = theme.id === 'custom' ? theme.name : '';
  keptColors = theme.id === 'custom'
    ? Object.fromEntries(optionalColors.filter(key => theme[key]).map(key => [key, theme[key]])) : {};
  for (const key of colors) colorFields[key].value = paletteFor(theme)[key];
  paintTheme(preview, paletteFor(theme));
}

function selection() {
  if (!editing) return validTheme({ id: choice.value });
  const palette = { id: 'custom', name: name.value.trim() || t('Custom theme'), ...selectedColors() };
  return validTheme(palette);
}

function selectedColors() {
  return { ...keptColors, ...Object.fromEntries(colors.map(key => [key, colorFields[key].value])) };
}

function report(message) { status.textContent = t(message); }

function openEditor(source, entry, newTheme) {
  editorVersion += 1;
  if (source && rooms.has(source)) preferredRoom = source;
  libraryId = entry?.id;
  draftId = null;
  find('choice-row').hidden = !!entry;
  dialog.querySelector('h2').textContent = t(entry ? 'Edit library theme' : 'Themes');
  find('library-save').textContent = t(entry ? 'Update library theme' : 'Save to library');
  refresh();
  options();
  const room = activeRoom();
  const current = room?.follow && room.theme ? room.theme : personal;
  const theme = entry?.theme || (newTheme ? { ...paletteFor(current), id: 'custom', name: '' } : current);
  const option = optionFor(theme);
  show(theme, [...choice.options].some(entry => entry.value === option) ? option : 'design');
  report('');
  dialog.showModal();
}
export function openThemes(source) { openEditor(source); }
export function editLibraryTheme(entry) { openEditor(null, entry, true); }
button.addEventListener('click', () => openThemes());

choice.addEventListener('change', () => {
  if (!find('choice-row').hidden) {
    editorVersion += 1;
    libraryId = draftId = null;
    find('library-save').textContent = t('Save to library');
  }
  const option = choice.value;
  const theme = customs.find(item => optionFor(item) === option) || validTheme({ id: option });
  show(theme || { id: 'custom', name: '', ...selectedColors() }, option);
  report('');
});
for (const field of Object.values(colorFields)) field.addEventListener('input', () => paintTheme(preview, selectedColors()));

find('save').addEventListener('click', () => {
  const theme = selection();
  if (!theme || theme.id !== 'custom') return;
  if (customs.length >= MAX_CUSTOM_THEMES && !customs.some(item => item.name === theme.name)) {
    report('You can save up to 12 custom themes. Delete one to make room.');
    return;
  }
  customs = [...customs.filter(item => item.name !== theme.name), theme];
  persist();
  options();
  show(theme);
  report('Custom theme saved.');
});

find('delete').addEventListener('click', () => {
  customs = customs.filter(item => optionFor(item) !== choice.value);
  persist();
  options();
  show({ id: 'custom', name: '', ...selectedColors() }, 'design');
  report('Saved theme deleted.');
});

export function applyPersonalTheme(value) {
  const theme = validTheme(value);
  if (!theme) return;
  personal = theme;
  const room = activeRoom();
  if (room) room.follow = false;
  persist();
  refresh();
  window.dispatchEvent(new CustomEvent('lcpc:theme-changed', { detail: { id: theme.id } }));
}

find('personal').addEventListener('click', () => {
  const theme = selection();
  if (!theme) return;
  applyPersonalTheme(theme);
  report('Personal theme applied.');
});

find('library-save').addEventListener('click', async () => {
  const theme = selection();
  if (savingLibrary || theme?.id !== 'custom') return;
  const create = !libraryId;
  const id = libraryId || (draftId ||= crypto.randomUUID());
  const version = editorVersion;
  savingLibrary = true;
  find('library-save').disabled = true;
  report('');
  try {
    await themeLibrarySession();
    const savedTheme = await request('/api/themes/save', { id, theme, create });
    if (version === editorVersion) {
      libraryId = savedTheme.id;
      find('library-save').textContent = t('Update library theme');
      report(savedTheme.pending ? 'Saved on this device. Changes sync when you reconnect.' :
        create ? 'Theme saved privately to your library.' : 'Library theme updated.');
    }
    document.dispatchEvent(new Event('lcpc:library-saved'));
  } catch (error) {
    if (version === editorVersion) report(error.message);
  } finally {
    savingLibrary = false;
    find('library-save').disabled = false;
  }
});

followed.addEventListener('change', () => {
  const room = activeRoom();
  if (!room) return;
  room.follow = followed.checked;
  refresh();
});

async function applyForRoom(theme, message) {
  const room = activeRoom();
  if (!room?.publish || applying) return;
  applying = true;
  refresh();
  try {
    await room.publish(theme);
    const current = activeRoom();
    if (current?.id !== room.id || current.publish !== room.publish) return;
    current.follow = true;
    refresh();
    report(message);
  } catch {
    report('Could not change the room theme. Try again.');
  } finally {
    applying = false;
    refresh();
  }
}

roomApply.addEventListener('click', () => {
  const theme = selection();
  if (theme) return applyForRoom(theme, 'Room theme applied.');
});
roomClear.addEventListener('click', () => applyForRoom(null, 'Everyone is back to their personal theme.'));

window.addEventListener('lcpc:select-theme-preset', event => {
  const id = event?.detail?.id;
  if (typeof id !== 'string' || !Object.hasOwn(presets, id)) return;
  applyPersonalTheme({ id });
});

window.addEventListener('lcpc:apply-custom-theme', event => {
  const detail = event?.detail;
  const candidate = validTheme({ id: 'custom', ...detail });
  if (!candidate) return;
  const others = customs.filter(item => item.name.toLowerCase() !== candidate.name.toLowerCase());
  // A full list keeps every saved theme. Cancelling the event tells custom-look.js that this one was not saved.
  if (others.length >= MAX_CUSTOM_THEMES) event.preventDefault();
  else customs = [candidate, ...others];
  applyPersonalTheme(candidate);
});

window.addEventListener('lcpc:open-theme-dialog', () => button.click());

// Another open page, or a thing next to this one, changed the colors.
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  loadPreferences();
  refresh();
});

refresh();
