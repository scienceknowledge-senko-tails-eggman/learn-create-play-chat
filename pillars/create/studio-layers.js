/*
 * Create Pillar — Studio layers
 * What it does: Paints every layer of a Studio project (photo, video, drawing, text, 3D) into one picture, for any moment.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio-project.js, ./studio-player.js, ./studio.js, ../shared/art-engine.js, ../learn/topic-worlds.js
 */
import * as THREE from './vendor/three.module.js';
import { createOrbitCamera, createPainter } from './art-engine.js';
import { PICTURE_SETTINGS } from './art-styles.js';
import { BOARD_HEIGHT, BOARD_WIDTH, paintMark, wrapText } from './board.js';
import { isShowing, isSound, layerAt, SHAPES } from './studio-project.js';
import { worldMaker } from './topic-worlds.js';
import { ball, cone, gem, group, hoop, makePip, paint, placeAt, rock, shape, softBox, startWorld, steadyRandom, tree, tube } from './world-kit.js';

export const FACES = {
  round: { name: 'Round', font: '800 {size}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif' },
  book: { name: 'Book', font: '700 {size}px Georgia, "Times New Roman", serif' },
  code: { name: 'Computer', font: '700 {size}px ui-monospace, Menlo, Consolas, monospace' },
  poster: { name: 'Poster', font: '900 {size}px Impact, "Arial Black", sans-serif' },
  hand: { name: 'Handwriting', font: '700 {size}px "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive' },
};
export const FLAT_SHAPES = { circle: 'Circle', box: 'Rectangle', triangle: 'Triangle', star: 'Star', heart: 'Heart', bubble: 'Speech bubble', arrow: 'Arrow' };
export const PARTICLES = { snow: 'Snow', rain: 'Rain', confetti: 'Confetti', sparks: 'Sparks', bubbles: 'Bubbles', stars: 'Stars' };
export const OBJECTS = { pip: 'Pip', rocket: 'Rocket', tree: 'Tree', gem: 'Crystal', house: 'House', planet: 'Planet', heart: 'Heart', robot: 'Robot', cake: 'Cake', boat: 'Boat', rock: 'Rock', cube: 'Cube' };

const OBJECT_VIEW = { yaw: 0.45, pitch: 0.28, distance: 4.6, target: [0, 0.75, 0] };

