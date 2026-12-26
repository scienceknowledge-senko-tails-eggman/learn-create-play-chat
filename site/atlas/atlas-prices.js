/*
 * World Atlas — AI and prices
 * What it does: Shows an imagined future for one country, and a price lab where every setting can change.
 * Branch: main
 * Connects to: ./atlas.js, ./atlas-card.js, ./atlas-stories.js, ./atlas-format.js, ../shared/i18n.js
 */
import { byId, changeCard, drawContent, sourceLink, whenCardCloses } from './atlas-card.js';
import { formatNumber } from './atlas-format.js';
import { EVIDENCE, PRODUCTS } from './atlas-stories.js';
import { t } from './i18n.js';

const FIRST_YEAR = 2026;
const LAST_YEAR = 2040;
const YEAR_LENGTH_MS = 1300;
// Both estimates grow by this many percentage points each imagined year.
const AI_GROWTH = 3;
const WORLD_AI_USE = 18.8;
const MOST_CREDITS = { income: 210, price: 140, left: 170 };

let place = 'Bahrain';
let localAiUse; // atlas.js sets this before any card can open
let year = FIRST_YEAR;
let clock = null;
let productNumber = 0;

/** Gives this file the way to look up how many people in a country use AI. */
export function readAiUseWith(lookUp) {
  localAiUse = lookUp;
}

export function choosePlace(name) {
  place = name;
}

function stopYears() {
  clearInterval(clock);
  clock = null;
}

function button(action, words, more = '') {
  return `<button type="button" data-action="${action}" ${more}>${words}</button>`;
}

function arrowButton(action, label, arrow) {
  return button(action, arrow, `aria-label="${label}"`);
}

/* An imagined future */

export function showOutlook(name = place) {
  place = name;
  year = FIRST_YEAR;
  stopYears();
  changeCard(`<section class="lab combined"><strong>${t('{place} · What if?', { place: t(place) })}</strong>
    <div class="yearline"><button type="button" id="goYears" data-action="playFuture"></button><input type="range" min="${FIRST_YEAR}" max="${LAST_YEAR}" value="${FIRST_YEAR}" aria-label="${t('Scenario year')}" id="projection"><output id="stamp"></output></div>
    <div id="race"></div>
    <div class="split">${arrowButton('previousExample', t('Previous product'), '‹')}<b id="sameProduct"></b>${arrowButton('nextExample', t('Next product'), '›')}</div>
    <div id="people"></div>
    <div class="split">${button('outlookNotes', t('How it works'))}${button('priceLab', t('Customize prices'))}</div></section>`);
  drawYear();
}

