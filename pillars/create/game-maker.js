/*
 * Create Pillar — Game maker
 * What it does: Lets people draw a map and turns it into a playable 3D game. Nothing moves until the player moves.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ../learn/post-viewer.js, ../learn/world-game.js, ../shared/world-kit.js
 */
import { SKIES, ball, cone, gem, group, hoop, paint, pickable, placeAt, rock, softBox, startWorld, THREE, tree, tube } from './world-kit.js';
import { button, makeGame } from './world-game.js';

export const MAP_SIZE = 9;
export const CELLS = {
  '.': { name: 'Empty', icon: '' },
  s: { name: 'Start', icon: '🟣' },
  i: { name: 'Thing to collect', icon: '⭐' },
  w: { name: 'Wall', icon: '🧱' },
  t: { name: 'Tree', icon: '🌳' },
  m: { name: 'Storm that moves', icon: '🌪️' },
  g: { name: 'Goal', icon: '🏁' },
};
export const GAME_SKIES = Object.keys(SKIES);
export const SKY_NAMES = { day: 'Sunny day', dawn: 'Morning', sunset: 'Sunset', mars: 'Mars', night: 'Night', aurora: 'Northern lights', synth: 'Neon grid', ice: 'Snow', cave: 'Crystal cave' };
export const GAME_ITEMS = { star: 'Stars', gem: 'Gems', apple: 'Apples', heart: 'Hearts' };

const START_MAP = [
  '....g....',
  '.i..w..i.',
  '..t...t..',
  '...m.....',
  '.w.....w.',
  '....i....',
  '..t...t..',
  '.i.....i.',
  '....s....',
].join('');

export function newGame() {
  return { sky: 'day', style: 'cartoon', hero: '#6d5bff', item: 'star', map: START_MAP, win: '' };
}

/* Repairs a saved game so a broken file can never crash the page. */
export function cleanGame(game) {
  const start = newGame();
  const map = typeof game?.map === 'string' && game.map.length === MAP_SIZE * MAP_SIZE ? [...game.map].map((cell) => (Object.hasOwn(CELLS, cell) ? cell : '.')).join('') : start.map;
  return {
    sky: GAME_SKIES.includes(game?.sky) ? game.sky : start.sky,
    style: typeof game?.style === 'string' ? game.style : start.style,
    hero: /^#[0-9a-f]{6}$/i.test(game?.hero) ? game.hero : start.hero,
    item: Object.hasOwn(GAME_ITEMS, game?.item) ? game.item : start.item,
    map,
    win: typeof game?.win === 'string' ? game.win.slice(0, 160) : '',
  };
}

/* What stops this map from being playable? Returns a sentence, or an empty string. */
export function mapProblem(map) {
  if (!map.includes('s')) return 'Add a start.';
  if (!map.includes('g')) return 'Add a goal.';
  // Walk over every reachable square, like water filling a room.
  const reached = new Set([map.indexOf('s')]);
  for (const spot of reached) {
    const column = spot % MAP_SIZE;
    for (const [next, inside] of [[spot - MAP_SIZE, spot >= MAP_SIZE], [spot + MAP_SIZE, spot < MAP_SIZE * (MAP_SIZE - 1)], [spot - 1, column > 0], [spot + 1, column < MAP_SIZE - 1]]) {
      if (inside && !'wt'.includes(map[next])) reached.add(next);
    }
  }
  const blocked = [...map].some((cell, spot) => 'gi'.includes(cell) && !reached.has(spot));
  return blocked ? 'Something cannot be reached. Open a path to it.' : '';
}

const MOVES = { up: [0, -1], left: [-1, 0], right: [1, 0], down: [0, 1] };
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
const ITEM_COLOURS = { star: '#ffd23f', gem: '#5cf2ff', apple: '#ff5d5d', heart: '#ff7ab8' };

function makeItem(kind) {
  const skin = paint(ITEM_COLOURS[kind], { glow: 0.7, rough: 0.25 });
  if (kind === 'gem') return group(gem(skin, 0, 0.62, 0, 0.3));
  if (kind === 'apple') return group(ball(skin, 0, 0.55, 0, 0.27), tube(paint('#5a3a22'), 0, 0.86, 0, 0.025, 0.16));
  if (kind === 'heart') return group(ball(skin, -0.13, 0.7, 0, 0.18), ball(skin, 0.13, 0.7, 0, 0.18), (() => { const point = cone(skin, 0, 0.47, 0, 0.29, 0.4, 20); point.rotation.x = Math.PI; point.scale.z = 0.62; return point; })());
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const reach = i % 2 ? 0.15 : 0.35;
    const angle = (i * Math.PI) / 5;
    if (i) star.lineTo(Math.sin(angle) * reach, Math.cos(angle) * reach);
    else star.moveTo(0, reach);
  }
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.1, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }), skin);
  body.position.y = 0.65;
  body.castShadow = true;
  return group(body);
}

