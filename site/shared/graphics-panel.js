/*
 * Shared Core — Graphics panel
 * What it does: The "Graphics & sound" tab in Look Studio: picture quality, art style and sound volume.
 * Branch: main
 * Connects to: ./graphics-settings.js, ./workspace.js, ./art-styles.js
 */
import { ART_STYLES } from './art-styles.js';
import { changeGraphics, currentQuality, graphicsSettings, GRAPHICS_CHANGED, QUALITY_LEVELS } from './graphics-settings.js';
import { playSound } from './game-sounds.js';
import { t } from './i18n.js';

function choiceGrid(title, items, onPick) {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  heading.className = 'layout-section-title';
  heading.textContent = t(title);
  const grid = document.createElement('div');
  grid.className = 'look-choice-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', t(title));
  const cards = items.map(({ id, name, note }) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'look-choice-card';
    card.dataset.choiceId = id;
    const label = document.createElement('span');
    label.textContent = t(name);
    const small = document.createElement('small');
    small.textContent = t(note);
    card.append(label, small);
    card.addEventListener('click', () => onPick(id));
    grid.append(card);
    return card;
  });
  section.append(heading, grid);
  return { section, show: (chosen) => { for (const card of cards) card.setAttribute('aria-pressed', String(card.dataset.choiceId === chosen)); } };
}

export function buildGraphicsPanel() {
  const panel = document.createElement('div');
  panel.className = 'look-panel';
  const quality = choiceGrid('Picture quality', [{ id: 'auto', name: 'Automatic', note: 'Picks the best level for this device' }, ...QUALITY_LEVELS], (id) => changeGraphics({ quality: id }));
  const now = document.createElement('p');
  now.className = 'look-status';
  now.setAttribute('role', 'status');
  quality.section.append(now);
  const style = choiceGrid('Art style', ART_STYLES, (id) => changeGraphics({ style: id }));

  const soundSection = document.createElement('section');
  const label = document.createElement('label');
  label.className = 'look-slider-label';
  const words = document.createElement('span');
  const slider = document.createElement('input');
  Object.assign(slider, { type: 'range', min: '0', max: '100', step: '5' });
  slider.addEventListener('input', () => changeGraphics({ volume: Number(slider.value) }));
  slider.addEventListener('change', () => playSound('star'));
  label.append(words, slider);
  soundSection.append(label);
  panel.append(quality.section, style.section, soundSection);

  function sync() {
    const chosen = graphicsSettings();
    quality.show(chosen.quality);
    style.show(chosen.style);
    now.textContent = t('Now using: {level}', { level: t(currentQuality().name) });
    slider.value = String(chosen.volume);
    words.textContent = t('Sound effects: {volume}%', { volume: chosen.volume });
  }
  window.addEventListener(GRAPHICS_CHANGED, sync);
  return { panel, sync };
}
