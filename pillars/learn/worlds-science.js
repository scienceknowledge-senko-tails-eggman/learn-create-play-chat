/*
 * Learn Pillar — Science and technology worlds
 * What it does: Builds the Technology, Robotics, Engineering, Math, Science and Farming places and games.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./topic-worlds.js, ./world-game.js, ../shared/world-kit.js
 */
import {
  ball, cone, gem, glass, group, hoop, paint, pickable, placeAt, rock, rod, shape, sign, softBox, startWorld, steadyRandom, THREE, tree, tube,
} from './world-kit.js';
import { button, levelNumber, makeGame, slider } from './world-game.js';

const QUARTER_TURN = Math.PI / 2;
const { lerp, smoothstep, clamp } = THREE.MathUtils;

/* Technology: program a delivery drone above a night city. */
export function technologyWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'night', camera: { yaw: 0.55, pitch: 0.72, distance: 12, target: [0, 0.4, 0] } });
  const maps = [
    { size: 4, start: [0, 3], goal: [2, 1], walls: [[1, 2]], limit: 9 },
    { size: 5, start: [0, 4], goal: [4, 0], walls: [[0, 1], [2, 2], [3, 3], [4, 2]], limit: 14 },
    { size: 5, start: [0, 4], goal: [4, 0], walls: [[1, 1], [2, 2], [3, 3]], limit: 5 },
  ];
  const map = maps[tier];
  const middle = (map.size - 1) / 2;
  const spotOf = ([column, row], height = 0) => [(column - middle) * 1.5, height, (row - middle) * 1.5];

  for (let i = 0; i < 90; i++) {
    const angle = steadyRandom(i) * Math.PI * 2;
    const reach = 8 + steadyRandom(i * 3) * 24;
    const tall = 1.5 + steadyRandom(i * 7) * 7;
    const tower = softBox(paint(['#27336b', '#31407f', '#1f2a5c', '#3b3f8a'][i % 4], { rough: 0.4, metal: 0.3 }), Math.sin(angle) * reach, tall / 2 - 4, Math.cos(angle) * reach, 1.4, tall, 1.4, 0.05);
    world.add(tower);
    for (let j = 0; j < 4; j++) {
      const lit = ['#ffd76b', '#6be4ff', '#ff8ad4'][(i + j) % 3];
      world.add(shape(new THREE.BoxGeometry(1.46, 0.07, 1.46), paint(lit, { glow: 1.5 }), tower.position.x, tower.position.y - tall / 2 + tall * (0.3 + j * 0.18), tower.position.z));
    }
  }
  world.add(softBox(paint('#141b40'), 0, -0.35, 0, map.size * 1.5 + 0.9, 0.5, map.size * 1.5 + 0.9, 0.2));
  for (let column = 0; column < map.size; column++) {
    for (let row = 0; row < map.size; row++) {
      const isGoal = column === map.goal[0] && row === map.goal[1];
      world.add(softBox(paint(isGoal ? '#1fd6a0' : (column + row) % 2 ? '#3a4aa6' : '#4658bd', { glow: isGoal ? 0.7 : 0.08, rough: 0.35 }), ...spotOf([column, row], -0.05), 1.36, 0.14, 1.36, 0.06));
    }
  }
  for (const [i, wall] of map.walls.entries()) {
    const [x, , z] = spotOf(wall);
    const storm = group(softBox(paint('#ff5d8f', { glow: 0.25 }), 0, 0.5, 0, 1, 1, 1, 0.12), sign('!', { back: '#ff5d8f', size: 0.7 }));
    storm.children[1].position.y = 1.5;
    world.add(placeAt(storm, x, 0, z));
    world.every((time) => { storm.position.y = Math.sin(time * 1.6 + i) * 0.06; });
  }
  const house = group(softBox(paint('#fff1d6'), 0, 0.3, 0, 0.7, 0.6, 0.7), cone(paint('#ff7a59', { flat: true }), 0, 0.82, 0, 0.62, 0.5, 4), hoop(paint('#5cffd0', { glow: 2 }), 0, 1.5, 0, 0.4, 0.05));
  world.add(placeAt(house, ...spotOf(map.goal)));
  world.every((time) => { house.children[2].rotation.y = time * 1.6; house.children[2].position.y = 1.55 + Math.sin(time * 2) * 0.1; });

  const spinners = [-1, 1].flatMap((x) => [-1, 1].map((z) => placeAt(group(shape(new THREE.BoxGeometry(0.44, 0.02, 0.07), paint('#e9f4ff')), tube(paint('#22306b'), 0, -0.05, 0, 0.05, 0.1)), x * 0.36, 0.17, z * 0.36)));
  const parcel = group(softBox(paint('#d99a55'), 0, -0.32, 0, 0.36, 0.3, 0.36, 0.03), softBox(paint('#ff5d73'), 0, -0.32, 0, 0.38, 0.31, 0.08, 0.01));
  const drone = group(
    softBox(paint('#f4f7ff', { rough: 0.25, metal: 0.2 }), 0, 0, 0, 0.52, 0.2, 0.6, 0.1),
    ...[-1, 1].map((x) => rod(paint('#8fa3dd'), [x * 0.36, 0.1, x * -0.36], [-x * 0.36, 0.1, x * 0.36], 0.03)),
    ...[-0.1, 0.1].map((x) => ball(paint('#5cf2ff', { glow: 2 }), x, 0.02, -0.3, 0.055)),
    cone(paint('#5cffd0', { glow: 1.2 }), 0, 0.17, -0.1, 0.08, 0.2, 3), ...spinners, parcel,
  );
  world.add(drone);
  world.lamp('#7fd8ff', 0, 5, 0, 30, 14);
  const pip = world.pip({ colour: '#5b7cff', hat: 'antenna' }, -middle * 1.5 - 1.7, -0.1, middle * 1.5 - 0.6, 0.9, 1.05);
  world.add(softBox(paint('#26336e'), -middle * 1.5 - 1.7, -0.3, middle * 1.5 - 0.6, 1.5, 0.4, 1.5, 0.15));

  // Directions: 0 is away from us, then clockwise.
  const ways = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const labels = { forward: '↑ Forward', left: '↺ Turn left', right: '↻ Turn right', forward3: '↑↑↑ Forward 3 times', repeat: '⟳ Repeat all steps so far' };
  let program = [];
  let running = null;
  let pose = { place: [...map.start], way: 0 };
  let shown = { x: spotOf(map.start)[0], z: spotOf(map.start)[2], turn: 0 };
  const signs = group();
  world.add(signs);

  function home() {
    pose = { place: [...map.start], way: 0 };
    running = null;
    pip.userData.mood = 'idle';
  }
  function expand(cards) {
    const moves = [];
    for (const card of cards) {
      if (card === 'forward3') moves.push('forward', 'forward', 'forward');
      else if (card === 'repeat') moves.push(...moves.slice());
      else moves.push(card);
    }
    return moves;
  }
  const cards = tier === 2 ? ['forward', 'left', 'right', 'repeat'] : tier === 1 ? ['forward', 'left', 'right', 'forward3'] : ['forward', 'left', 'right'];
  const game = makeGame({
    mission: ['Plan the steps. Then press Run to deliver the parcel.', 'Fly around the red storm blocks.', 'Use 5 cards or fewer. Repeat can double your steps.'][tier],
    win: 'Delivered! The drone followed your steps in order.',
    onWin() { world.celebrate(spotOf(map.goal, 1)); pip.userData.mood = 'cheer'; },
    controls: () => [
      ...cards.map((card) => button(card, labels[card], { disabled: Boolean(running) || program.length >= map.limit })),
      button('undo', 'Undo', { disabled: Boolean(running) || !program.length }),
      button('run', '▶ Run', { main: true, disabled: Boolean(running) || !program.length }),
    ],
    progress: () => {
      const away = Math.abs(pose.place[0] - map.goal[0]) + Math.abs(pose.place[1] - map.goal[1]);
      return 1 - away / (map.size * 2);
    },
    restart() { program = []; home(); },
    act(id, value, tell) {
      if (id === 'undo') program.pop();
      else if (id === 'run') {
        home();
        running = { moves: expand(program), index: 0, wait: 0.4 };
        pip.userData.mood = 'wave';
        tell('Watch each step.');
        return;
      } else program.push(id);
      home();
      tell('Your steps: {steps}', 'info', { steps: game.readout() || '–' });
    },
    update(time, seconds, tell) {
      if (!running || (running.wait -= seconds) > 0) return;
      const move = running.moves[running.index++];
      running.wait = 0.55;
      if (!move) {
        const arrived = pose.place[0] === map.goal[0] && pose.place[1] === map.goal[1];
        running = null;
        pip.userData.mood = 'idle';
        if (arrived) tell.win();
        else tell('The drone stopped early. Change the steps and run again.', 'try');
        return;
      }
      if (move === 'left') pose.way = (pose.way + 3) % 4;
      else if (move === 'right') pose.way = (pose.way + 1) % 4;
      else {
        const next = [pose.place[0] + ways[pose.way][0], pose.place[1] + ways[pose.way][1]];
        const outside = next.some((spot) => spot < 0 || spot >= map.size);
        if (outside || map.walls.some((wall) => wall[0] === next[0] && wall[1] === next[1])) {
          tell(outside ? 'Step {n} leaves the map. Fix that step.' : 'Step {n} hits a storm block. Fix that step.', 'try', { n: running.index });
          running = null;
          pip.userData.mood = 'worry';
          return;
        }
        pose.place = next;
      }
    },
  });
  game.readout = () => program.map((card) => ({ forward: '↑', left: '↺', right: '↻', forward3: '↑3', repeat: '⟳' }[card])).join(' ');
  world.every((time, seconds) => {
    const share = 1 - Math.exp(-seconds * 7);
    const [x, , z] = spotOf(pose.place);
    const goalTurn = -pose.way * QUARTER_TURN;
    let turnGap = goalTurn - shown.turn;
    turnGap = Math.atan2(Math.sin(turnGap), Math.cos(turnGap));
    shown = { x: lerp(shown.x, x, share), z: lerp(shown.z, z, share), turn: shown.turn + turnGap * share };
    drone.position.set(shown.x, 1.15 + Math.sin(time * 2.6) * 0.08, shown.z);
    drone.rotation.set((shown.z - z) * -0.18, shown.turn, (shown.x - x) * 0.18, 'YXZ');
    for (const spinner of spinners) spinner.rotation.y = time * 32;
  });
  world.floaters({ count: 110, colour: '#8fd9ff', size: 0.07, area: [24, 9, 24], fall: 0.12 });
  world.shots = [{ yaw: 0.4, pitch: 0.4, distance: 9 }, { yaw: 1.1, pitch: 0.75, distance: 12 }, { yaw: -0.4, pitch: 0.5, distance: 8, target: spotOf(map.goal, 0.8) }];
  world.game = game;
  return world;
}

