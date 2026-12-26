/*
 * World Atlas — The map and the country facts
 * What it does: Shows the map, the fact tiles for two countries, the years, and the country search.
 * Branch: main
 * Connects to: ./atlas.html, ./atlas-figures.json, ./atlas-stories.js, ./atlas-journey.js, ./atlas-prices.js, ./atlas-format.js
 */
import { byId, changeCard, closeCard, drawContent, openCard, whenCardOpens } from './atlas-card.js';
import { formatFigure, shortFigure, sortByName } from './atlas-format.js';
import { journeyActions, startJourney } from './atlas-journey.js';
import { choosePlace, chooseFutureYear, priceActions, readAiUseWith, showOutlook } from './atlas-prices.js';
import { SCENES, TOPICS } from './atlas-stories.js';
import { localizeStatic, t } from './i18n.js';

const { figures, places } = await (await fetch(new URL('./atlas-figures.json', import.meta.url))).json();

const FIRST_YEAR = 2000;
const LAST_YEAR = 2026;
const LAST_FIGURE_YEAR = 2025;
const YEAR_LENGTH_MS = 1650;
const MOST_ZOOM = 5;
const MOST_RESULTS = 6;

// AI use has figures for four periods, not for every year.
const AI_USE = 2;
const AI_PERIODS = [t('Jan–Jun 25'), t('Jul–Dec 25'), t('Jan–Mar 26'), t('Apr–Jun 26')];

const [BLUE, RED, YELLOW, GREEN, GREY] = ['#3379db', '#db4747', '#edb524', '#159462', '#777777'];
/* The colour of a bar: the first line whose limit is above the figure. In the same order as TOPICS. */
const shareColours = (low, high) => [[low, YELLOW], [high, BLUE], [Infinity, GREEN]];
const BAR_COLOURS = [
  [[0, RED], [0.01, YELLOW], [Infinity, GREEN]],
  [[0, BLUE], [3, GREEN], [6, YELLOW], [Infinity, RED]],
  shareColours(10, 30),
  shareColours(5000, 25_000),
  [[2, GREEN], [8, YELLOW], [Infinity, RED]],
  shareColours(5, 15),
  shareColours(75, 95),
  shareColours(10, 40),
  shareColours(75, 95),
  shareColours(100_000, 1_000_000),
];
// The topics on the tiles, as places in TOPICS.
const TILES = [0, 2, 4, 5, 6, 8, 7, 9];

const world = byId('world');
const years = byId('range');
const picker = byId('picker');
const search = byId('search');

const chosen = ['Bahrain', 'United Arab Emirates'];
let slot = 0;
let zoom = 1;
let clock = null;
let recent = [];
let results = [];

/* Figures */

function figureFor(country, topic) {
  const series = figures[country][topic] || [];
  let position = Math.min(LAST_FIGURE_YEAR, years.value) - FIRST_YEAR;
  if (topic === AI_USE) position = { 2025: 1, 2026: 3 }[years.value] ?? -1;
  while (position >= 0 && series[position] == null) position--;
  if (position < 0) return { amount: null, date: '' };
  return { amount: series[position], date: topic === AI_USE ? AI_PERIODS[position] : FIRST_YEAR + position };
}

function barColour(amount, topic) {
  return amount == null ? GREY : BAR_COLOURS[topic].find(([limit]) => amount < limit)[1];
}

/** How long a bar is, compared with the bar of the other country. */
function barWidth(amount, other) {
  if (amount == null || other == null) return 0;
  return 100 * Math.abs(amount) / Math.max(Math.abs(amount), Math.abs(other), 0.0001);
}

function drawTiles() {
  const systems = [['banks', t('East & West'), t('Bank links')], ['gold', t('Reserves'), t('Gold')]]
    .map(([action, group, name]) => `<button type="button" class="card system" data-action="${action}"><small>${group}</small><strong>${name} ↗</strong></button>`);
  const topics = TILES.map((topic) => `<button type="button" class="card" data-action="topic" data-argument="${topic}"><small>${t(TOPICS[topic].card)}</small><div class="row"><b></b><small></small></div><div class="bar"><i></i></div></button>`);
  drawContent(byId('cards'), systems.join('') + topics.join(''));
}

function showFacts() {
  byId('year').textContent = years.value;
  showChosen();
  for (const country of world.children) {
    country.classList.toggle('picked', country.dataset.name === chosen[slot]);
    country.classList.toggle('second', country.dataset.name === chosen[1 - slot]);
  }
  for (const tile of document.querySelectorAll('#cards [data-action="topic"]')) {
    const topic = Number(tile.dataset.argument);
    const [first, second] = chosen.map((country) => figureFor(country, topic));
    tile.querySelector('b').textContent = shortFigure(first.amount, topic);
    tile.querySelector('.row small').textContent = first.date;
    tile.title = `${t(TOPICS[topic].card)} · ${first.date || t('No data')}`;
    const bar = tile.querySelector('i');
    bar.style.width = `${barWidth(first.amount, second.amount)}%`;
    bar.style.background = barColour(first.amount, topic);
  }
}

