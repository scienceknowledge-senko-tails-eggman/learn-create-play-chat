/*
 * Create Pillar — Block editors
 * What it does: One small editor for each kind of block: text, 3D world, game map, book, whiteboard, quiz, file and YouTube.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ./studio.js, ./board.js, ./game-maker.js, ../learn/book-view.js, ../learn/post-format.js
 */
import { createBoardEditor } from './board.js';
import { importBook } from './book-import.js';
import { createBookView } from './book-view.js';
import { buildGameWorld, CELLS, cleanGame, GAME_ITEMS, GAME_SKIES, MAP_SIZE, mapProblem, SKY_NAMES } from './game-maker.js';
import { t } from './i18n.js';
import { createStage, makeButton, makeElement } from './learn-stage.js';
import { fileAddress, fileFamily } from './post-files.js';
import { createStudio, shrinkPhoto } from './studio.js';
import { TOPIC_WORLDS } from './topic-worlds.js';
import { parseYouTubeLink } from './youtube-player.js';

function makeField(label, input) {
  const field = makeElement('label', t(label), 'post-field');
  field.append(input);
  return field;
}
function makeInput(value, onChange, options = {}) {
  const input = makeElement(options.rows ? 'textarea' : 'input');
  Object.assign(input, { dir: 'auto', ...options });
  input.value = value;
  input.addEventListener('input', () => onChange(input.value));
  return input;
}
function makeChoice(value, options, onChange) {
  const input = makeElement('select');
  for (const [id, name] of Object.entries(options)) input.add(new Option(t(name), id));
  input.value = value;
  input.addEventListener('change', () => onChange(input.value));
  return input;
}
/* Shows newer text without moving the cursor of someone who is typing. */
function setText(input, value) {
  if (input.value === value) return;
  const { selectionStart, selectionEnd } = input;
  input.value = value;
  if (document.activeElement === input) input.setSelectionRange(selectionStart, selectionEnd);
}

function editText(root, block, { change }) {
  const input = makeInput(block.text, (text) => change({ text }), { rows: 6, maxLength: 60000, placeholder: t('Write here…') });
  input.setAttribute('aria-label', t('Text'));
  const wrap = (before, after = '') => {
    const { selectionStart: from, selectionEnd: to } = input;
    // Headings and lists start at the beginning of the line.
    const insertPlace = after ? from : input.value.lastIndexOf('\n', from - 1) + 1;
    input.setRangeText(before, insertPlace, insertPlace);
    if (after) input.setRangeText(after, to + before.length, to + before.length);
    input.focus();
    change({ text: input.value });
  };
  const tools = makeElement('div', undefined, 'post-tools');
  tools.append(makeButton(t('Heading'), () => wrap('# ')), makeButton(t('List'), () => wrap('- ')), makeButton(t('Bold'), () => wrap('**', '**')));
  root.append(tools, input);
  return { update: (next) => setText(input, next.text) };
}

function editWorld(root, block, { change }) {
  let stage;
  const holder = makeElement('div');
  const place = makeChoice(block.world, Object.fromEntries(Object.entries(TOPIC_WORLDS).map(([id, world]) => [id, world.name])), (world) => {
    change({ world, style: '' });
    show({ ...block, world, style: '' });
  });
  function show(next) {
    block = next;
    place.value = next.world;
    stage?.destroy();
    stage = createStage(holder, {
      world: next.world, style: next.style || undefined, level: next.level,
      onLevel: (level) => { block = { ...block, level }; change({ level }); }, onStyle: (style) => { block = { ...block, style }; change({ style }); },
    });
  }
  root.append(makeField('Place', place), holder);
  show(block);
  return { update: (next) => { if (next.world !== block.world || next.style !== block.style || next.level !== block.level) show(next); }, destroy: () => stage?.destroy() };
}