/* Robotics: a Mars rover that must sense a rock and stop in time. */
export function roboticsWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'mars', camera: { yaw: 0.7, pitch: 0.24, distance: 11.5, target: [0.4, 0.8, 0] } });
  const land = world.land({ low: '#a8502c', high: '#d98a55', flat: 7.5, rise: 2.1 });
  world.scatter((seed) => rock(paint(seed % 2 ? '#8c4024' : '#b5633a', { flat: true, rough: 1 }), 0, 0.2, 0, 0.5, seed), 46, { from: 5, to: 30, land, size: [0.4, 2.4] });
  const base = group(
    shape(new THREE.SphereGeometry(1.5, 32, 16, 0, Math.PI * 2, 0, QUARTER_TURN), glass('#bfe9ff', 0.34), 0, 0, 0),
    tube(paint('#f1f1f6', { metal: 0.3 }), 0, 0.12, 0, 1.62, 0.24), ...[0, 1, 2].map((i) => placeAt(tree('round', i), Math.sin(i * 2.1) * 0.7, 0.2, Math.cos(i * 2.1) * 0.7, 0, 0.6)),
  );
  world.add(placeAt(base, -7.4, 0, -4.4));

  const wheels = [];
  const body = group(softBox(paint('#f4f4f8', { metal: 0.35, rough: 0.35 }), 0, 0.72, 0, 1.5, 0.4, 0.95, 0.12), softBox(paint('#20345f', { metal: 0.7, rough: 0.2 }), -0.15, 1.0, 0, 1.25, 0.05, 1.35, 0.02));
  for (const x of [-0.62, 0, 0.62]) for (const z of [-0.6, 0.6]) {
    const wheel = group(tube(paint('#2a2c38', { rough: 0.9 }), 0, 0, 0, 0.27, 0.22, 0.27, 14), tube(paint('#c8ccd8', { metal: 0.8, rough: 0.3 }), 0, 0, 0, 0.13, 0.24));
    wheel.rotation.x = QUARTER_TURN;
    const axle = placeAt(group(wheel), x, 0.27, z);
    wheels.push(axle);
    body.add(axle);
  }
  const head = group(softBox(paint('#e8ebf5', { metal: 0.3 }), 0, 0, 0, 0.34, 0.24, 0.5, 0.08), ...[-0.13, 0.13].map((z) => ball(paint('#48e8ff', { glow: 1.6 }), 0.18, 0, z, 0.08)));
  body.add(tube(paint('#c8ccd8', { metal: 0.7 }), 0.5, 1.22, 0, 0.05, 0.6), placeAt(head, 0.52, 1.6, 0));
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#5cf2ff', transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false }));
  beam.rotation.z = QUARTER_TURN;
  beam.position.set(2.05, 0.9, 0);
  body.add(beam);
  world.add(body);
  const STONE = 4.3;
  const FRONT = 0.85;
  const stone = group(rock(paint('#6c4a8f', { flat: true }), 0, 0.6, 0, 0.95, 4), ...[0, 1, 2].map((i) => gem(paint('#9affea', { glow: 1.3 }), Math.sin(i * 2) * 0.5, 1.05 + i * 0.16, Math.cos(i * 2) * 0.5, 0.2)));
  world.add(placeAt(stone, STONE + 0.85, 0, 0));
  const ideal = hoop(paint('#5cffb0', { glow: 1 }), STONE - 0.75, 0.06, 0, 0.45, 0.04);
  ideal.rotation.x = QUARTER_TURN;
  world.add(ideal);
  const pip = world.pip({ colour: '#ff8a4c', hat: 'helmet' }, -4.6, 0, 2.7, 1.2, 1.1);

  // How far the rover slides after the brakes start, for each speed.
  const slides = [[0.6, 0.6, 0.6], [1.2, 1.2, 1.2], [0.8, 1.9, 3.4]][tier];
  let setting = 1;
  let speedStep = tier === 2 ? 3 : 2;
  let state = 'ready';
  let place = -4.2;
  let brakeAt = 0;
  let brakeFrom = 0;
  const distance = () => STONE - (place + FRONT);
  world.game = makeGame({
    mission: ['Choose when the rover should brake. Stop inside the green ring.', 'The ground is dusty, so the rover slides further.', 'Ice! A fast rover slides much further. Change speed and distance.'][tier],
    win: 'Perfect stop! The sensor saw the rock and your rule braked in time.',
    onWin() { world.celebrate([place + 1, 1, 0]); pip.userData.mood = 'cheer'; },
    controls: () => [
      slider('distance', 'Brake when the rock is this close', 1, 6, setting, { step: 0.2, unit: 'm', disabled: state !== 'ready' }),
      ...(tier === 2 ? [slider('speed', 'Speed', 1, 3, speedStep, { disabled: state !== 'ready' })] : []),
      button('drive', '▶ Drive', { main: true, disabled: state !== 'ready' }),
    ],
    progress: () => (place + 4.2) / 7.6,
    restart() { state = 'ready'; place = -4.2; pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id === 'distance') setting = Number(value);
      else if (id === 'speed') speedStep = Number(value);
      else {
        place = -4.2;
        state = 'driving';
        pip.userData.mood = 'wave';
        tell('Sensing… the rover measures the space ahead.');
      }
    },
    update(time, seconds, tell) {
      if (state === 'driving') {
        place += seconds * (1.1 + speedStep * 0.9);
        if (distance() <= setting) { state = 'braking'; brakeAt = time; brakeFrom = place; }
      } else if (state === 'braking') {
        const share = clamp((time - brakeAt) / 1.1, 0, 1);
        place = Math.min(STONE - FRONT + 0.02, brakeFrom + slides[speedStep - 1] * (1 - (1 - share) ** 2));
        const crashed = distance() <= 0;
        if (share < 1 && !crashed) return;
        state = 'ready';
        if (crashed) { pip.userData.mood = 'worry'; tell('Bump! Brake while the rock is further away.', 'try'); }
        else if (distance() > 1.35) { pip.userData.mood = 'idle'; tell('Safe, but {n} m is too far to scan the rock. Brake a little later.', 'info', { n: distance().toFixed(1) }); }
        else tell.win();
      }
    },
  });
  world.every((time) => {
    const moving = state === 'driving' || state === 'braking';
    const idle = moving ? 0 : Math.sin(time * 1.4) * 0.02;
    body.position.set(place, idle + (moving ? Math.abs(Math.sin(time * 16)) * 0.025 : 0), 0);
    body.rotation.z = state === 'braking' ? -0.05 : 0;
    for (const wheel of wheels) wheel.rotation.z = -place / 0.27;
    head.rotation.y = moving ? 0 : Math.sin(time * 0.8) * 0.5;
    beam.material.opacity = 0.12 + Math.sin(time * 7) * 0.05;
    beam.material.color.set(distance() <= setting ? '#ff6b6b' : '#5cf2ff');
    stone.children.slice(1).forEach((crystal, i) => { crystal.rotation.y = time + i; });
  });
  world.floaters({ count: 220, colour: '#ffd0a0', size: 0.06, area: [26, 5, 20], drift: 1.4, glow: 1 });
  world.shots = [{ yaw: 1.2, pitch: 0.2, distance: 8, target: [-2.8, 1, 0] }, { yaw: 0.5, pitch: 0.32, distance: 11, target: [1, 0.8, 0] }, { yaw: 0.2, pitch: 0.24, distance: 8, target: [3.4, 0.8, 0] }];
  return world;
}

