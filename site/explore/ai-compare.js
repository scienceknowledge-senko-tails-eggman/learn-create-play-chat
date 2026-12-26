/*
 * Explore — AI Guide, tab 2: compare
 * What it does: Filters the apps by job, layer and price, puts up to 3 side by side, and shows strong, medium and small brains.
 * Branch: main
 * Connects to: ./ai-guide.js, ./ai-facts.js, ./ai-tools.json
 */
import { t } from './i18n.js';
import { choiceRow, makeButton, makeElement, moveFocusTo } from './page-parts.js';
import { cheapestPaid, filterTools, hasFreePlan, writingPrice } from './ai-facts.js';
import { difficulty, factList, layerLabel, money, outsideLink } from './ai-parts.js';

const MOST_SIDE_BY_SIDE = 3;
const PAGES = 100;
// A short list is easier to choose from. A button shows the rest.
const CARDS_AT_FIRST = 6;
const FIRST_JOB = 'answers';
const SIZES = [
  { id: 'strong', name: 'Strong', about: 'For hard questions, long documents and code. Slower and more expensive.' },
  { id: 'medium', name: 'Medium', about: 'For most work. A good balance between quality and price.' },
  { id: 'small', name: 'Small', about: 'For quick and easy tasks. Fast and very cheap. Small is not bad.' },
];

function priceWords(tool) {
  const paid = cheapestPaid(tool);
  const from = paid ? t('from {price} a month', { price: money(paid) }) : '';
  return [hasFreePlan(tool) ? t('Free plan') : '', from].filter(Boolean).join(' · ');
}

function planList(tool) {
  const list = makeElement('ul', undefined, 'ai-plans');
  for (const plan of tool.plans) {
    const item = makeElement('li');
    item.append(makeElement('span', t(plan.name)), makeElement('strong', plan.price ? money(plan.price) : t('Free')));
    list.append(item);
  }
  return list;
}

const priceLink = (tool) => outsideLink(tool.link, t('Check the price today'));

function selectField(label, choices, chosen, onChange) {
  const field = makeElement('label', undefined, 'ai-field');
  const select = makeElement('select');
  for (const [id, words] of choices) select.add(new Option(words, id, false, id === chosen));
  select.addEventListener('change', () => onChange(select.value));
  field.append(makeElement('span', label), select);
  return field;
}

