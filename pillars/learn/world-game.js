/*
 * Learn Pillar — World game rules
 * What it does: Runs the small game inside each topic world: goals, buttons, sliders and kind feedback.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./topic-worlds.js, ./learn-stage.js
 */

export const LEVELS = ['easy', 'medium', 'hard'];
export const levelNumber = (level) => Math.max(0, LEVELS.indexOf(level));

export const button = (id, label, options = {}) => ({ kind: 'button', id, label, ...options });
export const slider = (id, label, minimum, maximum, value, options = {}) => ({ kind: 'slider', id, label, minimum, maximum, value, step: 1, unit: '', ...options });

/*
 * `rules` needs: mission, win, controls() and act(id, value, tell).
 * `tell(text, tone, fields)` shows a message. `tell.win()` ends the game.
 */
export function makeGame(rules) {
  let solved = false;
  let listener = () => {};
  const tell = (text, tone = 'info', fields = {}) => listener({ text, tone, fields, solved });
  tell.win = () => {
    if (solved) return;
    solved = true;
    rules.onWin?.();
    listener({ text: rules.win, tone: 'good', fields: {}, solved: true });
  };
  return {
    mission: rules.mission,
    win: rules.win,
    get solved() { return solved; },
    onTell(action) { listener = action; },
    controls: () => rules.controls(),
    progress: () => (solved ? 1 : Math.min(0.95, rules.progress?.() || 0)),
    act(id, value) {
      if (solved) return;
      if (!rules.controls().some((control) => control.id === id && !control.disabled)) return;
      rules.act(id, value, tell);
    },
    update(time, seconds) { rules.update?.(time, seconds, tell); },
    restart() {
      solved = false;
      rules.restart?.();
      tell(rules.mission);
    },
  };
}

/* A game where you turn choices on or off, then check them. */
export function makeChoiceGame({ choices, check, checkLabel = 'Check my choices', limit = Infinity, onChange = () => {}, ...rules }) {
  const chosen = new Set();
  return makeGame({
    ...rules,
    controls: () => [
      ...choices.map((choice) => button(choice.id, choice.label, { pressed: chosen.has(choice.id) })),
      button('check', checkLabel, { main: true, disabled: chosen.size === 0 }),
    ],
    progress: () => choices.filter((choice) => choice.good && chosen.has(choice.id)).length / Math.max(1, choices.filter((choice) => choice.good).length),
    restart() {
      chosen.clear();
      onChange(chosen);
    },
    act(id, value, tell) {
      if (id === 'check') {
        const problem = check ? check(chosen) : null;
        const wrong = choices.find((choice) => !choice.good && chosen.has(choice.id));
        const missing = choices.some((choice) => choice.good && !chosen.has(choice.id));
        if (problem) tell(problem, 'try');
        else if (wrong) tell(wrong.why, 'try');
        else if (missing) tell('Good so far. Something is still missing.', 'info');
        else tell.win();
        return;
      }
      if (chosen.has(id)) chosen.delete(id);
      else if (chosen.size >= limit) {
        tell('Only {n} fit. Take one away first.', 'try', { n: limit });
        return;
      } else chosen.add(id);
      onChange(chosen);
      const choice = choices.find((item) => item.id === id);
      tell(chosen.has(id) && choice.note ? choice.note : 'Press the check button when you are ready.');
    },
  });
}
