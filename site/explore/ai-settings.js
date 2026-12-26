/*
 * Explore — AI Guide, tab 3: settings
 * What it does: Explains each AI setting with a kitchen example, and three buttons that show what the setting changes.
 * Branch: main
 * Connects to: ./ai-guide.js, ./ai-lessons.json
 */
import { t } from './i18n.js';
import { choiceRow, makeElement, makePicture } from './page-parts.js';

const WHO_NEEDS_IT = {
  everyone: 'For everyone',
  sometimes: 'Useful sometimes',
  experts: 'You can skip this',
  home: 'Only for AI on your own computer',
};

function settingBox(setting) {
  const box = makeElement('details', undefined, 'ai-setting');
  box.setAttribute('name', 'ai-setting');
  const title = makeElement('summary');
  const words = makeElement('span', undefined, 'ai-layer-words');
  words.append(makeElement('strong', t(setting.name)), makeElement('small', t(setting.term)));
  const need = makeElement('span', t(WHO_NEEDS_IT[setting.need]), 'ai-need');
  need.dataset.need = setting.need;
  title.append(makePicture(setting.picture), words, need);

  const example = makeElement('p', undefined, 'ai-example');
  example.setAttribute('role', 'status');
  const levels = choiceRow(t(setting.name), setting.levels.map((level, position) => ({ id: String(position), label: t(level.name) })), choose);
  function choose(position) {
    levels.show(position);
    example.textContent = t(setting.levels[position].example);
  }
  choose('0');

  const kitchen = makeElement('p', undefined, 'ai-kitchen');
  kitchen.append(makePicture('🍳'), t(setting.kitchen));
  const tip = makeElement('p', undefined, 'ai-tip');
  tip.append(makePicture('💡'), t(setting.tip));
  const body = makeElement('div', undefined, 'ai-layer-body');
  body.append(kitchen, makeElement('p', t(setting.what)), makeElement('h3', t('Try it: press a button')), levels.row, example, tip);
  box.append(title, body);
  return box;
}

export function showSettings(panel, { lessons }) {
  const boxes = makeElement('div', undefined, 'ai-layers');
  boxes.append(...lessons.settings.map(settingBox));
  boxes.firstElementChild.open = true;
  panel.replaceChildren(
    makeElement('h2', t('Settings are the knobs on the stove')),
    makeElement('p', t('You can use AI well without touching any of them. The most useful one comes first. The examples are made up.')),
    boxes,
  );
}