export function makeCompare(panel, { lessons, facts }) {
  const chosen = { view: 'tools', job: FIRST_JOB, layer: '', price: '' };
  let showsAll = false;
  const beside = new Set();
  const { layers } = lessons;
  const results = makeElement('div', undefined, 'ai-results');
  const status = makeElement('p', undefined, 'ai-count');
  status.setAttribute('role', 'status');

  function toolCard(tool) {
    const card = makeElement('article', undefined, 'ai-card');
    card.dataset.layer = tool.layer;
    const title = makeElement('h3', tool.name);
    title.append(' ', makeElement('small', t('by {company}', { company: tool.maker })));
    const more = makeElement('details');
    more.append(makeElement('summary', t('Plans and details')), planList(tool));
    if (tool.priceFrom === 'news') more.append(makeElement('p', t('This price comes from other websites, not from the company.'), 'ai-care'));
    more.append(factList([
      [t('Brains inside'), t(facts.brainChoice[tool.brains])],
      [t('Take care'), t(tool.care)],
    ]), priceLink(tool));

    const compare = makeElement('label', undefined, 'ai-tick');
    const box = makeElement('input');
    box.type = 'checkbox';
    box.checked = beside.has(tool.id);
    box.disabled = !box.checked && beside.size >= MOST_SIDE_BY_SIDE;
    box.addEventListener('change', () => {
      if (box.checked) beside.add(tool.id);
      else beside.delete(tool.id);
      showTools();
      panel.querySelector(`[data-compare="${tool.id}"]`)?.focus();
    });
    box.dataset.compare = tool.id;
    compare.append(box, t('Put side by side'));
    card.append(layerLabel(layers, tool.layer), title, makeElement('p', t(tool.good)),
      makeElement('p', priceWords(tool), 'ai-price'), difficulty(tool.level), more, compare);
    return card;
  }

  function sideBySide() {
    const tools = facts.tools.filter((tool) => beside.has(tool.id));
    const rows = [
      ['Layer', (tool) => layerLabel(layers, tool.layer)],
      ['Good for', (tool) => t(tool.good)],
      ['Price', planList],
      ['Brains inside', (tool) => t(facts.brainChoice[tool.brains])],
      ['How hard', (tool) => difficulty(tool.level)],
      ['Take care', (tool) => t(tool.care)],
    ];
    const table = makeElement('table', undefined, 'ai-table');
    const names = makeElement('tr');
    names.append(makeElement('td'), ...tools.map((tool) => {
      const heading = makeElement('th', tool.name);
      heading.scope = 'col';
      return heading;
    }));
    const body = makeElement('tbody');
    body.append(names, ...rows.map(([label, show]) => {
      const row = makeElement('tr');
      const heading = makeElement('th', t(label));
      heading.scope = 'row';
      row.append(heading, ...tools.map((tool) => {
        const cell = makeElement('td');
        cell.append(show(tool));
        return cell;
      }));
      return row;
    }));
    table.append(body);
    const frame = makeElement('div', undefined, 'ai-table-frame');
    frame.tabIndex = 0;
    frame.setAttribute('role', 'region');
    frame.setAttribute('aria-label', t('Side by side'));
    frame.append(table);
    const clear = makeButton(t('Clear side by side'), () => {
      beside.clear();
      showTools();
    }, 'tool-button');
    const section = makeElement('section', undefined, 'ai-beside');
    section.append(makeElement('h3', t('Side by side')), frame, clear);
    return section;
  }

  function filters() {
    const change = (name) => (choice) => {
      chosen[name] = choice;
      showsAll = false;
      showTools();
    };
    const row = makeElement('div', undefined, 'ai-filters');
    row.append(
      selectField(t('What do you want to do?'), [['', t('Everything')], ...Object.entries(facts.jobs).map(([id, name]) => [id, t(name)])], chosen.job, change('job')),
      selectField(t('Which layer?'), [['', t('All layers')], ...layers.map((layer, position) => [layer.id, `${position + 1}. ${t(layer.name)}`]).filter(([id]) => id !== 'brain')], chosen.layer, change('layer')),
      selectField(t('Which price?'), [['', t('Every price')], ['free', t('Has a free plan')], ['small', t('Up to $25 a month')]], chosen.price, change('price')),
    );
    return row;
  }

  function showTools() {
    const found = filterTools(facts.tools, chosen);
    status.textContent = t('{number} found, in A–Z order.', { number: found.length });
    const cards = makeElement('div', undefined, 'ai-cards');
    cards.append(...found.slice(0, showsAll ? found.length : CARDS_AT_FIRST).map(toolCard));
    results.replaceChildren(...(beside.size > 1 ? [sideBySide()] : []), status, cards);
    const hidden = found.length - cards.children.length;
    if (hidden) results.append(makeButton(t('Show {number} more', { number: hidden }), () => {
      showsAll = true;
      showTools();
      results.querySelectorAll('[data-compare]')[CARDS_AT_FIRST].focus();
    }, 'tool-button'));
    if (!found.length) results.append(makeElement('p', t('Nothing fits all three choices. Change one of them.')));
  }

  function brainBar(brain, highest) {
    const price = writingPrice(brain, PAGES);
    const row = makeElement('li', undefined, 'ai-brain');
    const track = makeElement('span', undefined, 'ai-bar');
    track.setAttribute('aria-hidden', 'true');
    track.style.setProperty('--share', `${Math.max(price / highest * 100, 1)}%`);
    const name = makeElement('span', undefined, 'ai-brain-name');
    name.append(makeElement('strong', brain.name), ' ', makeElement('small', brain.maker));
    row.append(name, track, makeElement('span', money(price), 'ai-brain-price'));
    return row;
  }

  function showBrains() {
    const highest = Math.max(...facts.cloudBrains.map((brain) => writingPrice(brain, PAGES)));
    const groups = SIZES.map((size) => {
      const group = makeElement('section', undefined, 'ai-size');
      const list = makeElement('ul', undefined, 'ai-brains');
      list.append(...facts.cloudBrains.filter((brain) => brain.size === size.id).map((brain) => brainBar(brain, highest)));
      const homeList = makeElement('ul', undefined, 'ai-brains');
      homeList.append(...facts.homeBrains.filter((brain) => brain.size === size.id).map((brain) => {
        const row = makeElement('li', undefined, 'ai-home-brain');
        row.append(makeElement('strong', brain.name), t('{download} GB download, about {memory} GB of memory', brain));
        return row;
      }));
      group.append(makeElement('h3', t(size.name)), makeElement('p', t(size.about)),
        makeElement('h4', t('☁️ Cloud: price for writing {pages} pages', { pages: PAGES })), list,
        makeElement('h4', t('🏠 On your own computer: free')), homeList);
      return group;
    });
    results.replaceChildren(
      makeElement('p', t('These prices are for people who pay for every use. In an app with a monthly plan, you do not pay for each page.')),
      ...groups,
      makeElement('p', t('A page is about 500 words. Reading your question and long thinking cost extra. Strong, medium and small compare brains with each other. A strong brain at home is still weaker than a strong one in the cloud.'), 'ai-care'));
  }

  const views = choiceRow(t('What to compare'), [
    { id: 'tools', label: t('Apps and helpers'), picture: '💬' },
    { id: 'brains', label: t('Brains'), picture: '🧠' },
  ], (id) => show({ view: id }));
  const filterPlace = makeElement('div');

  function show(change = {}) {
    Object.assign(chosen, change);
    views.show(chosen.view);
    filterPlace.replaceChildren(...(chosen.view === 'tools' ? [filters()] : []));
    if (chosen.view === 'tools') showTools();
    else showBrains();
  }

  const title = makeElement('h2', t('Compare'));
  panel.replaceChildren(title, views.row, filterPlace, results);
  show();
  return {
    open(change) {
      showsAll = false;
      show({ job: '', layer: '', price: '', ...change });
      moveFocusTo(title);
    },
  };
}
