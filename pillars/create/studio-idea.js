/*
 * Create Pillar — Scene ideas
 * What it does: Builds a whole Studio scene from a few words, with a chosen AI or with simple word matching on this device.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio.js, ./studio-project.js, ./helper-ai.js, community/media_studio.py
 */
import { newLayer } from './studio-project.js';

// Words people may use for each choice. The first match wins.
const WORDS = {
  style: {
    pixel: ['pixel', '8-bit', '8 bit', 'minecraft', 'block'], retro: ['retro', 'old tv', '80s', 'vhs', 'arcade'], cartoon: ['cartoon', 'comic', 'anime'],
    painting: ['painting', 'oil', 'van gogh', 'canvas'], sketch: ['sketch', 'pencil', 'drawn'], neon: ['neon', 'glow', 'cyber'], dream: ['dream', 'magic', 'surreal', 'ai art'], natural: ['real', 'photo'],
  },
  world: {
    robotics: ['mars', 'desert', 'rover', 'red planet'], science: ['snow', 'ice', 'winter', 'arctic'], farming: ['farm', 'field', 'grass', 'barn'], autism: ['aurora', 'forest', 'garden'],
    adhd: ['mountain', 'sunset grid', 'road'], technology: ['city', 'space', 'computer', 'cyber'], philosophy: ['temple', 'sky', 'cloud', 'heaven'], education: ['night', 'lantern', 'camp'],
    engineering: ['bridge', 'river', 'canyon'], math: ['autumn', 'island', 'potion'], 'hearing-access': ['concert', 'stage', 'party'], 'vision-access': ['beach', 'sea', 'lighthouse', 'fog'], 'color-vision': ['cave', 'crystal'], healthcare: ['hill', 'village', 'hospital'],
  },
  thing: {
    rocket: ['rocket', 'spaceship'], robot: ['robot'], cake: ['cake', 'birthday'], boat: ['boat', 'ship'], heart: ['heart', 'love'], planet: ['planet', 'moon', 'saturn'], house: ['house', 'home', 'castle'], tree: ['tree'], gem: ['gem', 'crystal', 'diamond', 'treasure'], cube: ['cube', 'box'], rock: ['rock', 'stone'], pip: ['pip', 'friend', 'penguin', 'bird', 'character', 'animal'],
  },
  sparkles: { snow: ['snow'], rain: ['rain', 'storm'], confetti: ['party', 'birthday', 'confetti'], bubbles: ['bubble', 'water', 'sea'], stars: ['star', 'space', 'night'], sparks: ['fire', 'magic', 'spark'] },
  music: { calm: ['calm', 'sleep', 'slow', 'relax', 'peace'], mystery: ['mystery', 'dark', 'scary', 'space', 'magic'], happy: ['happy', 'party', 'fun', 'birthday', 'dance', 'music'] },
  move: { spin: ['spin', 'turn', 'rotat'], across: ['fly', 'drive', 'travel', 'sail', 'move', 'race'], pulse: ['beat', 'pulse'], shake: ['shake', 'scared'], float: ['float', 'swim', 'hover'] },
};
const COLOURS = { red: '#ff4d5e', orange: '#ff9f1c', yellow: '#ffd23f', green: '#2ec27e', blue: '#2f8dff', purple: '#8b5cf6', pink: '#ff7ab8', white: '#ffffff', black: '#2a2740', gold: '#f2b632' };
const TEMPOS = { happy: 118, calm: 76, mystery: 90 };
const INSTRUMENTS = { happy: 'pluck', calm: 'keys', mystery: 'bell' };

function matches(text, group) {
  return Object.entries(WORDS[group]).filter(([, words]) => words.some((word) => text.includes(word))).map(([name]) => name);
}

/* Reads the description on this device. Nothing is sent anywhere. */
export function planFromWords(description) {
  const text = description.toLowerCase();
  const things = matches(text, 'thing').slice(0, 5);
  const colours = Object.entries(COLOURS).filter(([name]) => text.includes(name)).map(([, colour]) => colour);
  const [move = 'float'] = matches(text, 'move');
  // Words in quotes become the title on the picture.
  const quoted = description.match(/["“”']([^"“”']{2,60})["“”']/);
  return {
    title: quoted ? quoted[1] : '',
    style: matches(text, 'style')[0] || 'natural',
    world: matches(text, 'world')[0] || (things.length ? 'farming' : 'autism'),
    sparkles: matches(text, 'sparkles')[0] || 'none',
    music: matches(text, 'music')[0] || 'none',
    things: things.map((thing, i) => ({ thing, colour: colours[i % Math.max(1, colours.length)] || ['#ff5d73', '#6d5bff', '#2ec27e', '#ffb02e', '#2f8dff'][i % 5], x: (i + 1) / (things.length + 1), y: 0.62, size: things.length > 2 ? 0.45 : 0.65, move })),
  };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
export function surprisePlan() {
  const things = [0, 1, 2].slice(0, 1 + Math.floor(Math.random() * 3)).map((i, _, all) => ({
    thing: pick(Object.keys(WORDS.thing)), colour: pick(Object.values(COLOURS)), x: (i + 1) / (all.length + 1), y: 0.55 + Math.random() * 0.15, size: 0.45 + Math.random() * 0.3, move: pick(Object.keys(WORDS.move)),
  }));
  return { title: '', style: pick(Object.keys(WORDS.style)), world: pick(Object.keys(WORDS.world)), sparkles: pick(['none', ...Object.keys(WORDS.sparkles)]), music: pick(Object.keys(WORDS.music)), things };
}

/* Turns a plan into a project. Existing layers stay, so an idea never deletes work. */
export function projectFromPlan(project, plan, { sound = true } = {}) {
  const { seconds } = project;
  const layers = [];
  const add = (type, options) => layers.push(newLayer(type, { length: seconds, ...options }));
  if (plan.world !== 'none') add('world', { world: plan.world });
  for (const thing of plan.things) add('object', { object: thing.thing, colour: thing.colour, x: thing.x, y: thing.y, size: thing.size, move: thing.move });
  if (plan.sparkles !== 'none') add('particles', { kind: plan.sparkles });
  if (plan.title) add('text', { text: plan.title, y: 0.16 });
  if (sound && plan.music !== 'none') add('music', { mood: plan.music, tempo: TEMPOS[plan.music], instrument: INSTRUMENTS[plan.music] });
  // A new background would cover older layers, so ideas go underneath them.
  return { ...project, style: plan.style, layers: [...layers, ...project.layers] };
}
