/*
 * World Atlas — Map stories
 * What it does: Plays the story steps on the map: money news by month, an income example, AI journeys and country reports.
 * Branch: main
 * Connects to: ./atlas.html, ./atlas-stories.js, ./atlas-card.js, ./atlas-format.js, ../shared/motion.js, ../shared/i18n.js
 */
import { byId, changeCard, closeCard, drawContent, openCard, sourceLink, whenCardCloses, whenCardOpens } from './atlas-card.js';
import { monthName, worldTime } from './atlas-format.js';
import { CARER_STORY, HEADLINES, INCOME_STEPS, JOURNEYS, MONTHS, SOURCES } from './atlas-stories.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';

const STEP_LENGTH_MS = 6000;
const LONGEST_FRAME_MS = 100;
const NEWS_EVERY_MS = 600_000;
const NEWS_WAIT_MS = 6500;
const FULL_TURN = Math.PI * 2;
const SMALLEST_LETTERS = 13;
// One credit of the carer's story is this wide in the drawing.
const CREDIT_WIDTH = 5.32;

const COLOURS = { green: '#087858', blue: '#2166ce', purple: '#7642be', orange: '#aa5700', red: '#b52635', gold: '#ac7200', brown: '#9a5500' };

// Line drawings in a square of 24 by 24.
const PICTURES = {
  bank: 'M2 9L12 3L22 9ZM5 12V18M12 12V18M19 12V18M2 21H22',
  phone: 'M6 2H18V22H6ZM11 19H13M9 10L11 12L15 8',
  id: 'M2 5H22V19H2ZM6 15Q9 11 12 15M7 10A2 2 0 1 0 11 10A2 2 0 1 0 7 10M15 10H19M15 14H18',
  coin: 'M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2M8 10H16M8 14H16',
  crypto: 'M12 2L21 12L12 22L3 12ZM3 12L12 15L21 12M12 2V15',
  open: 'M4 6H20L16 2M20 18H4L8 22M9 12L11 14L15 10',
  wallet: 'M21 8V21H3V6L17 3V8M3 8H21M22 12H15V17H22Z',
  person: 'M8 7A4 4 0 1 0 16 7A4 4 0 1 0 8 7M4 21Q4 14 12 14Q20 14 20 21Z',
  check: 'M12 2L21 6V12Q20 19 12 22Q4 19 3 12V6ZM8 12L11 15L16 9',
  food: 'M3 8H21L18 21H6ZM7 8L11 3M17 8L13 3M9 12V17M15 12V17',
  car: 'M2 17V12L5 10L8 5H16L19 10L22 12V17H2ZM5 10H19M6 13V14M18 13V14M5 18V20M19 18V20',
  sun: 'M4 11L12 4L20 11V21H4ZM13 10L9 15H14L11 19',
  care: 'M12 21L3 11Q0 3 8 4L12 7L16 4Q24 3 21 11Z',
  learn: 'M2 8L12 3L22 8L12 13ZM6 11V17Q12 21 18 17V11M22 8V16',
  work: 'M3 7H21V21H3ZM8 7V3H16V7M3 12Q12 16 21 12M12 12V16',
};

