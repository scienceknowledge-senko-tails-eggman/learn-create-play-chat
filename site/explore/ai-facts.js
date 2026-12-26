/*
 * Explore — AI Guide sums
 * What it does: Filters the AI tools, adds up costs and counts finished steps. It never touches the page, so tests can run it.
 * Branch: main
 * Connects to: ./ai-tools.json, ./ai-lessons.json, ./ai-compare.js, ./ai-steps.js, ./ai-costs.js
 */
const TOKENS_PER_MILLION = 1_000_000;
// About 500 words. Companies cut words differently, so a page is roughly 670 to 860 tokens.
const TOKENS_PER_PAGE = 800;
const SMALL_PRICE = 25;
const MONTHS_PER_YEAR = 12;
const DAY = 24 * 60 * 60 * 1000;
const OLD_AFTER_DAYS = 60;

export const cheapestPaid = (tool) => tool.plans.map((plan) => plan.price).filter((price) => price > 0).sort((left, right) => left - right)[0];
export const hasFreePlan = (tool) => tool.plans.some((plan) => plan.price === 0);

const PRICE_FILTERS = {
  free: hasFreePlan,
  small: (tool) => hasFreePlan(tool) || cheapestPaid(tool) <= SMALL_PRICE,
};

/** An empty choice shows everything. The list is always in A–Z order, so no company comes first on purpose. */
export function filterTools(tools, { job = '', layer = '', price = '' }) {
  return tools
    .filter((tool) => !job || tool.jobs.includes(job))
    .filter((tool) => !layer || tool.layer === layer)
    .filter((tool) => !price || PRICE_FILTERS[price](tool))
    .sort((left, right) => left.name.localeCompare(right.name, 'en'));
}

/** What a brain in the cloud costs in dollars when it writes this many pages. */
export const writingPrice = (brain, pages) => brain.write * pages * TOKENS_PER_PAGE / TOKENS_PER_MILLION;

export const pricesAreOld = (checked, now) => now - Date.parse(checked) > OLD_AFTER_DAYS * DAY;

/* ---------- Steps ---------- */

/** The name of one tick box, like "first:0:2" for the third task of the first step. */
export const tickName = (plan, stepNumber, taskNumber) => [plan.id, stepNumber, taskNumber].join(':');

const ticksIn = (plan, stepNumber, ticks) =>
  plan.steps[stepNumber].do.filter((_, taskNumber) => ticks.has(tickName(plan, stepNumber, taskNumber))).length;

export const stepIsDone = (plan, stepNumber, ticks) => ticksIn(plan, stepNumber, ticks) === plan.steps[stepNumber].do.length;
export const doneSteps = (plan, ticks) => plan.steps.filter((_, stepNumber) => stepIsDone(plan, stepNumber, ticks)).length;

/** The first step that is not finished. A finished plan stays on its last step. */
export function nextStep(plan, ticks) {
  const open = plan.steps.findIndex((_, stepNumber) => !stepIsDone(plan, stepNumber, ticks));
  return open === -1 ? plan.steps.length - 1 : open;
}

/** Half a step still needs half of its minutes. */
export function minutesLeft(plan, ticks) {
  const minutes = plan.steps.reduce((sum, step, stepNumber) => {
    const share = 1 - ticksIn(plan, stepNumber, ticks) / step.do.length;
    return sum + step.minutes * share;
  }, 0);
  return Math.ceil(minutes);
}

/* ---------- Costs ---------- */

export const monthlyTotal = (costs) => costs.reduce((sum, cost) => sum + cost.price, 0);
export const yearlyTotal = (costs) => monthlyTotal(costs) * MONTHS_PER_YEAR;

/** Pairs of paid things on the same layer that do the same job, so one of them may be enough. */
export function findOverlaps(costs, tools) {
  const paid = tools.filter((tool) => costs.some((cost) => cost.tool === tool.id));
  return paid.flatMap((first, position) => paid.slice(position + 1)
    .filter((second) => second.layer === first.layer)
    .map((second) => ({ first, second, job: first.jobs.find((job) => second.jobs.includes(job)) }))
    .filter(({ job }) => job));
}