function aiTrack(title, share) {
  const amount = share == null ? t('Unknown') : formatNumber(share, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  return `<div class="aiTrack"><span>${title}</span><div class="meter"><i style="background:#2770be;width:${share ?? 0}%"></i></div><b>${amount}</b></div>`;
}

function creditCell(amount, most, colour) {
  const width = Math.min(100, 100 * Math.abs(amount) / most);
  return `<span style="color:${colour}">${amount}<div class="meter"><i style="background:${colour};width:${width}%"></i></div></span>`;
}

function drawYear() {
  const yearsAhead = year - FIRST_YEAR;
  const today = localAiUse(place);
  const local = today == null ? null : Math.min(100, today + AI_GROWTH * yearsAhead);
  const world = Math.min(100, WORLD_AI_USE + AI_GROWTH * yearsAhead);
  byId('projection').value = year;
  byId('stamp').textContent = year;
  byId('goYears').textContent = clock ? t('Pause') : t('Play');
  const source = yearsAhead ? t('AI use · Imagined growth') : t('AI use · June 2026 estimates');
  drawContent(byId('race'), `<small>${source}</small>${aiTrack(t('Local'), local)}${aiTrack(t('World'), world)}`);

  const product = PRODUCTS[productNumber];
  byId('sameProduct').textContent = t(product.name);
  const adoption = (local ?? world) / 100;
  const inflation = 1 + 0.025 * yearsAhead;
  const support = Math.round(40 * inflation + 10 * adoption);
  // "exposure" is how much work AI takes away (or adds). "band" is a price cut or a price rise.
  const buyers = [
    { name: t('Maya'), role: t('New worker'), wage: 28, exposure: 1.3, band: -1 },
    { name: t('Sam'), role: t('Skilled worker'), wage: 66, exposure: 0.5, band: 0 },
    { name: t('Noor'), role: t('Owner'), wage: 120, exposure: -0.6, band: 1 },
  ];
  let sales = 0;
  let units = 0;
  const rows = buyers.map((buyer) => {
    const income = Math.round(buyer.wage * (1 - buyer.exposure * adoption * 0.55)) + support;
    const price = Math.round(product.price * inflation * (1 - 0.38 * adoption) * (1 + buyer.band * 0.13));
    const left = income - price;
    if (left >= 0) {
      sales += price;
      units++;
    }
    return `<span>${buyer.name}<small>${buyer.role}</small></span>${creditCell(income, MOST_CREDITS.income, '#2460b1')}${creditCell(price, MOST_CREDITS.price, '#a95714')}${creditCell(left, MOST_CREDITS.left, left < 0 ? '#b42742' : '#09745b')}`;
  });
  const costs = Math.round(product.cost * inflation * (1 - 0.48 * adoption)) * units;
  const notes = [today == null ? t('World pace used.') : '', t('Negative means short. Only affordable sales count.')];
  drawContent(byId('people'), `<small>${t('Imagined monthly credits · Includes {support} for everyone', { support })}</small>
    <div class="ledger"><b>${t('Buyer')}</b><b>${t('Income')}</b><b>${t('Price')}</b><b>${t('Left over')}</b>${rows.join('')}</div>
    <div class="seller"><b>${t('Seller · {units} sales', { units })}</b><span>${t('In {amount}', { amount: sales })}</span><span>${t('Cost {amount}', { amount: costs })}</span><b>${t('Left {amount}', { amount: sales - costs })}</b></div>
    <small>${notes.join(' ')}</small>`);
}

function playFuture() {
  if (clock) {
    stopYears();
    drawYear();
    return;
  }
  if (year === LAST_YEAR) year = FIRST_YEAR;
  clock = setInterval(() => {
    year++;
    if (year === LAST_YEAR) stopYears();
    drawYear();
  }, YEAR_LENGTH_MS);
  drawYear();
}

export function chooseFutureYear(chosen) {
  stopYears();
  year = chosen;
  drawYear();
}

function changeExample(direction) {
  productNumber = (productNumber + direction + PRODUCTS.length) % PRODUCTS.length;
  drawYear();
}

function showOutlookNotes() {
  stopYears();
  const { ai, payment } = EVIDENCE[place] || {};
  const aiNote = ai ? sourceLink(ai[1], t(ai[0])) : t('AI use is one clue, not a date for full adoption.');
  const paymentNote = payment ? `${t(payment[0])} ${sourceLink(payment[1], t('Source'))}` : t('Universal income status unverified.');
  const estimates = t('{local} and {world} estimates cover working-age people. After June 2026 both rise by 3 percentage points a year in this example. No confirmed rollout date.', {
    local: sourceLink('figures', t('Local')), world: sourceLink('globalAI', t('World')),
  });
  changeCard(`<div class="lab"><h2>${t(place)}</h2><p>${aiNote} · ${paymentNote}</p><p>${estimates}</p>
    <p>${t('Every buyer gets 40 credits plus cost and AI adjustments. As AI spreads, Maya loses more work than Sam. Noor earns more from ownership. These are invented examples.')}</p>
    <p>${t('Prices rise 2.5% per year before automation savings. Maya gets 13% off and Noor pays 13% extra. The seller pays less to produce each unit. These rules are guesses, not local prices or a fairness recommendation.')}</p>
    ${button('outlook', t('Replay from 2026'))}</div>`);
}

/* Price lab */

const ACCESS = ['Buy once', 'Monthly', 'Pay per use', 'Sponsored'];
const SPONSORED = ACCESS.indexOf('Sponsored');
// Each setting steps through its choices. The number says which one is on.
const choices = { account: 1, score: 1, effort: 1, experience: 1, soon: 2, later: 1, rule: 0, access: 0 };
let extraCosts = 0;
let sellerView = false;

function settingWords() {
  const fit = [t('Poor'), t('Fair'), t('Great')];
  return {
    account: [t('Debt'), t('Zero'), t('Savings')],
    score: [t('Low'), t('Neutral'), t('High')],
    effort: [t('Setback'), t('Steady'), t('Progress')],
    experience: [t('New'), t('Some'), t('Skilled')],
    soon: fit,
    later: fit,
    rule: [t('Better fit costs less'), t('Better fit costs more')],
    access: ACCESS.map((words) => t(words)),
  };
}

function openPriceLab() {
  stopYears();
  changeCard(`<section class="lab"><nav>${button('outlook', t(place), 'aria-pressed="false"')}${button('priceLab', t('Price lab'), 'aria-pressed="true"')}</nav><div id="offer"></div></section>`);
  showProduct(productNumber);
}

function showProduct(number) {
  productNumber = (number + PRODUCTS.length) % PRODUCTS.length;
  choices.access = ACCESS.indexOf(PRODUCTS[productNumber].access);
  drawOffer();
}

function changeSetting(name) {
  choices[name] = (choices[name] + 1) % settingWords()[name].length;
  drawOffer();
}

function workOutOffer() {
  const product = PRODUCTS[productNumber];
  // Monthly is one eighth of the price, and one use is one twentieth. Both round up.
  const base = [product.price, Math.ceil(product.price / 8), Math.ceil(product.price / 20), product.price][choices.access];
  const cost = Math.ceil(base * product.cost / product.price);
  const changes = {
    livingCosts: extraCosts * 2,
    fit: (choices.soon + choices.later - 2) * (choices.rule ? 1 : -1) * 10,
    balance: (choices.account - 1) * 10,
    score: (1 - choices.score) * 5,
    experience: (1 - choices.experience) * 5,
    effort: (1 - choices.effort) * 5,
  };
  const percent = Object.values(changes).reduce((total, change) => total + change, 100);
  const quote = Math.round(base * percent / 100);
  const price = choices.access === SPONSORED ? 0 : quote;
  const start = [-70, 0, 70][choices.account];
  const payment = 40 + (choices.score - 1) * 10 + (choices.effort - 1) * 10 + extraCosts;
  return { base, cost, changes, quote, price, start, payment, end: start + payment - price };
}

function accessWords(product) {
  const oneUse = { Electricity: t('One energy unit'), 'AI / API': t('One AI request') }[product.name] || t('One use');
  return [t('One purchase'), t('One month'), oneUse, t('Sponsored access')][choices.access];
}

function resultWords(offer) {
  if (offer.end < 0) return t('Short by {amount}. No automatic loan.', { amount: -offer.end });
  return choices.access === SPONSORED ? t('Sponsor covers the price.') : t('Balance after this purchase.');
}

function offerNote(product, offer) {
  const twoTips = (first, second) => t('{first}. {second}.', { first: t(first), second: t(second) });
  if (sellerView) {
    const money = t('Seller receives {quote} · Cost {cost} · Left {left}', { quote: offer.quote, cost: offer.cost, left: offer.quote - offer.cost });
    return `<b>${money}</b><br>${twoTips(product.make, product.reuse)}`;
  }
  const fit = [t('Weak fit'), t('Limited fit'), t('Mixed fit'), t('Good fit'), t('Strong fit')][choices.soon + choices.later];
  return `<b>${fit}</b> · ${twoTips(product.test, product.reuse)}`;
}

function drawOffer() {
  const product = PRODUCTS[productNumber];
  const offer = workOutOffer();
  const words = settingWords();
  const setting = (name, label) => button('setting', `<small>${label}</small><b>${words[name][choices[name]]}</b>`, `data-argument="${name}"`);
  const amount = (label, credits, colour = 'inherit') => `<span>${label}<b style="color:${colour}">${credits}</b></span>`;
  drawContent(byId('offer'), `<small>${t('WHAT IF · Imaginary credits · Tap any setting')}</small>
    <div class="split">${arrowButton('previousProduct', t('Previous product'), '‹')}${button('products', `<strong>${t(product.name)}</strong> · ${productNumber + 1}/${PRODUCTS.length}`)}${arrowButton('nextProduct', t('Next product'), '›')}</div>
    <div class="choices">${setting('account', t('Start'))}${setting('score', t('Social score'))}${setting('effort', t('Progress'))}${setting('experience', t('Experience'))}${setting('soon', t('Fit now'))}${setting('later', t('Fit later'))}</div>
    <div class="choices two">${setting('rule', t('Price rule'))}${setting('access', t('Access'))}</div>
    ${button('livingCosts', extraCosts ? t('Living costs · High (+20%) · payment +10') : t('Living costs · Normal'))}
    <div class="amounts">${amount(t('Start'), offer.start)}${amount(t('Payment'), '+' + offer.payment)}${amount(t('You pay'), offer.price)}${amount(t('Left over'), offer.end, offer.end < 0 ? '#ac3525' : '#087858')}</div>
    <small>${accessWords(product)} · ${resultWords(offer)}</small>
    <div class="split">${button('otherSide', sellerView ? t('Buyer view') : t('Seller view'))}${button('receipt', t('Why this price?'))}</div>
    <div class="note">${offerNote(product, offer)}</div>
    <small>${t('Illustration only. A score can penalise hardship. The shared base stays equal. The extra or cut is conditional.')}</small>`);
}

function listProducts() {
  const buttons = PRODUCTS.map((product, number) => button('product', t(product.name), `data-argument="${number}"`));
  drawContent(byId('offer'), `<h2>${t('What are you comparing?')}</h2><div class="choices two">${buttons.join('')}</div>`);
}

function showReceipt() {
  const { base, changes, payment, price, quote, start } = workOutOffer();
  const parts = [
    [t('Living costs'), changes.livingCosts], [t('Fit now and later'), changes.fit], [t('Starting balance'), changes.balance],
    [t('Social score'), changes.score], [t('Previous experience'), changes.experience], [t('Time and effort'), changes.effort],
  ];
  const lines = parts.map(([label, percent]) => `<div class="split">${label}<b>${percent > 0 ? '+' : ''}${percent}%</b></div>`);
  const income = t('Base 40 · Cost help {help} · Score {score} · Progress {progress}', {
    help: extraCosts, score: (choices.score - 1) * 10, progress: (choices.effort - 1) * 10,
  });
  drawContent(byId('offer'), `<h2>${t('Where the credits go')}</h2><small>${t('Invented rules for this example only')}</small>
    <div class="note"><b>${t('Monthly income · {amount}', { amount: payment })}</b><br>${income}<br>${t('Cash before buying · {amount}', { amount: start + payment })}</div>
    <div class="note"><b>${t('Starting price · {amount}', { amount: base })}</b>${lines.join('')}${t('Add the changes once, then round.')}<br><b>${t('Buyer {price} · Sponsor {sponsor} · Seller {quote}', { price, sponsor: quote - price, quote })}</b></div>
    <small>${t('Monthly means one eighth of the example purchase price, per use one twentieth. Both round up. Sponsored access still has a cost. A strong fit can earn a discount or attract a higher charge. None of these prices measure personal worth.')}</small>
    <p>${button('backToProduct', t('Back to product'))}</p>`);
}

whenCardCloses(stopYears);

/** The buttons of this file. atlas.js runs the one named in data-action. */
export const priceActions = {
  outlook: () => showOutlook(),
  outlookNotes: showOutlookNotes,
  playFuture,
  previousExample: () => changeExample(-1),
  nextExample: () => changeExample(1),
  priceLab: openPriceLab,
  previousProduct: () => showProduct(productNumber - 1),
  nextProduct: () => showProduct(productNumber + 1),
  products: listProducts,
  product: (number) => showProduct(Number(number)),
  setting: changeSetting,
  livingCosts: () => {
    extraCosts = extraCosts ? 0 : 10;
    drawOffer();
  },
  otherSide: () => {
    sellerView = !sellerView;
    drawOffer();
  },
  receipt: showReceipt,
  backToProduct: drawOffer,
};