function editGame(root, block, { change }) {
  let game = cleanGame(block.game);
  let brush = 'i';
  let stage;
  if (!block.game) change({ game });
  const palette = makeElement('div', undefined, 'game-palette');
  palette.setAttribute('role', 'group');
  palette.setAttribute('aria-label', t('What to place'));
  const brushes = Object.entries(CELLS).map(([id, cell]) => {
    const choice = makeButton(`${cell.icon || '▢'} ${t(cell.name)}`, () => { brush = id; showBrush(); });
    choice.dataset.cell = id;
    palette.append(choice);
    return choice;
  });
  const showBrush = () => { for (const choice of brushes) choice.setAttribute('aria-pressed', String(choice.dataset.cell === brush)); };
  showBrush();
  const map = makeElement('div', undefined, 'game-map');
  map.setAttribute('role', 'group');
  map.setAttribute('aria-label', t('Game map. Arrow keys move, Enter places.'));
  const cells = Array.from({ length: MAP_SIZE * MAP_SIZE }, (_, spot) => {
    const cell = makeButton('', () => placeAt(spot), 'game-cell');
    cell.dataset.spot = spot;
    cell.tabIndex = spot ? -1 : 0;
    map.append(cell);
    return cell;
  });
  const problem = makeElement('p', undefined, 'post-note');
  problem.setAttribute('role', 'status');
  function setGame(part) {
    game = { ...game, ...part };
    showMap();
    change({ game });
    if (stage) test();
  }
  function placeAt(spot) {
    if (game.map[spot] === brush) return;
    const squares = [...game.map];
    // A map has one start and one goal, so the old one moves.
    if ('sg'.includes(brush)) for (let i = 0; i < squares.length; i++) if (squares[i] === brush) squares[i] = '.';
    squares[spot] = brush;
    setGame({ map: squares.join('') });
  }
  function showMap() {
    cells.forEach((cell, spot) => {
      const what = CELLS[game.map[spot]];
      cell.textContent = what.icon;
      cell.dataset.cell = game.map[spot];
      cell.setAttribute('aria-label', t('Row {row}, column {column}: {what}', { row: Math.floor(spot / MAP_SIZE) + 1, column: (spot % MAP_SIZE) + 1, what: t(what.name) }));
    });
    const wrong = mapProblem(game.map);
    problem.textContent = wrong ? t(wrong) : '';
    problem.hidden = !wrong;
  }
  // Drag to paint many squares.
  map.addEventListener('pointermove', (event) => {
    if (event.buttons !== 1) return;
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('.game-cell');
    if (cell && map.contains(cell)) placeAt(Number(cell.dataset.spot));
  });
  map.addEventListener('keydown', (event) => {
    const spot = Number(event.target.dataset.spot);
    const way = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -MAP_SIZE, ArrowDown: MAP_SIZE }[event.key];
    if (!way) return;
    event.preventDefault();
    const next = cells[spot + way];
    if (!next) return;
    event.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });
  const holder = makeElement('div');
  const tryButton = makeButton('▶ ' + t('Test the game'), () => {
    if (stage) stopTest();
    else test();
  }, 'game-button is-main');
  function stopTest() {
    stage?.destroy();
    stage = null;
    tryButton.textContent = '▶ ' + t('Test the game');
  }
  function test() {
    stopTest();
    stage = createStage(holder, { makeWorld: buildGameWorld(game), style: game.style, levels: false, name: 'Game', onStyle: (style) => { game = { ...game, style }; change({ game }); } });
    tryButton.textContent = '■ ' + t('Stop the test');
  }
  const hero = makeElement('input');
  hero.type = 'color';
  hero.value = game.hero;
  hero.addEventListener('change', () => setGame({ hero: hero.value }));
  const settings = makeElement('div', undefined, 'post-row');
  const sky = makeChoice(game.sky, Object.fromEntries(GAME_SKIES.map((id) => [id, SKY_NAMES[id]])), (value) => setGame({ sky: value }));
  const item = makeChoice(game.item, GAME_ITEMS, (value) => setGame({ item: value }));
  const win = makeInput(game.win, (value) => { game = { ...game, win: value }; change({ game }); }, { maxLength: 160 });
  settings.append(makeField('Place', sky), makeField('Things to collect', item), makeField('Pip’s colour', hero), makeField('Words when someone wins', win));
  const layout = makeElement('div', undefined, 'game-layout');
  const left = makeElement('div');
  left.append(palette, map, problem);
  const right = makeElement('div');
  right.append(settings, tryButton, holder);
  layout.append(left, right);
  root.append(layout);
  showMap();
  return {
    update(next) { game = cleanGame(next.game); sky.value = game.sky; item.value = game.item; hero.value = game.hero; setText(win, game.win); showMap(); if (stage) test(); },
    destroy: stopTest,
  };
}

