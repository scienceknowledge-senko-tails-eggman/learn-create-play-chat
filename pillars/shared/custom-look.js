/*
 * Shared Core — Wallpapers, Skins & Motion Styles
 * What it does: Saves and applies custom wallpapers, surface skins, card
 * animations, and the 3/4/5-color custom theme builder.
 * Branch: main (Shared core used by all 5 pillars)
 * Connects to: ./workspace.js, ./theme.js, ./i18n.js
 */
import { t } from './i18n.js';

export const LOOK_KEY = 'lcpc:custom-look';
export const WALLPAPER_IMAGE_KEY = 'lcpc:custom-wallpaper-img';
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const WALLPAPERS = [
  { id: 'living', name: 'Living World', desc: 'A moving 3D world in every area' },
  { id: 'none', name: 'None', desc: 'Default style backdrop' },
  { id: 'arcade-grid', name: 'Arcade Grid', desc: 'Retro game grid' },
  { id: 'scanlines', name: 'CRT Lines', desc: 'Soft arcade monitor lines' },
  { id: 'dots', name: 'Soft Dots', desc: 'Light dot pattern' },
  { id: 'grid', name: 'Grid', desc: 'Clean lines' },
  { id: 'waves', name: 'Waves', desc: 'Slow soft waves' },
  { id: 'stars', name: 'Stars', desc: 'Gentle starry sky' },
  { id: 'aurora', name: 'Glow Sky', desc: 'Soft moving glow' },
  { id: 'stripes', name: 'Stripes', desc: 'Soft slanted lines' },
];

export const SKINS = [
  { id: 'world', name: 'Game World', desc: 'Big colourful game buttons' },
  { id: 'arcade', name: 'Retro Arcade', desc: 'Classic game buttons & frames' },
  { id: 'retro', name: '8-Bit Pixel', desc: 'Sharp 0px pixel corners' },
  { id: 'default', name: 'Clean Modern', desc: 'Smooth rounded cards' },
  { id: 'glass', name: 'Glass', desc: 'See-through frosted blur' },
  { id: 'paper', name: 'Paper', desc: 'Flat book style' },
  { id: 'neon', name: 'Neon Glow', desc: 'Glowing color edges' },
  { id: 'soft', name: 'Soft Pill', desc: 'Extra round clouds' },
  { id: 'comic', name: 'Bold Comic', desc: 'Thick outline & shadow' },
];

const MOTIONS = [
  { id: 'calm', name: 'Calm', desc: 'Gentle smooth motion' },
  { id: 'bouncy', name: 'Bouncy', desc: 'Playful spring bounce' },
  { id: 'floating', name: 'Floating', desc: 'Slow soft floating' },
  { id: 'glow', name: 'Pulse Glow', desc: 'Soft breathing glow' },
  { id: 'off', name: 'Off', desc: 'No animations' },
];

const RADII = [
  { id: 'sharp', name: 'Sharp' },
  { id: 'normal', name: 'Normal' },
  { id: 'round', name: 'Very Round' },
];

const DEFAULT_LOOK = {
  wallpaper: 'living',
  skin: 'world',
  motion: 'calm',
  radius: 'normal',
  blur: 4,
  dim: 50,
};

// Looks saved before the game worlds existed have no version. Their old starting look moves to the new one.
export const LOOK_VERSION = 2;
const OLD_START = { wallpaper: 'none', skin: 'arcade' };

const VALID_WALLPAPERS = new Set([...WALLPAPERS.map(wallpaper => wallpaper.id), 'photo']);
const VALID_SKINS = new Set(SKINS.map(skin => skin.id));
const VALID_MOTIONS = new Set(MOTIONS.map(motion => motion.id));
const VALID_RADII = new Set(RADII.map(radius => radius.id));

