/*
 * Learn Pillar — Access worlds
 * What it does: Builds the Color vision, Hearing access and Vision access places and games.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./topic-worlds.js, ./world-game.js, ../shared/world-kit.js
 */
import {
  ball, cone, gem, glass, group, hoop, paint, pickable, placeAt, rock, rod, shape, sign, softBox, startWorld, steadyRandom, THREE, tree, tube,
} from './world-kit.js';
import { button, levelNumber, makeChoiceGame, makeGame } from './world-game.js';

const QUARTER_TURN = Math.PI / 2;
const { lerp, clamp } = THREE.MathUtils;

/* Color vision: sort crystals that look alike, then add a second clue. */
export function colorVisionWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'cave', camera: { yaw: 0.15, pitch: 0.22, distance: 12, target: [0, 1.7, 0] } });
  const land = world.land({ low: '#2b1f55', high: '#4a3a86', flat: 5, rise: 2.4 });
  world.scatter((seed) => rock(paint(seed % 2 ? '#3a2b6b' : '#2a2050', { flat: true }), 0, 0.4, 0, 0.9, seed), 40, { from: 6.5, to: 18, land, size: [1, 3.4] });
  world.scatter((seed) => gem(paint(['#5ad1ff', '#b478ff', '#ff8ad4'][seed % 3], { glow: 0.9, rough: 0.1 }), 0, 0.5, 0, 0.42), 26, { from: 5.5, to: 14, land, size: [0.6, 2] });
  world.lamp('#ffb06b', 3, 4, 3, 46, 14);
  world.lamp('#7fb8ff', -4, 4, 2, 40, 14);

  // The two kinds look almost the same with red-green colour blindness.
  const kinds = [
    { name: 'Ripe', colour: '#c8442e', mark: '●' },
    { name: 'Unripe', colour: '#7a7a1e', mark: '▲' },
    { name: 'Rotten', colour: '#8a5a1f', mark: '■' },
  ].slice(0, tier === 0 ? 2 : 3);
  const count = [6, 8, 9][tier];
  const wanted = kinds[0];
  const table = softBox(paint('#6b4a35'), 0, 0.72, 0.6, 7, 0.24, 2.6, 0.08);
  world.add(table, ...[-3, 3].flatMap((x) => [-0.3, 1.5].map((z) => tube(paint('#4e3425'), x, 0.3, z, 0.12, 0.7))));
  const fruits = Array.from({ length: count }, (unused, i) => {
    const kind = kinds[Math.floor(steadyRandom(i * 3.3 + tier * 5 + 1) * kinds.length)];
    const across = Math.ceil(count / 2);
    const spot = [(i % across - (across - 1) / 2) * 1.35, 1.25, i < across ? 0 : 1.25];
    const skin = paint(kind.colour, { rough: 0.35 });
    const body = ball(skin, 0, 0, 0, 0.42);
    const mark = sign(kind.mark, { back: '#ffffff', colour: '#1a1433', size: 0.75 });
    mark.position.set(0, 0.68, 0);
    const label = sign(kind.name, { back: '#1a1433', size: 0.55 });
    label.position.set(0, -0.36, 0.55);
    const fruit = group(body, tube(paint('#4a7a35'), 0, 0.46, 0, 0.03, 0.18), mark, label);
    fruit.userData = { kind, spot, taken: false, mark, label };
    return world.add(pickable(placeAt(fruit, ...spot), 'fruit' + i));
  });
  // Every map must hold at least two of the wanted kind and one of another.
  fruits[0].userData.kind = wanted;
  fruits.forEach((fruit, i) => {
    const kind = i === 0 || i === count - 2 ? wanted : i === 1 ? kinds[1] : fruit.userData.kind;
    fruit.userData.kind = kind;
    fruit.children[0].material.color.set(kind.colour);
    const mark = sign(kind.mark, { back: '#ffffff', colour: '#1a1433', size: 0.75 });
    mark.position.copy(fruit.userData.mark.position);
    const label = sign(kind.name, { back: '#1a1433', size: 0.55 });
    label.position.copy(fruit.userData.label.position);
    fruit.remove(fruit.userData.mark, fruit.userData.label);
    fruit.add(mark, label);
    Object.assign(fruit.userData, { mark, label });
  });
  const basket = group(tube(paint('#d9a55a'), 0, 0.3, 0, 0.95, 0.6, 0.7), hoop(paint('#b8813a'), 0, 0.6, 0, 0.95, 0.07));
  basket.children[1].rotation.x = QUARTER_TURN;
  world.add(placeAt(basket, 0, 0, 3.2));
  const pip = world.pip({ colour: '#4bc6b9' }, -3.3, 0, 2.6, 0.8, 1.25);
  const clues = { filter: true, shapes: false, words: false };
  const total = () => fruits.filter((fruit) => fruit.userData.kind === wanted).length;
  const taken = () => fruits.filter((fruit) => fruit.userData.taken).length;
  world.vision = () => (clues.filter ? 'deutan' : 'full');
  world.game = makeGame({
    mission: ['You see like Pip, who mixes up red and green. Pick only the ripe fruit.', 'Three kinds now, and colour does not help. Pick only the ripe ones.', 'Words are off for this shop. Find a clue that works without colour or reading.'][tier],
    win: 'All ripe fruit found! A shape or a word works for everyone. Colour alone does not.',
    onWin() { world.celebrate([0, 2.4, 1]); pip.userData.mood = 'cheer'; },
    controls: () => [
      button('shapes', 'Add shapes', { pressed: clues.shapes }),
      ...(tier < 2 ? [button('words', 'Add words', { pressed: clues.words })] : []),
      button('filter', 'Pip’s view', { pressed: clues.filter }),
      ...fruits.map((fruit, i) => button('fruit' + i, 'Fruit {n}', { fields: { n: i + 1 }, pressed: fruit.userData.taken, disabled: fruit.userData.taken })),
    ],
    progress: () => taken() / total(),
    restart() { fruits.forEach((fruit) => { fruit.userData.taken = false; }); Object.assign(clues, { filter: true, shapes: false, words: false }); pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id in clues) {
        clues[id] = !clues[id];
        tell({ shapes: '● means ripe. Now the shape tells you, not the colour.', words: 'Now each fruit has a word on it.', filter: clues.filter ? 'This is close to what Pip sees.' : 'Many people see these colours. Pip still needs another clue.' }[id]);
        return;
      }
      const fruit = fruits[Number(id.slice(5))];
      if (fruit.userData.kind !== wanted) {
        pip.userData.mood = 'worry';
        tell(clues.shapes || clues.words ? 'That one is not ripe. Look at the mark.' : 'Not ripe! They look the same to Pip. Add a clue first.', 'try');
        return;
      }
      fruit.userData.taken = true;
      pip.userData.mood = 'idle';
      if (taken() === total()) tell.win();
      else tell('Ripe! {n} of {total} found.', 'good', { n: taken(), total: total() });
    },
  });
  world.every((time, seconds) => {
    let order = 0;
    fruits.forEach((fruit, i) => {
      const { spot, mark, label } = fruit.userData;
      const wish = fruit.userData.taken ? new THREE.Vector3(Math.sin(order * 1.9) * 0.4, 0.72, 3.2 + Math.cos(order * 1.9) * 0.4) : new THREE.Vector3(spot[0], spot[1] + Math.sin(time * 1.6 + i) * 0.05, spot[2]);
      if (fruit.userData.taken) order += 1;
      fruit.position.lerp(wish, seconds ? 1 - Math.exp(-seconds * 6) : 1);
      mark.visible = clues.shapes;
      label.visible = clues.words;
    });
  });
  world.floaters({ count: 130, colour: '#c9a8ff', size: 0.08, area: [16, 6, 14], fall: -0.12 });
  world.shots = [{ yaw: 0, pitch: 0.24, distance: 8.5, target: [0, 1.4, 0.8] }, { yaw: 0.5, pitch: 0.3, distance: 7 }, { yaw: -0.3, pitch: 0.2, distance: 10 }];
  world.show = (beat) => { Object.assign(clues, [{ filter: false, shapes: false, words: false }, { filter: true, shapes: false, words: false }, { filter: true, shapes: true, words: tier < 2 }][beat]); };
  return world;
}