// Where the income example stops on the map.
const STATIONS = [
  { x: 105, y: 215, picture: 'bank', name: t('Government') },
  { x: 330, y: 215, picture: 'phone', name: t('Neobank') },
  { x: 330, y: 61, picture: 'id', name: t('Digital ID') },
  { x: 330, y: 357, picture: 'open', name: t('Open banking') },
  { x: 558, y: 65, picture: 'work', name: t('Worker') },
  { x: 558, y: 207, picture: 'care', name: t('Carer') },
  { x: 558, y: 349, picture: 'learn', name: t('Student') },
  { x: 945, y: 65, picture: 'food', name: t('Robot delivery') },
  { x: 945, y: 207, picture: 'car', name: t('Self-driving ride') },
  { x: 945, y: 349, picture: 'sun', name: t('Smart home') },
  { x: 748, y: 349, picture: 'crypto', name: t('Exchange') },
];
// The lines between the stations. "bend" says how much a line curves.
const LINES = [
  { from: 2, to: 1, bend: 0 }, { from: 0, to: 1, bend: -50 }, { from: 1, to: 4, bend: -45 }, { from: 1, to: 5, bend: -25 },
  { from: 1, to: 6, bend: 30 }, { from: 1, to: 3, bend: 0 }, { from: 4, to: 7, bend: -60 }, { from: 5, to: 8, bend: -58 },
  { from: 6, to: 10, bend: -43 }, { from: 10, to: 9, bend: -43 },
];
// Giving permission is drawn as a broken line.
const PERMISSION_LINES = [0, 5];
// The lines and the colour of each step in INCOME_STEPS.
const INCOME_LINES = [
  { lines: [0], colour: COLOURS.blue }, { lines: [1], colour: COLOURS.green }, { lines: [2, 3, 4], colour: COLOURS.green },
  { lines: [5], colour: COLOURS.blue }, { lines: [6], colour: COLOURS.green }, { lines: [7], colour: COLOURS.green },
  { lines: [8], colour: COLOURS.purple }, { lines: [9], colour: COLOURS.purple }, { lines: [], colour: COLOURS.green },
];
// In the last step everyone is paid again, so the government and all three people light up.
const PAID_AGAIN = [0, 4, 5, 6];
// In April and November two countries bought gold on their own, so no line joins them.
const SEPARATE_MONTHS = [3, 10];
const DIGITAL_EURO_MONTH = 11;

const MONTH_COLOURS = { Gold: COLOURS.gold, Report: COLOURS.gold, 'In use': COLOURS.green };
const JOURNEY_COLOURS = { 'What if': COLOURS.purple, '2030 goal': COLOURS.brown, Pilot: COLOURS.blue };
const REPORT_COLOURS = {
  'Digital ID': COLOURS.blue, 'Social credit': '#99440b', 'Basic income': COLOURS.green,
  'Space weather': '#185699', 'Pole drift': COLOURS.purple, 'Ride prices': '#ae4800',
};

const STEPS = [
  ...MONTHS.map((item, number) => ({ kind: 'month', item, number, words: item.short, colour: MONTH_COLOURS[item.state] || COLOURS.blue })),
  ...INCOME_STEPS.map((words, number) => ({ kind: 'income', number, words, ...INCOME_LINES[number] })),
  ...CARER_STORY.map((item, number) => ({ kind: 'carer', item, number, words: item.short, colour: COLOURS[item.colour] })),
  ...JOURNEYS.map((item, number) => ({ kind: 'journey', item, number, words: item.short, colour: JOURNEY_COLOURS[item.state] || COLOURS.green })),
  ...HEADLINES.map((item, number) => ({ kind: 'report', item, number, words: item.short, colour: REPORT_COLOURS[item.topic] || '#086b61' })),
];
// The AI journeys play first. The money steps before them come at the end of the round.
const FIRST_JOURNEY = STEPS.findIndex((step) => step.kind === 'journey');
const FIRST_REPORT = STEPS.findIndex((step) => step.kind === 'report');

const world = byId('world');
const route = byId('route');
const layer = byId('history');
const incomeKey = byId('key').innerHTML;

let places = {};
// The last values we saw. Fresh ones come from NOAA (the US weather service) when the page can reach it.
let spaceWeather = { date: new Date('2026-12-26T09:06:00Z'), S: 0, G: 0, R: 0 };
let moving = !motionIsReduced();
let playAfterCard = false;
let frame = 0;
let lastFrameTime = 0;
let elapsed = FIRST_JOURNEY * STEP_LENGTH_MS;
let shownStep = -1;

function picture(name) {
  return `<path d="${PICTURES[name]}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>`;
}

/** Makes words smaller when a language needs more room than the drawing has. */
function shrinkLongWords(drawing) {
  for (const text of drawing.querySelectorAll('text[data-room]')) {
    text.style.fontSize = '';
    const room = Number(text.dataset.room);
    const length = text.getComputedTextLength();
    if (length <= room) continue;
    const letters = Number.parseFloat(getComputedStyle(text).fontSize);
    text.style.fontSize = `${Math.max(SMALLEST_LETTERS, letters * room / length)}px`;
  }
}