/* Engineering: brace a canyon bridge so a truck can cross. */
export function engineeringWorld(renderer, level) {
  const tier = levelNumber(level);
  const bays = [3, 4, 4][tier];
  const world = startWorld(renderer, { sky: 'dawn', camera: { yaw: 0.25, pitch: 0.24, distance: 15, target: [0, 1, 0] } });
  const half = bays * 0.95;
  for (const side of [-1, 1]) {
    const cliff = group();
    for (let i = 0; i < 9; i++) {
      const width = 5 + steadyRandom(i * 3 + side) * 2;
      cliff.add(softBox(paint(['#c8794e', '#b7633f', '#d98f5f'][i % 3], { rough: 1 }), side * (half + width / 2 + 0.1 + steadyRandom(i + side * 9) * 0.35), -0.55 - i * 0.72, 0, width, 0.74, 9 + steadyRandom(i) * 3, 0.16));
    }
    cliff.add(softBox(paint('#79b356'), side * (half + 4.6), -0.13, 0, 9, 0.22, 10, 0.1));
    for (let i = 0; i < 6; i++) cliff.add(placeAt(tree(i % 2 ? 'pine' : 'round', i + side * 7), side * (half + 2.3 + steadyRandom(i * 9 + side) * 5), 0, (i % 2 ? -1 : 1) * (2 + steadyRandom(i * 4) * 2.4), 0, 1 + steadyRandom(i) * 0.6));
    world.add(cliff);
  }
  world.water({ colour: '#2aa3c4', height: -6, size: 60 });
  const land = world.land({ low: '#9c5a3c', high: '#c98058', flat: 15, rise: 3, size: 110 });
  land.position.y = -7;

  const steel = paint('#e8503a', { metal: 0.45, rough: 0.35 });
  const braceSteel = paint('#ffd23f', { metal: 0.4, rough: 0.3 });
  const bridge = group();
  world.add(bridge);
  const TOP = 1.5;
  const corner = (index, height) => [(index - bays / 2) * 1.9, height, 0];
  const frame = [];
  for (const z of [-0.75, 0.75]) {
    const sideFrame = group();
    for (let i = 0; i <= bays; i++) {
      const [x] = corner(i, 0);
      sideFrame.add(rod(steel, [x, 0, 0], [x, TOP, 0], 0.075), ball(steel, x, 0, 0, 0.12), ball(steel, x, TOP, 0, 0.12));
      if (i < bays) sideFrame.add(rod(steel, [x, 0, 0], [x + 1.9, 0, 0], 0.085), rod(steel, [x, TOP, 0], [x + 1.9, TOP, 0], 0.085));
    }
    sideFrame.position.z = z;
    frame.push(sideFrame);
    bridge.add(sideFrame);
  }
  bridge.add(softBox(paint('#5b6072', { rough: 0.9 }), 0, -0.02, 0, bays * 1.9, 0.12, 1.4, 0.03));
  const braces = Array.from({ length: bays }, () => 0);
  const braceParts = braces.map((value, bay) => {
    const [x] = corner(bay, 0);
    return [1, 2].map((kind) => group(...[-0.75, 0.75].map((z) => rod(braceSteel,
      kind === 1 ? [x, 0, z] : [x, TOP, z], kind === 1 ? [x + 1.9, TOP, z] : [x + 1.9, 0, z], 0.06))));
  });
  for (const pair of braceParts) bridge.add(...pair);
  const pads = braces.map((value, bay) => {
    const pad = pickable(sign(String(bay + 1), { back: '#3a2b6b', size: 0.8 }), 'bay' + bay);
    pad.position.set(corner(bay, 0)[0] + 0.95, TOP + 0.55, 0.8);
    bridge.add(pad);
    return pad;
  });

  const truckWheels = [-0.45, 0.5].flatMap((x) => [-0.36, 0.36].map((z) => { const wheel = tube(paint('#22232e'), x, 0.2, z, 0.2, 0.14); wheel.rotation.x = QUARTER_TURN; return wheel; }));
  const truck = group(softBox(paint('#3aa0ff', { rough: 0.3 }), 0.5, 0.55, 0, 0.6, 0.62, 0.8, 0.12), softBox(paint('#cfeeff', { rough: 0.05, metal: 0.3 }), 0.66, 0.68, 0, 0.32, 0.26, 0.72, 0.05), softBox(paint('#fff4e0'), -0.32, 0.62, 0, 1.0, 0.76, 0.84, 0.08), ...truckWheels);
  world.add(truck);
  const startX = -half - 2.2;
  let truckX = startX;
  let crossing = false;
  let sag = 0;
  const pip = world.pip({ colour: '#2fb58a', hat: 'helmet' }, -half - 1.4, 0, 1.9, 0.6, 1.1);

  // Tier 0 accepts any diagonal. Cables only pull, so they must slope down toward the middle.
  const wanted = (bay) => (tier === 0 ? null : bay < bays / 2 ? 2 : 1);
  const strong = (bay) => braces[bay] !== 0 && (wanted(bay) === null || braces[bay] === wanted(bay));
  const names = ['–', '╱', '╲'];
  world.game = makeGame({
    mission: ['Add a diagonal to every square. Then send the truck.', 'These braces are cables. They only work when they are pulled tight.', 'Cables again. Slope each one down toward the middle.'][tier],
    win: 'It holds! Triangles keep their shape, so the bridge stays stiff.',
    onWin() { world.celebrate([0, 2, 0]); pip.userData.mood = 'cheer'; },
    controls: () => [
      ...braces.map((value, bay) => button('bay' + bay, 'Square {n}: {brace}', { fields: { n: bay + 1, brace: names[value] }, pressed: value !== 0, disabled: crossing })),
      button('go', '🚚 Send the truck', { main: true, disabled: crossing }),
    ],
    progress: () => braces.filter((value, bay) => strong(bay)).length / bays,
    restart() { braces.fill(0); truckX = startX; crossing = false; pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id.startsWith('bay')) {
        const bay = Number(id.slice(3));
        braces[bay] = (braces[bay] + 1) % 3;
        tell(braces[bay] ? 'A diagonal turns one square into two triangles.' : 'An empty square can lean over.');
      } else {
        truckX = startX;
        crossing = true;
        pip.userData.mood = 'wave';
        tell('Here it comes…');
      }
    },
    update(time, seconds, tell) {
      if (!crossing) return;
      truckX += seconds * 2.1;
      const bay = Math.floor((truckX + half) / 1.9);
      if (bay >= 0 && bay < bays && !strong(bay)) {
        crossing = false;
        pip.userData.mood = 'worry';
        tell(braces[bay] ? 'Cable {n} went loose. Turn it the other way.' : 'Square {n} leaned over. Give it a diagonal.', 'try', { n: bay + 1 });
        sag = 1;
        truckX = startX;
      } else if (truckX > half + 1.8) { crossing = false; tell.win(); }
    },
  });
  world.every((time, seconds) => {
    sag = Math.max(0, sag - seconds * 0.7);
    const lean = Math.sin(sag * 14) * sag * 0.16;
    bridge.rotation.z = lean * 0.5;
    for (const side of frame) side.children.forEach((part) => { part.rotation.x = 0; });
    braceParts.forEach((pair, bay) => pair.forEach((part, i) => { part.visible = braces[bay] === i + 1; }));
    pads.forEach((pad, bay) => { pad.position.y = TOP + 0.6 + Math.sin(time * 2 + bay) * 0.06; });
    const onBridge = Math.abs(truckX) < half;
    truck.position.set(truckX, (onBridge ? 0.05 : 0) + Math.abs(Math.sin(time * 14)) * 0.012, 0);
    for (const wheel of truckWheels) wheel.rotation.y = -truckX / 0.2;
  });
  world.birds(6, { colour: '#4a3a5a', height: 5, reach: 9 });
  world.shots = [{ yaw: 0.05, pitch: 0.14, distance: 11 }, { yaw: 0.5, pitch: 0.2, distance: 7, target: [-1, 0.9, 0] }, { yaw: -0.7, pitch: 0.3, distance: 13 }];
  return world;
}

