/*
 * Learn Pillar — Small learning games
 * What it does: Runs the match, quiz and sentence building games for languages and religion.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./language-activities.js, ./religion-activities.js, ./page-parts.js
 */
import { playSound } from './game-sounds.js';
import { t } from './i18n.js';
import { makeButton, makeElement, makePicture, moveFocusTo } from './page-parts.js';

const PAIRS_IN_A_GAME = 5;
const CHOICES_IN_A_QUESTION = 4;

/* Mixes a list without changing the original. `random` can be replaced in tests. */
export function shuffled(list, random = Math.random) {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i -= 1) {
    const other = Math.floor(random() * (i + 1));
    [mixed[i], mixed[other]] = [mixed[other], mixed[i]];
  }
  return mixed;
}

/* Puts one right answer between wrong ones. Two answers never look the same. */
export function mixChoices(answer, others, random = Math.random) {
  const wrong = shuffled([...new Set(others)].filter((other) => other !== answer), random);
  return shuffled([answer, ...wrong.slice(0, CHOICES_IN_A_QUESTION - 1)], random);
}

/* The happy ending of every activity. `next` is an optional button with a label and an action. */
export function showFinish(root, { message, again, next }) {
  playSound('win');
  const box = makeElement('div', undefined, 'learn-finish');
  const title = makeElement('h3', t('Well done!'));
  const actions = makeElement('div', undefined, 'tool-actions');
  if (next) actions.append(makeButton(next.label, next.action, 'primary'));
  if (again) actions.append(makeButton(t('Play again'), again, 'tool-button'));
  box.append(makePicture('🎉', 'finish-picture'), title, makeElement('p', message), actions);
  root.replaceChildren(box);
  moveFocusTo(title);
}

function feedbackLine() {
  const line = makeElement('p', '', 'learn-feedback');
  line.setAttribute('role', 'status');
  return {
    line,
    tell(text, tone) {
      line.textContent = text;
      line.dataset.tone = tone;
      playSound(tone);
    },
  };
}

/*
 * Match game. Each pair needs: id, left and right. A side is a function that fills a button.
 * `onMiss(id)` hears about mix-ups, so those words can come back later.
 */
export function startMatchGame(root, { pairs, instruction, onMiss = () => {}, onFinish }) {
  const chosenPairs = pairs.slice(0, PAIRS_IN_A_GAME);
  const { line, tell } = feedbackLine();
  const board = makeElement('div', undefined, 'match-board');
  const picked = {};
  let found = 0;

  function clearPick(side) {
    picked[side]?.button.setAttribute('aria-pressed', 'false');
    delete picked[side];
  }
  function check() {
    const { left, right } = picked;
    clearPick('left');
    clearPick('right');
    if (left.pair.id !== right.pair.id) {
      onMiss(left.pair.id);
      tell(t('Not a pair yet. Try another one.'), 'try');
      return;
    }
    found += 1;
    for (const { button } of [left, right]) {
      button.classList.add('is-found');
      button.setAttribute('aria-disabled', 'true');
    }
    tell(t('Yes! {n} of {total} pairs found.', { n: found, total: chosenPairs.length }), 'good');
    if (found === chosenPairs.length) onFinish();
  }
  function makeSide(side) {
    const column = makeElement('div', undefined, 'match-column');
    for (const pair of shuffled(chosenPairs)) {
      const button = makeButton('', () => {
        if (button.getAttribute('aria-disabled')) return;
        const sameButton = picked[side]?.button === button;
        clearPick(side);
        if (sameButton) return;
        picked[side] = { pair, button };
        button.setAttribute('aria-pressed', 'true');
        if (picked.left && picked.right) check();
      }, 'match-button');
      button.setAttribute('aria-pressed', 'false');
      pair[side](button);
      column.append(button);
    }
    return column;
  }
  board.append(makeSide('left'), makeSide('right'));
  root.replaceChildren(makeElement('p', instruction, 'learn-instruction'), board, line);
}

/*
 * Quiz. Each question needs: prompt (a function that fills a box), choices, answer and why.
 * A choice is plain text, or a function in `drawChoice` can fill its button.
 */
