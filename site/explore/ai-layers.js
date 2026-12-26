/*
 * Explore — AI Guide, tab 1: the 5 layers
 * What it does: Shows AI as five boxes on top of each other, and opens one box at a time.
 * Branch: main
 * Connects to: ./ai-guide.js, ./ai-lessons.json, ./ai-tools.json
 */
import { t } from './i18n.js';
import { makeButton, makeElement, makePicture } from './page-parts.js';
import { factList } from './ai-parts.js';

function layerBox(layer, number, openCompare) {
  const box = makeElement('details', undefined, 'ai-layer');
  box.dataset.layer = layer.id;
  // Boxes with the same name close each other, so only one is open.
  box.setAttribute('name', 'ai-layer');
  const title = makeElement('summary');
  const words = makeElement('span', undefined, 'ai-layer-words');
  words.append(makeElement('strong', `${number}. ${t(layer.name)}`), makeElement('small', t(layer.kitchen)));
  title.append(makePicture(layer.picture), words);

  const body = makeElement('div', undefined, 'ai-layer-body');
  body.append(makeElement('p', t(layer.what)), factList([
    [t('Good to know'), t(layer.good)],
    [t('Examples'), layer.examples],
    [t('How to recognise it'), t(layer.question)],
    [t('Technical word'), t(layer.term)],
  ]));
  const compareView = layer.id === 'brain' ? { view: 'brains' } : { view: 'tools', layer: layer.id };
  body.append(makeButton(t('Show all of them with prices'), () => openCompare(compareView), 'tool-button'));
  box.append(title, body);
  return box;
}

/** The same company often uses nearly the same name for three different things. */
function familyTable(families) {
  const table = makeElement('table', undefined, 'ai-table');
  const headings = makeElement('tr');
  for (const words of ['Company', '2. The brain', '3. The app', '5. The helper']) {
    const heading = makeElement('th', t(words));
    heading.scope = 'col';
    headings.append(heading);
  }
  const head = makeElement('thead');
  head.append(headings);
  const body = makeElement('tbody');
  for (const family of families) {
    const row = makeElement('tr');
    const maker = makeElement('th', family.maker);
    maker.scope = 'row';
    row.append(maker, ...[family.brain, family.app, family.helper].map((name) => makeElement('td', name)));
    body.append(row);
  }
  table.append(head, body);
  const frame = makeElement('div', undefined, 'ai-table-frame');
  frame.tabIndex = 0;
  frame.setAttribute('role', 'region');
  frame.setAttribute('aria-label', t('Same company, different things'));
  frame.append(table);
  return frame;
}

export function showLayers(panel, { lessons, facts, openCompare, openTab }) {
  const boxes = makeElement('div', undefined, 'ai-layers');
  boxes.append(...lessons.layers.map((layer, position) => layerBox(layer, position + 1, openCompare)));
  boxes.firstElementChild.open = true;
  panel.replaceChildren(
    makeElement('h2', t('AI has 5 layers')),
    makeElement('p', t('Every AI name you hear belongs to one of these boxes. Think of a kitchen. Open one box at a time.')),
    boxes,
    makeElement('h2', t('Same company, different things')),
    makeElement('p', t('These names sound alike, but they are not the same thing.')),
    familyTable(facts.families),
    makeButton(t('Next: start with my first chat'), () => openTab('steps'), 'primary'),
  );
}
