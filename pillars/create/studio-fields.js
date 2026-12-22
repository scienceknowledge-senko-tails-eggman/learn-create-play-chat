/*
 * Create Pillar — Studio settings panel
 * What it does: Shows the right sliders, colours and choices for the selected layer or the whole project.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio.js, ./studio-project.js, ./studio-layers.js, ./studio-music.js
 */
import { ART_STYLES, PICTURE_SETTINGS } from './art-styles.js';
import { t } from './i18n.js';
import { makeElement } from './learn-stage.js';
import { FACES, FLAT_SHAPES, OBJECTS, PARTICLES } from './studio-layers.js';
import { BLENDS, isPlaced, isSound, LAYERS, MOVES, SHAPES, SOUND_EFFECTS } from './studio-project.js';
import { SKIES } from './world-kit.js';
import { SKY_NAMES } from './game-maker.js';
import { TOPIC_WORLDS } from './topic-worlds.js';

const range = (name, label, low, high, step = 0.01) => ({ kind: 'range', name, label, low, high, step });
const choose = (name, label, options) => ({ kind: 'choose', name, label, options });
const colour = (name, label) => ({ kind: 'colour', name, label });
const check = (name, label) => ({ kind: 'check', name, label });
const names = (list) => Object.fromEntries(Object.entries(list).map(([id, item]) => [id, item.name || item]));
const styleNames = Object.fromEntries(ART_STYLES.map((style) => [style.id, style.name]));
const settingNames = { brightness: 'Brightness', contrast: 'Contrast', saturation: 'Colour strength', warmth: 'Warmth', blur: 'Blur', vignette: 'Dark corners' };
const lookFields = Object.entries(PICTURE_SETTINGS).map(([name, [low, high]]) => range('settings.' + name, settingNames[name], low, high));
const greenScreen = [range('key.reach', 'Remove one colour (green screen)', 0, 1), colour('key.colour', 'Colour to remove')];

const OWN = {
  picture: greenScreen,
  video: [range('volume', 'Volume', 0, 1.5), choose('effect', 'Sound effect', SOUND_EFFECTS), range('from', 'Start inside the clip (seconds)', 0, 120, 0.1), ...greenScreen],
  drawing: [check('reveal', 'Show it being drawn')],
  text: [{ kind: 'words', name: 'text', label: 'Words' }, choose('face', 'Letters', names(FACES)), colour('colour', 'Colour'), { kind: 'back', name: 'back', label: 'Box behind the words' }],
  shape: [choose('shape', 'Shape', FLAT_SHAPES), colour('colour', 'Colour')],
  world: [choose('world', 'Place', names(TOPIC_WORLDS)), range('turning', 'Camera turning', -2, 2), range('zoom', 'Camera zoom', 0.6, 2)],
  object: [choose('object', 'Object', OBJECTS), colour('colour', 'Colour'), range('turning', 'Turning', -3, 3), choose('light', 'Light', Object.fromEntries(Object.keys(SKIES).map((id) => [id, SKY_NAMES[id]])))],
  particles: [choose('kind', 'Kind', PARTICLES), colour('colour', 'Colour'), range('amount', 'Amount', 0, 1)],
  sound: [range('volume', 'Volume', 0, 1.5), choose('effect', 'Sound effect', SOUND_EFFECTS), range('from', 'Start inside the sound (seconds)', 0, 300, 0.1)],
  music: [range('volume', 'Volume', 0, 1.5), choose('effect', 'Sound effect', SOUND_EFFECTS)],
};

function groupsFor(layer, project) {
  const timed = project.kind !== 'picture';
  if (!layer) {
    return [
      ['Whole project', [choose('shape', 'Picture shape', names(SHAPES)), ...(timed ? [range('seconds', 'Length (seconds)', 1, 120, 0.5)] : []), colour('back', 'Background colour'), choose('style', 'Art style for everything', styleNames), range('strength', 'Style strength', 0, 1)], true],
      ['Light and colour for everything', lookFields],
    ];
  }
  const groups = [[LAYERS[layer.type].name, OWN[layer.type], true]];
  if (isSound(layer)) return [...groups, ['Time', [range('start', 'Starts at (seconds)', 0, project.seconds, 0.1), range('length', 'Lasts (seconds)', 0.2, 120, 0.1), range('fade', 'Fade in and out', 0, 5, 0.1)]]];
  groups.push(['Art style and colour', [choose('style', 'Art style', { '': 'Same as project', ...styleNames }), range('strength', 'Style strength', 0, 1), ...lookFields]]);
  if (isPlaced(layer)) groups.push(['Place and size', [range('x', 'Left to right', 0, 1), range('y', 'Top to bottom', 0, 1), range('size', 'Size', 0.05, 4), range('turn', 'Turn', -180, 180, 1)]]);
  groups.push(['Mixing', [range('solid', 'How solid', 0, 1), choose('blend', 'Mix with layers below', BLENDS)]]);
  if (timed) groups.push(['Movement and time', [choose('move', 'Movement', MOVES), range('fade', 'Fade in and out', 0, 5, 0.1), range('start', 'Starts at (seconds)', 0, project.seconds, 0.1), range('length', 'Lasts (seconds)', 0.2, 120, 0.1)]]);
  else groups.push(['Movement', [choose('move', 'Movement', MOVES)]]);
  return groups;
}

