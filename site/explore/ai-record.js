/*
 * Explore — AI Guide record
 * What it does: Remembers ticked tasks, the place where someone paused, their note and their costs. Only on this device.
 * Branch: main
 * Connects to: ./ai-steps.js, ./ai-costs.js, ./learning-record.js
 */
const STORAGE_KEY = 'one-step:ai-guide';
const LONGEST_NAME = 60;
const HIGHEST_PRICE = 100_000;

const isPrice = (price) => Number.isFinite(price) && price >= 0 && price <= HIGHEST_PRICE;
const isCost = (cost) => typeof cost?.name === 'string' && isPrice(cost.price);

/** Damaged or old data becomes an empty record. */
export function readAiRecord(storage) {
  let saved = {};
  try {
    saved = JSON.parse(storage.getItem(STORAGE_KEY)) || {};
  } catch {
    // Blocked or damaged storage starts an empty record.
  }
  return {
    ticks: new Set(Array.isArray(saved.ticks) ? saved.ticks.filter((tick) => typeof tick === 'string') : []),
    plan: typeof saved.plan === 'string' ? saved.plan : '',
    note: typeof saved.note === 'string' ? saved.note : '',
    costs: Array.isArray(saved.costs) ? saved.costs.filter(isCost) : [],
    limit: isPrice(saved.limit) ? saved.limit : 0,
  };
}

export function makeAiRecord(storage) {
  const record = readAiRecord(storage);

  function save() {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ ...record, ticks: [...record.ticks] }));
    } catch {
      // The record still works until the page closes.
    }
  }

  return {
    record,
    tick(name, isOn) {
      if (isOn) record.ticks.add(name);
      else record.ticks.delete(name);
      save();
    },
    openPlan(id) {
      if (record.plan !== id) record.note = '';
      record.plan = id;
      save();
    },
    restartPlan(id) {
      for (const tick of record.ticks) if (tick.startsWith(id + ':')) record.ticks.delete(tick);
      record.note = '';
      save();
    },
    writeNote(note) {
      record.note = note;
      save();
    },
    addCost({ name, price, tool = '' }) {
      const cost = { name: name.trim().slice(0, LONGEST_NAME), price, tool };
      if (!cost.name || !isCost(cost)) return false;
      record.costs.push(cost);
      save();
      return true;
    },
    removeCost(position) {
      record.costs.splice(position, 1);
      save();
    },
    setLimit(limit) {
      record.limit = isPrice(limit) ? limit : 0;
      save();
    },
  };
}