export function buildGameWorld(saved) {
  const settings = cleanGame(saved);
  return (renderer) => {
    const world = startWorld(renderer, { sky: settings.sky, camera: { yaw: 0, pitch: 0.82, distance: 14.5, target: [0, 0, 0.3] } });
    const half = (MAP_SIZE - 1) / 2;
    const spotOf = (spot) => [(spot % MAP_SIZE) - half, 0, Math.floor(spot / MAP_SIZE) - half];
    const light = SKIES[settings.sky];
    const land = world.land({ low: light.ground, high: new THREE.Color(light.ground).lerp(new THREE.Color('#ffffff'), 0.32).getStyle(), flat: 7.5, rise: 2 });
    land.position.y = -0.3;
    world.scatter((seed) => tree(settings.sky === 'ice' ? 'pine' : seed % 2 ? 'round' : 'blossom', seed), 22, { from: 8, to: 19, land, size: [1.2, 2.2] });
    world.add(softBox(paint(new THREE.Color(light.ground).lerp(new THREE.Color('#3a2a55'), 0.45).getStyle()), 0, -0.25, 0, MAP_SIZE + 0.5, 0.4, MAP_SIZE + 0.5, 0.15));
    const items = new Map();
    const storms = [];
    let startSpot = 0;
    for (const [spot, cell] of [...settings.map].entries()) {
      const [x, , z] = spotOf(spot);
      const shade = (spot + Math.floor(spot / MAP_SIZE)) % 2 ? 0.52 : 0.62;
      world.add(pickable(softBox(paint(new THREE.Color(light.ground).lerp(new THREE.Color('#ffffff'), shade).getStyle()), x, -0.03, z, 0.95, 0.12, 0.95, 0.05), 'go' + spot));
      if (cell === 's') startSpot = spot;
      else if (cell === 'i') items.set(spot, world.add(placeAt(makeItem(settings.item), x, 0, z)));
      else if (cell === 'w') world.add(softBox(paint('#b06a4a'), x, 0.42, z, 0.92, 0.85, 0.92, 0.08));
      else if (cell === 't') world.add(placeAt(tree('round', spot), x, 0, z, spot, 0.85));
      else if (cell === 'm') {
        const storm = group(...[0, 1, 2, 3].map((i) => { const loop = hoop(paint('#6b5bd6', { glow: 0.5 }), 0, 0.18 + i * 0.22, 0, 0.14 + i * 0.085, 0.045); loop.rotation.x = Math.PI / 2; return loop; }), rock(paint('#3b2f7a', { flat: true }), 0, 1.05, 0, 0.3, spot));
        world.add(placeAt(storm, x, 0, z));
        storms.push({ body: storm, home: spot, spot, way: 1 });
      } else if (cell === 'g') {
        const flag = group(tube(paint('#ffffff'), 0, 0.8, 0, 0.035, 1.6), softBox(paint('#3ddc97', { glow: 0.6 }), 0.32, 1.36, 0, 0.62, 0.36, 0.04, 0.02), hoop(paint('#3ddc97', { glow: 1.4 }), 0, 0.06, 0, 0.36, 0.03));
        flag.children[2].rotation.x = Math.PI / 2;
        world.add(placeAt(flag, x, 0, z));
      }
    }
    const pip = world.pip({ colour: settings.hero, hat: 'cap' }, ...spotOf(startSpot), 0, 0.92);
    const total = items.size;
    let heroSpot = startSpot;
    let facing = 0;
    let moves = 0;
    const found = new Set();

    function moveStorms() {
      for (const storm of storms) {
        const column = storm.spot % MAP_SIZE;
        const next = storm.spot + storm.way;
        const free = column + storm.way >= 0 && column + storm.way < MAP_SIZE && !'wtgs'.includes(settings.map[next]);
        if (free) storm.spot = next;
        else storm.way *= -1;
      }
    }
    function backToStart(tell) {
      heroSpot = startSpot;
      pip.userData.mood = 'worry';
      tell('The storm blew you back to the start. It only moves when you do.', 'try');
    }
    const game = makeGame({
      mission: total ? 'Collect everything, then reach the flag.' : 'Find a way to the flag.',
      win: settings.win || 'You won!',
      onWin() { world.celebrate([spotOf(heroSpot)[0], 1, spotOf(heroSpot)[2]]); pip.userData.mood = 'cheer'; },
      controls: () => [button('left', '← Left'), button('up', '↑ Up'), button('down', '↓ Down'), button('right', 'Right →')],
      progress: () => (total ? found.size / (total + 1) : Math.min(0.9, moves / 20)),
      restart() {
        heroSpot = startSpot;
        moves = 0;
        found.clear();
        for (const storm of storms) storm.spot = storm.home;
        pip.userData.mood = 'idle';
      },
      act(id, value, tell) {
        const [across, along] = MOVES[id];
        const column = (heroSpot % MAP_SIZE) + across;
        const row = Math.floor(heroSpot / MAP_SIZE) + along;
        facing = Math.atan2(across, along);
        const next = row * MAP_SIZE + column;
        if (column < 0 || row < 0 || column >= MAP_SIZE || row >= MAP_SIZE || 'wt'.includes(settings.map[next])) { tell('Something is in the way.', 'info'); return; }
        const before = heroSpot;
        heroSpot = next;
        moves += 1;
        pip.userData.mood = 'walk';
        const crossing = storms.some((storm) => storm.spot === heroSpot);
        const places = storms.map((storm) => storm.spot);
        moveStorms();
        if (crossing || storms.some((storm, i) => storm.spot === heroSpot || (storm.spot === before && places[i] === heroSpot))) { backToStart(tell); return; }
        if (items.has(heroSpot) && !found.has(heroSpot)) { found.add(heroSpot); tell('{n} of {total} collected.', 'good', { n: found.size, total }); }
        if (settings.map[heroSpot] === 'g') {
          if (found.size === total) tell.win();
          else tell('The flag opens when you have collected everything.', 'info');
        }
      },
    });
    game.steer = (key) => {
      if (!KEYS[key]) return false;
      game.act(KEYS[key]);
      return true;
    };
    // Clicking a square next to Pip walks there.
    const act = game.act;
    game.act = (id, value) => {
      if (!id.startsWith('go')) { act(id, value); return; }
      const goal = Number(id.slice(2));
      const across = Math.sign((goal % MAP_SIZE) - (heroSpot % MAP_SIZE));
      const along = Math.sign(Math.floor(goal / MAP_SIZE) - Math.floor(heroSpot / MAP_SIZE));
      const wide = Math.abs((goal % MAP_SIZE) - (heroSpot % MAP_SIZE)) >= Math.abs(Math.floor(goal / MAP_SIZE) - Math.floor(heroSpot / MAP_SIZE));
      if (wide && across) act(across > 0 ? 'right' : 'left');
      else if (along) act(along > 0 ? 'down' : 'up');
    };
    world.every((time, seconds) => {
      const share = seconds ? 1 - Math.exp(-seconds * 9) : 1;
      const [x, , z] = spotOf(heroSpot);
      pip.position.x += (x - pip.position.x) * share;
      pip.position.z += (z - pip.position.z) * share;
      if (pip.userData.mood === 'walk' && Math.hypot(x - pip.position.x, z - pip.position.z) < 0.03) pip.userData.mood = 'idle';
      const gap = Math.atan2(Math.sin(facing - pip.rotation.y), Math.cos(facing - pip.rotation.y));
      pip.rotation.y += gap * share;
      for (const [spot, item] of items) {
        item.visible = !found.has(spot);
        item.rotation.y = time * 1.6 + spot;
        item.position.y = Math.sin(time * 2 + spot) * 0.07;
      }
      for (const storm of storms) {
        const [goalX, , goalZ] = spotOf(storm.spot);
        storm.body.position.x += (goalX - storm.body.position.x) * share;
        storm.body.position.z += (goalZ - storm.body.position.z) * share;
        storm.body.children.forEach((part, i) => { part.position.x = Math.sin(time * 4 + i) * 0.05; });
      }
    });
    world.shots = [world.camera, world.camera, world.camera];
    world.game = game;
    if (settings.sky === 'ice') world.floaters({ count: 200, colour: '#ffffff', fall: 0.5, area: [22, 8, 20], glow: 1.1 });
    else if (['night', 'aurora', 'cave', 'synth'].includes(settings.sky)) world.floaters({ count: 120, area: [18, 5, 18] });
    return world;
  };
}
