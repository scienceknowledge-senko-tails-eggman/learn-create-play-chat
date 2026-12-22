/*
 * Learn Pillar — People and everyday life worlds
 * What it does: Builds the Autism, ADHD, Healthcare, Philosophy and Education places and games.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./topic-worlds.js, ./world-game.js, ../shared/world-kit.js
 */
import {
  ball, cone, gem, glass, group, hoop, paint, pickable, pill, placeAt, rock, rod, shape, sign, softBox, startWorld, steadyRandom, THREE, tree, tube,
} from './world-kit.js';
import { button, levelNumber, makeChoiceGame, makeGame, slider } from './world-game.js';

const QUARTER_TURN = Math.PI / 2;
const { lerp, clamp } = THREE.MathUtils;

/* Autism: tune light, sound and movement until each visitor feels comfortable. */
export function autismWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'aurora', camera: { yaw: 0.35, pitch: 0.24, distance: 12, target: [0, 1.4, 0] } });
  const land = world.land({ low: '#1f5a5a', high: '#3f8f7a', flat: 5.5, rise: 2 });
  world.water({ colour: '#1c6f8f', height: -0.35, size: 14, deep: 14, z: -13 });
  world.grass({ land, from: 3.2, to: 13, count: 2600, colour: '#3fa58a' });
  world.scatter((seed) => tree(seed % 2 ? 'blossom' : 'pine', seed), 24, { from: 7, to: 20, land, size: [1.2, 2.4] });
  world.add(tube(paint('#3b3266'), 0, 0.02, 0, 3, 0.16), tube(paint('#5a4b92'), 0, 0.09, 0, 2.7, 0.08));

  // Each visitor has their own comfortable range. None of them is wrong.
  const visitors = [
    [{ colour: '#8a6bff', hint: 'Bright light hurts my eyes. Quiet is nice. I love to rock and sway.', light: [0, 35], sound: [0, 35], movement: [55, 100] }],
    [
      { colour: '#8a6bff', hint: 'Bright light hurts my eyes. Quiet is nice. I love to rock and sway.', light: [0, 35], sound: [0, 35], movement: [55, 100] },
      { colour: '#ff8a5c', hint: 'I need strong light and a steady loud beat. Things moving near me distract me.', light: [60, 100], sound: [60, 100], movement: [0, 35] },
    ],
    [
      { colour: '#ff8a5c', hint: 'I need strong light and a steady loud beat. Things moving near me distract me.', light: [60, 100], sound: [60, 100], movement: [0, 35] },
      { colour: '#43c59e', hint: 'Medium light. Total silence worries me, but loud sound hurts. A little movement helps.', light: [40, 65], sound: [25, 50], movement: [20, 50] },
      { colour: '#5aa9ff', hint: 'I am worn out today. Very low light, very low sound, no movement.', light: [0, 20], sound: [0, 20], movement: [0, 20] },
    ],
  ][tier];
  let turn = 0;
  const dials = { light: 90, sound: 90, movement: tier === 0 ? 10 : 90 };
  const shown = { ...dials };
  const guests = visitors.map((visitor, i) => world.pip({ colour: visitor.colour }, 0, 0.12, 0, 0.35, 1.7));
  const lamps = [0, 1, 2, 3, 4].map((i) => {
    const bulb = paint('#ffe7a3', { glow: 1 });
    const lantern = group(tube(paint('#2b2452'), 0, 0.9, 0, 0.05, 1.8), ball(bulb, 0, 1.95, 0, 0.24));
    lantern.userData.bulb = bulb;
    return world.add(placeAt(lantern, Math.sin(i * 1.257 + 0.6) * 3.1, 0, Math.cos(i * 1.257 + 0.6) * 3.1));
  });
  const glowLamp = world.lamp('#ffd98a', 0, 3.4, 1.5, 0, 12);
  const bars = Array.from({ length: 28 }, (unused, i) => {
    const bar = softBox(paint('#5cf2d6', { glow: 0.9 }), 0, 0, 0, 0.13, 1, 0.13, 0.05);
    placeAt(bar, Math.sin(i * 0.2244) * 2.62, 0.15, Math.cos(i * 0.2244) * 2.62);
    return world.add(bar);
  });
  const ribbons = [0, 1, 2].map((i) => world.add(hoop(paint(['#ff9ad5', '#9ad8ff', '#c9ff9a'][i], { glow: 0.8, solid: 0.85 }), 0, 1.4 + i * 0.5, 0, 1.75 + i * 0.22, 0.03)));

  const comfortable = (visitor, name) => dials[name] >= visitor[name][0] && dials[name] <= visitor[name][1];
  const names = ['light', 'sound', 'movement'];
  world.game = makeGame({
    mission: visitors[0].hint,
    win: tier ? 'Everyone found their own mix. The same place can suit very different people.' : 'That feels right. Nothing was wrong with the visitor: the place changed.',
    onWin() { world.celebrate([0, 3, 0]); guests[turn].userData.mood = 'cheer'; },
    controls: () => [
      slider('light', 'Light', 0, 100, dials.light, { step: 5, unit: '%' }),
      slider('sound', 'Sound', 0, 100, dials.sound, { step: 5, unit: '%' }),
      slider('movement', 'Movement', 0, 100, dials.movement, { step: 5, unit: '%' }),
      button('ask', 'Ask: is this comfortable?', { main: true }),
    ],
    progress: () => (turn + names.filter((name) => comfortable(visitors[turn], name)).length / 3) / visitors.length,
    restart() { turn = 0; Object.assign(dials, { light: 90, sound: 90, movement: tier === 0 ? 10 : 90 }); },
    act(id, value, tell) {
      if (id !== 'ask') { dials[id] = Number(value); return; }
      const visitor = visitors[turn];
      const off = names.find((name) => !comfortable(visitor, name));
      if (off) {
        const tooHigh = dials[off] > visitor[off][1];
        tell({ light: tooHigh ? 'The light is too bright for me.' : 'I would like more light.', sound: tooHigh ? 'The sound is too loud for me.' : 'I would like more sound.', movement: tooHigh ? 'There is too much movement around me.' : 'I would like more movement.' }[off], 'try');
      } else if (turn === visitors.length - 1) tell.win();
      else { turn += 1; tell(visitors[turn].hint, 'good'); }
    },
  });
  world.every((time, seconds) => {
    const share = seconds ? 1 - Math.exp(-seconds * 4) : 1;
    for (const name of names) shown[name] = lerp(shown[name], dials[name], share);
    guests.forEach((guest, i) => {
      guest.visible = i === turn;
      if (guest.userData.mood !== 'cheer' || !world.game.solved) guest.userData.mood = names.every((name) => comfortable(visitors[i], name)) ? 'idle' : 'worry';
      guest.rotation.z = Math.sin(time * 1.7) * 0.13 * (shown.movement / 100);
    });
    lamps.forEach((lantern, i) => { lantern.userData.bulb.emissiveIntensity = (shown.light / 100) * 3 + 0.05; lantern.children[1].position.y = 1.95 + Math.sin(time + i) * 0.05; });
    glowLamp.intensity = shown.light * 0.75;
    bars.forEach((bar, i) => {
      const height = 0.08 + (shown.sound / 100) * (0.6 + 0.55 * Math.abs(Math.sin(time * 3.4 + i * 0.9) * Math.sin(time * 1.3 + i * 0.4)));
      bar.scale.y = height;
      bar.position.y = 0.14 + height / 2;
    });
    ribbons.forEach((ribbon, i) => {
      const lively = shown.movement / 100;
      ribbon.rotation.set(QUARTER_TURN + Math.sin(time * 1.1 + i * 2) * lively * 0.7, Math.cos(time * 0.9 + i) * lively * 0.6, 0);
      ribbon.scale.setScalar(0.5 + lively * 0.5);
    });
  });
  world.floaters({ count: 130, colour: '#b9ffe9', size: 0.1, area: [18, 6, 18], fall: -0.1 });
  world.shots = [{ yaw: 0.1, pitch: 0.12, distance: 7.5 }, { yaw: 0.9, pitch: 0.35, distance: 9 }, { yaw: -0.5, pitch: 0.2, distance: 9 }];
  world.show = (beat) => { Object.assign(dials, [{ light: 95, sound: 95, movement: 90 }, { light: 50, sound: 40, movement: 40 }, { light: 25, sound: 20, movement: tier === 0 ? 70 : 25 }][beat]); };
  return world;
}