function makeObject(kind, colour) {
  const skin = paint(colour, { rough: 0.4 });
  const white = paint('#ffffff', { rough: 0.35 });
  const dark = paint('#1d1a35', { rough: 0.3 });
  switch (kind) {
    case 'rocket': return group(tube(white, 0, 0.9, 0, 0.28, 1, 0.34), cone(skin, 0, 1.65, 0, 0.29, 0.5), hoop(skin, 0, 1.12, 0.28, 0.12, 0.035), ball(paint('#5cd6ff', { glow: 0.5 }), 0, 1.12, 0.24, 0.1),
      ...[0, 1, 2].map((i) => { const fin = softBox(skin, 0, 0.45, 0.4, 0.07, 0.5, 0.3, 0.03); return group(placeAt(group(fin), 0, 0, 0, (i * Math.PI * 2) / 3)); }), cone(paint('#ff9f1c', { glow: 2.4 }), 0, 0.2, 0, 0.2, 0.5));
    case 'tree': return placeAt(tree('round', 4), 0, 0, 0, 0, 1.05);
    case 'gem': return group(gem(paint(colour, { rough: 0.08, metal: 0.2, glow: 0.25 }), 0, 0.85, 0, 0.75));
    case 'house': return group(softBox(white, 0, 0.55, 0, 1.3, 1.1, 1.1, 0.05), (() => { const roof = cone(skin, 0, 1.45, 0, 1.05, 0.75, 4); roof.rotation.y = Math.PI / 4; return roof; })(), softBox(dark, 0, 0.35, 0.56, 0.3, 0.6, 0.05, 0.02), ...[-0.42, 0.42].map((x) => softBox(paint('#ffe58a', { glow: 0.9 }), x, 0.68, 0.56, 0.24, 0.24, 0.04, 0.02)));
    case 'planet': { const ring = hoop(paint('#ffd9a0', { rough: 0.5 }), 0, 0.85, 0, 1, 0.05); ring.rotation.x = 1.25; ring.scale.z = 0.4; return group(ball(skin, 0, 0.85, 0, 0.62), ring); }
    case 'heart': { const outline = new THREE.Shape(); outline.moveTo(0, -0.62); outline.bezierCurveTo(-1.05, 0.05, -0.6, 0.78, 0, 0.32); outline.bezierCurveTo(0.6, 0.78, 1.05, 0.05, 0, -0.62); const geometry = new THREE.ExtrudeGeometry(outline, { depth: 0.24, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 5 }); geometry.translate(0, 0, -0.12); return group(shape(geometry, skin, 0, 0.82, 0)); }
    case 'robot': return group(softBox(skin, 0, 0.55, 0, 0.8, 0.7, 0.55, 0.1), softBox(white, 0, 1.2, 0, 0.68, 0.5, 0.5, 0.12), ...[-0.16, 0.16].map((x) => ball(paint('#5cf2d6', { glow: 2 }), x, 1.22, 0.25, 0.075)), tube(dark, 0, 1.56, 0, 0.02, 0.25), ball(paint('#ff5d73', { glow: 1.6 }), 0, 1.72, 0, 0.07), ...[-0.5, 0.5].map((x) => tube(dark, x, 0.58, 0, 0.07, 0.5)), ...[-0.22, 0.22].map((x) => softBox(dark, x, 0.1, 0.04, 0.24, 0.2, 0.36, 0.05)));
    case 'cake': return group(tube(white, 0, 0.3, 0, 0.8, 0.55), tube(skin, 0, 0.62, 0, 0.82, 0.12), tube(white, 0, 0.86, 0, 0.5, 0.4), tube(skin, 0, 1.09, 0, 0.52, 0.1), tube(paint('#5cd6ff'), 0, 1.3, 0, 0.04, 0.34), cone(paint('#ffb02e', { glow: 2.6 }), 0, 1.56, 0, 0.06, 0.18));
    case 'boat': { const hull = ball(skin, 0, 0.42, 0, 0.8); hull.scale.set(1.15, 0.5, 0.55); const sail = cone(white, 0.05, 1.22, 0, 0.55, 1.15, 3); sail.scale.z = 0.12; return group(hull, tube(paint('#7a4f33'), 0, 1.05, 0, 0.03, 1.4), sail); }
    case 'rock': return group(rock(skin, 0, 0.7, 0, 0.75, 3));
    case 'cube': return group(softBox(skin, 0, 0.75, 0, 1.1, 1.1, 1.1, 0.12));
    default: { const pip = makePip({ colour }); pip.userData.mood = 'wave'; return pip; }
  }
}

function drawFlatShape(context, kind, radius) {
  context.beginPath();
  if (kind === 'box') context.roundRect(-radius, -radius * 0.7, radius * 2, radius * 1.4, radius * 0.12);
  else if (kind === 'triangle') { context.moveTo(0, -radius); context.lineTo(radius, radius * 0.8); context.lineTo(-radius, radius * 0.8); }
  else if (kind === 'star') for (let i = 0; i < 10; i++) { const reach = i % 2 ? radius * 0.45 : radius; const angle = (i * Math.PI) / 5; context.lineTo(Math.sin(angle) * reach, -Math.cos(angle) * reach); }
  else if (kind === 'heart') { context.moveTo(0, radius * 0.9); context.bezierCurveTo(-radius * 1.6, -radius * 0.2, -radius * 0.8, -radius * 1.2, 0, -radius * 0.4); context.bezierCurveTo(radius * 0.8, -radius * 1.2, radius * 1.6, -radius * 0.2, 0, radius * 0.9); }
  else if (kind === 'bubble') { context.roundRect(-radius, -radius * 0.75, radius * 2, radius * 1.25, radius * 0.3); context.moveTo(-radius * 0.45, radius * 0.45); context.lineTo(-radius * 0.6, radius); context.lineTo(0, radius * 0.45); }
  else if (kind === 'arrow') for (const [x, y] of [[-1, -0.25], [0.2, -0.25], [0.2, -0.65], [1, 0], [0.2, 0.65], [0.2, 0.25], [-1, 0.25]]) context.lineTo(x * radius, y * radius);
  else context.arc(0, 0, radius, 0, Math.PI * 2);
  context.closePath();
  context.fill();
}