function drawLayer(markup) {
  drawContent(layer, markup);
  shrinkLongWords(layer);
}

function nameTag(x, y, words, colour, width = 340) {
  return `<g transform="translate(${x} ${y})"><rect x="${-width / 2}" y="-29" width="${width}" height="58" rx="20" fill="${colour}"/><text data-room="${width - 24}" fill="white" text-anchor="middle" font-weight="650" font-size="34" y="12">${words}</text></g>`;
}

function badge(x, y, words, colour, size = 37) {
  return `<g transform="translate(${x} ${y})"><rect x="-207" y="-36" width="414" height="72" rx="24" fill="white" stroke="${colour}" stroke-width="3"/><text data-room="386" y="12" font-size="${size}" text-anchor="middle" font-weight="700" fill="${colour}">${words}</text></g>`;
}

function pin(x, y, colour) {
  return `<circle cx="${x}" cy="${y}" r="12" fill="${colour}" stroke="white" stroke-width="5"/>`;
}

function lightCountries(names, colour) {
  for (const country of world.children) {
    if (!names.includes(country.dataset.name)) continue;
    country.style.setProperty('--spot', colour);
    country.classList.add('newsSpot');
  }
}

/* The income example keeps its drawing. Only the colours and the moving dots change. */
function lineCurve({ from, to, bend }) {
  const start = STATIONS[from];
  const end = STATIONS[to];
  const middleX = (start.x + end.x) / 2 + bend * (end.y - start.y) / 240;
  return `M${start.x} ${start.y} Q${middleX} ${(start.y + end.y) / 2 + bend} ${end.x} ${end.y}`;
}

function drawRoute() {
  const lines = LINES.map((line, number) => {
    const broken = PERMISSION_LINES.includes(number) ? 'stroke-dasharray="9 8"' : '';
    return `<path d="${lineCurve(line)}" stroke="white" stroke-width="9"/><path id="edge${number}" d="${lineCurve(line)}" stroke="#97a8bc" stroke-width="4" ${broken}/>`;
  });
  const stations = STATIONS.map(({ x, y, picture: name, name: words }, number) => `<g class="station" id="station${number}" transform="translate(${x} ${y})" color="#16263c"><circle class="pin" r="34" stroke="#16263c"/><g transform="scale(1.7) translate(-12 -12)">${picture(name)}</g><text data-room="200" y="61" text-anchor="middle">${words}</text></g>`);
  const dots = [0, 1, 2].map((number) => `<g id="dot${number}"><circle r="16" stroke="white" stroke-width="3"/><path stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>`);
  drawContent(route, lines.join('') + stations.join('') + dots.join(''));
}
drawRoute();
const drawnLines = LINES.map((_, number) => byId('edge' + number));
const lineLengths = drawnLines.map((line) => line.getTotalLength());
drawContent(byId('progress'), '<i></i>'.repeat(STEPS.length));

function dotPicture(colour) {
  if (colour === COLOURS.blue) return 'M-7 0L-2 5L7 -5';
  return colour === COLOURS.purple ? 'M0 -8L7 0L0 8L-7 0Z' : 'M-6 -3H6M-6 3H6';
}

function drawIncomeStep({ number, lines, colour }) {
  byId('period').textContent = t('Income example') + ' ↗';
  drawContent(byId('key'), incomeKey);
  shrinkLongWords(route);
  drawnLines.forEach((line, index) => line.setAttribute('stroke', lines.includes(index) ? colour : '#97a8bc'));
  STATIONS.forEach((_, index) => {
    const onTheWay = lines.some((line) => LINES[line].from === index || LINES[line].to === index);
    const lit = onTheWay || (number === INCOME_STEPS.length - 1 && PAID_AGAIN.includes(index));
    const station = byId('station' + index);
    const circle = station.querySelector('circle');
    station.setAttribute('color', lit ? colour : '#344761');
    circle.setAttribute('stroke', lit ? colour : '#8b9cad');
    circle.setAttribute('r', lit ? 37 : 32);
  });
  for (const index of [0, 1, 2]) {
    const dot = byId('dot' + index);
    dot.style.display = index < lines.length ? '' : 'none';
    dot.setAttribute('fill', colour);
    dot.querySelector('path').setAttribute('d', dotPicture(colour));
  }
}