function explainTopic(number) {
  const topic = TOPICS[number];
  const scene = SCENES[topic.scene];
  const found = chosen.map((country) => figureFor(country, Number(number)));
  const bars = chosen.map((country, index) => {
    const { amount, date } = found[index];
    const width = barWidth(amount, found[1 - index].amount);
    return `<div class="row"><span>${t(country)} ${date}</span><b>${formatFigure(amount, Number(number))}</b></div><div class="bar"><i style="width:${width}%;background:${barColour(amount, number)}"></i></div>`;
  });
  openCard(`<small>${t('COUNTRY DATA')}</small><h2>${t(topic.name)}</h2>${bars.join('')}<small>${t(topic.about)} ${t('Dates can differ. No bar means zero or a missing comparison.')}</small>
    <div class="box"><b>${t('Why income matters')}</b><p>${t(topic.why)}</p></div>
    <b>${t('Imagine this')} · ${t(scene.title)}</b><p>${t(scene.text)}</p><p>${scene.income.map((words) => t(words)).join(' ')}</p>
    <b>${t('Different needs')}</b><p>${scene.needs.map((words) => t(words)).join(' ')}</p>`);
}

function explainBanks() {
  openCard(`<h2>${t('How money crosses borders')}</h2>
    <p><b>${t('Today')}</b> ${t('Your bank may use other banks to reach a bank abroad. Swift carries instructions. Banks move the money.')}</p>
    <p><b>${t('Another path')}</b> ${t('Hong Kong and mainland China linked fast payment systems. Europe and India are working on a similar link.')}</p>
    <p><b>${t('What changes?')}</b> ${t('Fewer steps could mean less waiting. Countries can keep their own currencies. Neither East nor West has just one system.')}</p>
    <p>${t('A faster transfer helps families share income. It cannot decide who gets paid.')}</p>`);
}

function explainGold() {
  openCard(`<h2>${t('Why keep gold?')}</h2>
    <p>${t('Central banks can hold foreign money and gold together. Gold spreads risk, but its value can fall.')}</p>
    <p>${t('Buying gold does not mean the country promises to exchange its money for gold.')}</p>
    <b>${t('At home')}</b><p>${t('Your monthly payment still needs a budget and a way to reach you.')}</p>`);
}

/* The map */

function resizeMap(size) {
  const pan = byId('pan');
  // Keep the middle of the view in the middle.
  const middleX = (pan.scrollLeft + pan.clientWidth / 2) / pan.scrollWidth;
  const middleY = (pan.scrollTop + pan.clientHeight / 2) / pan.scrollHeight;
  zoom = Math.min(MOST_ZOOM, Math.max(1, size));
  world.style.width = `${zoom * 100}%`;
  world.style.height = `${zoom * 100}%`;
  world.style.minWidth = '0px';
  pan.scrollLeft = middleX * pan.scrollWidth - pan.clientWidth / 2;
  pan.scrollTop = middleY * pan.scrollHeight - pan.clientHeight / 2;
}

function showChosen() {
  chosen.forEach((country, index) => {
    const button = byId('p' + index);
    const label = `${index ? t('Compare with') : t('Main country')} · ${t(country)}`;
    button.textContent = t(country);
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', index === slot);
  });
  byId('hint').textContent = slot ? t('Tap map for second place') : t('Tap map for first place');
}

function selectCountry(name) {
  if (!Object.hasOwn(figures, name)) return;
  // Choosing the other country again swaps the two.
  if (name === chosen[1 - slot]) chosen.reverse();
  else chosen[slot] = name;
  showFacts();
  recent = [name, ...recent.filter((country) => country !== name)].slice(0, MOST_RESULTS);
  if (picker.open) picker.close();
  showOutlook(name);
}

function chooseSlot(index) {
  slot = index;
  showFacts();
}

function connectMap() {
  for (const country of world.children) {
    const { name } = country.dataset;
    if (!name) continue;
    // A few places are on the map but have no figures.
    figures[name] ||= [];
    country.dataset.ok = '1';
    country.onclick = () => selectCountry(name);
    country.onpointerenter = () => {
      byId('hint').textContent = `${t(name)} · ${t('AI')} ${formatFigure(figures[name][AI_USE]?.[3], AI_USE)}`;
    };
    country.onpointerleave = showChosen;
  }
  chosen.forEach((_, index) => {
    byId('p' + index).onclick = () => {
      chooseSlot(index);
      choosePlace(chosen[index]);
    };
  });
  byId('plus').onclick = () => resizeMap(zoom + 1);
  byId('minus').onclick = () => resizeMap(zoom - 1);
  byId('fit').onclick = () => {
    resizeMap(1);
    byId('pan').scrollTo(0, 0);
  };
}

