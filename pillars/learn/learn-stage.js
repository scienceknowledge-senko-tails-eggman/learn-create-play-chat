/*
 * Learn Pillar — World stage
 * What it does: Shows a living 3D world with a story, a game and an art style picker.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./topic-worlds.js, ../shared/art-engine.js, ./post-viewer.js
 */
import { ART_STYLES } from './art-styles.js';
import { createWorldView } from './art-engine.js';
import { fullscreenControl } from './fullscreen.js';
import { t } from './i18n.js';
import { LEVELS } from './world-game.js';
import { TOPIC_WORLDS, worldMaker } from './topic-worlds.js';

const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const BELL_SECONDS = 2.4;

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

let soundRoom;
/* Short friendly sounds. `side` is -1 for the left ear and 1 for the right ear. */
export function playTone(kind, side = 0) {
  if (document.documentElement.hasAttribute('data-quiet-effects')) return;
  try {
    soundRoom ||= new AudioContext();
    if (soundRoom.state === 'suspended') soundRoom.resume().catch(() => {});
    const notes = { good: [659, 880], win: [523, 659, 784, 1047], try: [262, 233], info: [440], bell: [988, 1318] }[kind] || [440];
    notes.forEach((pitch, i) => {
      const start = soundRoom.currentTime + i * (kind === 'bell' ? 0.02 : 0.09);
      const tone = soundRoom.createOscillator();
      const volume = soundRoom.createGain();
      const ears = soundRoom.createStereoPanner();
      tone.type = kind === 'try' ? 'triangle' : 'sine';
      tone.frequency.value = pitch;
      ears.pan.value = side;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(kind === 'info' ? 0.025 : 0.07, start + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + (kind === 'bell' ? 1.1 : 0.28));
      tone.connect(volume).connect(ears).connect(soundRoom.destination);
      tone.start(start);
      tone.stop(start + 1.2);
    });
  } catch {
    // Sound is a nice extra. The words on screen say the same thing.
  }
}

/* The row of art style buttons, also used by the Studio and the front page. */
export function stylePicker(current, onChoose) {
  const box = makeElement('details', undefined, 'style-picker');
  const summary = makeElement('summary');
  const list = makeElement('div', undefined, 'style-list');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', t('Art style'));
  const buttons = ART_STYLES.map((style) => {
    const choice = makeButton('', () => {
      show(style.id);
      box.open = false;
      summary.focus();
      onChoose(style.id);
    }, 'style-choice');
    choice.dataset.style = style.id;
    choice.append(makeElement('i'), makeElement('strong', t(style.name)), makeElement('small', t(style.note)));
    list.append(choice);
    return choice;
  });
  function show(id) {
    const style = ART_STYLES.find((item) => item.id === id) || ART_STYLES[0];
    summary.textContent = '🎨 ' + t(style.name);
    summary.setAttribute('aria-label', t('Art style: {style}', { style: t(style.name) }));
    for (const choice of buttons) choice.setAttribute('aria-pressed', String(choice.dataset.style === style.id));
  }
  show(current);
  box.append(summary, list);
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !box.open) return;
    box.open = false;
    summary.focus();
  });
  return { box, show };
}

/* Buttons and sliders for a game. Kept in place while playing, so a slider never loses focus. */
export function gameControls(root, act) {
  let shown = new Map();
  return (controls) => {
    // A new level clears the row, so its buttons are made again even when they have the same names.
    const same = root.childElementCount === shown.size && controls.length === shown.size && controls.every((control) => shown.has(control.id));
    if (!same) {
      shown = new Map(controls.map((control) => {
        if (control.kind === 'slider') {
          const label = makeElement('label', undefined, 'game-slider');
          const name = makeElement('span');
          const amount = makeElement('output');
          const input = makeElement('input');
          input.type = 'range';
          input.addEventListener('input', () => { act(control.id, Number(input.value)); });
          label.append(name, amount, input);
          return [control.id, { root: label, name, amount, input }];
        }
        return [control.id, { root: makeButton('', () => act(control.id), 'game-button') }];
      }));
      root.replaceChildren(...[...shown.values()].map((item) => item.root));
    }
    for (const control of controls) {
      const item = shown.get(control.id);
      const words = t(control.label, control.fields && Object.fromEntries(Object.entries(control.fields).map(([key, value]) => [key, typeof value === 'string' ? t(value) : value])));
      if (item.input) {
        item.name.textContent = words;
        item.amount.textContent = `${control.value} ${control.unit}`.trim();
        Object.assign(item.input, { min: control.minimum, max: control.maximum, step: control.step, disabled: Boolean(control.disabled) });
        if (Number(item.input.value) !== control.value) item.input.value = control.value;
        continue;
      }
      if (item.root.textContent !== words) item.root.textContent = words;
      item.root.disabled = Boolean(control.disabled);
      item.root.classList.toggle('is-main', Boolean(control.main));
      if (control.pressed === undefined) item.root.removeAttribute('aria-pressed');
      else item.root.setAttribute('aria-pressed', String(control.pressed));
    }
  };
}

