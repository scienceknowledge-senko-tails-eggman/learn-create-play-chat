/*
 * Create Pillar — Music grid
 * What it does: A tap grid for drums and notes. Every note fits together, so nothing sounds wrong.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio.js, ./studio-sound.js, ./studio-project.js
 */
import { t } from './i18n.js';
import { makeButton, makeElement } from './learn-stage.js';
import { DRUM_ROWS, INSTRUMENTS, NOTE_ROWS, STEPS } from './studio-project.js';
import { MOODS, previewStep } from './studio-sound.js';

const ROW_NAMES = [...Array.from({ length: NOTE_ROWS }, (_, row) => ['notes', row]), ...DRUM_ROWS.map((_, row) => ['drums', row])];

export function createMusicGrid(root, { getLayer, onChange, getContext }) {
  const box = makeElement('section', undefined, 'music-maker');
  box.setAttribute('aria-label', t('Music maker'));
  const top = makeElement('div', undefined, 'music-top');
  const makeChoice = (name, label, options) => {
    const field = makeElement('label', t(label));
    const input = makeElement('select');
    for (const [value, text] of Object.entries(options)) input.add(new Option(t(text), value));
    input.addEventListener('change', () => onChange({ [name]: input.value }));
    field.append(input);
    top.append(field);
    return input;
  };
  const instrument = makeChoice('instrument', 'Instrument', INSTRUMENTS);
  const mood = makeChoice('mood', 'Mood', MOODS);
  const tempoLabel = makeElement('label', t('Speed'));
  const tempo = makeElement('input');
  Object.assign(tempo, { type: 'range', min: 50, max: 180, step: 1 });
  tempo.addEventListener('input', () => onChange({ tempo: Number(tempo.value) }, 'tempo'));
  tempoLabel.append(tempo);
  const mix = makeButton('🎲 ' + t('Mix it up'), () => {
    const layer = getLayer();
    const notes = Array(NOTE_ROWS * STEPS).fill(0);
    let row = 3;
    for (let step = 0; step < STEPS; step++) {
      row = Math.min(NOTE_ROWS - 1, Math.max(0, row + Math.round((Math.random() - 0.5) * 4)));
      if (step % 4 === 0 || Math.random() < 0.45) notes[row * STEPS + step] = 1;
    }
    const drums = layer.drums.map((_, i) => {
      const step = i % STEPS;
      const drum = Math.floor(i / STEPS);
      return Number([step % 8 === 0 || Math.random() < 0.08, step % 8 === 4, step % 2 === 0 || Math.random() < 0.15, Math.random() < 0.06][drum]);
    });
    onChange({ notes, drums });
  });
  const clear = makeButton(t('Clear'), () => onChange({ notes: Array(NOTE_ROWS * STEPS).fill(0), drums: Array(DRUM_ROWS.length * STEPS).fill(0) }));
  top.append(tempoLabel, mix, clear);

  const grid = makeElement('div', undefined, 'music-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', t('Music squares. Arrow keys move, space turns a square on or off.'));
  const squares = ROW_NAMES.map(([kind, row], line) => {
    const name = kind === 'drums' ? t(DRUM_ROWS[row]) : t('Note {number}', { number: NOTE_ROWS - row });
    grid.append(makeElement('span', kind === 'drums' ? name : String(NOTE_ROWS - row), 'music-name'));
    return Array.from({ length: STEPS }, (_, step) => {
      const square = makeButton('', () => {
        const layer = getLayer();
        const next = [...layer[kind]];
        next[row * STEPS + step] = Number(!next[row * STEPS + step]);
        if (next[row * STEPS + step]) previewStep(getContext(), layer, kind, row);
        onChange({ [kind]: next });
      }, 'music-square is-' + kind);
      square.setAttribute('aria-label', t('{name}, step {step}', { name, step: step + 1 }));
      // Only one square is a Tab stop. Arrow keys reach the rest.
      square.tabIndex = line || step ? -1 : 0;
      square.dataset.beat = Math.floor(step / 4) % 2;
      grid.append(square);
      return square;
    });
  });
  grid.addEventListener('keydown', (event) => {
    const line = squares.findIndex((row) => row.includes(event.target));
    if (line < 0) return;
    const step = squares[line].indexOf(event.target);
    const goal = { ArrowLeft: [line, step - 1], ArrowRight: [line, step + 1], ArrowUp: [line - 1, step], ArrowDown: [line + 1, step] }[event.key];
    const next = goal && squares[goal[0]]?.[goal[1]];
    if (!goal) return;
    event.preventDefault();
    if (!next) return;
    event.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });
  box.append(top, grid);
  root.append(box);
  return {
    box,
    show(layer) {
      instrument.value = layer.instrument;
      mood.value = layer.mood;
      tempo.value = layer.tempo;
      ROW_NAMES.forEach(([kind, row], line) => squares[line].forEach((square, step) => square.setAttribute('aria-pressed', String(Boolean(layer[kind][row * STEPS + step])))));
    },
    /* Lights up the column that is playing. */
    mark(layer, time) {
      const step = time === null ? -1 : Math.floor((time - layer.start) / (15 / layer.tempo)) % STEPS;
      squares.forEach((row) => row.forEach((square, i) => square.classList.toggle('is-now', i === step)));
    },
  };
}