function editBook(root, block, { change, say }) {
  let pages = block.pages;
  const title = makeInput(block.title, (value) => change({ title: value }), { maxLength: 100 });
  const colour = makeElement('input');
  colour.type = 'color';
  colour.value = block.colour;
  colour.addEventListener('input', () => change({ colour: colour.value }));
  const row = makeElement('div', undefined, 'post-row');
  row.append(makeField('Book title', title), makeField('Cover colour', colour));
  const list = makeElement('div', undefined, 'book-pages');
  const picker = makeElement('input');
  Object.assign(picker, { type: 'file', accept: '.docx,.pptx,.epub,.txt,.md,.json', hidden: true });
  picker.addEventListener('change', async () => {
    const [file] = picker.files;
    picker.value = '';
    if (!file) return;
    say('Opening {name}…', { name: file.name });
    try {
      const book = await importBook(file);
      setPages([...pages.filter((page) => page.body.trim()), ...book.pages.map(({ body }) => ({ body }))]);
      if (!title.value && book.title) { title.value = book.title; change({ title: book.title }); }
      say('');
    } catch (error) { say(error.message); }
  });
  function setPages(next) {
    pages = next;
    change({ pages });
    showPages();
  }
  function showPages() {
    list.replaceChildren(...pages.map((page, i) => {
      const box = makeElement('div', undefined, 'book-page-edit');
      const input = makeInput(page.body, (body) => { pages = pages.map((item, position) => (position === i ? { body } : item)); change({ pages }); }, { rows: 7, maxLength: 4000 });
      const remove = makeButton('✕', () => setPages(pages.filter((_, position) => position !== i)));
      remove.setAttribute('aria-label', t('Remove page {number}', { number: i + 1 }));
      box.append(makeField('', input), remove);
      box.firstChild.prepend(t('Page {number}', { number: i + 1 }));
      return box;
    }));
  }
  const preview = makeElement('div');
  let view;
  const tools = makeElement('div', undefined, 'post-tools');
  tools.append(
    makeButton('+ ' + t('Add a page'), () => { setPages([...pages, { body: '' }]); list.lastChild.querySelector('textarea').focus(); }),
    makeButton('📂 ' + t('Import a document'), () => picker.click()),
    makeButton('📖 ' + t('Flip through it'), () => {
      view?.destroy();
      view = createBookView(preview, { title: title.value, colour: colour.value, pages });
      preview.scrollIntoView({ block: 'nearest' });
    }),
    picker,
  );
  root.append(row, list, tools, preview);
  showPages();
  return {
    update(next) { setText(title, next.title); colour.value = next.colour; if (JSON.stringify(next.pages) !== JSON.stringify(pages)) { pages = next.pages; if (list.contains(document.activeElement) && list.children.length === pages.length) list.querySelectorAll('textarea').forEach((input, i) => setText(input, pages[i].body)); else showPages(); } },
    destroy: () => view?.destroy(),
  };
}

function editBoard(root, block, { change }) {
  const editor = createBoardEditor(root, { marks: block.marks, onChange: (marks) => change({ marks }) });
  return { update: (next) => editor.setMarks(next.marks), destroy: editor.destroy };
}