function safeRead(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function safeWrite(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadCustomLook() {
  let raw = {};
  try { raw = JSON.parse(safeRead(LOOK_KEY) || '{}') || {}; } catch { raw = {}; }
  if (raw.version !== LOOK_VERSION) {
    for (const [part, oldChoice] of Object.entries(OLD_START)) if (raw[part] === oldChoice) delete raw[part];
  }
  const blur = Number.isFinite(Number(raw.blur)) ? Math.min(16, Math.max(0, Number(raw.blur))) : DEFAULT_LOOK.blur;
  const dim = Number.isFinite(Number(raw.dim)) ? Math.min(85, Math.max(10, Number(raw.dim))) : DEFAULT_LOOK.dim;
  return {
    wallpaper: VALID_WALLPAPERS.has(raw.wallpaper) ? raw.wallpaper : DEFAULT_LOOK.wallpaper,
    skin: VALID_SKINS.has(raw.skin) ? raw.skin : DEFAULT_LOOK.skin,
    motion: VALID_MOTIONS.has(raw.motion) ? raw.motion : DEFAULT_LOOK.motion,
    radius: VALID_RADII.has(raw.radius) ? raw.radius : DEFAULT_LOOK.radius,
    blur,
    dim,
  };
}

function loadSavedPhotoUrl() {
  const saved = safeRead(WALLPAPER_IMAGE_KEY);
  return saved && SAFE_DATA_IMAGE_RE.test(saved) ? saved : '';
}

export function applyCustomLook(look, persist = false) {
  const html = document.documentElement;
  const photo = loadSavedPhotoUrl();
  const wallpaper = look.wallpaper === 'photo' && !photo ? 'none' : look.wallpaper;

  if (wallpaper === 'none') delete html.dataset.siteWallpaper;
  else html.dataset.siteWallpaper = wallpaper;

  if (look.skin === 'default') delete html.dataset.siteSkin;
  else html.dataset.siteSkin = look.skin;

  if (look.motion === 'calm') delete html.dataset.siteMotion;
  else html.dataset.siteMotion = look.motion;

  if (look.radius === 'normal') delete html.dataset.siteRadius;
  else html.dataset.siteRadius = look.radius;

  html.style.setProperty('--wallpaper-blur', `${look.blur}px`);
  html.style.setProperty('--wallpaper-dim', String((look.dim / 100).toFixed(2)));
  if (wallpaper === 'photo' && photo) {
    html.style.setProperty('--wallpaper-image', `url("${photo}")`);
  } else {
    html.style.removeProperty('--wallpaper-image');
  }

  if (persist) {
    safeWrite(LOOK_KEY, JSON.stringify({ ...look, wallpaper, version: LOOK_VERSION }));
  }
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please pick an image file (JPG, PNG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Could not open that image.'));
      image.onload = () => {
        const maxSide = 1440;
        const scale = Math.min(1, maxSide / Math.max(image.width || 1, image.height || 1));
        const width = Math.max(1, Math.round(image.width * scale));
        const height = Math.max(1, Math.round(image.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Browser could not resize this image.'));
          return;
        }
        context.drawImage(image, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (!SAFE_DATA_IMAGE_RE.test(dataUrl)) {
          reject(new Error('Image format not supported.'));
          return;
        }
        resolve(dataUrl);
      };
      image.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function makeChoiceCard(item, hasPreview, onPick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'look-choice-card';
  button.dataset.choiceId = item.id;

  if (hasPreview) {
    const preview = document.createElement('span');
    preview.className = 'wallpaper-preview-box';
    preview.dataset.wp = item.id;
    preview.setAttribute('aria-hidden', 'true');
    button.append(preview);
  }
  const label = document.createElement('span');
  label.textContent = item.name;
  button.append(label);

  if (item.desc) {
    const small = document.createElement('small');
    small.textContent = item.desc;
    button.append(small);
  }
  button.addEventListener('click', () => onPick(item.id));
  return button;
}

export function buildWallpaperPanel(lookState, onChange) {
  const panel = document.createElement('div');
  panel.className = 'look-panel';

  const heading = document.createElement('h3');
  heading.className = 'layout-section-title';
  heading.textContent = 'Pick a wallpaper';

  const grid = document.createElement('div');
  grid.className = 'look-choice-grid';
  const cards = [];
  for (const wallpaper of WALLPAPERS) {
    const card = makeChoiceCard(wallpaper, true, id => {
      lookState.wallpaper = id;
      onChange();
    });
    cards.push(card);
    grid.append(card);
  }

  /* Custom photo wallpaper uploader */
  const uploadBox = document.createElement('div');
  uploadBox.className = 'look-upload-box';

  const uploadHeading = document.createElement('h3');
  uploadHeading.className = 'layout-section-title';
  uploadHeading.textContent = 'Use your own photo as wallpaper';

  const row = document.createElement('div');
  row.className = 'look-upload-row';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/jpeg,image/png,image/webp';
  fileInput.hidden = true;

  const uploadButton = document.createElement('button');
  uploadButton.type = 'button';
  uploadButton.className = 'primary';
  uploadButton.textContent = 'Choose photo';
  uploadButton.addEventListener('click', () => fileInput.click());

  const usePhotoButton = document.createElement('button');
  usePhotoButton.type = 'button';
  usePhotoButton.className = 'tool-button';
  usePhotoButton.textContent = 'Use saved photo';
  usePhotoButton.addEventListener('click', () => {
    if (loadSavedPhotoUrl()) {
      lookState.wallpaper = 'photo';
      onChange();
    }
  });

  const removePhotoButton = document.createElement('button');
  removePhotoButton.type = 'button';
  removePhotoButton.className = 'tool-button';
  removePhotoButton.textContent = 'Remove photo';
  removePhotoButton.addEventListener('click', () => {
    safeWrite(WALLPAPER_IMAGE_KEY, null);
    if (lookState.wallpaper === 'photo') lookState.wallpaper = 'none';
    status.textContent = t('Photo removed.');
    onChange();
  });

  const status = document.createElement('p');
  status.className = 'look-status';
  status.setAttribute('role', 'status');

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    status.textContent = t('Saving photo…');
    try {
      const dataUrl = await compressImageFile(file);
      if (!safeWrite(WALLPAPER_IMAGE_KEY, dataUrl)) {
        status.textContent = t('Photo is too big for browser storage. Try a smaller picture.');
        return;
      }
      lookState.wallpaper = 'photo';
      status.textContent = t('Photo wallpaper applied! Saved on this device.');
      onChange();
    } catch (error) {
      status.textContent = t(error?.message || 'Could not use that photo.');
    }
  });

  row.append(fileInput, uploadButton, usePhotoButton, removePhotoButton);

  /* Blur & Fade sliders so text stays easy to read */
  const sliders = document.createElement('div');
  sliders.className = 'look-sliders';

  const blurLabel = document.createElement('label');
  blurLabel.className = 'look-slider-label';
  const blurText = document.createElement('span');
  const blurRange = document.createElement('input');
  blurRange.type = 'range';
  blurRange.min = '0';
  blurRange.max = '16';
  blurRange.step = '1';
  blurRange.addEventListener('input', () => {
    lookState.blur = Number(blurRange.value);
    onChange();
  });
  blurLabel.append(blurText, blurRange);

  const dimLabel = document.createElement('label');
  dimLabel.className = 'look-slider-label';
  const dimText = document.createElement('span');
  const dimRange = document.createElement('input');
  dimRange.type = 'range';
  dimRange.min = '10';
  dimRange.max = '85';
  dimRange.step = '5';
  dimRange.addEventListener('input', () => {
    lookState.dim = Number(dimRange.value);
    onChange();
  });
  dimLabel.append(dimText, dimRange);

  sliders.append(blurLabel, dimLabel);
  uploadBox.append(uploadHeading, row, sliders, status);
  panel.append(heading, grid, uploadBox);

  const sync = () => {
    const hasPhoto = Boolean(loadSavedPhotoUrl());
    for (const card of cards) {
      card.setAttribute('aria-pressed', String(card.dataset.choiceId === lookState.wallpaper));
    }
    usePhotoButton.hidden = !hasPhoto;
    usePhotoButton.setAttribute('aria-pressed', String(lookState.wallpaper === 'photo'));
    removePhotoButton.hidden = !hasPhoto;
    blurRange.value = String(lookState.blur);
    dimRange.value = String(lookState.dim);
    blurText.textContent = t('Photo blur: {amount}px', { amount: lookState.blur });
    dimText.textContent = t('Photo fade (helps reading): {amount}%', { amount: lookState.dim });
  };

  return { panel, sync };
}

export function buildSkinMotionPanel(lookState, onChange, onResetAll) {
  const panel = document.createElement('div');
  panel.className = 'look-panel';

  /* 1. Custom Skins */
  const skinSection = document.createElement('section');
  const skinHead = document.createElement('h3');
  skinHead.className = 'layout-section-title';
  skinHead.textContent = 'Pick a skin (card & button style)';
  const skinGrid = document.createElement('div');
  skinGrid.className = 'look-choice-grid';
  const skinCards = [];
  for (const skin of SKINS) {
    const card = makeChoiceCard(skin, false, id => {
      lookState.skin = id;
      onChange();
    });
    skinCards.push(card);
    skinGrid.append(card);
  }
  skinSection.append(skinHead, skinGrid);

  /* 2. Custom Animations */
  const motionSection = document.createElement('section');
  const motionHead = document.createElement('h3');
  motionHead.className = 'layout-section-title';
  motionHead.textContent = 'Pick animation style';
  const motionGrid = document.createElement('div');
  motionGrid.className = 'look-choice-grid';
  const motionCards = [];
  for (const motion of MOTIONS) {
    const card = makeChoiceCard(motion, false, id => {
      lookState.motion = id;
      onChange();
    });
    motionCards.push(card);
    motionGrid.append(card);
  }
  motionSection.append(motionHead, motionGrid);

  /* 3. Card Corners & Reset */
  const cornerSection = document.createElement('section');
  const cornerHead = document.createElement('h3');
  cornerHead.className = 'layout-section-title';
  cornerHead.textContent = 'Card corners & reset';
  const row = document.createElement('div');
  row.className = 'sensory-quick-row';
  const radiusButtons = [];
  for (const radius of RADII) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sensory-quick-btn';
    button.dataset.radiusId = radius.id;
    button.textContent = radius.name;
    button.addEventListener('click', () => {
      lookState.radius = radius.id;
      onChange();
    });
    radiusButtons.push(button);
    row.append(button);
  }

  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.className = 'tool-button';
  resetButton.textContent = 'Reset all to default';
  resetButton.addEventListener('click', () => {
    Object.assign(lookState, DEFAULT_LOOK);
    safeWrite(WALLPAPER_IMAGE_KEY, null);
    onResetAll();
  });
  row.append(resetButton);
  cornerSection.append(cornerHead, row);

  panel.append(skinSection, motionSection, cornerSection);

  const sync = () => {
    for (const card of skinCards) card.setAttribute('aria-pressed', String(card.dataset.choiceId === lookState.skin));
    for (const card of motionCards) card.setAttribute('aria-pressed', String(card.dataset.choiceId === lookState.motion));
    for (const button of radiusButtons) button.setAttribute('aria-pressed', String(button.dataset.radiusId === lookState.radius));
  };

  return { panel, sync };
}

export function buildCustomColorBuilder() {
  const box = document.createElement('section');
  box.className = 'custom-color-builder';

  const heading = document.createElement('h3');
  heading.className = 'layout-section-title';
  heading.textContent = 'Make your own custom theme (3, 4, or 5 colors)';

  const countRow = document.createElement('div');
  countRow.className = 'sensory-quick-row';
  let colorCount = 3;
  const countButtons = [];

  const pickers = document.createElement('div');
  pickers.className = 'custom-color-pickers';

  const makePicker = (labelText, defaultHex) => {
    const label = document.createElement('label');
    label.textContent = labelText;
    const input = document.createElement('input');
    input.type = 'color';
    input.value = defaultHex;
    label.append(input);
    pickers.append(label);
    return { label, input };
  };

  const canvasP = makePicker('1. Background', '#141824');
  const surfaceP = makePicker('2. Cards', '#1f2638');
  const accentP = makePicker('3. Main color', '#5ba2f7');
  const secondaryP = makePicker('4. Second color', '#f0c24b');
  const extraP = makePicker('5. Extra color', '#48c78e');

  const syncCount = () => {
    secondaryP.label.hidden = colorCount < 4;
    extraP.label.hidden = colorCount < 5;
    for (const button of countButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.count) === colorCount));
  };

  for (const count of [3, 4, 5]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sensory-quick-btn';
    button.dataset.count = String(count);
    button.textContent = `${count} colors`;
    button.addEventListener('click', () => {
      colorCount = count;
      syncCount();
    });
    countButtons.push(button);
    countRow.append(button);
  }
  syncCount();

  const actions = document.createElement('div');
  actions.className = 'look-upload-row';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.maxLength = 30;
  nameInput.placeholder = 'Theme name (optional)';
  nameInput.setAttribute('aria-label', 'Theme name');

  const applyButton = document.createElement('button');
  applyButton.type = 'button';
  applyButton.className = 'primary';
  applyButton.textContent = 'Apply my colors';
  applyButton.addEventListener('click', () => {
    const detail = {
      name: nameInput.value.trim() || t('My Theme'),
      canvas: canvasP.input.value,
      surface: surfaceP.input.value,
      accent: accentP.input.value,
    };
    if (colorCount >= 4) detail.secondary = secondaryP.input.value;
    if (colorCount >= 5) detail.extra = extraP.input.value;
    // theme.js cancels this event when the list of saved themes is full.
    const wasSaved = window.dispatchEvent(new CustomEvent('lcpc:apply-custom-theme', { detail, cancelable: true }));
    status.textContent = t('Your custom colors are now active!')
      + (wasSaved ? '' : ' ' + t('You can save up to 12 custom themes. Delete one to make room.'));
  });

  const moreButton = document.createElement('button');
  moreButton.type = 'button';
  moreButton.className = 'tool-button';
  moreButton.textContent = 'Theme Library…';
  moreButton.addEventListener('click', () => {
    window.dispatchEvent(new Event('lcpc:open-theme-dialog'));
  });

  const status = document.createElement('p');
  status.className = 'look-status';
  status.setAttribute('role', 'status');

  actions.append(nameInput, applyButton, moreButton);
  box.append(heading, countRow, pickers, actions, status);
  return box;
}