/* The country search */

const OTHER_NAMES = {
  'United Arab Emirates': 'uae emirates', 'United States': 'usa america us', 'United Kingdom': 'uk britain england', 'Saudi Arabia': 'ksa',
  'South Korea': 'korea', Turkey: 'turkiye', 'Ivory Coast': 'cote divoire', 'DR Congo': 'democratic republic of congo',
};
const QUICK_PICKS = ['Bahrain', 'United Arab Emirates', 'Saudi Arabia', 'United Kingdom', 'Japan', 'United States'];
const NO_MATCH = 4;

/** Leaves out accents, spaces and signs, so "Cote d Ivoire" finds "Côte d’Ivoire". */
function plainLetters(words) {
  // First accents and Arabic vowel marks, then everything that is not a letter, a number or a vowel sign.
  return words.normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0655]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
}

/** 0 is the best match. */
function matchRank(name, typed) {
  const names = [plainLetters(name), plainLetters(t(name))];
  const others = (OTHER_NAMES[name] || '').split(' ').filter(Boolean);
  if (names.includes(typed) || others.includes(typed)) return 0;
  if (names.some((words) => words.startsWith(typed))) return 1;
  if (others.some((words) => words.startsWith(typed))) return 2;
  return names.some((words) => words.includes(typed)) ? 3 : NO_MATCH;
}

function matchLabel(typed) {
  if (!results.length) return t('No match. Try a shorter name.');
  return typed ? t('Choose a place') : t('Quick picks');
}

function countryButton(words, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = words;
  button.onclick = action;
  return button;
}

function findCountries() {
  const typed = plainLetters(search.value);
  results = [...new Set([...recent, ...QUICK_PICKS])];
  if (typed) {
    results = sortByName(Object.keys(figures)).filter((name) => matchRank(name, typed) < NO_MATCH)
      .sort((first, second) => matchRank(first, typed) - matchRank(second, typed));
  }
  results = results.slice(0, MOST_RESULTS);
  byId('matchLabel').textContent = matchLabel(typed);
  byId('matches').replaceChildren(...results.map((name) => countryButton(t(name), () => selectCountry(name))));
}

function drawSlots() {
  byId('targets').replaceChildren(...chosen.map((country, index) => {
    const button = countryButton(`${index ? t('Second') : t('First')} · ${t(country)}`, () => {
      chooseSlot(index);
      drawSlots();
      search.focus();
    });
    button.setAttribute('aria-pressed', index === slot);
    return button;
  }));
}

function connectSearch() {
  byId('find').onclick = () => {
    stopYears();
    search.value = '';
    drawSlots();
    findCountries();
    picker.showModal();
    search.focus();
  };
  search.oninput = findCountries;
  search.onkeydown = (event) => {
    if (!results.length || !['Enter', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Enter') selectCountry(results[0]);
    else byId('matches').firstChild.focus();
  };
}

/* The years */

function stopYears() {
  clearInterval(clock);
  clock = null;
  byId('play').textContent = `▶ ${t('Years')}`;
}

function playYears() {
  if (clock) {
    stopYears();
    return;
  }
  if (Number(years.value) === LAST_YEAR) years.value = FIRST_YEAR;
  showFacts();
  byId('play').textContent = `Ⅱ ${t('Pause')}`;
  clock = setInterval(() => {
    years.value = Number(years.value) + 1;
    showFacts();
    if (Number(years.value) === LAST_YEAR) stopYears();
  }, YEAR_LENGTH_MS);
}

function connectYears() {
  years.oninput = () => {
    stopYears();
    showFacts();
  };
  byId('play').onclick = playYears;
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopYears(); });
  whenCardOpens(stopYears);
}

/* Every button with data-action in the page and in the cards runs one of these. */
const actions = {
  ...journeyActions,
  ...priceActions,
  guide() {
    stopYears();
    byId('info').showModal();
  },
  closeGuide: () => byId('info').close(),
  closePicker: () => picker.close(),
  closeCard,
  countryOutlook: () => showOutlook(chosen[slot]),
  planetReport: (number) => changeCard(byId('report' + number).innerHTML),
  topic: explainTopic,
  banks: explainBanks,
  gold: explainGold,
};

document.addEventListener('click', (event) => {
  const { action, argument } = event.target.closest('button')?.dataset || {};
  if (action) actions[action](argument);
});
document.addEventListener('input', (event) => {
  if (event.target.id === 'projection') chooseFutureYear(Number(event.target.value));
});

// i18n.js translates the page itself. The reports wait in templates, which it does not look into.
for (const report of document.querySelectorAll('template')) localizeStatic(report.content);
readAiUseWith((country) => figures[country]?.[AI_USE]?.[3] ?? null);
drawTiles();
connectMap();
connectSearch();
connectYears();
showFacts();
startJourney(places);