function editQuiz(root, block, { change }) {
  let { choices } = block;
  const group = 'right-' + block.id;
  const question = makeInput(block.question, (value) => change({ question: value }), { maxLength: 300 });
  const why = makeInput(block.why, (value) => change({ why: value }), { maxLength: 400 });
  const rows = choices.map((choice, i) => {
    const row = makeElement('div', undefined, 'quiz-edit');
    const right = makeElement('input');
    Object.assign(right, { type: 'radio', name: group, checked: block.correct === i });
    right.setAttribute('aria-label', t('Answer {number} is right', { number: i + 1 }));
    right.addEventListener('change', () => change({ correct: i }));
    const words = makeInput(choice, (value) => { choices = choices.map((item, position) => (position === i ? value : item)); change({ choices }); }, { maxLength: 200, placeholder: t('Answer {number}', { number: i + 1 }) });
    words.setAttribute('aria-label', t('Answer {number}', { number: i + 1 }));
    row.append(right, words);
    return { row, right, words };
  });
  root.append(makeField('Question', question), makeElement('p', t('Tick the right answer.'), 'post-note'), ...rows.map((item) => item.row), makeField('Why it is right (optional)', why));
  return { update(next) { ({ choices } = next); setText(question, next.question); setText(why, next.why); rows.forEach((item, i) => { setText(item.words, choices[i] || ''); item.right.checked = next.correct === i; }); } };
}

function editFile(root, block, { change, say, files }) {
  const holder = makeElement('div', undefined, 'file-preview');
  const picker = makeElement('input');
  Object.assign(picker, { type: 'file', hidden: true });
  const words = makeInput(block.words, (value) => change({ words: value }), { maxLength: 300 });
  picker.addEventListener('change', async () => {
    const [file] = picker.files;
    picker.value = '';
    if (!file) return;
    try {
      const saved = files.add(await shrinkPhoto(file).catch(() => file));
      change({ file: saved.id, name: saved.name });
      await show(saved.id);
    } catch (error) { say(error.message); }
  });
  async function show(id) {
    const file = files.get(id);
    holder.replaceChildren();
    if (!file) return;
    const family = fileFamily(file);
    if (['image', 'video', 'audio'].includes(family)) {
      const media = makeElement(family === 'image' ? 'img' : family, undefined, 'post-media');
      if (family === 'image') media.alt = '';
      else media.controls = true;
      media.src = await fileAddress(file).catch(() => '');
      holder.append(media);
    }
    holder.append(makeElement('p', file.name));
  }
  root.append(makeButton('📂 ' + t('Choose a file'), () => picker.click(), 'game-button'), picker, holder, makeField('Describe it for people who cannot see or hear it', words));
  void show(block.file);
  return { update(next) { setText(words, next.words); if (next.file !== block.file) void show(next.file); block = next; } };
}

function editYouTube(root, block, { change, say }) {
  const start = block.video ? 'https://youtu.be/' + block.video : '';
  const link = makeInput(start, (value) => {
    const found = parseYouTubeLink(value);
    say(value && !found ? 'Paste a full YouTube link, like https://youtu.be/…' : '');
    if (found) change({ video: found.video, list: found.playlist });
  }, { type: 'url', placeholder: 'https://youtu.be/…' });
  root.append(makeField('YouTube link', link));
  return { update(next) { if (next.video) setText(link, 'https://youtu.be/' + next.video); } };
}

function editScene(root, block, { change, files, studioKind }) {
  const studio = createStudio(root, { project: block.project, kind: studioKind, files, onChange: (project) => change({ project }) });
  if (!block.project) change({ project: studio.project });
  return { update: (next) => { if (next.project) studio.setProject(next.project); }, destroy: studio.destroy };
}

const EDITORS = { text: editText, world: editWorld, game: editGame, scene: editScene, book: editBook, board: editBoard, quiz: editQuiz, file: editFile, youtube: editYouTube };
// 3D and drawing editors use much memory, so only one of them stays open.
export const BIG_EDITORS = ['world', 'game', 'scene', 'board'];
export const openEditor = (root, block, tools) => EDITORS[block.type](root, block, tools);