/* Math: fill a glass tank to an exact fraction. */
export function mathWorld(renderer, level) {
  const tier = levelNumber(level);
  const setups = [
    { goal: [3, 4], parts: 4, cups: [[1, 2], [1, 4]] },
    { goal: [5, 6], parts: 6, cups: [[1, 2], [1, 3], [1, 6]] },
    { goal: [11, 12], parts: 12, cups: [[1, 3], [1, 4], [1, 6]] },
  ];
  const setup = setups[tier];
  const world = startWorld(renderer, { sky: 'sunset', camera: { yaw: 0.35, pitch: 0.22, distance: 12, target: [0, 1.9, 0] } });
  const land = world.land({ low: '#6d8f4a', high: '#b8a85a', flat: 5, rise: 1.2, edge: 7 });
  world.water({ colour: '#e07a68', height: -0.7 });
  world.grass({ count: 1500, from: 3.4, to: 7, colour: '#b9b254', land });
  world.scatter((seed) => tree('blossom', seed), 7, { from: 4.6, to: 6.4, land, size: [1, 1.5] });

  const TALL = 3;
  const oak = paint('#8a5a3a', { rough: 0.6 });
  world.add(tube(oak, 0, 0.15, 0, 1.7, 0.3), tube(paint('#6d4429'), 0, 0.36, 0, 1.42, 0.14));
  const tank = shape(new THREE.CylinderGeometry(1.15, 1.15, TALL, 48, 1, true), glass('#d9f6ff', 0.2), 0, 0.45 + TALL / 2, 0);
  tank.renderOrder = 3;
  world.add(tank, hoop(paint('#ffe9b8', { metal: 0.8, rough: 0.25 }), 0, 0.45 + TALL, 0, 1.16, 0.06), hoop(paint('#ffe9b8', { metal: 0.8, rough: 0.25 }), 0, 0.47, 0, 1.16, 0.06));
  world.scene.children.filter((node) => node.geometry?.type === 'TorusGeometry').forEach((ring) => { ring.rotation.x = QUARTER_TURN; });
  const potion = paint('#8b5bff', { glow: 0.55, rough: 0.15 });
  const liquid = shape(new THREE.CylinderGeometry(1.08, 1.08, 1, 48), potion, 0, 0.5, 0);
  world.add(liquid);
  const surface = hoop(paint('#d9c6ff', { glow: 1.4 }), 0, 0.5, 0, 1.06, 0.025);
  surface.rotation.x = QUARTER_TURN;
  world.add(surface);
  for (let i = 1; i <= setup.parts; i++) {
    const height = 0.45 + (TALL * i) / setup.parts;
    const goalHere = i * setup.goal[1] === setup.goal[0] * setup.parts;
    const mark = shape(new THREE.TorusGeometry(1.18, goalHere ? 0.035 : 0.014, 8, 48), paint(goalHere ? '#ffd23f' : '#ffffff', { glow: goalHere ? 1.6 : 0.3 }), 0, height, 0);
    mark.rotation.x = QUARTER_TURN;
    world.add(mark);
    if (goalHere) {
      const flag = sign(setup.goal.join('/'), { back: '#d9820a' });
      flag.position.set(1.95, height, 0);
      world.add(flag);
    }
  }
  const cupColours = ['#ff6f91', '#35c9b5', '#ffb03a'];
  const cups = setup.cups.map(([top, bottom], i) => {
    const size = 0.42 + (top / bottom) * 0.7;
    const cup = group(tube(glass('#ffffff', 0.28), 0, size / 2, 0, 0.38, size, 0.3), tube(paint(cupColours[i], { glow: 0.4 }), 0, size * 0.42, 0, 0.33, size * 0.78, 0.27), sign(`${top}/${bottom}`, { back: cupColours[i], size: 0.8 }));
    cup.children[2].position.y = size + 0.5;
    world.add(pickable(placeAt(cup, 2.5 + (i % 2) * 0.5, 0.05, 1.7 - i * 1.6), 'cup' + i));
    return cup;
  });
  const pip = world.pip({ colour: '#ff6f91', hat: 'leaf' }, -2.6, 0, 1.3, 0.9, 1.25);

  let amount = 0;
  let shownAmount = 0;
  let pouring = 0;
  const poured = [];
  const target = (setup.goal[0] * setup.parts) / setup.goal[1];
  world.game = makeGame({
    mission: ['Fill the tank to exactly 3/4.', 'Fill the tank to exactly 5/6.', 'Fill the tank to exactly 11/12, using all three cups.'][tier],
    win: 'Exactly right! Different fractions fit once the pieces are the same size.',
    onWin() { world.celebrate([0, 3.6, 0]); pip.userData.mood = 'cheer'; },
    controls: () => [
      ...setup.cups.map(([top, bottom], i) => button('cup' + i, 'Pour {cup}', { fields: { cup: `${top}/${bottom}` } })),
      button('undo', 'Undo', { disabled: !poured.length }),
    ],
    progress: () => (amount > target ? 0 : amount / target),
    restart() { amount = 0; poured.length = 0; pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id === 'undo') { amount -= poured.pop(); tell('Poured back. Now {n}/{total}.', 'info', { n: amount, total: setup.parts }); return; }
      const index = Number(id.slice(3));
      const [top, bottom] = setup.cups[index];
      const portion = (top * setup.parts) / bottom;
      if (amount + portion > setup.parts) { tell('That would spill over. Undo a cup first.', 'try'); return; }
      amount += portion;
      poured.push(portion);
      pouring = 1;
      potion.color.set(cupColours[index]).lerp(new THREE.Color('#8b5bff'), 0.55);
      potion.emissive.copy(potion.color);
      if (amount === target && (tier < 2 || new Set(poured).size === 3)) tell.win();
      else if (amount > target) { pip.userData.mood = 'worry'; tell('{n}/{total} is past the line. Undo and try another cup.', 'try', { n: amount, total: setup.parts }); }
      else tell('Now the tank holds {n}/{total}.', 'info', { n: amount, total: setup.parts });
    },
  });
  world.every((time, seconds) => {
    shownAmount += (amount / setup.parts - shownAmount) * (1 - Math.exp(-seconds * 4));
    pouring = Math.max(0, pouring - seconds);
    const height = Math.max(0.02, shownAmount * TALL);
    liquid.scale.y = height;
    liquid.position.y = 0.45 + height / 2;
    surface.position.y = 0.45 + height + Math.sin(time * 3) * 0.012;
    surface.rotation.y = Math.sin(time * 2) * 0.02 * (1 + pouring * 4);
    cups.forEach((cup, i) => { cup.position.y = 0.05 + Math.abs(Math.sin(time * 1.3 + i)) * 0.1; });
  });
  world.floaters({ count: 90, colour: '#ffd9a0', size: 0.1, area: [14, 6, 14], fall: -0.18 });
  world.shots = [{ yaw: 0.1, pitch: 0.12, distance: 8 }, { yaw: 1.0, pitch: 0.2, distance: 8.5, target: [1.4, 1.2, 0.4] }, { yaw: -0.5, pitch: 0.3, distance: 10 }];
  return world;
}

