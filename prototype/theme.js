import { localizeStatic, t } from './i18n.js';
import { request } from './api.js';
import { themeLibrarySession } from './theme-library-session.js';

const presets = {
  original: { label: 'Calm Studio (Default)', canvas: '#f5f2ec', surface: '#fcfbf8', accent: '#4a558c' },
  'deep-slate': { label: 'Deep Slate (Dark Calm)', canvas: '#141820', surface: '#1c222d', accent: '#8ca6db' },
  'forest-dusk': { label: 'Forest Dusk (Dark Sage)', canvas: '#131b19', surface: '#1b2623', accent: '#7ec4ad' },
  'warm-cocoa': { label: 'Warm Cocoa (Dark Cozy)', canvas: '#1a1614', surface: '#241f1c', accent: '#d9a77a' },
  'soft-dusk': { label: 'Soft Dusk (Dark Plum)', canvas: '#1f1a26', surface: '#2a2334', accent: '#c9a3d1' },
  midnight: { label: 'Soft Midnight (Dark)', canvas: '#141320', surface: '#1e1c2e', accent: '#a99ee6' },
  'warm-sand': { label: 'Warm Sand (Low-Glare Light)', canvas: '#ede7dc', surface: '#f7f3eb', accent: '#6d5847' },
  'misty-sage': { label: 'Misty Sage (Calm Light)', canvas: '#e8efe9', surface: '#f4f8f5', accent: '#366857' },
  ocean: { label: 'Calm Ocean', canvas: '#e6eff3', surface: '#f4f9fb', accent: '#286475' },
  orchard: { label: 'Orchard', canvas: '#edf3e8', surface: '#f8fbf5', accent: '#406332' },
  sunset: { label: 'Soft Sunset', canvas: '#f7eee8', surface: '#fcf8f4', accent: '#944c63' },
};
const original = { id: 'original' };
const storageKey = 'lcpc:themes';
const colors = ['canvas', 'surface', 'accent'];
const html = document.documentElement;
if (!document.querySelector('[data-accessibility="high-contrast"]')) {
  try { html.toggleAttribute('data-high-contrast', localStorage.getItem('one-step:accessibility:high-contrast') === 'on'); }
  catch { /* A blocked preference store starts with the default contrast. */ }
}

export function validTheme(value) {
  if (typeof value?.id === 'string' && Object.hasOwn(presets, value.id)) return { id: value.id };
  if (value?.id !== 'custom' || typeof value.name !== 'string' || !value.name.trim() ||
      [...value.name.trim()].length > 40 || !colors.every(key => typeof value[key] === 'string' && /^#[0-9a-f]{6}$/i.test(value[key]))) return null;
  return { id: 'custom', name: value.name.trim(), canvas: value.canvas, surface: value.surface, accent: value.accent };
}

function readPreferences() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || {}; }
  catch { return {}; }
}

const saved = readPreferences();
let personal = validTheme(saved.personal) || original;
let customs = (Array.isArray(saved.customs) ? saved.customs : []).slice(0, 12)
  .map(validTheme).filter(value => value?.id === 'custom');
const rooms = new Map();
let editing;
let applying = false;
let preferredRoom = 'activity';
let libraryId;
let draftId;
let savingLibrary = false;
let editorVersion = 0;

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
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const foreground = light => contrast(light, 0) >= contrast(light, 1) ? '#000000' : '#ffffff';

export function paintTheme(target, palette) {
  const canvasLight = luminance(palette.canvas);
  const surfaceLight = luminance(palette.surface);
  const accentLight = luminance(palette.accent);
  const surfaceInk = foreground(surfaceLight);
  const tint = '#' + palette.surface.slice(1).match(/../g).map((channel, index) => {
    const accent = Number.parseInt(palette.accent.slice(1 + 2 * index, 3 + 2 * index), 16);
    return Math.round(Number.parseInt(channel, 16) * 0.89 + accent * 0.11).toString(16).padStart(2, '0');
  }).join('');
  const values = {
    canvas: palette.canvas, surface: palette.surface, accent: palette.accent,
    'canvas-ink': foreground(canvasLight),
    'surface-ink': surfaceInk,
    'accent-ink': foreground(accentLight),
    'canvas-link': contrast(canvasLight, accentLight) >= 4.5 ? palette.accent : foreground(canvasLight),
    'surface-link': contrast(surfaceLight, accentLight) >= 4.5 ? palette.accent : foreground(surfaceLight),
    tint: contrast(luminance(tint), luminance(surfaceInk)) >= 4.5 ? tint : palette.surface,
    scheme: foreground(canvasLight) === '#ffffff' ? 'dark' : 'light',
  };
  for (const [property, value] of Object.entries(values)) target.style.setProperty('--theme-' + property, value);
}

const button = document.createElement('button');
button.type = 'button';
button.className = 'site-theme-button';
button.textContent = t('Themes');
button.setAttribute('aria-haspopup', 'dialog');
const headerTools = document.querySelector('[data-header-tools]') || document.querySelector('.site-header nav');
headerTools?.append(button);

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
    <form method="dialog"><button>Close</button></form>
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

function refresh() {
  const room = activeRoom();
  const theme = room?.follow && room.theme ? room.theme : personal;
  if (theme.id !== 'original') {
    html.dataset.siteTheme = theme.id;
    paintTheme(html, paletteFor(theme));
  } else {
    delete html.dataset.siteTheme;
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

function options() {
  choice.replaceChildren(...Object.entries(presets).map(([id, value]) => new Option(t(value.label), id)),
    ...customs.map(palette => new Option(palette.name, optionFor(palette))),
    new Option(t('Design your theme'), 'design'));
}

function show(theme, option = optionFor(theme)) {
  choice.value = option;
  editing = theme.id === 'custom' || option === 'design';
  find('custom').hidden = !editing;
  find('delete').hidden = !customs.some(item => optionFor(item) === option);
  name.value = theme.id === 'custom' ? theme.name : '';
  for (const key of colors) colorFields[key].value = paletteFor(theme)[key];
  paintTheme(preview, paletteFor(theme));
}

function selection() {
  if (!editing) return validTheme({ id: choice.value });
  const palette = { id: 'custom', name: name.value.trim() || t('Custom theme'), ...selectedColors() };
  return validTheme(palette);
}

function selectedColors() {
  return Object.fromEntries(colors.map(key => [key, colorFields[key].value]));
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
  if (customs.length >= 12 && !customs.some(item => item.name === theme.name)) {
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
  personal = { id };
  persist();
  refresh();
  window.dispatchEvent(new CustomEvent('lcpc:theme-changed', { detail: { id } }));
});

window.addEventListener('lcpc:open-theme-dialog', () => button.click());

refresh();
