/*
 * Learn Pillar — Page parts
 * What it does: Makes text, buttons and rows of choices, so every Learn page builds them the same way.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./learn-stage.js, ./learning-games.js, ./languages.js, ./religion.js
 */
export function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function makeButton(text, action, className = 'chip') {
  const node = makeElement('button', text, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

/* A picture that only decorates, so screen readers skip it. */
export function makePicture(picture, className = 'learn-picture') {
  const node = makeElement('span', picture, className);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

/*
 * A row of buttons where one is chosen. Each choice needs: id, label and picture.
 * `show(id)` marks the chosen one.
 */
export function choiceRow(name, choices, onChoose) {
  const row = makeElement('div', undefined, 'choice-row');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', name);
  const buttons = choices.map((choice) => {
    const button = makeButton('', () => onChoose(choice.id), 'choice-button');
    button.dataset.choice = choice.id;
    if (choice.picture) button.append(makePicture(choice.picture));
    button.append(makeElement('span', choice.label));
    return button;
  });
  row.append(...buttons);
  return {
    row,
    show(id) {
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.choice === id));
    },
  };
}

/* Moves the keyboard and the screen reader to new content without jumping the page. */
export function moveFocusTo(node) {
  node.tabIndex = -1;
  node.focus({ preventScroll: true });
}
