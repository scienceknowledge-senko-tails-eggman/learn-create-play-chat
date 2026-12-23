/*
 * Home Pillar — Free plan meter
 * What it does: Shows everyone how much of the free GitHub and Vercel plans the site uses. Each card flips over to show simple options for when they are not enough.
 * Branch: main
 * Connects to: ./index.html, ./i18n.js, api/plan-usage.mjs
 */
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';

const USAGE_URL = './usage/live';
const REFRESH_MS = 5 * 60 * 1000;
const COUNT_UP_MS = 1200;
const FETCH_TIMEOUT_MS = 15000;

// Prices and limits checked in December 2026. Keep them short and plain.
const BIGGER_OPTIONS = {
  github: [
    { kind: 'Stay free', name: 'Clear old build caches', cost: 'Free', detail: 'Delete caches we no longer need so the 10 GB build cache has room again.' },
    { kind: 'Upgrade', name: 'GitHub Pro', cost: '$4 a month', detail: 'Lets us pay for build cache over 10 GB, and adds more minutes for private projects.' },
    { kind: 'Move', name: 'GitLab or Codeberg', cost: 'Free plans', detail: 'Other Git hosts with their own free limits. Moving means new build scripts.' },
  ],
  vercel: [
    { kind: 'Upgrade', name: 'Vercel Pro', cost: '$20 a month', detail: '10 times more: 10 million requests and 1 TB of data each month, and far more deployments a day. Nothing pauses at the limit; extra use is billed.' },
    { kind: 'Move free', name: 'Cloudflare Workers', cost: 'Free plan', detail: 'Unlimited data for pages and files, and 100,000 server calls a day. Moving means new server code.' },
    { kind: 'Move', name: 'Render or Oracle Cloud', cost: 'Free tiers or paid', detail: 'The project already has render.yaml and an Oracle Cloud set-up, but they need more upkeep.' },
  ],
};

const CARDS = [
  { key: 'github', title: 'GitHub Free plan', hint: 'Code, builds, and app downloads' },
  { key: 'vercel', title: 'Vercel Hobby plan', hint: 'The website and its server code', footnote: 'Other bars count the last 30 days. The site pauses if any of them reaches 100%.' },
];

// Text is translated here, so callers can pass plain English.
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = t(text);
  return element;
}

function levelFor(percent) {
  if (percent >= 90) return 'high';
  if (percent >= 70) return 'medium';
  return 'low';
}

const compactNumber = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const smallNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

function formatAmount(value, unit) {
  if (unit === 'GB' && value > 0 && value < 0.1) return `${smallNumber.format(value * 1024)} MB`;
  const number = value >= 10000 ? compactNumber.format(value) : smallNumber.format(value);
  return unit ? `${number} ${unit}` : number;
}

function formatUsedOfLimit(row) {
  const used = formatAmount(row.used, row.unit);
  const limit = formatAmount(row.limit, row.unit);
  const sameUnit = row.unit && used.endsWith(` ${row.unit}`);
  return t('{used} of {limit}', { used: sameUnit ? used.slice(0, -row.unit.length - 1) : used, limit });
}

function formatPercent(percent) {
  if (percent >= 100) return t('Full');
  if (percent > 0 && percent < 1) return '<1%';
  return `${Math.round(percent)}%`;
}

function formatTime(moment) {
  return new Date(moment).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function countUp(label, target) {
  if (motionIsReduced()) {
    label.textContent = formatPercent(target);
    return;
  }
  const start = performance.now();
  const step = now => {
    const progress = Math.min(1, (now - start) / COUNT_UP_MS);
    const eased = 1 - (1 - progress) ** 3;
    label.textContent = progress < 1 ? `${Math.round(target * eased)}%` : formatPercent(target);
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderRow(row) {
  const item = makeElement('li', 'usage-row');
  const top = makeElement('div', 'usage-row-top');
  top.append(makeElement('span', 'usage-row-name', row.name));
  if (row.unlimited) {
    top.append(makeElement('span', 'usage-row-percent', 'Unlimited'));
    item.append(top, makeElement('p', 'usage-row-note', row.note));
    item.classList.add('is-unlimited');
    return item;
  }
  const percentLabel = makeElement('span', 'usage-row-percent', '0%');
  top.append(percentLabel);

  const track = makeElement('div', 'usage-track');
  track.setAttribute('role', 'meter');
  track.setAttribute('aria-label', t(row.name));
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', String(Math.min(100, Math.round(row.percent))));
  track.setAttribute('aria-valuetext', t('{percent} used: {amount}', { percent: formatPercent(row.percent), amount: formatUsedOfLimit(row) }));
  const fill = makeElement('div', `usage-fill is-${levelFor(row.percent)}`);
  track.append(fill);

  let noteText = row.note ? `${formatUsedOfLimit(row)}. ${t(row.note)}` : formatUsedOfLimit(row);
  if (row.freesAt) noteText += ` ${t('By this count, a slot opens at {time} (Vercel’s own count can differ).', { time: formatTime(row.freesAt) })}`;
  const amounts = makeElement('p', 'usage-row-note', noteText);
  item.append(top, track, amounts);

  // Start empty, then grow so the bar visibly moves to the live value.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fill.style.width = `${Math.max(1.5, Math.min(100, row.percent))}%`;
    countUp(percentLabel, row.percent);
  }));
  return item;
}