/* ADHD: break one huge task into small steps, then climb them. */
export function adhdWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'synth', camera: { yaw: 0.5, pitch: 0.26, distance: 14, target: [0.8, 1.6, 0] } });
  const grid = new THREE.GridHelper(120, 80, '#ff4fa3', '#6d2bd9');
  grid.position.y = -0.28;
  world.add(grid, shape(new THREE.PlaneGeometry(120, 120).rotateX(-QUARTER_TURN), paint('#150a33', { rough: 0.35, metal: 0.4 }), 0, -0.32, 0));
  const sunDisc = shape(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: '#ff9d5c', fog: false }), -14, 8, -46);
  world.add(sunDisc);
  for (let i = 0; i < 6; i++) world.add(shape(new THREE.PlaneGeometry(19, 0.22 + i * 0.16), new THREE.MeshBasicMaterial({ color: '#7a1f7f', fog: false }), -14, 7.4 - i * 1.25, -45.8));
  world.scatter((seed) => cone(paint(seed % 2 ? '#3d1f8f' : '#5727b0', { flat: true, glow: 0.08 }), 0, 1.3, 0, 1.5, 3.4, 4), 34, { from: 13, to: 34, size: [0.9, 3.2] });

  const target = [15, 10, 5][tier];
  const distractions = [[], ['📱'], ['📱', '🎮']][tier];
  const parked = new Set();
  let pieces = [60];
  let climbing = -1;
  let climbShare = 0;
  const colours = ['#ff5d8f', '#ffb03a', '#4be3c1', '#5a9bff', '#b478ff'];
  const blocks = group();
  world.add(blocks);
  const flag = group(tube(paint('#ffffff'), 0, 0.8, 0, 0.04, 1.6), softBox(paint('#ffe14d', { glow: 0.9 }), 0.38, 1.35, 0, 0.75, 0.42, 0.04, 0.02));
  world.add(flag);
  const pip = world.pip({ colour: '#ff7a3d', hat: 'cap' }, -3.6, -0.25, 0.4, 1.3, 1.2);
  const bubbles = distractions.map((icon, i) => {
    const bubble = group(ball(glass('#ffd7f3', 0.3), 0, 0, 0, 0.5), sign(icon, { back: '#5a1f7a', size: 1.1 }));
    world.add(pickable(placeAt(bubble, -3.4 + i * 1.3, 2.4, 1.3), 'park' + i));
    return bubble;
  });
  const topOf = (index) => (index + 1) * 0.42 - 0.28;
  const placeOf = (index) => -1.6 + index * Math.min(0.95, 5.6 / Math.max(1, pieces.length));
  function rebuild() {
    for (const child of [...blocks.children]) { child.traverse((node) => { node.geometry?.dispose(); node.material?.map?.dispose(); }); blocks.remove(child); }
    if (pieces.length === 1) {
      const boulder = rock(paint('#8c3f8f', { flat: true }), 1, 1.35, 0, 1.9, 5);
      const label = sign('60 min', { back: '#ff3f7f', size: 1.2 });
      label.position.set(1, 3.6, 0);
      blocks.add(pickable(boulder, 'split'), label);
      return;
    }
    const wide = Math.min(0.92, 5.4 / pieces.length);
    pieces.forEach((minutes, i) => {
      const height = (i + 1) * 0.42;
      const step = softBox(paint(colours[i % colours.length], { glow: 0.22, rough: 0.35 }), placeOf(i), height / 2 - 0.3, 0, wide, height, 1.7, 0.06);
      blocks.add(step);
      if (pieces.length <= 6) {
        const label = sign(String(minutes), { back: '#2a1059', size: 0.62 });
        label.position.set(placeOf(i), height / 2, 0.95);
        blocks.add(label);
      }
    });
  }
  rebuild();
  const biggest = () => Math.max(...pieces);
  world.game = makeGame({
    mission: ['This task feels huge. Break it until every step is 15 minutes or less.', 'Break it into steps of 10 minutes or less. Park the distraction too.', 'Tiny steps today: 5 minutes or less. Park both distractions.'][tier],
    win: 'You reached the top! Small clear steps are easier to start.',
    onWin() { world.celebrate([placeOf(pieces.length - 1), topOf(pieces.length - 1) + 1, 0]); pip.userData.mood = 'cheer'; },
    controls: () => [
      button('split', '🔨 Break the biggest step', { disabled: climbing >= 0 || biggest() <= 5 }),
      ...distractions.map((icon, i) => button('park' + i, 'Park {thing} for later', { fields: { thing: icon }, pressed: parked.has(i), disabled: climbing >= 0 })),
      button('start', '🚀 Start with step 1', { main: true, disabled: climbing >= 0 }),
    ],
    progress: () => clamp(Math.log2(60 / biggest()) / Math.log2(60 / target), 0, 1) * 0.6 + (climbing >= 0 ? (climbing / pieces.length) * 0.35 : 0),
    restart() { pieces = [60]; parked.clear(); climbing = -1; rebuild(); pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id === 'split') {
        const size = biggest();
        pieces = pieces.flatMap((minutes) => (minutes === size ? (size === 15 ? [5, 5, 5] : size === 60 && tier > 0 ? [20, 20, 20] : size === 30 ? [15, 15] : size === 60 ? [30, 30] : size === 20 ? [10, 10] : [5, 5]) : [minutes]));
        rebuild();
        tell('Now the biggest step takes {n} minutes.', 'info', { n: biggest() });
      } else if (id.startsWith('park')) {
        const index = Number(id.slice(4));
        if (parked.has(index)) parked.delete(index);
        else parked.add(index);
        tell('Parked is not gone. You can come back to it after.');
      } else if (biggest() > target) { pip.userData.mood = 'worry'; tell('A {n}-minute step still looks too big. Break it again.', 'try', { n: biggest() }); }
      else if (parked.size < distractions.length) { pip.userData.mood = 'worry'; tell('Something is still calling for attention. Park it first.', 'try'); }
      else { climbing = 0; climbShare = 0; pip.userData.mood = 'walk'; tell('Just step 1. Then the next one.', 'good'); }
    },
    update(time, seconds, tell) {
      if (climbing < 0 || climbing >= pieces.length) return;
      climbShare += seconds * Math.max(1.6, pieces.length / 4);
      if (climbShare < 1) return;
      climbShare = 0;
      climbing += 1;
      if (climbing === pieces.length) tell.win();
    },
  });
  world.every((time, seconds) => {
    const stepIndex = Math.min(climbing, pieces.length - 1);
    const from = climbing <= 0 ? [-2.7, -0.25] : [placeOf(climbing - 1), topOf(climbing - 1) + 0.02];
    if (climbing >= 0 && climbing < pieces.length) pip.position.set(lerp(from[0], placeOf(stepIndex), climbShare), lerp(from[1], topOf(stepIndex) + 0.02, climbShare) + Math.sin(climbShare * Math.PI) * 0.35, 0.1);
    else if (climbing < 0) pip.position.lerp(new THREE.Vector3(-3.2, -0.25, 0.4), seconds ? 0.1 : 1);
    flag.position.set(pieces.length === 1 ? 1 : placeOf(pieces.length - 1) + 0.1, pieces.length === 1 ? 2.8 : topOf(pieces.length - 1), -0.4);
    flag.children[1].rotation.y = Math.sin(time * 3) * 0.25;
    if (pieces.length === 1) blocks.children[0].rotation.y = Math.sin(time * 0.6) * 0.1;
    grid.position.z = (time * 0.9) % 1.5;
    bubbles.forEach((bubble, i) => {
      const away = parked.has(i);
      const wish = away ? new THREE.Vector3(-6.4 + i * 1.2, 0.4, -2.4) : new THREE.Vector3(pip.position.x + Math.sin(time * 1.7 + i * 3) * 0.95, 1.95 + pip.position.y + Math.sin(time * 2.6 + i) * 0.24, 1);
      bubble.position.lerp(wish, seconds ? 0.07 : 1);
      bubble.scale.setScalar(away ? 0.62 : 0.85 + Math.sin(time * 5 + i) * 0.05);
    });
  });
  world.floaters({ count: 140, colour: '#ff9ae6', size: 0.09, area: [22, 8, 16], fall: -0.25 });
  world.shots = [{ yaw: 0.2, pitch: 0.12, distance: 11 }, { yaw: 0.8, pitch: 0.4, distance: 10 }, { yaw: -0.3, pitch: 0.16, distance: 12, target: [1.6, 2, 0] }];
  world.show = (beat) => { pieces = [[60], [30, 30], tier === 0 ? [15, 15, 15, 15] : [10, 10, 10, 10, 10, 10]][beat] || [60]; rebuild(); };
  return world;
}

