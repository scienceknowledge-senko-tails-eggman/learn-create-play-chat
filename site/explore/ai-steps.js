/*
 * Explore — AI Guide, tab 4: my steps
 * What it does: Leads through a plan one step at a time, shows the time left, and remembers where someone paused.
 * Branch: main
 * Connects to: ./ai-guide.js, ./ai-facts.js, ./ai-record.js, ./ai-lessons.json
 */
import { t } from './i18n.js';
import { makeButton, makeElement, makePicture, moveFocusTo } from './page-parts.js';
import { doneSteps, minutesLeft, nextStep, stepIsDone, tickName } from './ai-facts.js';
import { difficulty } from './ai-parts.js';

const AREAS = [
  { id: 'personal', name: 'For yourself' },
  { id: 'work', name: 'For work' },
];
const minutes = (number) => t('{number} min', { number });

export function makeSteps(panel, { lessons, memory, onChange }) {
  const { record } = memory;
  let isInsideStep = false;
  const findPlan = (id) => lessons.plans.find((plan) => plan.id === id);

  function planCard(plan) {
    const finished = doneSteps(plan, record.ticks);
    const left = minutesLeft(plan, record.ticks);
    const card = makeButton('', () => openPlan(plan), 'ai-plan-card');
    const hardest = Math.max(...plan.steps.map((step) => step.effort));
    const state = left ? t('{done} of {all} steps · {number} min left', { done: finished, all: plan.steps.length, number: left }) : t('Finished ✓');
    card.append(makePicture(plan.picture), makeElement('strong', t(plan.name)), makeElement('span', t(plan.about)),
      makeElement('small', state), difficulty(hardest));
    return card;
  }

  function showPlans() {
    isInsideStep = false;
    const groups = AREAS.flatMap((area) => {
      const cards = makeElement('div', undefined, 'ai-cards');
      cards.append(...lessons.plans.filter((plan) => plan.area === area.id).map(planCard));
      return [makeElement('h3', t(area.name)), cards];
    });
    const title = makeElement('h2', t('Choose one plan'));
    panel.replaceChildren(title,
      makeElement('p', t('Every plan has 4 small steps. You can stop at any time. Everything you tick is saved on this device.')), ...groups);
    onChange();
    return title;
  }

  /* Four dots in a row, with words for screen readers. The current step is marked. */
  function stepRow(plan, current) {
    const row = makeElement('ol', undefined, 'ai-step-row');
    row.append(...plan.steps.map((step, position) => {
      const item = makeElement('li');
      const isDone = stepIsDone(plan, position, record.ticks);
      const button = makeButton('', () => openStep(plan, position), 'ai-step-dot');
      button.append(makeElement('b', isDone ? '✓' : String(position + 1)), makeElement('span', t(step.name)));
      if (isDone) button.append(makeElement('span', t('(finished)'), 'ai-hidden-words'));
      if (position === current) button.setAttribute('aria-current', 'step');
      item.append(button);
      return item;
    }));
    return row;
  }

  function taskList(plan, position, afterTick) {
    const list = makeElement('ul', undefined, 'ai-tasks');
    list.append(...plan.steps[position].do.map((task, number) => {
      const item = makeElement('li');
      const label = makeElement('label', undefined, 'ai-tick');
      const box = makeElement('input');
      box.type = 'checkbox';
      box.checked = record.ticks.has(tickName(plan, position, number));
      box.addEventListener('change', () => {
        memory.tick(tickName(plan, position, number), box.checked);
        afterTick();
      });
      label.append(box, makeElement('span', t(task)));
      item.append(label);
      return item;
    }));
    return list;
  }

  /* What comes after this step, so the link between two steps is never a guess. */
  function nextPart(plan, position) {
    const part = makeElement('div', undefined, 'ai-next');
    const next = plan.steps[position + 1];
    if (!stepIsDone(plan, position, record.ticks)) {
      const words = next ? t('Next step: {step} ({number} min). You do not need it yet.', { step: t(next.name), number: next.minutes }) : t('This is the last step.');
      part.append(makeElement('p', words));
      return part;
    }
    if (next) {
      part.append(makeElement('p', t('Well done. You can stop here, or go on.')),
        makeButton(t('Go on: {step} ({number} min)', { step: t(next.name), number: next.minutes }), () => openStep(plan, position + 1), 'primary'));
    } else {
      part.append(makeElement('p', minutesLeft(plan, record.ticks) ? t('This was the last step, but an earlier step is still open.') : t('The whole plan is finished. 🎉')),
        makeButton(t('Choose another plan'), () => moveFocusTo(showPlans()), 'primary'));
    }
    return part;
  }

  function pausePart(plan) {
    const pause = makeElement('details', undefined, 'ai-pause');
    const note = makeElement('textarea');
    note.rows = 2;
    note.maxLength = 300;
    note.value = record.note;
    note.addEventListener('input', () => {
      memory.writeNote(note.value);
      onChange();
    });
    const label = makeElement('label', undefined, 'ai-field');
    label.append(makeElement('span', t('A note for later: what were you doing?')), note);
    pause.append(makeElement('summary', t('⏸ Pause here')),
      makeElement('p', t('Your place is saved. You can close this page. Next time, a button at the top brings you back here.')), label,
      makeButton(t('Start this plan again from the beginning'), () => {
        memory.restartPlan(plan.id);
        openStep(plan, 0);
      }, 'tool-button'));
    return pause;
  }

  function openStep(plan, position) {
    memory.openPlan(plan.id);
    isInsideStep = true;
    const step = plan.steps[position];
    const title = makeElement('h3', t('Step {number} of {all}: {step}', { number: position + 1, all: plan.steps.length, step: t(step.name) }));
    const time = makeElement('p', undefined, 'ai-step-time');
    const dots = makeElement('div');
    const next = makeElement('div');
    function refresh() {
      const left = minutesLeft(plan, record.ticks);
      time.replaceChildren(makeElement('span', t('This step: {time}', { time: minutes(step.minutes) })),
        makeElement('span', t('Whole plan: {time} left', { time: minutes(left) })), difficulty(step.effort));
      dots.replaceChildren(stepRow(plan, position));
      next.replaceChildren(nextPart(plan, position));
      onChange();
    }
    const why = makeElement('p', undefined, 'ai-why');
    why.append(makeElement('strong', t('Why now?')), ' ', t(step.why));
    const done = makeElement('p', undefined, 'ai-done');
    done.append(makeElement('strong', t('You are finished when:')), ' ', t(step.done));
    const card = makeElement('article', undefined, 'ai-step');
    card.append(title, time, why, taskList(plan, position, refresh), done, next, pausePart(plan));
    panel.replaceChildren(makeButton(t('← All plans'), () => moveFocusTo(showPlans()), 'tool-button'),
      makeElement('h2', `${plan.picture} ${t(plan.name)}`), dots, card);
    refresh();
    moveFocusTo(title);
  }

  const openPlan = (plan) => openStep(plan, nextStep(plan, record.ticks));

  return {
    showPlans,
    isInsideStep: () => isInsideStep,
    /** The plan that someone started and did not finish yet, or nothing. */
    pausedPlan() {
      const plan = findPlan(record.plan);
      return plan && minutesLeft(plan, record.ticks) ? plan : null;
    },
    openPlan,
  };
}