function renderOptions(key) {
  const list = makeElement('ul', 'usage-options');
  for (const option of BIGGER_OPTIONS[key]) {
    const item = makeElement('li', 'usage-option');
    const top = makeElement('div', 'usage-option-top');
    top.append(makeElement('span', 'usage-option-kind', option.kind), makeElement('strong', '', option.name), makeElement('span', 'usage-option-cost', option.cost));
    item.append(top, makeElement('p', 'usage-row-note', option.detail));
    list.append(item);
  }
  return list;
}

function busiest(rows) {
  return rows.reduce((highest, row) => Math.max(highest, row.percent ?? 0), 0);
}

function renderCard(card, service) {
  const section = makeElement('section', 'usage-card');
  section.dataset.service = card.key;
  const heading = makeElement('div', 'usage-card-heading');
  const titles = makeElement('div');
  titles.append(makeElement('h3', '', card.title), makeElement('p', 'usage-card-hint', card.hint));
  const flipButton = makeElement('button', 'usage-flip-button', 'If we need more');
  flipButton.type = 'button';
  flipButton.setAttribute('aria-expanded', 'false');
  heading.append(titles, flipButton);

  const front = makeElement('div', 'usage-face');
  if (service?.available) {
    const top = busiest(service.rows);
    front.append(makeElement('p', `usage-card-summary is-${levelFor(top)}`, t('Busiest limit: {percent}', { percent: formatPercent(top) })));
    if (service.paused) {
      front.append(makeElement('p', 'usage-card-summary is-high', t('New deploys are paused by Vercel: "{reason}" The live site keeps working.', { reason: service.paused })));
    }
    const list = makeElement('ul', 'usage-rows');
    list.append(...service.rows.map(renderRow));
    front.append(list);
    if (card.footnote) front.append(makeElement('p', 'usage-row-note usage-card-footnote', card.footnote));
  } else {
    front.append(makeElement('p', 'usage-row-note', 'Live numbers are not connected right now.'));
  }

  const back = makeElement('div', 'usage-face is-back');
  back.hidden = true;
  back.append(makeElement('p', 'usage-card-summary', 'Bigger options, if this plan ever runs out:'), renderOptions(card.key));

  const faceId = `usage-options-${card.key}`;
  back.id = faceId;
  flipButton.setAttribute('aria-controls', faceId);
  flipButton.addEventListener('click', () => {
    const showBack = back.hidden;
    back.hidden = !showBack;
    front.hidden = showBack;
    flipButton.textContent = t(showBack ? 'Back to usage' : 'If we need more');
    flipButton.setAttribute('aria-expanded', String(showBack));
    section.classList.remove('is-flipping');
    void section.offsetWidth;
    section.classList.add('is-flipping');
  });

  section.append(heading, front, back);
  return section;
}

function renderMeter(root, summary) {
  const openCards = [...root.querySelectorAll('.usage-flip-button[aria-expanded="true"]')]
    .map(button => button.closest('.usage-card')?.dataset.service);
  root.replaceChildren();
  const header = makeElement('div', 'usage-meter-header');
  const titles = makeElement('div');
  titles.append(
    makeElement('h2', '', 'How much of the free plans we use'),
    makeElement('p', 'usage-card-hint', 'The whole site runs on free plans. These live bars show everyone how close we are to each limit.'),
  );
  const updated = makeElement('p', 'usage-updated');
  const liveDot = makeElement('span', 'usage-live-dot');
  liveDot.setAttribute('aria-hidden', 'true');
  updated.append(liveDot, document.createTextNode(
    t('Live · updated {time}', { time: formatTime(summary.updatedAt) }),
  ));
  header.append(titles, updated);
  const cards = makeElement('div', 'usage-cards');
  for (const card of CARDS) {
    const element = renderCard(card, summary[card.key]);
    if (openCards.includes(card.key)) element.querySelector('.usage-flip-button').click();
    cards.append(element);
  }
  root.append(header, cards);
}

async function loadSummary() {
  const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined;
  const response = await fetch(USAGE_URL, { headers: { Accept: 'application/json' }, ...(signal ? { signal } : {}) });
  if (!response.ok) throw new Error(`Usage request failed (${response.status})`);
  return response.json();
}

function startMeter() {
  const root = document.querySelector('[data-usage-meter]');
  if (!root) return;
  let timer = 0;
  let lastRefresh = 0;
  const refresh = async () => {
    lastRefresh = Date.now();
    try {
      renderMeter(root, await loadSummary());
    } catch {
      // Keep the last good numbers. With none yet (offline, or a host without the usage API), stay hidden.
      const updated = root.querySelector('.usage-updated');
      if (updated) updated.lastChild.textContent = t('Could not refresh · showing the last numbers');
    }
  };
  const schedule = () => {
    clearInterval(timer);
    if (document.visibilityState === 'visible') timer = setInterval(refresh, REFRESH_MS);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastRefresh > 60 * 1000) void refresh();
    schedule();
  });
  void refresh();
  schedule();
}

// Wait until the page has loaded so the meter never slows down the first view.
if (document.readyState === 'complete') {
  setTimeout(startMeter, 0);
} else {
  window.addEventListener('load', () => setTimeout(startMeter, 0), { once: true });
}