function drawParticles(context, layer, time, width, height) {
  const count = Math.round(20 + layer.amount * 260);
  const unit = Math.min(width, height) / 100;
  context.fillStyle = context.strokeStyle = layer.colour;
  for (let i = 0; i < count; i++) {
    const across = steadyRandom(i * 1.7);
    const along = steadyRandom(i * 4.3 + 2);
    const pace = 0.5 + steadyRandom(i * 9.1);
    const wrap = (value) => ((value % 1) + 1) % 1;
    let x = across;
    let y = wrap(along + time * pace * { snow: 0.08, rain: 0.9, confetti: 0.2, sparks: -0.25, bubbles: -0.12, stars: 0 }[layer.kind]);
    if (['snow', 'confetti', 'bubbles'].includes(layer.kind)) x += Math.sin(time * pace + i) * 0.02;
    [x, y] = [x * width, y * height];
    context.globalAlpha = layer.kind === 'stars' ? 0.4 + 0.6 * Math.abs(Math.sin(time * pace * 2 + i)) : 0.55 + pace * 0.3;
    const size = unit * (0.35 + pace * 0.5);
    if (layer.kind === 'rain') context.fillRect(x, y, unit * 0.18, unit * 5 * pace);
    else if (layer.kind === 'confetti') {
      context.save();
      context.translate(x, y);
      context.rotate(time * pace * 4 + i);
      context.fillStyle = ['#ff5d73', '#ffd23f', '#3ddc97', '#4da3ff', layer.colour][i % 5];
      context.fillRect(-size, -size * 0.5, size * 2, size * Math.abs(Math.cos(time * 3 + i)) + 1);
      context.restore();
    } else {
      context.beginPath();
      context.arc(x, y, layer.kind === 'bubbles' ? size * 1.8 : size, 0, Math.PI * 2);
      if (layer.kind === 'bubbles') { context.lineWidth = unit * 0.2; context.stroke(); }
      else context.fill();
    }
  }
  context.globalAlpha = 1;
}

const hasPictureLook = (layer) => Boolean(layer.style && layer.style !== 'natural') || layer.key?.reach > 0
  || Object.entries(layer.settings || {}).some(([name, value]) => value !== PICTURE_SETTINGS[name]?.[2]);

function makeSheet(width, height) {
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  return sheet;
}

/*
 * `getBlob(fileId)` gives the file of a photo or video layer. `onReady` runs when one has loaded.
 * `paint(project, time)` draws one moment on `canvas`.
 */