function monthPicture(number, side, colour) {
  if (colour === COLOURS.gold) return 'coin';
  return side === 1 && number === DIGITAL_EURO_MONTH ? 'wallet' : 'bank';
}

function drawMonth({ item, number, colour }) {
  byId('period').textContent = `${monthName(number)} · ${t(item.state)} ↗`;
  drawContent(byId('key'), `<span style="color:#475569">${t('Monthly snapshots · Tap date for source')}</span>`);
  const joined = SEPARATE_MONTHS.includes(number) ? '' : `<path d="M260 210H820" stroke="${colour}" stroke-width="6" stroke-dasharray="12 10"/>`;
  const signs = item.signs.map((words, side) => `<g transform="translate(${260 + side * 560} 210)"><circle r="54" fill="white" stroke="${colour}" stroke-width="6"/><g color="${colour}" transform="scale(2.8) translate(-12 -12)">${picture(monthPicture(number, side, colour))}</g><text data-room="470" y="105" fill="#122136" stroke="white" stroke-width="8" paint-order="stroke" text-anchor="middle" font-size="39" font-weight="700">${t(words)}</text></g>`);
  drawLayer(`${joined}${signs.join('')}<circle id="marker" cy="210" fill="${colour}" stroke="white" stroke-width="5" r="20"/>`);
}

function drawCarerStory({ item, number, colour }) {
  byId('period').textContent = `${t(item.title)} · ${t('Example')}`;
  byId('key').textContent = t('Imagined household · Tap the title for details');
  const signs = item.signs.map((words, side) => `<g transform="translate(${side ? 750 : 330} 121)"><circle r="48" stroke="${colour}" stroke-width="5" fill="white"/><g color="${colour}" transform="scale(2.5) translate(-12 -12)">${picture(item.icons[side])}</g><text data-room="380" y="98" text-anchor="middle" font-size="37" font-weight="700" fill="#13233b">${t(words)}</text></g>`);
  const bars = [
    { words: t('Costs'), amount: item.cost, fill: '#ca6813', y: 280 }, { words: t('Income'), amount: item.pay, fill: COLOURS.green, y: 342 },
  ].map(({ words, amount, fill, y }) => `<g transform="translate(190 ${y})"><text data-room="148" y="11" font-size="34" font-weight="600" fill="#172b43">${words}</text><rect x="160" y="-15" width="532" height="30" rx="10" fill="#e5eaf0"/><rect class="amount" x="160" y="-15" width="${amount * CREDIT_WIDTH}" height="30" rx="10" fill="${fill}"/></g>`);
  drawLayer(`<rect x="140" y="32" width="800" height="366" rx="32" fill="white" fill-opacity=".93" stroke="#cbd5e1" stroke-width="2"/><path d="M382 121H698" stroke="${colour}" stroke-width="6" stroke-dasharray="10 12"/><circle id="pulse" cy="121" r="16" fill="${colour}"/>${signs.join('')}${bars.join('')}`);
  const before = CARER_STORY[number - 1];
  if (!moving || !before) return;
  layer.querySelectorAll('.amount').forEach((bar, index) => {
    const [from, to] = index ? [before.pay, item.pay] : [before.cost, item.cost];
    bar.animate([{ width: `${from * CREDIT_WIDTH}px` }, { width: `${to * CREDIT_WIDTH}px` }], { duration: 850, fill: 'forwards' });
  });
}

/* A journey for the whole world has no countries, so it shows signs instead of a line. */
function drawWorldJourney({ item, colour }) {
  if (item.state === '2026') {
    drawLayer(`${nameTag(540, 142, t('Internet access · 2026'), colour, 530)}<rect x="180" y="212" width="720" height="38" rx="18" fill="#af5418"/><rect x="180" y="212" width="547" height="38" rx="18" fill="${COLOURS.green}"/>${nameTag(347, 313, t('76% online'), colour)}${nameTag(733, 313, t('24% offline'), colour)}`);
    return;
  }
  const imagined = item.state === 'What if';
  const title = imagined ? t('2040 · Possible paths') : t('2030 · Global goal');
  const [first, second] = imagined ? [t('AI first'), t('Local help')] : [t('Internet'), t('Everyone')];
  drawLayer(`${nameTag(540, 142, title, colour, 530)}${nameTag(260, 290, first, colour)}${nameTag(820, 290, second, colour)}<path d="M430 290H650" stroke="${colour}" stroke-width="7" stroke-dasharray="12 9"/>`);
}