// "settings.blur" means the blur value inside settings.
function readValue(source, name) {
  const [first, second] = name.split('.');
  if (!second) return source[first];
  return source[first]?.[second] ?? PICTURE_SETTINGS[second]?.[2] ?? 0;
}
function changeOf(source, name, value) {
  const [first, second] = name.split('.');
  return second ? { [first]: { ...source[first], [second]: value } } : { [first]: value };
}

/* `onChange(change, label)` gets only what changed. */
export function createFields(root, { onChange, onDone }) {
  let shownFor = '';
  let source;
  let inputs = [];

  function makeField(field) {
    const label = makeElement('label', undefined, 'studio-field is-' + field.kind);
    const name = makeElement('span', t(field.label));
    const send = (value) => onChange(changeOf(source, field.name, value), field.name);
    let input;
    let show;
    if (field.kind === 'range') {
      input = makeElement('input');
      Object.assign(input, { type: 'range', min: field.low, max: field.high, step: field.step });
      const amount = makeElement('output');
      show = (value) => { input.value = value; amount.textContent = Math.round(value * 100) / 100; };
      input.addEventListener('input', () => { amount.textContent = input.value; send(Number(input.value)); });
      label.append(name, amount, input);
    } else if (field.kind === 'choose') {
      input = makeElement('select');
      for (const [value, text] of Object.entries(field.options)) input.add(new Option(t(text), value));
      show = (value) => { input.value = value ?? ''; };
      input.addEventListener('change', () => send(input.value));
      label.append(name, input);
    } else if (field.kind === 'words') {
      input = makeElement('textarea');
      Object.assign(input, { rows: 2, maxLength: 400, dir: 'auto' });
      show = (value) => { input.value = value; };
      input.addEventListener('input', () => send(input.value));
      label.append(name, input);
    } else if (field.kind === 'check') {
      input = makeElement('input');
      input.type = 'checkbox';
      show = (value) => { input.checked = Boolean(value); };
      input.addEventListener('change', () => send(input.checked));
      label.append(input, name);
    } else if (field.kind === 'back') {
      input = makeElement('input');
      input.type = 'checkbox';
      const picker = makeElement('input');
      picker.type = 'color';
      picker.setAttribute('aria-label', t('Box colour'));
      show = (value) => { input.checked = Boolean(value); picker.value = value || '#1b1b2f'; picker.disabled = !value; };
      input.addEventListener('change', () => send(input.checked ? picker.value : ''));
      picker.addEventListener('input', () => send(picker.value));
      label.append(input, name, picker);
    } else {
      input = makeElement('input');
      input.type = 'color';
      show = (value) => { input.value = value || '#ffffff'; };
      input.addEventListener('input', () => send(input.value));
      label.append(name, input);
    }
    input.addEventListener('change', onDone);
    inputs.push({ field, input, show });
    return label;
  }

  return {
    show(layer, project) {
      source = layer || project;
      const key = layer ? layer.id : 'project:' + project.kind;
      if (key !== shownFor) {
        shownFor = key;
        inputs = [];
        root.replaceChildren(...groupsFor(layer, project).filter(([, fields]) => fields.length).map(([title, fields, open]) => {
          const box = makeElement('details', undefined, 'studio-group');
          box.open = Boolean(open);
          box.append(makeElement('summary', t(title)), ...fields.map(makeField));
          return box;
        }));
      }
      for (const { field, input, show } of inputs) if (document.activeElement !== input || input.type !== 'textarea') show(readValue(source, field.name));
    },
    focusFirst() { root.querySelector('textarea, input, select')?.focus(); },
  };
}