export function startQuiz(root, { questions, drawChoice = (button, choice) => { button.textContent = choice; }, onMiss = () => {}, onFinish }) {
  let position = 0;

  function ask(moveFocus) {
    const question = questions[position];
    const { line, tell } = feedbackLine();
    const prompt = makeElement('div', undefined, 'quiz-prompt');
    question.prompt(prompt);
    const choices = makeElement('div', undefined, 'quiz-choices');
    const nextButton = makeButton(t('Next'), () => {
      position += 1;
      if (position < questions.length) ask(true);
      else onFinish();
    }, 'primary');
    nextButton.hidden = true;
    const buttons = question.choices.map((choice) => {
      const button = makeButton('', () => {
        if (button.getAttribute('aria-disabled')) return;
        if (choice !== question.answer) {
          button.setAttribute('aria-disabled', 'true');
          button.classList.add('is-wrong');
          onMiss(question.id);
          tell(t('Not this one. Try again, there is no hurry.'), 'try');
          return;
        }
        for (const other of buttons) other.setAttribute('aria-disabled', 'true');
        button.classList.add('is-found');
        tell([t('Yes, that is right!'), question.why].filter(Boolean).join(' '), 'good');
        nextButton.hidden = false;
        nextButton.focus({ preventScroll: true });
      }, 'quiz-choice');
      drawChoice(button, choice);
      return button;
    });
    choices.append(...buttons);
    root.replaceChildren(
      makeElement('p', t('Question {n} of {total}', { n: position + 1, total: questions.length }), 'learn-count'),
      prompt, choices, line, nextButton,
    );
    if (moveFocus) moveFocusTo(prompt);
    question.onShow?.();
  }
  ask(false);
}

/* True when the pieces are in the right order. Two equal words may swap places. */
export const isRightOrder = (placed, pieces) => placed.length === pieces.length && placed.every((piece, i) => piece === pieces[i]);

/* Sentence builder. Each task needs: prompt, pieces in the right order, and drawPiece to fill a button. */
export function startBuildGame(root, { tasks, drawPiece, direction, onFinish }) {
  let position = 0;

  function show(moveFocus) {
    const task = tasks[position];
    const { line, tell } = feedbackLine();
    const prompt = makeElement('p', task.prompt, 'learn-instruction');
    const answer = makeElement('div', undefined, 'build-answer');
    const waiting = makeElement('div', undefined, 'build-pieces');
    answer.setAttribute('role', 'group');
    answer.setAttribute('aria-label', t('Your sentence'));
    waiting.setAttribute('role', 'group');
    waiting.setAttribute('aria-label', t('Words to place'));
    answer.dir = direction;
    waiting.dir = direction;
    const nextButton = makeButton(t('Next'), () => {
      position += 1;
      if (position < tasks.length) show(true);
      else onFinish();
    }, 'primary');
    nextButton.hidden = true;

    function finishTask(text, tone) {
      for (const button of answer.children) button.setAttribute('aria-disabled', 'true');
      answer.classList.add('is-found');
      answerButton.hidden = true;
      tell(text, tone);
      nextButton.hidden = false;
      nextButton.focus({ preventScroll: true });
      task.onSolved?.();
    }
    function check() {
      const placed = [...answer.children].map((button) => button.dataset.piece);
      if (isRightOrder(placed, task.pieces)) finishTask(t('Yes, that is right!'), 'good');
      else tell(t('Almost! Tap a word to take it back, then try another order.'), 'try');
    }
    const buttons = task.pieces.map((piece) => {
      const button = makeButton('', () => {
        if (button.getAttribute('aria-disabled')) return;
        const placing = button.parentElement === waiting;
        (placing ? answer : waiting).append(button);
        button.focus({ preventScroll: true });
        if (placing && !waiting.children.length) check();
      }, 'build-piece');
      button.dataset.piece = piece;
      drawPiece(button, piece);
      return button;
    });
    const answerButton = makeButton(t('Show me the answer'), () => {
      answer.replaceChildren(...buttons);
      finishTask(t('Here it is. Read it once, then go on.'), 'info');
    }, 'tool-button');
    let mixed = shuffled(buttons);
    // A sentence that is already solved is no game.
    if (isRightOrder(mixed.map((button) => button.dataset.piece), task.pieces)) mixed = mixed.reverse();
    waiting.append(...mixed);
    const actions = makeElement('div', undefined, 'tool-actions');
    actions.append(nextButton, answerButton);
    root.replaceChildren(makeElement('p', t('Sentence {n} of {total}', { n: position + 1, total: tasks.length }), 'learn-count'),
      prompt, answer, waiting, line, actions);
    if (moveFocus) moveFocusTo(prompt);
  }
  show(false);
}