function drawJourney(step) {
  const { item, number, colour } = step;
  byId('period').textContent = `${t(item.state)} · ${t(item.topic)}`;
  byId('key').textContent = t('AI transition · {number} of {total} · Tap title for details', { number: number + 1, total: JOURNEYS.length });
  if (!item.from) {
    drawWorldJourney(step);
    return;
  }
  lightCountries([item.from, item.to].filter(Boolean), colour);
  const [startX, startY] = places[item.from];
  const [endX, endY] = places[item.to || item.from];
  const startsLeft = startX < endX;
  const signAt = (name, x, y, signX) => `<path d="M${x} ${y} L${signX} 352" stroke="${colour}" stroke-width="3" stroke-dasharray="6 7" opacity=".65"/>${nameTag(signX, 380, t(name), colour, 365)}`;
  let drawing = '';
  if (item.to) {
    const farApart = Math.abs(endX - startX) > 450;
    const nearlyAbove = Math.abs(startX - endX) < 35;
    const top = Math.max(6, Math.min(startY, endY) - (farApart ? 125 : 66));
    const curve = `M${startX} ${startY} Q${(startX + endX) / 2 + (nearlyAbove ? 105 : 0)} ${top} ${endX} ${endY}`;
    drawing = `${signAt(item.from, startX, startY, startsLeft ? 230 : 850)}${signAt(item.to, endX, endY, startsLeft ? 850 : 230)}<path d="${curve}" stroke="white" stroke-width="14" fill="none"/><path id="travelLine" d="${curve}" stroke="${colour}" stroke-width="7" fill="none"/>${pin(endX, endY, colour)}`;
  } else drawing = signAt(item.from, startX, startY, 540);
  drawLayer(`${drawing}${pin(startX, startY, colour)}<circle id="traveller" cx="${startX}" cy="${startY}" r="21" stroke="${colour}" stroke-width="6" fill="white" fill-opacity=".6"/>`);
}

function spaceConditions() {
  const { S, G, R } = spaceWeather;
  return `${t('Solar radiation')} S${S} · ${t('Magnetic storm')} G${G} · ${t('Radio blackout')} R${R}`;
}

function drawSpaceReport({ item, colour }) {
  if (item.topic === 'Pole drift') {
    drawLayer(`${badge(525, 65, t('North · 33 km/year'), colour)}${badge(525, 363, t('South · 9 km/year'), colour)}<text data-room="1000" x="540" y="230" font-size="35" text-anchor="middle" fill="#101828" style="paint-order:stroke;stroke:white;stroke-width:9">${t('Average drift since 2025')}</text>`);
    return;
  }
  const { S, G, R, date } = spaceWeather;
  drawLayer(`${badge(540, 110, `${t('Radiation')} · S${S}`, colour)}${badge(540, 212, `${t('Magnetic')} · G${G}`, colour)}${badge(540, 314, `${t('Radio')} · R${R}`, colour)}${badge(540, 391, worldTime(date), colour, 26)}`);
}

function drawReport(step) {
  const { item, colour } = step;
  const isWeather = item.topic === 'Space weather';
  byId('period').textContent = `${isWeather ? 'NOAA' : monthName(item.month)} · ${t(item.topic)}`;
  if (isWeather) byId('key').textContent = worldTime(spaceWeather.date) + ' · NOAA';
  else byId('key').textContent = item.topic === 'Ride prices' ? t('Already in use · Tap title for source') : t('Tap the title for details and sources');
  if (item.place === 'Earth') {
    drawSpaceReport(step);
    return;
  }
  lightCountries([item.place], colour);
  const [x, y] = places[item.place];
  const signX = x > 540 ? 240 : 840;
  drawLayer(`<path d="M${x} ${y} L${signX} 255" stroke="${colour}" stroke-dasharray="8 9" stroke-width="4"/>${pin(x, y, colour)}<circle class="ping" cx="${x}" cy="${y}" r="26" fill="none" stroke="${colour}" stroke-width="5"/>${badge(signX, 255, t(item.place), colour)}`);
}