/*
 * Puts one world on the page.
 * `story` is three short sentences. `makeWorld` is only given for games people built themselves.
 */
export function createStage(root, { world = 'science', style, level = 'easy', story, makeWorld, levels = true, startWith = 'play', name, onLevel, onWin, onStory, onStyle } = {}) {
  const place = TOPIC_WORLDS[world] || TOPIC_WORLDS.science;
  let currentStyle = style || place.style;
  let currentLevel = LEVELS.includes(level) ? level : 'easy';
  let view;
  let beat = 0;
  let mode = story && startWith === 'story' ? 'story' : 'play';
  let nextBell = 0;
  let destroyed = false;

  const stage = makeElement('section', undefined, 'stage');
  stage.setAttribute('aria-label', t(name || place.name));
  const screen = makeElement('div', undefined, 'stage-view');
  screen.tabIndex = 0;
  screen.setAttribute('role', 'application');
  screen.setAttribute('aria-label', t('3D world. Drag to look around. Arrow keys turn, plus and minus zoom.'));
  const top = makeElement('div', undefined, 'stage-top');
  const picker = stylePicker(currentStyle, (id) => {
    currentStyle = id;
    view.look.style = id;
    if (view.paused) view.paintNow();
    onStyle?.(id);
  });
  const pause = makeButton('⏸', () => {
    view.setPaused(!view.paused);
    showPause();
  }, 'stage-icon');
  const zoomIn = makeButton('+', () => view.zoom(0.85), 'stage-icon');
  const zoomOut = makeButton('−', () => view.zoom(1.18), 'stage-icon');
  zoomIn.setAttribute('aria-label', t('Zoom in'));
  zoomOut.setAttribute('aria-label', t('Zoom out'));
  const full = makeButton(t('Fill the window'), () => {}, 'stage-icon is-wide');
  const tools = makeElement('div', undefined, 'stage-tools');
  tools.append(zoomOut, zoomIn, pause, full);
  top.append(picker.box, tools);
  const caption = makeElement('p', undefined, 'stage-caption');
  caption.setAttribute('role', 'status');
  screen.append(top, caption);

  const panel = makeElement('div', undefined, 'stage-panel');
  const modeBar = makeElement('div', undefined, 'stage-modes');
  modeBar.setAttribute('role', 'group');
  modeBar.setAttribute('aria-label', t('What to do here'));
  const storyButton = makeButton('▶ ' + t('Story'), () => showMode('story'));
  const playButton = makeButton('🎮 ' + t('Play'), () => showMode('play'));
  if (story) modeBar.append(storyButton, playButton);
  const levelBar = makeElement('div', undefined, 'stage-levels');
  levelBar.setAttribute('role', 'group');
  levelBar.setAttribute('aria-label', t('Difficulty'));
  const levelButtons = LEVELS.map((id) => {
    const choice = makeButton(t(LEVEL_NAMES[id]), () => setLevel(id));
    levelBar.append(choice);
    return [id, choice];
  });
  levelBar.hidden = !levels;
  const head = makeElement('div', undefined, 'stage-head');
  head.append(modeBar, levelBar);
  const progress = makeElement('div', undefined, 'stage-progress');
  progress.setAttribute('aria-hidden', 'true');
  progress.append(makeElement('i'));
  const controls = makeElement('div', undefined, 'stage-controls');
  panel.append(head, progress, controls);
  stage.append(screen, panel);
  root.append(stage);
  fullscreenControl(stage, full);

  function say(text, tone = 'info', fields = {}) {
    const words = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, typeof value === 'string' ? t(value) : value]));
    caption.textContent = t(text, words);
    caption.dataset.tone = tone;
  }
  function showPause() {
    pause.textContent = view.paused ? '▶' : '⏸';
    pause.setAttribute('aria-label', t(view.paused ? 'Resume movement' : 'Pause movement'));
  }

  const drawControls = gameControls(controls, (id, value) => {
    view.world.game.act(id, value);
    refresh();
    if (view.paused) view.paintNow();
  });
  function refresh() {
    const { game } = view.world;
    progress.firstChild.style.width = `${Math.round((mode === 'story' ? (beat + 1) / story.length : game.progress()) * 100)}%`;
    if (mode === 'story') return;
    if (game.solved) {
      if (controls.dataset.view === 'won') return;
      controls.dataset.view = 'won';
      const harder = LEVELS[LEVELS.indexOf(currentLevel) + 1];
      const again = makeButton('↺ ' + t('Play again'), () => {
        game.restart();
        controls.dataset.view = '';
        controls.replaceChildren();
        start();
      }, 'game-button');
      const next = levels && harder && makeButton(t('Next level: {level}', { level: t(LEVEL_NAMES[harder]) }) + ' →', () => setLevel(harder), 'game-button is-main');
      controls.replaceChildren(...[next, again].filter(Boolean));
      return;
    }
    drawControls(game.controls());
  }

  function showStory() {
    controls.dataset.view = 'story';
    const back = makeButton('← ' + t('Back'), () => { beat -= 1; showStory(); }, 'game-button');
    back.disabled = beat === 0;
    const last = beat === story.length - 1;
    const forward = makeButton(last ? '🎮 ' + t('Now play') : t('Next') + ' →', () => {
      if (last) {
        onStory?.();
        showMode('play');
      } else {
        beat += 1;
        showStory();
        controls.querySelector('.is-main').focus({ preventScroll: true });
      }
    }, 'game-button is-main');
    const speak = makeButton('🔈 ' + t('Read aloud'), () => {
      speechSynthesis.cancel();
      const speech = new SpeechSynthesisUtterance(t(story[beat]));
      speech.lang = document.documentElement.lang || 'en';
      speechSynthesis.speak(speech);
    }, 'game-button');
    controls.replaceChildren(back, forward, ...('speechSynthesis' in window ? [speak] : []));
    say(story[beat], 'story');
    view.world.show?.(beat);
    view.moveTo(view.world.shots[beat] || view.world.camera);
    refresh();
  }

  function start() {
    const { game } = view.world;
    const parts = game.missionParts || [game.mission];
    caption.textContent = parts.map((part) => t(part)).join(' ');
    caption.dataset.tone = 'mission';
    refresh();
  }

  function build() {
    view?.destroy();
    controls.replaceChildren();
    controls.dataset.view = '';
    view = createWorldView(screen, {
      makeWorld: makeWorld ? (renderer) => makeWorld(renderer, currentLevel) : worldMaker(world, currentLevel),
      style: currentStyle,
      onPick: (id) => {
        if (mode !== 'play') return;
        view.world.game.act(id);
        refresh();
      },
      onFrame: (time, seconds) => {
        if (!view) return;
        const { world: live } = view;
        if (mode === 'play' && seconds) {
          const before = live.game.progress();
          live.game.update(time, seconds);
          if (live.game.progress() !== before || live.game.busy) refresh();
          const side = live.game.bell?.();
          if (typeof side === 'number' && time > nextBell) {
            nextBell = time + BELL_SECONDS;
            playTone('bell', side);
          }
        }
        view.look.haze = live.haze?.() || 0;
        view.look.vision = live.vision?.() || 'full';
      },
    });
    view.world.game.onTell(({ text, tone, fields, solved }) => {
      say(text, tone, fields);
      playTone(solved ? 'win' : tone);
      if (solved) onWin?.(currentLevel);
      refresh();
    });
    showPause();
  }

  function showMode(next) {
    mode = story ? next : 'play';
    storyButton.setAttribute('aria-pressed', String(mode === 'story'));
    playButton.setAttribute('aria-pressed', String(mode === 'play'));
    if (mode === 'story') {
      beat = 0;
      showStory();
      return;
    }
    globalThis.speechSynthesis?.cancel();
    // The story changes the scene, so the game starts from a fresh one.
    if (controls.dataset.view === 'story') build();
    view.moveTo(view.world.camera);
    start();
  }
  function setLevel(id) {
    currentLevel = id;
    for (const [name, choice] of levelButtons) choice.setAttribute('aria-pressed', String(name === id));
    onLevel?.(id);
    build();
    showMode(mode);
  }

  screen.addEventListener('keydown', (event) => {
    if (event.target !== screen || event.ctrlKey || event.metaKey || event.altKey) return;
    const moves = {
      ArrowLeft: () => view.turn(-0.16, 0), ArrowRight: () => view.turn(0.16, 0), ArrowUp: () => view.turn(0, 0.1), ArrowDown: () => view.turn(0, -0.1),
      '+': () => view.zoom(0.88), '=': () => view.zoom(0.88), '-': () => view.zoom(1.14), p: () => pause.click(),
    };
    const steer = view.world.game.steer?.(event.key);
    if (steer || moves[event.key]) event.preventDefault();
    if (!steer) moves[event.key]?.();
    refresh();
    if (view.paused) view.paintNow();
  });

  for (const [name, choice] of levelButtons) choice.setAttribute('aria-pressed', String(name === currentLevel));
  try {
    build();
    showMode(mode);
  } catch {
    // No graphics card access: keep the lesson readable.
    stage.classList.add('is-plain');
    screen.replaceChildren(makeElement('p', t('This device cannot show the 3D world. You can still read the text and take the quiz.'), 'stage-plain'));
    panel.hidden = true;
    if (story) {
      const list = makeElement('ol', undefined, 'stage-plain');
      list.append(...story.map((line) => makeElement('li', t(line))));
      screen.append(list);
    }
  }
  return {
    root: stage,
    get view() { return view; },
    get style() { return currentStyle; },
    setLevel,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      globalThis.speechSynthesis?.cancel();
      view?.destroy();
      stage.remove();
    },
  };
}