export function createCompositor(canvas, { getBlob, onReady = () => {} }) {
  const context = canvas.getContext('2d');
  let painter;
  const media = new Map();
  const worlds = new Map();
  const spare = makeSheet(2, 2);
  const places = new Map();
  const thePainter = () => (painter ||= createPainter());

  function openMedia(layer) {
    if (!layer.file) return null;
    const known = media.get(layer.file);
    if (known) return known;
    const entry = { ready: false, node: null };
    media.set(layer.file, entry);
    Promise.resolve(getBlob(layer.file)).then(async (blob) => {
      entry.address = URL.createObjectURL(blob);
      if (layer.type === 'picture') {
        const image = new Image();
        image.src = entry.address;
        await image.decode();
        Object.assign(entry, { node: image, width: image.naturalWidth, height: image.naturalHeight });
      } else {
        const video = document.createElement('video');
        Object.assign(video, { muted: true, playsInline: true, preload: 'auto' });
        video.src = entry.address;
        await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; });
        Object.assign(entry, { node: video, width: video.videoWidth, height: video.videoHeight });
        video.addEventListener('seeked', onReady);
      }
      entry.ready = true;
      onReady();
    }).catch(() => { entry.failed = true; onReady(); });
    return entry;
  }

  function openWorld(layer) {
    const key = [layer.id, layer.type, layer.world, layer.object, layer.colour, layer.light].join('|');
    let entry = worlds.get(layer.id);
    if (entry?.key === key) return entry;
    const { renderer } = thePainter();
    let world;
    if (layer.type === 'world') world = worldMaker(layer.world, 'easy')(renderer);
    else {
      world = startWorld(renderer, { sky: layer.light, clear: true, camera: OBJECT_VIEW });
      const thing = makeObject(layer.object, layer.colour);
      world.add(thing);
      if (thing.userData.animate) world.every((time) => thing.userData.animate(time));
      world.thing = thing;
    }
    entry = { key, world, orbit: createOrbitCamera(world.camera), lastTime: 0 };
    worlds.set(layer.id, entry);
    return entry;
  }

  // Gives the flat picture of a layer, painted in its own art style.
  function styled(layer, source, width, height, time, changed) {
    if (!hasPictureLook(layer)) return source;
    return thePainter().paintPicture(source, width, height, { style: layer.style || 'natural', strength: layer.strength ?? 1, time, settings: layer.settings, key: layer.key }, changed);
  }

  function place(layer, source, wide, high, moment) {
    const { width, height } = canvas;
    context.save();
    context.globalAlpha = moment.solid;
    context.globalCompositeOperation = layer.blend || 'source-over';
    context.translate(moment.x * width, moment.y * height);
    context.rotate((moment.turn * Math.PI) / 180);
    context.scale(moment.size, moment.size);
    // A 3D object is drawn on the full sheet, so only its middle square is used.
    if (layer.type === 'object') context.drawImage(source, (width - wide) / 2, (height - high) / 2, wide, high, -wide / 2, -high / 2, wide, high);
    else context.drawImage(source, -wide / 2, -high / 2, wide, high);
    context.restore();
    places.set(layer.id, { x: moment.x, y: moment.y, width: (wide * moment.size) / width, height: (high * moment.size) / height, turn: moment.turn });
  }

  function paintLayer(layer, time) {
    const { width, height } = canvas;
    const moment = layerAt(layer, time);
    const inside = time - layer.start;
    if (layer.type === 'picture' || layer.type === 'video') {
      const entry = openMedia(layer);
      if (!entry?.ready) return;
      const fit = Math.min(width / entry.width, height / entry.height);
      const [wide, high] = [entry.width * fit, entry.height * fit];
      place(layer, styled(layer, entry.node, wide, high, time, layer.type === 'video'), wide, high, moment);
      return;
    }
    if (layer.type === 'world' || layer.type === 'object') {
      const entry = openWorld(layer);
      const side = Math.min(width, height);
      const [wide, high] = layer.type === 'world' ? [width, height] : [side, side];
      const view = entry.world.camera;
      entry.orbit.move({ ...view, yaw: view.yaw + (layer.type === 'world' ? layer.turning * inside * 0.35 : 0), distance: view.distance / (layer.zoom || 1) });
      entry.orbit.update(0, true);
      if (entry.world.thing) entry.world.thing.rotation.y = inside * layer.turning * 1.6;
      entry.world.animate(time, Math.min(0.05, Math.max(0, time - entry.lastTime)), {});
      entry.lastTime = time;
      const look = { style: layer.style || 'natural', strength: layer.strength ?? 1, time, settings: layer.settings };
      place(layer, thePainter().paintWorld(entry.world.scene, entry.orbit.camera, width, height, look), wide, high, layer.type === 'world' ? { ...moment, x: 0.5, y: 0.5, size: layer.move === 'zoom' ? moment.size : 1, turn: 0 } : moment);
      return;
    }
    // Everything else is drawn flat first, then painted in a style when it has one.
    const plain = !hasPictureLook(layer);
    const sheet = plain ? canvas : spare;
    const pen = sheet.getContext('2d');
    if (!plain) {
      if (spare.width !== width || spare.height !== height) Object.assign(spare, { width, height });
      pen.clearRect(0, 0, width, height);
    }
    pen.save();
    if (plain) { pen.globalAlpha = moment.solid; pen.globalCompositeOperation = layer.blend || 'source-over'; }
    if (layer.type === 'drawing') {
      pen.scale(width / BOARD_WIDTH, height / BOARD_HEIGHT);
      const total = layer.marks.length;
      const reached = layer.reveal ? Math.min(1, inside / Math.max(0.5, layer.length * 0.7)) * total : total;
      layer.marks.slice(0, Math.ceil(reached)).forEach((mark, i) => paintMark(pen, mark, Math.min(1, reached - i)));
    } else if (layer.type === 'particles') drawParticles(pen, layer, time, width, height);
    else {
      pen.translate(moment.x * width, moment.y * height);
      pen.rotate((moment.turn * Math.PI) / 180);
      const side = Math.min(width, height);
      let wide;
      let high;
      if (layer.type === 'shape') {
        const radius = side * 0.5 * moment.size;
        pen.fillStyle = layer.colour;
        drawFlatShape(pen, layer.shape, radius);
        [wide, high] = [radius * 2, radius * 2];
      } else {
        const size = side * 0.11 * moment.size;
        pen.font = (FACES[layer.face] || FACES.round).font.replace('{size}', Math.max(4, size));
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        const lines = wrapText(pen, layer.text, width * 0.9);
        wide = Math.max(...lines.map((line) => pen.measureText(line).width)) + size * 0.6;
        high = lines.length * size * 1.2 + size * 0.3;
        if (layer.back) {
          pen.fillStyle = layer.back;
          pen.beginPath();
          pen.roundRect(-wide / 2, -high / 2, wide, high, size * 0.25);
          pen.fill();
        } else { pen.shadowColor = '#000000a0'; pen.shadowBlur = size * 0.18; }
        pen.fillStyle = layer.colour;
        lines.forEach((line, i) => pen.fillText(line, 0, (i - (lines.length - 1) / 2) * size * 1.2));
      }
      places.set(layer.id, { x: moment.x, y: moment.y, width: wide / width, height: high / height, turn: moment.turn });
    }
    pen.restore();
    if (!plain) {
      context.save();
      context.globalAlpha = moment.solid;
      context.globalCompositeOperation = layer.blend || 'source-over';
      context.drawImage(styled(layer, spare, width, height, time, true), 0, 0);
      context.restore();
    }
  }

  function forgetWorld(entry) {
    entry.world.scene.traverse((node) => {
      node.geometry?.dispose();
      for (const material of [node.material].flat()) material?.dispose();
    });
  }

  return {
    places,
    setShape(name, sharpness = 1) {
      const { width, height } = SHAPES[name] || SHAPES.wide;
      const [wide, high] = [Math.round(width * sharpness), Math.round(height * sharpness)];
      if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    },
    paint(project, time) {
      places.clear();
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
      context.fillStyle = project.back;
      context.fillRect(0, 0, canvas.width, canvas.height);
      for (const layer of project.layers) if (!isSound(layer) && isShowing(layer, time)) paintLayer(layer, time);
      const whole = { style: project.style, settings: project.settings };
      if (!hasPictureLook(whole)) return;
      const result = thePainter().paintPicture(canvas, canvas.width, canvas.height, { style: project.style, strength: project.strength, time, settings: project.settings }, true);
      context.drawImage(result, 0, 0);
    },
    /* Keeps videos at the right moment. While playing they run on their own and are nudged only when late. */
    syncVideos(project, time, playing) {
      for (const layer of project.layers) {
        if (layer.type !== 'video') continue;
        const video = media.get(layer.file)?.node;
        if (!video) continue;
        const showing = isShowing(layer, time);
        const goal = Math.min(video.duration || 0, layer.from + time - layer.start);
        if (showing && (!playing || Math.abs(video.currentTime - goal) > 0.3)) video.currentTime = goal;
        if (showing && playing && video.paused) video.play().catch(() => {});
        else if ((!showing || !playing) && !video.paused) video.pause();
      }
    },
    /* Drops 3D worlds and files that no layer uses any more. */
    tidy(project) {
      const ids = new Set(project.layers.map((layer) => layer.id));
      for (const [id, entry] of worlds) if (!ids.has(id)) { forgetWorld(entry); worlds.delete(id); }
    },
    async ready(project) {
      for (const layer of project.layers) if (['picture', 'video'].includes(layer.type)) openMedia(layer);
      for (let i = 0; i < 100 && [...media.values()].some((entry) => !entry.ready && !entry.failed); i++) await new Promise((resolve) => { setTimeout(resolve, 60); });
    },
    lengthOf: (fileId) => media.get(fileId)?.node?.duration || 0,
    destroy() {
      for (const { node, address } of media.values()) {
        node?.pause?.();
        if (address) URL.revokeObjectURL(address);
      }
      for (const entry of worlds.values()) forgetWorld(entry);
      media.clear();
      worlds.clear();
      painter?.destroy();
    },
  };
}