/* Hearing access: send one message that every guest can receive. */
export function hearingAccessWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'night', camera: { yaw: 0.1, pitch: 0.28, distance: 13.5, target: [0, 1.6, 0] } });
  world.water({ colour: '#1b3f8f', height: -0.55, size: 80 });
  world.add(tube(paint('#7a5238'), 0, -0.2, 0, 6, 0.4, 6.2, 48), tube(paint('#9a6a48'), 0, 0.02, 0, 5.7, 0.06, 5.7, 48));
  world.scatter((seed) => softBox(paint(['#1f2c66', '#2b3a80', '#18234f'][seed % 3]), 0, 2, 0, 1.6, 5, 1.6), 30, { from: 20, to: 34, size: [0.8, 1.9] });
  const stageBack = group(softBox(paint('#2a1f5c'), 0, 0.3, 0, 5.4, 0.6, 2.1, 0.08), softBox(paint('#1a1240'), 0, 2.4, -0.9, 5.4, 3.8, 0.2, 0.06), softBox(paint('#0d1030', { glow: 0.1 }), 0, 2.9, -0.76, 3.7, 1.5, 0.08, 0.05));
  world.add(placeAt(stageBack, 0, 0, -3));
  const speakers = [-2.2, 2.2].map((x) => world.add(placeAt(group(softBox(paint('#15132b'), 0, 0.85, 0, 0.9, 1.7, 0.8, 0.06), tube(paint('#5a5f8a', { metal: 0.5 }), 0, 0.55, 0.38, 0.3, 0.08), tube(paint('#5a5f8a', { metal: 0.5 }), 0, 1.25, 0.38, 0.18, 0.08)), x, 0.6, -2.5)));
  speakers.forEach((speaker) => speaker.children.slice(1).forEach((disc) => { disc.rotation.x = QUARTER_TURN; }));
  const waves = Array.from({ length: 5 }, () => { const wave = hoop(paint('#5cf2ff', { glow: 1.5, solid: 0.6 }), 0, 1.3, -2, 1, 0.03); return world.add(wave); });
  const host = world.pip({ colour: '#ffd23f', hat: 'cap' }, 0, 0.6, -2.4, 0, 1.15);
  for (let i = 0; i < 16; i++) world.add(ball(paint(['#ff6fae', '#5cf2ff', '#ffe14d', '#7dff9a'][i % 4], { glow: 1.8 }), Math.sin(i * 0.3927) * 5.6, 1.9 + Math.sin(i * 1.3) * 0.2, Math.cos(i * 0.3927) * 5.6, 0.09), tube(paint('#2b2452'), Math.sin(i * 0.3927) * 5.6, 0.9, Math.cos(i * 0.3927) * 5.6, 0.025, 1.9));

  const ways = {
    captions: { label: '💬 Captions', colour: '#5cf2ff' }, flash: { label: '💡 Flashing light', colour: '#ffe14d' },
    shake: { label: '📳 Vibration', colour: '#ff8ad4' }, sign: { label: '🤟 Sign language', colour: '#7dff9a' }, louder: { label: '🔊 Louder speakers', colour: '#ff7a5c' },
  };
  const guests = [
    [{ colour: '#ff8f5a', needs: 'sound' }, { colour: '#5a9bff', needs: 'captions' }, { colour: '#7ddc6b', needs: 'flash' }],
    [{ colour: '#ff8f5a', needs: 'sound' }, { colour: '#5a9bff', needs: 'captions' }, { colour: '#7ddc6b', needs: 'sign' }, { colour: '#c98aff', needs: 'shake' }],
    [{ colour: '#5a9bff', needs: 'captions' }, { colour: '#7ddc6b', needs: 'sign' }, { colour: '#c98aff', needs: 'shake' }, { colour: '#ff8f5a', needs: 'flash' }],
  ][tier];
  const why = { captions: 'The blue guest reads words.', flash: 'One guest needs a light signal to look up.', shake: 'The purple guest is not looking. They feel their phone.', sign: 'The green guest uses sign language.' };
  const people = guests.map((guest, i) => {
    const angle = (i - (guests.length - 1) / 2) * 0.62;
    const person = world.pip({ colour: guest.colour }, Math.sin(angle) * 3.4, 0.05, Math.cos(angle) * 3.1 - 0.4, angle + Math.PI, 1.25);
    const bubble = hoop(paint(ways[guest.needs]?.colour || '#ffffff', { glow: 1.4 }), person.position.x, 2.55, person.position.z, 0.3, 0.045);
    world.add(bubble);
    return { person, bubble, guest };
  });
  let turnedOn = new Set();
  const useful = new Set(guests.map((guest) => guest.needs));
  const choices = Object.entries(ways).filter(([id]) => tier > 0 || id !== 'sign').map(([id, way]) => ({
    id, label: way.label, good: useful.has(id),
    why: id === 'louder' ? 'Louder is not clearer. It can even hurt.' : 'Nobody here needs that one today. Match the guests.',
  }));
  world.game = makeChoiceGame({
    choices,
    checkLabel: '📣 Announce: “The show is starting!”',
    mission: ['Three guests. Turn on what each one needs, then announce the show.', 'Four guests with four different needs. Can they all get the news?', 'The speakers broke! Reach everybody without sound.'][tier],
    win: 'Everyone got the message at the same time. Several ways in means nobody is left out.',
    check: (chosen) => { const missed = guests.find((guest) => guest.needs !== 'sound' && !chosen.has(guest.needs)); return missed ? why[missed.needs] : null; },
    onChange(chosen) { turnedOn = new Set(chosen); },
    onWin() { world.celebrate([0, 2.6, 0]); for (const { person } of people) person.userData.mood = 'cheer'; host.userData.mood = 'cheer'; },
  });
  const words = sign('The show is starting!', { back: '#0d1030', colour: '#5cf2ff', size: 0.8 });
  words.position.set(0, 2.95, -3.4);
  const signer = world.pip({ colour: '#7dffb0' }, 1.5, 0.6, -2.1, 0, 0.95);
  const flashLamp = world.lamp('#fff2a8', 0, 5, 1, 0, 16);
  world.add(words);
  world.every((time) => {
    words.visible = turnedOn.has('captions');
    signer.visible = turnedOn.has('sign');
    signer.userData.mood = 'wave';
    if (host.userData.mood !== 'cheer') host.userData.mood = 'wave';
    // A slow glow, never a fast flash, so it is safe for people with photosensitive epilepsy.
    flashLamp.intensity = turnedOn.has('flash') ? 40 + Math.sin(time * 2.4) * 36 : 0;
    waves.forEach((wave, i) => {
      const share = (time * 0.32 + i / waves.length) % 1;
      wave.scale.setScalar(0.3 + share * 6);
      wave.position.set(0, 1.4, -2 + share * 3.4);
      wave.material.opacity = (1 - share) * 0.5;
      wave.visible = tier < 2;
    });
    for (const [i, { person, bubble, guest }] of people.entries()) {
      const reached = guest.needs === 'sound' || turnedOn.has(guest.needs);
      if (person.userData.mood !== 'cheer' || !world.game.solved) person.userData.mood = reached ? 'wave' : 'idle';
      person.position.x += turnedOn.has('shake') && guest.needs === 'shake' ? Math.sin(time * 30) * 0.004 : 0;
      bubble.rotation.y = time * 1.4 + i;
      bubble.scale.setScalar(reached ? 1.25 : 0.7);
    }
  });
  world.floaters({ count: 120, colour: '#9ad8ff', size: 0.08, area: [16, 6, 14] });
  world.shots = [{ yaw: 0, pitch: 0.16, distance: 10, target: [0, 1.6, -1] }, { yaw: 0.7, pitch: 0.4, distance: 9 }, { yaw: Math.PI, pitch: 0.24, distance: 9, target: [0, 1.4, 0] }];
  return world;
}