/* Healthcare: get ready for a short appointment. */
export function healthcareWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'dawn', camera: { yaw: 0.3, pitch: 0.22, distance: 12.5, target: [0, 1.6, 0] } });
  const land = world.land({ low: '#7fb87a', high: '#c9dc93', flat: 7, rise: 1.4 });
  world.grass({ land, from: 5, to: 16, count: 2200, colour: '#8dc873' });
  world.scatter((seed) => tree(seed % 2 ? 'round' : 'blossom', seed), 22, { from: 8, to: 20, land, size: [1.2, 2] });
  const clinic = group(
    softBox(paint('#fdf8f0'), 0, 1.5, 0, 6.4, 3, 2.6, 0.12), softBox(paint('#3bb6b0'), 0, 3.12, 0, 6.8, 0.3, 3, 0.12),
    softBox(paint('#ffffff', { glow: 0.3 }), 0, 3.9, 0.2, 1.3, 1.3, 0.3, 0.18), softBox(paint('#ff5d73', { glow: 0.7 }), 0, 3.9, 0.38, 0.86, 0.26, 0.1, 0.04), softBox(paint('#ff5d73', { glow: 0.7 }), 0, 3.9, 0.38, 0.26, 0.86, 0.1, 0.04),
    softBox(glass('#a8e6ff', 0.6), 0, 0.98, 1.32, 1.5, 1.9, 0.06, 0.04),
    ...[-2.2, 2.2].map((x) => softBox(paint('#a8dcf5', { rough: 0.05, metal: 0.4 }), x, 1.6, 1.3, 1.3, 1.1, 0.08, 0.05)),
  );
  world.add(placeAt(clinic, 0, 0, -3.6), softBox(paint('#e9dcc6'), 0, 0.02, 1, 2, 0.08, 7, 0.04));
  world.pip({ colour: '#ffffff', hat: 'antenna' }, 2.1, 0, -1.2, -0.3, 1.35).userData.mood = 'wave';
  const pip = world.pip({ colour: '#38a7ff' }, -2.2, 0, 1.2, 0.8, 1.35);
  const bag = group(softBox(paint('#ff8f5a'), 0, 0.6, 0, 1.1, 1.1, 0.7, 0.24), softBox(paint('#e2703c'), 0, 0.42, 0.36, 0.76, 0.5, 0.16, 0.1), hoop(paint('#7a3d22'), 0, 1.22, 0, 0.2, 0.045), softBox(paint('#7a3d22'), 0, 0.95, 0.35, 1.0, 0.07, 0.06, 0.02));
  world.add(placeAt(bag, 0.2, 0.05, 1.9, -0.15));

  const cards = [
    [
      { id: 'worry', icon: '❓', label: 'My biggest question', good: true },
      { id: 'medicine', icon: '💊', label: 'List of my medicines', good: true },
      { id: 'when', icon: '📅', label: 'When it started', good: true },
      { id: 'toy', icon: '🏆', label: 'All my old trophies', good: false, why: 'Trophies are fun, but they do not help the doctor today.' },
    ],
    [
      { id: 'worry', icon: '1️⃣', label: 'Worst problem, said first', good: true },
      { id: 'change', icon: '📈', label: 'What changed since last time', good: true },
      { id: 'help', icon: '🤝', label: 'What helps me talk', good: true },
      { id: 'guess', icon: '🌐', label: 'An illness I decided I have', good: false, why: 'Describe what you feel. Finding the cause is work to do together.' },
      { id: 'hide', icon: '🤐', label: 'Hide my vitamins', good: false, why: 'Vitamins can change how medicines work. Share them too.' },
    ],
    [
      { id: 'pain', icon: '❗', label: 'New strong pain (5 min)', good: true, minutes: 5 },
      { id: 'refill', icon: '💊', label: 'Medicine runs out soon (2 min)', good: true, minutes: 2 },
      { id: 'next', icon: '📝', label: 'Repeat the plan back (2 min)', good: true, minutes: 2 },
      { id: 'story', icon: '📖', label: 'Whole life story (10 min)', good: false, minutes: 10, why: 'The full story does not fit. Bring it as a short written note.' },
      { id: 'mild', icon: '🧦', label: 'Itchy sock last year (4 min)', good: false, minutes: 4, why: 'That one can wait for another visit.' },
    ],
  ][tier];
  const boards = cards.map((card, i) => {
    const spot = [-2.7 + i * (5.6 / (cards.length - 1)), 2.7 + (i % 2) * 0.4, 1.6];
    const icon = sign(card.icon, { back: '#ffffff', size: 1.25 });
    icon.position.z = 0.12;
    const board = group(softBox(paint(['#ffd166', '#7ee0c2', '#8fc7ff', '#ffa8c5', '#c9b2ff'][i], { rough: 0.5 }), 0, 0, 0, 1.0, 1.25, 0.1, 0.05), icon);
    board.userData.spot = spot;
    world.add(pickable(placeAt(board, ...spot), card.id));
    return board;
  });
  let packed = new Set();
  world.game = makeChoiceGame({
    choices: cards,
    limit: 3,
    checkLabel: 'I am ready to go in',
    mission: ['Pack 3 things that will help at the appointment.', 'Pick the 3 most useful things to say or bring.', 'You have 10 minutes with the doctor. Pick 3 that fit and matter most.'][tier],
    win: 'Ready! The important things get said, even if you feel nervous.',
    check: (chosen) => (tier === 2 && cards.filter((card) => chosen.has(card.id)).reduce((sum, card) => sum + card.minutes, 0) > 10 ? 'That takes more than 10 minutes. Swap something.' : null),
    onChange(chosen) { packed = new Set(chosen); pip.userData.mood = chosen.size ? 'wave' : 'idle'; },
    onWin() { world.celebrate([0, 2.5, 1.5]); pip.userData.mood = 'cheer'; },
  });
  world.every((time, seconds) => {
    boards.forEach((board, i) => {
      const inside = packed.has(cards[i].id);
      const [x, y, z] = board.userData.spot;
      const wish = inside ? new THREE.Vector3(0.2 + ([...packed].indexOf(cards[i].id) - 1) * 0.32, 1.45, 1.85) : new THREE.Vector3(x, y + Math.sin(time * 1.4 + i) * 0.1, z);
      board.position.lerp(wish, seconds ? 1 - Math.exp(-seconds * 6) : 1);
      board.scale.setScalar(lerp(board.scale.x, inside ? 0.5 : 1, seconds ? 0.12 : 1));
      board.rotation.y = Math.sin(time * 0.9 + i) * 0.16;
    });
    bag.scale.y = 1 + Math.sin(time * 2) * 0.012;
  });
  world.birds(4, { height: 7, reach: 10 });
  world.shots = [{ yaw: 0.5, pitch: 0.16, distance: 8, target: [-1.4, 1.2, 0.8] }, { yaw: 0, pitch: 0.18, distance: 8.5, target: [0, 1.9, 1] }, { yaw: -0.5, pitch: 0.25, distance: 11 }];
  return world;
}