/* Science: heat water and watch its particles move. */
export function scienceWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'ice', camera: { yaw: 0.4, pitch: 0.24, distance: 12.5, target: [0, 1.8, 0] } });
  const land = world.land({ low: '#a9cfe3', high: '#ffffff', flat: 6, rise: 2.8 });
  world.scatter((seed) => tree('pine', seed), 34, { from: 6, to: 22, land, size: [1, 2.2] });
  world.scatter((seed) => gem(paint(seed % 2 ? '#9fe3ff' : '#c9f2ff', { rough: 0.05, metal: 0.2, solid: 0.85 }), 0, 0.5, 0, 0.5), 18, { from: 4.6, to: 11, land, size: [0.6, 1.9] });
  const COUNT = 216;
  const WIDE = 1.35;
  world.add(tube(paint('#39506e', { metal: 0.6, rough: 0.3 }), 0, 0.2, 0, 1.75, 0.4));
  const jar = shape(new THREE.CylinderGeometry(1.6, 1.6, 3.3, 48, 1, true), glass('#dff6ff', 0.16), 0, 2.05, 0);
  jar.renderOrder = 4;
  world.add(jar);
  for (const height of [0.42, 3.7]) {
    const rim = hoop(paint('#c7d5e6', { metal: 0.85, rough: 0.2 }), 0, height, 0, 1.6, 0.06);
    rim.rotation.x = QUARTER_TURN;
    world.add(rim);
  }
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.05 }), COUNT);
  drops.castShadow = true;
  drops.frustumCulled = false;
  world.add(drops);
  const flame = group(cone(paint('#ff8a2b', { glow: 2.2 }), 0, 0, 0, 0.32, 0.9), cone(paint('#ffe16b', { glow: 2.6 }), 0, -0.1, 0.02, 0.18, 0.55));
  const flames = [0, 1, 2, 3, 4].map((i) => { const one = flame.clone(); placeAt(one, Math.sin(i * 1.257) * 1.95, 0.4, Math.cos(i * 1.257) * 1.95); world.add(one); return one; });
  const glowLamp = world.lamp('#ff9a4a', 0, 0.8, 2.2, 0, 8);
  const pip = world.pip({ colour: '#3aa0ff', hat: 'cap' }, -3.1, 0, 1.4, 0.95, 1.25);
  world.floaters({ count: 260, colour: '#ffffff', size: 0.08, area: [22, 9, 22], fall: 0.5, glow: 1.2 });

  // Water boils at a lower temperature on a high mountain, where the air pushes down less.
  const boiling = tier === 1 ? 90 : 100;
  let temperature = tier === 2 ? 0 : -20;
  let heat = 0;
  let melted = 0;
  let power = 0;
  const visited = new Set();
  const stateNow = () => (tier === 2 ? (melted >= 1 ? 'liquid' : 'solid') : temperature <= 0 ? 'solid' : temperature < boiling ? 'liquid' : 'gas');
  const goals = tier === 0 ? ['liquid', 'gas'] : ['gas'];
  world.game = makeGame({
    mission: ['Warm the ice. Make liquid water first, then gas.', 'You are on a high mountain. Make the water boil, but stay below 95 °C.', 'Add heat until half of the ice has melted. Watch the thermometer.'][tier],
    win: ['Same water, three states! Heat makes the particles move faster.', 'Boiling at 90 °C! Thin mountain air lets water boil sooner.', 'Half melted, and still 0 °C! The heat was busy breaking up the ice.'][tier],
    onWin() { world.celebrate([0, 3.8, 0]); pip.userData.mood = 'cheer'; },
    controls: () => (tier === 2
      ? [button('add', 'Add heat'), button('remove', 'Take heat away', { disabled: heat === 0 }), button('check', 'Half has melted', { main: true })]
      : [slider('temperature', 'Temperature', -20, 120, temperature, { unit: '°C', step: 1 }), button('check', 'Check the water', { main: true })]),
    progress: () => (tier === 2 ? Math.min(1, melted / 0.5) : visited.size / goals.length),
    restart() { temperature = tier === 2 ? 0 : -20; heat = 0; visited.clear(); pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id === 'temperature') { temperature = Number(value); return; }
      if (id === 'add' || id === 'remove') {
        heat = clamp(heat + (id === 'add' ? 1 : -1), 0, 10);
        tell('{n}% melted. The thermometer still says 0 °C.', 'info', { n: heat * 10 });
        return;
      }
      if (tier === 2) {
        if (heat === 5) tell.win();
        else tell(heat < 5 ? 'Not yet. More ice needs to melt.' : 'Too much has melted. Take some heat away.', 'try');
        return;
      }
      if (tier === 1 && temperature >= 95) { tell('That is too hot for this mission. Try a little cooler.', 'try'); return; }
      const state = stateNow();
      if (state === goals[visited.size]) visited.add(state);
      if (visited.size === goals.length) tell.win();
      else tell({ solid: 'Solid ice: the particles hold their places and shake.', liquid: 'Liquid: the particles slide past each other.', gas: 'Gas: the particles fly apart.' }[state], visited.has(state) ? 'good' : 'info');
    },
  });
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  const mix = { liquid: 0, gas: 0 };
  world.every((time, seconds, { calm } = {}) => {
    const share = 1 - Math.exp(-seconds * 2.2);
    if (tier === 2) melted = lerp(melted, heat / 10, share);
    const wantLiquid = tier === 2 ? 0 : smoothstep(temperature, -2, 6);
    const wantGas = tier === 2 ? 0 : smoothstep(temperature, boiling - 4, boiling + 3);
    mix.liquid = lerp(mix.liquid, wantLiquid, seconds ? share : 1);
    mix.gas = lerp(mix.gas, wantGas, seconds ? share : 1);
    const speed = 0.5 + smoothstep(temperature, -20, 120) * 3.2;
    const clock = calm ? 1 : time;
    for (let i = 0; i < COUNT; i++) {
      const column = (i % 6) - 2.5;
      const layer = Math.floor(i / 36);
      const depth = (Math.floor(i / 6) % 6) - 2.5;
      const shake = 0.018 * speed;
      const ice = [column * 0.36 + Math.sin(clock * 20 + i) * shake, 0.62 + layer * 0.34 + Math.cos(clock * 23 + i * 2) * shake, depth * 0.36 + Math.sin(clock * 18 + i * 3) * shake];
      const swirl = steadyRandom(i) * 6.28 + clock * speed * 0.28 * (0.5 + steadyRandom(i * 3));
      const reach = Math.sqrt(steadyRandom(i * 5)) * WIDE;
      const pool = [Math.sin(swirl) * reach, 0.58 + steadyRandom(i * 7) * 1.35 + Math.sin(clock * speed + i) * 0.07, Math.cos(swirl) * reach];
      const fly = clock * speed * 0.42;
      const cloud = [Math.sin(fly * (0.6 + steadyRandom(i)) + i) * WIDE * 0.95, 0.7 + (0.5 + 0.5 * Math.sin(fly * (0.5 + steadyRandom(i * 2)) + i * 1.7)) * 2.8, Math.cos(fly * (0.55 + steadyRandom(i * 4)) + i * 2.3) * WIDE * 0.95];
      const loose = tier === 2 ? smoothstep(melted, i / COUNT - 0.03, i / COUNT + 0.03) : mix.liquid;
      const spot = ice.map((start, axis) => lerp(lerp(start, tier === 2 && axis === 1 ? 0.55 + steadyRandom(i * 7) * 0.8 : pool[axis], loose), cloud[axis], mix.gas));
      const size = 1 - mix.gas * 0.35;
      matrix.makeScale(size, size, size).setPosition(...spot);
      drops.setMatrixAt(i, matrix);
      drops.setColorAt(i, colour.set('#e8fbff').lerp(new THREE.Color('#2f8dff'), loose).lerp(new THREE.Color('#ffb27a'), mix.gas));
    }
    drops.instanceMatrix.needsUpdate = true;
    drops.instanceColor.needsUpdate = true;
    power = lerp(power, tier === 2 ? heat / 10 : smoothstep(temperature, -10, 110), share);
    glowLamp.intensity = power * 24;
    flames.forEach((one, i) => { one.scale.setScalar(0.01 + power * (0.8 + Math.sin(time * 11 + i * 2) * 0.12)); });
  });
  world.shots = [{ yaw: 0.2, pitch: 0.12, distance: 8 }, { yaw: 0.9, pitch: 0.2, distance: 6.5 }, { yaw: -0.4, pitch: 0.34, distance: 10 }];
  world.show = (beat) => { if (tier < 2) temperature = [-20, 45, 118][beat] ?? -20; else heat = [0, 5, 9][beat] ?? 0; };
  return world;
}

