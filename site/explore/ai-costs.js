/*
 * Explore — AI Guide, tab 5: my costs
 * What it does: Adds up what someone pays for AI each month, warns about two things that do the same, and keeps a limit.
 * Branch: main
 * Connects to: ./ai-guide.js, ./ai-facts.js, ./ai-record.js, ./ai-tools.json
 */
import { t } from './i18n.js';
import { makeButton, makeElement } from './page-parts.js';
import { findOverlaps, monthlyTotal, yearlyTotal } from './ai-facts.js';
import { money } from './ai-parts.js';

const OTHER = 'other';

function field(label, input) {
  const part = makeElement('label', undefined, 'ai-field');
  part.append(makeElement('span', label), input);
  return part;
}

function numberInput() {
  const input = makeElement('input');
  input.type = 'number';
  input.min = '0';
  input.max = '100000';
  input.step = '0.01';
  input.inputMode = 'decimal';
  return input;
}

function bigNumber(label, words) {
  const tile = makeElement('div', undefined, 'ai-number');
  tile.append(makeElement('span', label), makeElement('strong', words));
  return tile;
}

export function showCosts(panel, { facts, memory }) {
  const { record } = memory;
  const paidPlans = facts.tools
    .flatMap((tool) => tool.plans.filter((plan) => plan.price > 0).map((plan) => ({ tool: tool.id, name: `${tool.name} · ${plan.name}`, price: plan.price })))
    .sort((left, right) => left.name.localeCompare(right.name, 'en'));
  const overview = makeElement('div');
  overview.setAttribute('aria-live', 'polite');

  function costRow(cost, position, highest) {
    const row = makeElement('li', undefined, 'ai-brain ai-cost');
    const track = makeElement('span', undefined, 'ai-bar');
    track.setAttribute('aria-hidden', 'true');
    track.style.setProperty('--share', `${cost.price / highest * 100}%`);
    const remove = makeButton('×', () => {
      memory.removeCost(position);
      showOverview();
    }, 'ai-remove');
    remove.setAttribute('aria-label', t('Remove {name}', { name: cost.name }));
    row.append(makeElement('strong', cost.name, 'ai-brain-name'), track, makeElement('span', money(cost.price), 'ai-brain-price'), remove);
    return row;
  }

  function limitWords(total) {
    if (!record.limit) return '';
    const difference = record.limit - total;
    if (difference >= 0) return t('✓ You are {amount} below your limit.', { amount: money(difference) });
    return t('⚠ You are {amount} above your limit.', { amount: money(-difference) });
  }

  function showOverview() {
    const total = monthlyTotal(record.costs);
    const numbers = makeElement('div', undefined, 'ai-numbers');
    numbers.append(bigNumber(t('Each month'), money(total)), bigNumber(t('Each year'), money(yearlyTotal(record.costs))));
    if (!record.costs.length) {
      overview.replaceChildren(numbers, makeElement('p', t('Nothing here yet. If you only use free plans, that is perfect.')));
      return;
    }
    const highest = Math.max(...record.costs.map((cost) => cost.price), 1);
    const list = makeElement('ul', undefined, 'ai-brains');
    list.append(...record.costs.map((cost, position) => costRow(cost, position, highest)));
    const hints = findOverlaps(record.costs, facts.tools).map(({ first, second, job }) => makeElement('p',
      t('{first} and {second} can do the same: {job}. Maybe one is enough.', { first: first.name, second: second.name, job: t(facts.jobs[job]) }), 'ai-care'));
    const words = limitWords(total);
    overview.replaceChildren(numbers, ...(words ? [makeElement('p', words, 'ai-limit')] : []), list, ...hints);
  }

  function addForm() {
    const form = makeElement('form', undefined, 'ai-filters');
    const choice = makeElement('select');
    paidPlans.forEach((plan, position) => choice.add(new Option(`${plan.name} (${money(plan.price)})`, String(position))));
    choice.add(new Option(t('Something else'), OTHER));
    const name = makeElement('input');
    name.maxLength = 60;
    const price = numberInput();
    const nameField = field(t('Name'), name);
    const priceField = field(t('Dollars each month'), price);
    function showFields() {
      const isOther = choice.value === OTHER;
      nameField.hidden = !isOther;
      priceField.hidden = !isOther;
      name.required = isOther;
      price.required = isOther;
    }
    choice.addEventListener('change', showFields);
    showFields();
    const add = makeElement('button', t('Add'), 'primary');
    form.append(field(t('What do you pay for?'), choice), nameField, priceField, add);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const cost = choice.value === OTHER ? { name: name.value, price: Number(price.value) } : paidPlans[Number(choice.value)];
      if (!memory.addCost(cost)) return;
      name.value = '';
      price.value = '';
      showOverview();
    });
    return form;
  }

  const limit = numberInput();
  if (record.limit) limit.value = String(record.limit);
  limit.addEventListener('input', () => {
    memory.setLimit(Number(limit.value));
    showOverview();
  });
  panel.replaceChildren(
    makeElement('h2', t('What does AI cost me?')),
    makeElement('p', t('Add only what you pay for. This list stays on your device. Nobody else can see it.')),
    addForm(), overview, field(t('My limit for each month, in dollars'), limit),
  );
  showOverview();
}