/* Vision access: walk to a lighthouse in thick fog using sound, touch and contrast. */
export function visionAccessWorld(renderer, level) {
  const tier = levelNumber(level);
  const world = startWorld(renderer, { sky: 'dawn', camera: { yaw: 0.5, pitch: 0.36, distance: 11.5, target: [0, 1, 0] } });
  const land = world.land({ low: '#8a8f6a', high: '#c9c07f', flat: 7.5, rise: 1.4, edge: 9 });
  world.water({ colour: '#5a8fa8', height: -0.7, size: 110 });
  world.grass({ land, from: 5.4, to: 8.8, count: 1200, colour: '#a3a35a' });
  const house = group(tube(paint('#f7f3ea'), 0, 1.7, 0, 0.62, 3.4, 0.95), ...[0.6, 1.7, 2.8].map((y) => tube(paint('#d9483b'), 0, y, 0, 0.95 - y * 0.1, 0.44, 0.99 - y * 0.1)), tube(glass('#fff1b8', 0.5), 0, 3.75, 0, 0.45, 0.6), ball(paint('#ffe58a', { glow: 3 }), 0, 3.75, 0, 0.24), cone(paint('#b83a30'), 0, 4.35, 0, 0.62, 0.6));
  world.add(house);
  const lampBeam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 12, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  lampBeam.geometry.translate(0, -6, 0);
  lampBeam.geometry.rotateX(-QUARTER_TURN);
  world.add(lampBeam);

  // A path of crossings. At each one, one direction is right.
  const steps = [3, 4, 5][tier];
  const answers = Array.from({ length: steps }, (unused, i) => ['left', 'ahead', 'right'][Math.floor(steadyRandom(i * 5.7 + tier * 3 + 2) * 3)]);
  const sideways = { left: -1, ahead: 0, right: 1 };
  const spots = [[0, 5.6]];
  for (const [i, answer] of answers.entries()) {
    const [x, z] = spots[i];
    spots.push([clamp(x + sideways[answer] * 1.7, -4.4, 4.4), z - 8.2 / steps]);
  }
  const [lastX, lastZ] = spots.at(-1);
  placeAt(house, lastX, 0, lastZ - 1.7);
  lampBeam.position.set(lastX, 3.75, lastZ - 1.7);
  const trail = spots.map(([x, z], i) => {
    const plate = group(softBox(paint('#ffcf33', { rough: 0.6 }), 0, 0.03, 0, 0.95, 0.1, 0.95, 0.03), ...[-0.26, 0, 0.26].flatMap((left) => [-0.26, 0, 0.26].map((deep) => ball(paint('#1c1833'), left, 0.09, deep, 0.065))));
    if (i) world.add(placeAt(rod(paint('#ffcf33'), [spots[i - 1][0], 0.03, spots[i - 1][1]], [x, 0.03, z], 0.07), 0, 0, 0).parent ? group() : group());
    return world.add(placeAt(plate, x, 0, z));
  });
  const pip = world.pip({ colour: '#7a5cff' }, spots[0][0], 0.1, spots[0][1], Math.PI, 1.15);
  const cane = rod(paint('#ffffff', { glow: 0.3 }), [0.35, 0.6, 0.2], [0.42, 0.02, 1.1], 0.025);
  pip.add(cane);
  const rings = [0, 1, 2].map(() => { const ring = hoop(paint('#5cf2ff', { glow: 1.8, solid: 0.7 }), lastX, 1, lastZ - 1.7, 1, 0.03); return world.add(ring); });

  const supports = { sound: false, touch: false, contrast: false };
  let stepNow = 0;
  let shownAt = 0;
  // Harder levels remove one support, so people combine the others.
  const allowed = [['sound', 'touch', 'contrast'], ['sound', 'touch'], ['sound']][tier];
  const clue = () => {
    const answer = answers[stepNow];
    if (supports.sound) return { left: 'The bell rings on your left.', ahead: 'The bell rings straight ahead.', right: 'The bell rings on your right.' }[answer];
    if (supports.touch) return { left: 'The bumps on the ground lead left.', ahead: 'The bumps on the ground lead straight on.', right: 'The bumps on the ground lead right.' }[answer];
    return supports.contrast ? 'Dark and light edges stand out now. Follow the yellow plates.' : 'Everything is blurry. Turn on something that helps.';
  };
  world.haze = () => (world.game.solved ? 0 : supports.contrast ? 0.05 : 0.3);
  world.game = makeGame({
    mission: ['Thick fog! Turn on help, then walk to the lighthouse.', 'The path has more turns. Use sound or touch.', 'Only the bell works tonight. Listen, or read the sound clue.'][tier],
    win: 'You made it! Sound, touch and strong contrast all carry the same information.',
    onWin() { world.celebrate([lastX, 2.5, lastZ - 1]); pip.userData.mood = 'cheer'; },
    controls: () => [
      ...allowed.map((id) => button(id, { sound: '🔔 Bell sound', touch: '🟡 Bumpy path', contrast: '◐ Strong contrast' }[id], { pressed: supports[id] })),
      button('left', '← Left'), button('ahead', '↑ Straight on'), button('right', 'Right →'),
    ],
    progress: () => stepNow / steps,
    restart() { stepNow = 0; Object.assign(supports, { sound: false, touch: false, contrast: false }); pip.userData.mood = 'idle'; },
    act(id, value, tell) {
      if (id in supports) { supports[id] = !supports[id]; tell(clue()); return; }
      if (id !== answers[stepNow]) { pip.userData.mood = 'worry'; tell(Object.values(supports).some(Boolean) ? 'Not that way. Check the clue again.' : 'It is hard to guess in fog. Turn on something that helps.', 'try'); return; }
      stepNow += 1;
      pip.userData.mood = 'walk';
      if (stepNow === steps) tell.win();
      else tell(clue(), 'good');
    },
    // Which side the bell is on, so the page can play it in that ear.
    bell: () => (supports.sound ? sideways[answers[stepNow]] : null),
  });
  world.game.bell = () => (supports.sound && !world.game.solved ? sideways[answers[stepNow]] : null);
  world.every((time, seconds) => {
    const share = seconds ? 1 - Math.exp(-seconds * 3) : 1;
    shownAt = lerp(shownAt, stepNow, share);
    const from = spots[Math.floor(shownAt)];
    const to = spots[Math.min(steps, Math.floor(shownAt) + 1)];
    const part = shownAt % 1;
    pip.position.set(lerp(from[0], to[0], part), 0.1, lerp(from[1], to[1], part));
    if (Math.abs(shownAt - stepNow) < 0.05 && pip.userData.mood === 'walk') pip.userData.mood = 'idle';
    cane.rotation.y = Math.sin(time * 2.2) * 0.35;
    lampBeam.rotation.y = time * 0.5;
    rings.forEach((ring, i) => {
      const spread = (time * 0.4 + i / 3) % 1;
      ring.visible = supports.sound;
      ring.scale.setScalar(0.4 + spread * 4.4);
      ring.rotation.x = QUARTER_TURN;
      ring.material.opacity = (1 - spread) * 0.8;
    });
    trail.forEach((plate, i) => { plate.position.y = supports.touch && i === stepNow + 1 ? 0.05 + Math.abs(Math.sin(time * 2.6)) * 0.09 : 0; });
  });
  world.scatter((seed) => tree('round', seed), 8, { from: 6.6, to: 8.4, land, size: [0.8, 1.3], arc: 1.8, turn: 1 });
  world.birds(4, { height: 6, reach: 9 });
  world.floaters({ count: 120, colour: '#ffffff', size: 0.14, area: [18, 4, 18], glow: 1, drift: 1 });
  world.shots = [{ yaw: 0.2, pitch: 0.24, distance: 9, target: [0, 1, 3] }, { yaw: 0.9, pitch: 0.4, distance: 11 }, { yaw: -0.3, pitch: 0.24, distance: 10, target: [lastX, 1.6, lastZ] }];
  world.show = (beat) => { Object.assign(supports, [{ sound: false, touch: false, contrast: false }, { sound: true, touch: false, contrast: false }, { sound: true, touch: true, contrast: true }][beat]); };
  return world;
}