/* Farming: look after one plant for a week. */
export function farmingWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'day', camera: { yaw: 0.45, pitch: 0.24, distance: 9.5, target: [0, 1.1, 0] } });
  const land = world.land({ low: '#5b9c47', high: '#a4cf62', flat: 6.5, rise: 1.5 });
  world.grass({ land, from: 3.1, to: 17, count: 4200, colour: '#7cc04e' });
  world.scatter((seed) => tree(seed % 3 ? 'round' : 'blossom', seed), 22, { from: 9, to: 24, land, size: [1.3, 2.3] });
  const barn = group(softBox(paint('#d9483b'), 0, 0.9, 0, 2.2, 1.8, 1.8, 0.05), softBox(paint('#fff4e4'), 0, 0.6, 0.91, 0.8, 1.2, 0.06, 0.02), softBox(paint('#7a3b32'), 0, 2.05, 0.02, 1.7, 0.7, 1.95, 0.05), softBox(paint('#5e2d28'), 0, 2.4, 0, 1.0, 0.36, 2.05, 0.05));
  world.add(placeAt(barn, -6, 0, -4.5, 0.6, 1.2));
  const soil = paint('#7a4c2c', { rough: 1 });
  world.add(softBox(paint('#c08a55'), 0, 0.16, 0, 4.6, 0.42, 2.7, 0.08), softBox(soil, 0, 0.24, 0, 4.3, 0.42, 2.4, 0.06));
  for (const z of [-0.78, 0, 0.78]) world.add(softBox(soil, 0, 0.45, z, 4.1, 0.16, 0.34, 0.08));

  const DAYS = 7;
  const NEEDS = [{ water: [35, 80], light: [40, 100] }, { water: [40, 70], light: [50, 90] }, { water: [45, 65], light: [55, 80] }][tier];
  // How warm each day is. Hot days dry the soil faster.
  const weather = [[1, 1, 1, 1, 1, 1, 1], [1, 1.6, 0.5, 1, 1.7, 0.4, 1], [1.8, 0.3, 1.5, 0.4, 1.9, 1, 0.3]][tier];
  let day = 0;
  let moisture = 30;
  let water = 20;
  let light = 60;
  let growth = 0.12;
  let shownGrowth = 0.12;
  let bounce = 0;
  const plants = [-1.6, 0, 1.6].flatMap((x) => [-0.78, 0.78].map((z, row) => {
    const leafMaterial = paint('#58b947', { rough: 0.6 });
    const stem = tube(paint('#4a9a3f'), 0, 0.5, 0, 0.045, 1, 0.07);
    const leaves = Array.from({ length: 6 }, (unused, i) => {
      const leaf = ball(leafMaterial, 0, 0, 0, 0.26);
      leaf.scale.set(1.5, 0.16, 0.62);
      leaf.position.x = 0.32;
      const arm = group(leaf);
      arm.position.y = 0.24 + i * 0.13;
      arm.rotation.set(0, i * 2.4, 0.35);
      return arm;
    });
    const petals = Array.from({ length: 10 }, (unused, i) => { const petal = ball(paint('#ffc93b', { glow: 0.12 }), Math.sin(i * 0.628) * 0.26, Math.cos(i * 0.628) * 0.26, 0, 0.12); petal.scale.z = 0.35; return petal; });
    const flower = group(...petals, ball(paint('#6b3f1f'), 0, 0, 0.03, 0.2));
    flower.position.set(0, 1.1, 0.06);
    flower.rotation.x = -0.35;
    const plant = placeAt(group(stem, ...leaves, flower), x, 0.5, z);
    plant.userData = { leaves, flower, leafMaterial, row };
    world.add(plant);
    return plant;
  }));
  const cloud = group(...[[0, 0, 0.55], [0.55, -0.08, 0.42], [-0.55, -0.1, 0.4], [0.1, 0.26, 0.42]].map(([x, y, radius]) => ball(paint('#ffffff', { rough: 1 }), x, y, 0, radius)));
  world.add(placeAt(cloud, 0, 4.1, 0, 0, 1.2));
  const rain = world.floaters({ count: 160, colour: '#7fd0ff', size: 0.1, area: [4, 3.4, 2.4], fall: 5, drift: 0.02, glow: 1.4 });
  rain.position.y = 0.5;
  const pip = world.pip({ colour: '#ff9f43', hat: 'leaf' }, 3.3, 0, 1.6, -0.7, 1.2);
  const sunLight = world.scene.children.find((node) => node.isDirectionalLight);
  const fullSun = sunLight.intensity;

  const names = weather.map((heat) => (heat > 1.3 ? '☀ Hot day' : heat < 0.7 ? '☁ Cool day' : '⛅ Mild day'));
  world.game = makeGame({
    mission: ['Give the plants water and light. Keep them happy for 7 days.', 'Hot days dry the soil. Check the weather before you water.', 'The weather keeps changing. Keep the soil damp, not soaked.'][tier],
    win: 'In full bloom! Steady water, light and time did it.',
    onWin() { world.celebrate([0, 2.4, 0]); pip.userData.mood = 'cheer'; },
    controls: () => [
      slider('water', 'Water', 0, 60, water, { step: 5, unit: '%' }),
      slider('light', 'Light', 0, 100, light, { step: 5, unit: '%' }),
      button('day', 'Next day →', { main: true }),
    ],
    progress: () => day / DAYS,
    restart() { day = 0; moisture = 30; growth = 0.12; pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id === 'water') { water = Number(value); return; }
      if (id === 'light') { light = Number(value); return; }
      moisture = clamp(moisture + water, 0, 100);
      const damp = moisture;
      const thirsty = damp < NEEDS.water[0];
      const soaked = damp > NEEDS.water[1];
      const dark = light < NEEDS.light[0];
      const scorched = light > NEEDS.light[1];
      moisture = clamp(moisture - 20 * weather[day], 0, 100);
      bounce = 1;
      if (thirsty || soaked || dark || scorched) {
        pip.userData.mood = 'worry';
        tell(thirsty ? 'Too dry: the soil was {n}% damp. Add more water.' : soaked ? 'Too wet: the soil was {n}% damp. Roots need air too.' : dark ? 'Too dark. Leaves need light to make food.' : 'Too bright for these leaves. Add some shade.', 'try', { n: Math.round(damp) });
        return;
      }
      day += 1;
      growth = 0.12 + (day / DAYS) * 0.88;
      pip.userData.mood = 'cheer';
      if (day === DAYS) tell.win();
      else tell('Day {n} went well. Soil: {damp}% damp. Next: {weather}', 'good', { n: day, damp: Math.round(moisture), weather: names[day] });
    },
  });
  world.every((time, seconds) => {
    shownGrowth = lerp(shownGrowth, growth, seconds ? 1 - Math.exp(-seconds * 1.6) : 1);
    bounce = Math.max(0, bounce - seconds);
    for (const [i, plant] of plants.entries()) {
      const size = 0.25 + shownGrowth * 1.05;
      plant.scale.set(size, size * (1 + Math.sin(bounce * 12) * bounce * 0.12), size);
      plant.rotation.z = Math.sin(time * 1.3 + i) * 0.05;
      plant.userData.flower.scale.setScalar(Math.max(0.001, smoothstep(shownGrowth, 0.62, 1)));
      plant.userData.leaves.forEach((leaf, j) => { leaf.scale.setScalar(Math.max(0.001, smoothstep(shownGrowth, j * 0.09, j * 0.09 + 0.25))); });
      plant.userData.leafMaterial.color.set(moisture < 15 ? '#b9a94a' : '#58b947');
    }
    soil.color.set('#a8794d').lerp(new THREE.Color('#4a2c1a'), clamp(moisture / 90, 0, 1));
    rain.material.opacity = water / 70;
    cloud.position.x = Math.sin(time * 0.3) * 0.7;
    cloud.children.forEach((puff) => puff.material.color.set('#ffffff').lerp(new THREE.Color('#8fa3bd'), water / 80));
    sunLight.intensity = fullSun * (0.35 + light / 110);
  });
  world.birds(4, { height: 6.5, reach: 9 });
  world.shots = [{ yaw: 0.2, pitch: 0.2, distance: 6.5, target: [0, 0.8, 0] }, { yaw: 0.9, pitch: 0.4, distance: 8 }, { yaw: -0.3, pitch: 0.18, distance: 8, target: [0, 1.3, 0] }];
  world.show = (beat) => { growth = [0.12, 0.5, 1][beat] ?? 0.12; };
  return world;
}