/* Philosophy: weigh reasons in a temple above the clouds. */
export function philosophyWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'sunset', camera: { yaw: 0.2, pitch: 0.2, distance: 14, target: [0, 2.2, 0] } });
  const marble = paint('#f4ece0', { rough: 0.32 });
  const gold = paint('#f0b93e', { metal: 0.9, rough: 0.22 });
  for (let i = 0; i < 3; i++) world.add(tube(marble, 0, -0.15 - i * 0.32, 0, 5 + i * 0.55, 0.32, 5 + i * 0.55, 64));
  for (let i = 0; i < 9; i++) {
    const angle = Math.PI * 0.62 + i * 0.345;
    const broken = i === 7;
    const column = group(softBox(marble, 0, 0.12, 0, 0.9, 0.24, 0.9, 0.05), tube(marble, 0, broken ? 1.1 : 2.2, 0, 0.29, broken ? 1.8 : 4, 0.35, 18), ...(broken ? [] : [softBox(marble, 0, 4.32, 0, 0.95, 0.26, 0.95, 0.06)]));
    world.add(placeAt(column, Math.sin(angle) * 4.35, 0, Math.cos(angle) * 4.35, angle));
  }
  const ringBeam = hoop(marble, 0, 4.6, 0, 4.35, 0.2);
  ringBeam.rotation.set(QUARTER_TURN, 0, 0);
  ringBeam.geometry.dispose();
  ringBeam.geometry = new THREE.TorusGeometry(4.35, 0.22, 10, 60, Math.PI * 0.86);
  ringBeam.rotation.z = -Math.PI * 0.94;
  world.add(ringBeam);
  for (let i = 0; i < 46; i++) {
    const angle = steadyRandom(i) * Math.PI * 2;
    const reach = 7 + steadyRandom(i * 3) * 26;
    const puff = ball(paint(i % 3 ? '#ffd9c7' : '#fff1e6', { rough: 1 }), Math.sin(angle) * reach, -2.8 - steadyRandom(i * 5) * 1.4, Math.cos(angle) * reach, 1.6 + steadyRandom(i * 7) * 2.6);
    puff.scale.y = 0.42;
    puff.castShadow = false;
    world.add(puff);
  }
  world.add(tube(gold, 0, 0.12, 0, 0.75, 0.24), tube(gold, 0, 1.6, 0, 0.09, 2.9, 0.15), ball(gold, 0, 3.12, 0, 0.17));
  const arm = group(rod(gold, [-2, 0, 0], [2, 0, 0], 0.055));
  arm.position.y = 3.05;
  world.add(arm);
  const pans = [-1, 1].map((side) => {
    const pan = group(...[0, 1, 2].map((i) => rod(gold, [0, 0, 0], [Math.sin(i * 2.09) * 0.62, -1.15, Math.cos(i * 2.09) * 0.62], 0.012)), shape(new THREE.SphereGeometry(0.72, 32, 12, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), new THREE.MeshStandardMaterial({ color: '#f0b93e', metalness: 0.9, roughness: 0.24, side: THREE.DoubleSide }), 0, -0.8, 0));
    pan.userData.side = side;
    world.add(pan);
    return pan;
  });
  const doubt = rock(paint('#5a4a7a', { flat: true }), 0, -1.12, 0, 0.4, 3);
  pans[0].add(doubt);

  const claims = ['Claim: “It rained last night.”', 'Claim: “This plant food works.”', 'Claim: “Our town should build a bike lane.”'];
  const reasons = [
    [
      { id: 'wet', label: 'The ground is wet everywhere', good: true },
      { id: 'saw', label: 'A neighbour filmed the rain', good: true },
      { id: 'want', label: 'I want it to be true', good: false, why: 'Wanting something does not make it true.' },
      { id: 'loud', label: 'Someone shouted it', good: false, why: 'A loud voice adds no evidence.' },
    ],
    [
      { id: 'compare', label: 'Plants with it grew more than plants without it', good: true },
      { id: 'again', label: 'Other people repeated the test', good: true },
      { id: 'famous', label: 'A famous singer likes it', good: false, why: 'Fame is not the same as knowing about plants.' },
      { id: 'one', label: 'One plant grew once', good: false, why: 'One case could be luck. Compare more plants.' },
    ],
    [
      { id: 'counts', label: 'Crash numbers fell in similar towns', good: true },
      { id: 'cost', label: 'The cost was checked and fits', good: true },
      { id: 'critic', label: 'It answers the best argument against it', good: true },
      { id: 'enemy', label: 'People who disagree are silly', good: false, why: 'That attacks people. It does not answer their argument.' },
      { id: 'always', label: 'We always did it this way', good: false, why: 'Old habits can be good or bad. They still need reasons.' },
    ],
  ][tier];
  let placed = new Set();
  const stones = reasons.map((reason, i) => {
    const crystal = gem(paint(['#5ad1ff', '#7dff9a', '#ffd84d', '#ff8ac2', '#b79bff'][i], { rough: 0.08, metal: 0.1, glow: 0.35 }), 0, 0, 0, 0.36);
    const number = sign(String(i + 1), { back: '#4a2f6b', size: 0.62 });
    number.position.y = 0.62;
    const stone = group(crystal, number);
    stone.userData.spot = [-2.4 + i * (4.8 / (reasons.length - 1)), 0.7, 3.1];
    return world.add(pickable(placeAt(stone, ...stone.userData.spot), reason.id));
  });
  const pip = world.pip({ colour: '#b06bff' }, -3.1, 0.02, 1.7, 0.8, 1.2);
  let tilt = 0.24;
  world.game = makeChoiceGame({
    choices: reasons.map((reason, i) => ({ ...reason, label: reason.label })),
    checkLabel: 'Weigh the reasons',
    mission: claims[tier] + ' ' + 'Put only strong reasons on the scale.',
    missionParts: [claims[tier], 'Put only strong reasons on the scale.'],
    win: 'Well weighed. Strong reasons can be checked and really support the claim.',
    onChange(chosen) { placed = new Set(chosen); },
    onWin() { world.celebrate([0, 3.4, 0]); pip.userData.mood = 'cheer'; },
  });
  world.game.missionParts = [claims[tier], 'Put only strong reasons on the scale.'];
  world.every((time, seconds) => {
    const goodCount = reasons.filter((reason) => reason.good).length;
    // Weak reasons are pretty but weigh nothing.
    const weight = reasons.filter((reason) => reason.good && placed.has(reason.id)).length / goodCount;
    const share = seconds ? 1 - Math.exp(-seconds * 2.6) : 1;
    tilt = lerp(tilt, 0.24 - weight * 0.44, share);
    arm.rotation.z = tilt + Math.sin(time * 1.2) * 0.012;
    for (const pan of pans) {
      const { side } = pan.userData;
      pan.position.set(Math.cos(arm.rotation.z) * 2 * side, 3.05 + Math.sin(arm.rotation.z) * 2 * side, 0);
      pan.rotation.z = Math.sin(time * 1.3 + side) * 0.02;
    }
    let order = 0;
    stones.forEach((stone, i) => {
      const [x, y, z] = stone.userData.spot;
      const onScale = placed.has(reasons[i].id);
      const angle = order * 2.1;
      const wish = onScale ? new THREE.Vector3(pans[1].position.x + Math.sin(angle) * 0.32, pans[1].position.y - 1.02 + (order > 2 ? 0.4 : 0), Math.cos(angle) * 0.32) : new THREE.Vector3(x, y + Math.sin(time * 1.5 + i) * 0.09, z);
      if (onScale) order += 1;
      stone.position.lerp(wish, seconds ? 1 - Math.exp(-seconds * 6) : 1);
      stone.children[0].rotation.y = time * 0.9 + i;
      stone.scale.setScalar(onScale ? 0.82 : 1);
    });
  });
  world.floaters({ count: 100, colour: '#ffe2a8', size: 0.08, area: [14, 7, 14], fall: -0.1 });
  world.shots = [{ yaw: 0, pitch: 0.1, distance: 10 }, { yaw: 0.8, pitch: 0.26, distance: 8.5 }, { yaw: -0.5, pitch: 0.34, distance: 12 }];
  return world;
}