const DRAWINGS = { month: drawMonth, income: drawIncomeStep, carer: drawCarerStory, journey: drawJourney, report: drawReport };

function drawStep(step, number) {
  for (const country of world.querySelectorAll('.newsSpot')) country.classList.remove('newsSpot');
  drawContent(layer, '');
  route.style.display = step.kind === 'income' ? '' : 'none';
  DRAWINGS[step.kind](step);
  byId('caption').textContent = step.item?.topic === 'Space weather' ? spaceConditions() : t(step.words);
  // The round starts with the journeys, so the first small bar belongs to the first journey.
  const place = (number + STEPS.length - FIRST_JOURNEY) % STEPS.length;
  Array.from(byId('progress').children).forEach((bar, index) => {
    bar.style.background = index === place ? step.colour : '';
    if (index < place) bar.style.background = '#8192a7';
  });
}

/* The part that moves in every picture. "done" goes from 0 to 1 during one step. */
const MOVES = {
  month({ number }, done) {
    const marker = byId('marker');
    const separate = SEPARATE_MONTHS.includes(number);
    marker.setAttribute('cx', separate ? 540 : 330 + 420 * ((done * 2) % 1));
    if (separate) marker.setAttribute('r', 14 + 9 * Math.sin(done * FULL_TURN * 2));
  },
  income({ lines }, done) {
    lines.forEach((line, index) => {
      const part = Math.min(1, Math.max(0, (done - 0.09) / 0.81));
      // The dot starts and stops at the edge of a station, 39 units from its middle.
      const point = drawnLines[line].getPointAtLength(39 + (lineLengths[line] - 78) * part);
      const dot = byId('dot' + index);
      dot.setAttribute('transform', `translate(${point.x} ${point.y})`);
      dot.style.opacity = Math.min(1, done * 10, (1 - done) * 10);
    });
  },
  carer(_, done) {
    byId('pulse').setAttribute('cx', 392 + 296 * done);
  },
  journey(_, done) {
    const traveller = byId('traveller');
    const line = byId('travelLine');
    if (!traveller) return;
    if (line) {
      const point = line.getPointAtLength(line.getTotalLength() * Math.min(1, done * 1.12));
      traveller.setAttribute('cx', point.x);
      traveller.setAttribute('cy', point.y);
    }
    traveller.setAttribute('r', 18 + 6 * Math.sin(done * FULL_TURN * 2));
  },
  report(_, done) {
    layer.querySelector('.ping')?.setAttribute('r', 26 + 9 * Math.sin(done * FULL_TURN * 2));
  },
};

function paint() {
  const number = Math.floor(elapsed / STEP_LENGTH_MS) % STEPS.length;
  const step = STEPS[number];
  if (number !== shownStep) {
    shownStep = number;
    drawStep(step, number);
  }
  MOVES[step.kind](step, (elapsed % STEP_LENGTH_MS) / STEP_LENGTH_MS);
}

function drawFrame(now) {
  if (!moving) return;
  if (lastFrameTime) elapsed += Math.min(LONGEST_FRAME_MS, now - lastFrameTime);
  lastFrameTime = now;
  paint();
  frame = requestAnimationFrame(drawFrame);
}

function setMoving(shouldMove) {
  moving = shouldMove;
  cancelAnimationFrame(frame);
  lastFrameTime = 0;
  byId('runFlow').textContent = moving ? `Ⅱ ${t('Pause')}` : `▶ ${t('Play')}`;
  if (moving) frame = requestAnimationFrame(drawFrame);
}

function showStep(number) {
  setMoving(false);
  elapsed = ((number + STEPS.length) % STEPS.length) * STEP_LENGTH_MS;
  paint();
}

/* The cards behind the title of each step */

const backgroundLinks = (sources, first, others) => sources.map((source, index) => sourceLink(source, index ? others(index) : first)).join(' · ');