/* Education: remember a pattern of lanterns without peeking. */
export function educationWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'night', camera: { yaw: 0, pitch: 0.3, distance: 12.5, target: [0, 1.7, 0] } });
  const land = world.land({ low: '#20406b', high: '#3a6a8a', flat: 5.5, rise: 2.2 });
  world.grass({ land, from: 3.6, to: 13, count: 2400, colour: '#3f7f9a' });
  world.scatter((seed) => tree(seed % 2 ? 'pine' : 'round', seed), 28, { from: 7, to: 20, land, size: [1.3, 2.4] });
  world.add(tube(paint('#5b4a8a'), 0, 0.02, 0, 3.7, 0.14, 3.8, 48));
  const book = group(softBox(paint('#ff8a5c'), 0, 0.08, 0, 2.5, 0.12, 1.7, 0.05), ...[-1, 1].map((side) => { const page = softBox(paint('#fff9ea'), side * 0.6, 0.2, 0, 1.14, 0.14, 1.5, 0.06); page.rotation.z = side * -0.07; return page; }));
  world.add(placeAt(book, 0, 0.1, 1.5));

  const names = ['⭐ Star', '🌙 Moon', '🍃 Leaf', '💧 Drop', '🔥 Flame', '❄ Snow'];
  const colours = ['#ffd23f', '#a99bff', '#5fe08a', '#4db8ff', '#ff7a4a', '#d9f4ff'];
  const count = [4, 5, 6][tier];
  const LENGTHS = [[2, 3], [3, 4], [3, 4, 5]][tier];
  const lanterns = Array.from({ length: count }, (unused, i) => {
    const skin = paint(colours[i], { glow: 0.2, rough: 0.4 });
    const body = pill(skin, 0, 0, 0, 0.42, 0.34);
    const icon = sign(names[i].split(' ')[0], { back: '#241a4d', size: 1.05 });
    icon.position.z = 0.55;
    const lantern = group(body, tube(paint('#3a2b6b'), 0, 0.62, 0, 0.18, 0.12), tube(paint('#3a2b6b'), 0, -0.62, 0, 0.18, 0.12), icon);
    const angle = (i - (count - 1) / 2) * 0.5;
    placeAt(lantern, Math.sin(angle) * 3.7, 2.35 + Math.cos(angle * 2) * 0.35, Math.cos(angle) * 3.7 - 3.4);
    lantern.userData = { ...lantern.userData, skin, home: lantern.position.y, flash: 0 };
    return world.add(pickable(lantern, 'lamp' + i));
  });
  const glowLamp = world.lamp('#ffd9a0', 0, 2.6, 1.4, 12, 9);
  const pip = world.pip({ colour: '#ffb03a', hat: 'cap' }, -2.3, 0.08, 1.7, 0.6, 1.2);

  let round = 0;
  let pattern = [];
  let guessed = 0;
  let playing = -1;
  let wait = 0;
  let seed = 1;
  let peeked = false;
  function newPattern() {
    pattern = [];
    while (pattern.length < LENGTHS[round]) {
      const next = Math.floor(steadyRandom(seed++ * 3.7 + tier * 11) * count);
      if (next !== pattern.at(-1)) pattern.push(next);
    }
    guessed = 0;
    peeked = false;
  }
  newPattern();
  world.game = makeGame({
    mission: 'Look once, then remember the order by yourself.',
    win: 'You remembered it all! Pulling an answer out of your memory makes it stronger.',
    onWin() { world.celebrate([0, 3, 0]); pip.userData.mood = 'cheer'; },
    controls: () => [
      button('show', peeked ? 'Show it again' : 'Show the pattern', { main: !peeked, disabled: playing >= 0 }),
      ...lanterns.map((lantern, i) => button('lamp' + i, names[i], { disabled: playing >= 0 || !peeked })),
    ],
    progress: () => (round + guessed / LENGTHS[round]) / LENGTHS.length,
    restart() { round = 0; seed += 5; newPattern(); playing = -1; pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id === 'show') { playing = 0; wait = 0.5; guessed = 0; pip.userData.mood = 'wave'; tell('Look carefully…'); return; }
      const index = Number(id.slice(4));
      lanterns[index].userData.flash = 1;
      if (index !== pattern[guessed]) {
        guessed = 0;
        pip.userData.mood = 'worry';
        tell('Not that one. Try again from the start, or look once more.', 'try');
        return;
      }
      guessed += 1;
      pip.userData.mood = 'idle';
      if (guessed < pattern.length) { tell('Yes! {n} of {total}.', 'good', { n: guessed, total: pattern.length }); return; }
      if (round === LENGTHS.length - 1) { tell.win(); return; }
      round += 1;
      newPattern();
      pip.userData.mood = 'cheer';
      tell('Great recall! The next pattern is longer.', 'good');
    },
    update(time, seconds, tell) {
      if (playing < 0 || (wait -= seconds) > 0) return;
      if (playing < pattern.length) {
        lanterns[pattern[playing]].userData.flash = 1;
        tell('{n}: {name}', 'info', { n: playing + 1, name: names[pattern[playing]] });
        playing += 1;
        wait = 1;
      } else {
        playing = -1;
        peeked = true;
        pip.userData.mood = 'idle';
        tell('Now you. Say it in your head, then press the lanterns in order.');
      }
    },
  });
  world.every((time, seconds) => {
    lanterns.forEach((lantern, i) => {
      const { userData } = lantern;
      userData.flash = Math.max(0, userData.flash - seconds * 1.35);
      userData.skin.emissiveIntensity = 0.16 + userData.flash * 3.2;
      lantern.position.y = userData.home + Math.sin(time * 1.2 + i * 1.3) * 0.12;
      lantern.rotation.z = Math.sin(time * 0.9 + i) * 0.05;
      lantern.scale.setScalar(1 + userData.flash * 0.16);
    });
    glowLamp.intensity = 12 + Math.sin(time * 2) * 2;
    book.rotation.y = Math.sin(time * 0.5) * 0.06;
  });
  world.floaters({ count: 170, colour: '#ffe58a', size: 0.11, area: [18, 6, 16] });
  world.shots = [{ yaw: 0.1, pitch: 0.16, distance: 8.5 }, { yaw: 0.6, pitch: 0.4, distance: 9.5 }, { yaw: -0.4, pitch: 0.2, distance: 10 }];
  return world;
}