const DETAILS = {
  month({ item, number }) {
    return `<small>${monthName(number)} · ${t(item.state)}</small><h2>${t(item.short)}</h2><p>${t(item.details)}</p>${sourceLink(item.source, t('Read the source') + ' ↗')}`;
  },
  income() {
    return `<h2>${t('Monthly income example')}</h2><p>${t('Imagine a government pays everyone each month. This example shows one possible path. It is not a prediction.')}</p>`;
  },
  carer({ item, number }) {
    return `<small>${t('Imagined example · {number} of {total}', { number: number + 1, total: CARER_STORY.length })}</small><h2>${t(item.title)}</h2><p>${t(item.short)}</p><p>${t(item.details)}</p><small>${t('The bars are examples. They do not use your personal data or country figures.')}</small>`;
  },
  journey({ item }) {
    const where = [item.from, item.to].filter(Boolean).map((name) => t(name)).join(' / ') || t('Worldwide');
    const imagined = item.state === 'What if';
    const links = backgroundLinks(item.sources || [], imagined ? t('Background {number}', { number: 1 }) : t('Source'),
      (index) => (imagined ? t('Background {number}', { number: index + 1 }) : t('More information')));
    return `<small>${t(item.state)} · ${where}</small><h2>${t(item.topic)}</h2><b>${t(item.short)}</b><p>${t(item.details)}</p>${links}`;
  },
  report({ item }) {
    return `<small>${monthName(item.month)} · ${t(item.topic)}</small><h2>${t(item.place)}</h2><b>${t(item.short)}</b><p>${t(item.details)}</p><small>${t('These reports do not confirm a monthly universal payment tied to prices.')}</small><p>${backgroundLinks(item.sources, t('Source'), () => t('Background'))}</p>`;
  },
};

function showDetails() {
  const step = STEPS[shownStep];
  if (step.item?.topic === 'Pole drift') showPoles();
  else if (step.item?.topic === 'Space weather') showSpaceWeather();
  else openCard(DETAILS[step.kind](step));
}

const backToSpaceWeather = () => `<button type="button" data-action="spaceWeather">${t('Back')}</button>`;

function showSpaceWeather() {
  changeCard(`<h2>${t('Space weather')}</h2><small>NOAA · ${worldTime(spaceWeather.date)}</small><p>${spaceConditions()}</p><small>${t('Zero means below storm level. Strong solar storms can affect radio and satellite navigation. Solar radiation here measures particles in space. It does not measure your personal exposure.')}</small>
    <div class="brief"><button type="button" data-action="poles"><b>${t('Magnetic poles')}</b>${t('Drift and reversal')}</button><button type="button" data-action="effects"><b>${t('Life on Earth')}</b>${t('Sea, weather and clocks')}</button></div>${sourceLink('noaa', t('Latest NOAA report'))} · ${sourceLink('scales', t('Readings'))}`);
}

function showPoles() {
  changeCard(`<h2>${t('Moving magnetic poles')}</h2><small>${t('NOAA · December 2026 · Average since 2025')}</small><p>${t('North · 33 km per year')}</p><div class="bar"><i style="width:94%;background:${COLOURS.blue}"></i></div><p>${t('South · 9 km per year')}</p><div class="bar"><i style="width:26%;background:${COLOURS.purple}"></i></div>
    <p>${t('Speed tells us how fast a pole moves. Neither speed shows a sudden surge in this report. The model expects north to slow gradually.')}</p><p>${t('Earth’s field is weaker over part of the South Atlantic. The weak area has moved west. Drift alone cannot tell us when the poles will swap.')}</p>${sourceLink('x2', t('NOAA field report'))} · ${sourceLink('rev', t('USGS on reversals'))} ${backToSpaceWeather()}`);
}

function showEffects() {
  changeCard(`<h2>${t('What changes on Earth?')}</h2><p><b>${t('Ocean.')}</b> ${t('A storm in space can disrupt ship navigation and radio. Wind, tides and differences in water density drive currents.')}</p><p><b>${t('Weather.')}</b> ${t('Magnetic storms can light up the sky with auroras. Pole drift does not predict local rain, heat or storms.')}</p><p><b>${t('Time zones.')}</b> ${t('Governments set local clock rules. Magnetic poles moving do not change your time zone. A satellite signal problem can affect GPS timing.')}</p>${sourceLink('sea', t('Ocean'))} · ${sourceLink('mag', t('Satellites'))} · ${sourceLink('nasa', t('Climate'))} · ${sourceLink('time', t('Clocks'))} ${backToSpaceWeather()}`);
}

/* The list of country reports. The numbers are places in HEADLINES. */
const REPORT_GROUPS = [
  { name: t('Digital ID'), reports: [0, 5, 9, 13] }, { name: t('Social credit'), reports: [4] },
  { name: t('Ride prices'), reports: [6, 7] }, { name: t('Basic income'), reports: [10] },
  { name: t('Payments tied to costs'), reports: [2, 3, 12] }, { name: t('Grocery support'), reports: [1, 8] },
];

function listReports() {
  const groups = REPORT_GROUPS.map(({ name, reports }) => {
    const buttons = reports.map((number) => `<button type="button" style="padding:4px" data-action="countryReport" data-argument="${number}">${t(HEADLINES[number].place)}</button>`);
    return `<div><b>${name}</b>${buttons.join(' ')}</div>`;
  });
  changeCard(`<button type="button" data-action="replayJourney">${t('Replay the AI journey')}</button><h2>${t('Country reports · 2026')}</h2><small>${t('Selected examples. Tap a place to see it on the map.')}</small><div class="brief">${groups.join('')}</div><small>${t('No report here confirms universal payments that automatically change every month with prices.')}</small>`);
}

function showReport(number) {
  playAfterCard = false;
  closeCard();
  showStep(FIRST_REPORT + Number(number));
}

function replayJourney() {
  playAfterCard = false;
  closeCard();
  elapsed = FIRST_JOURNEY * STEP_LENGTH_MS;
  paint();
  setMoving(!motionIsReduced());
}

function repaintSpaceWeather() {
  if (STEPS[shownStep]?.item?.topic !== 'Space weather') return;
  shownStep = -1;
  paint();
}

async function readSpaceWeather() {
  const response = await fetch(SOURCES.scales, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(NEWS_WAIT_MS) });
  const [today] = await response.json();
  const date = new Date(`${today.DateStamp}T${today.TimeStamp}Z`);
  const isNew = date >= spaceWeather.date && date.getTime() <= Date.now() + NEWS_EVERY_MS;
  // Each level is one digit from 0 to 5.
  const levels = ['S', 'G', 'R'].map((name) => today[name].Scale);
  if (!isNew || !levels.every((level) => /^[0-5]$/.test(level))) return;
  const [S, G, R] = levels.map(Number);
  spaceWeather = { date, S, G, R };
  repaintSpaceWeather();
}

function refreshSpaceWeather() {
  // Without NOAA the page keeps the last values it knows, with their date.
  readSpaceWeather().catch(() => {});
}

/** Starts the stories. "countryPlaces" says where each country is on the map. */
export function startJourney(countryPlaces) {
  // Number() makes sure that only numbers reach the drawings.
  places = Object.fromEntries(Object.entries(countryPlaces).map(([name, place]) => [name, place.map(Number)]));
  byId('runFlow').onclick = () => setMoving(!moving);
  byId('prev').onclick = () => showStep(shownStep - 1);
  byId('next').onclick = () => showStep(shownStep + 1);
  byId('period').onclick = showDetails;
  byId('news').onclick = listReports;
  byId('space').onclick = showSpaceWeather;
  document.addEventListener('visibilitychange', () => { lastFrameTime = 0; });
  whenCardOpens(() => {
    playAfterCard = moving;
    setMoving(false);
  });
  whenCardCloses(() => {
    if (playAfterCard) setMoving(true);
    playAfterCard = false;
  });
  paint();
  setMoving(moving);
  refreshSpaceWeather();
  setInterval(() => { if (!document.hidden) refreshSpaceWeather(); }, NEWS_EVERY_MS);
}

/** The buttons of this file. atlas.js runs the one named in data-action. */
export const journeyActions = {
  spaceWeather: showSpaceWeather, poles: showPoles, effects: showEffects, countryReport: showReport, replayJourney,
};
