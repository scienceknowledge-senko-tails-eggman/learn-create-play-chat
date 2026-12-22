/*
 * Shared Core — World kit
 * What it does: Building blocks for living 3D places: skies, land, water, trees, weather and Pip the guide.
 * Branch: main
 * Connects to: ./art-engine.js, ../learn/topic-worlds.js, ../create/studio-layers.js
 */
import * as THREE from './vendor/three.module.js';

export { THREE };
const HALF_TURN = Math.PI;
const FULL_TURN = Math.PI * 2;

// Each sky: top, horizon and ground colours, the sun, and how much stars and clouds show.
export const SKIES = {
  day: { top: '#2f86e8', horizon: '#cfeaff', ground: '#8fb48a', sun: '#fff3d6', power: 3.4, fill: 0.95, height: 0.72, turn: 0.9, stars: 0, clouds: 0.75, fog: 0.008 },
  dawn: { top: '#5b8fe0', horizon: '#ffd9b8', ground: '#a3aa8e', sun: '#ffd6a0', power: 3.1, fill: 0.85, height: 0.34, turn: 0.7, stars: 0, clouds: 0.6, fog: 0.012 },
  sunset: { top: '#3b3f8f', horizon: '#ff9a62', ground: '#7b4b52', sun: '#ffb070', power: 3.3, fill: 0.7, height: 0.2, turn: 2.4, stars: 0.15, clouds: 0.7, fog: 0.014 },
  mars: { top: '#7a4a3a', horizon: '#f0b487', ground: '#a4532f', sun: '#ffe2c0', power: 3.6, fill: 0.7, height: 0.36, turn: 0.6, stars: 0.05, clouds: 0.2, fog: 0.018 },
  night: { top: '#070b26', horizon: '#273a7d', ground: '#10183a', sun: '#a9c0ff', power: 1.7, fill: 0.62, height: 0.62, turn: 0.8, stars: 1, clouds: 0.25, fog: 0.014 },
  aurora: { top: '#071a33', horizon: '#1d6d78', ground: '#12313f', sun: '#b8f0ff', power: 1.8, fill: 0.7, height: 0.55, turn: 0.9, stars: 1, clouds: 0.1, fog: 0.012, ribbons: 1 },
  synth: { top: '#12062e', horizon: '#ff3f8f', ground: '#1d0a3d', sun: '#ff9ad0', power: 2.2, fill: 0.75, height: 0.24, turn: 3.0, stars: 0.8, clouds: 0, fog: 0.013 },
  ice: { top: '#3d8fd6', horizon: '#e6f6ff', ground: '#bcd9ea', sun: '#ffffff', power: 3.1, fill: 1, height: 0.5, turn: 0.8, stars: 0, clouds: 0.5, fog: 0.014 },
  cave: { top: '#120f2b', horizon: '#3a2a66', ground: '#1a1233', sun: '#d9c7ff', power: 1.9, fill: 0.72, height: 0.9, turn: 0.6, stars: 0, clouds: 0, fog: 0.03 },
};

const SKY_FRAGMENT = `
uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sun; uniform vec3 sunPlace;
uniform float stars; uniform float clouds; uniform float ribbons; uniform float time;
varying vec3 way;
float random(vec2 spot) { return fract(sin(dot(spot, vec2(12.9898, 78.233))) * 43758.5453); }
float softNoise(vec2 spot) {
  vec2 cell = floor(spot); vec2 inside = fract(spot); inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(random(cell), random(cell + vec2(1, 0)), inside.x), mix(random(cell + vec2(0, 1)), random(cell + vec2(1, 1)), inside.x), inside.y);
}
float cloudNoise(vec2 spot) {
  float total = 0.0; float weight = 0.5;
  for (int i = 0; i < 5; i++) { total += weight * softNoise(spot); spot = spot * 2.1 + 7.0; weight *= 0.5; }
  return total;
}
void main() {
  vec3 look = normalize(way);
  float up = look.y;
  vec3 colour = mix(horizon, top, pow(clamp(up, 0.0, 1.0), 0.55));
  colour = mix(colour, ground, smoothstep(0.0, -0.18, up));
  float toSun = max(dot(look, normalize(sunPlace)), 0.0);
  colour += sun * (pow(toSun, 900.0) * 5.0 + pow(toSun, 28.0) * 0.42 + pow(toSun, 5.0) * 0.14);
  if (up > 0.01) {
    vec2 sheet = look.xz / (up + 0.16);
    float cover = smoothstep(0.52, 0.86, cloudNoise(sheet * 1.5 + time * 0.012)) * clouds * smoothstep(0.01, 0.2, up);
    colour = mix(colour, mix(horizon, vec3(1.0), 0.62) * 1.05 + sun * pow(toSun, 6.0) * 0.4, cover);
    vec2 cell = floor(look.xz / (abs(up) + 0.3) * 130.0);
    float star = step(0.9965, random(cell)) * (0.6 + 0.4 * sin(time * 2.0 + random(cell + 3.0) * 40.0));
    colour += star * stars * (1.0 - cover) * smoothstep(0.05, 0.3, up) * 1.4;
    float wave = sin(sheet.x * 1.6 + cloudNoise(sheet * 0.9 + time * 0.05) * 6.0 + time * 0.15);
    float ribbon = pow(max(1.0 - abs(wave), 0.0), 3.0) * smoothstep(0.08, 0.35, up) * smoothstep(0.95, 0.4, up);
    colour += ribbons * ribbon * mix(vec3(0.1, 1.0, 0.6), vec3(0.5, 0.25, 1.0), clamp(up * 1.6, 0.0, 1.0)) * 0.75;
  }
  gl_FragColor = vec4(colour, 1.0);
}`;

export const pickRandom = (list, seed) => list[Math.floor(steadyRandom(seed) * list.length)];

// The same seed always gives the same number, so a world looks the same on every visit.
export function steadyRandom(seed) {
  const wave = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return wave - Math.floor(wave);
}

function hills(x, z) {
  return Math.sin(x * 0.31) * Math.cos(z * 0.27) + Math.sin(x * 0.83 + 1.3) * Math.cos(z * 0.71 + 0.4) * 0.35 + Math.sin(x * 2.1 + z * 1.7) * 0.08;
}

export function paint(colour, { rough = 0.72, metal = 0, glow = 0, solid = 1, flat = false } = {}) {
  const material = new THREE.MeshStandardMaterial({
    color: colour, roughness: rough, metalness: metal, flatShading: flat,
    transparent: solid < 1, opacity: solid, depthWrite: solid >= 0.6,
  });
  if (glow) {
    material.emissive.set(colour);
    material.emissiveIntensity = glow;
  }
  return material;
}

export function glass(colour, solid = 0.32) {
  return new THREE.MeshStandardMaterial({
    color: colour, roughness: 0.05, metalness: 0.1, transparent: true, opacity: solid, depthWrite: false, side: THREE.DoubleSide,
  });
}

export function shape(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, typeof material === 'string' ? paint(material) : material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !mesh.material.transparent;
  mesh.receiveShadow = true;
  return mesh;
}

// A box with soft, rounded edges.
export function softBox(material, x, y, z, width = 1, height = 1, depth = 1, round = 0.08) {
  const geometry = new THREE.BoxGeometry(width, height, depth, 5, 5, 5);
  const radius = Math.min(round, width / 2, height / 2, depth / 2);
  const places = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const point = new THREE.Vector3();
  const inner = new THREE.Vector3();
  const half = new THREE.Vector3(width / 2 - radius, height / 2 - radius, depth / 2 - radius);
  for (let i = 0; i < places.count; i++) {
    point.fromBufferAttribute(places, i);
    // Move grid lines close to the edges so the rounding has points to bend.
    for (const axis of ['x', 'y', 'z']) {
      const full = half[axis] + radius;
      const share = point[axis] / full;
      point[axis] = Math.abs(share) > 0.99 ? point[axis] : Math.sign(share) * (Math.abs(share) > 0.4 ? half[axis] + radius * 0.6 : half[axis] * 0.6);
    }
    inner.copy(point).clamp(half.clone().negate(), half);
    const outward = point.clone().sub(inner);
    if (outward.lengthSq() < 1e-9) continue;
    outward.normalize();
    point.copy(inner).addScaledVector(outward, radius);
    places.setXYZ(i, point.x, point.y, point.z);
    normals.setXYZ(i, outward.x, outward.y, outward.z);
  }
  return shape(geometry, material, x, y, z);
}
export const ball = (material, x, y, z, radius = 0.5) => shape(new THREE.SphereGeometry(radius, 28, 18), material, x, y, z);
export const tube = (material, x, y, z, radius = 0.5, height = 1, lower = radius, sides = 28) =>
  shape(new THREE.CylinderGeometry(radius, lower, height, sides), material, x, y, z);
export const cone = (material, x, y, z, radius = 0.5, height = 1, sides = 28) => shape(new THREE.ConeGeometry(radius, height, sides), material, x, y, z);
export const hoop = (material, x, y, z, radius = 0.5, thick = 0.06) => shape(new THREE.TorusGeometry(radius, thick, 14, 48), material, x, y, z);
export const pill = (material, x, y, z, radius = 0.3, height = 0.6) => shape(new THREE.CapsuleGeometry(radius, height, 8, 24), material, x, y, z);
export const gem = (material, x, y, z, radius = 0.4) => shape(new THREE.OctahedronGeometry(radius, 0), material, x, y, z);
export const rock = (material, x, y, z, radius = 0.5, seed = 1) => {
  const geometry = new THREE.IcosahedronGeometry(radius, 2);
  const places = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i < places.count; i++) {
    point.fromBufferAttribute(places, i);
    const bump = 1 + Math.sin(point.x * 6 / radius * 0.5 + seed * 3) * Math.cos(point.y * 5 / radius * 0.5 + seed) * 0.16 + Math.sin(point.z * 4 / radius + seed * 7) * 0.08;
    places.setXYZ(i, point.x * bump, point.y * bump * 0.82, point.z * bump);
  }
  geometry.computeVertexNormals();
  return shape(geometry, material, x, y, z);
};

// A straight bar between two points.
export function rod(material, from, to, thick = 0.08) {
  const start = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(start);
  const mesh = tube(material, 0, 0, 0, thick, way.length(), thick, 12);
  mesh.position.copy(start).addScaledVector(way, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
  return mesh;
}

export function group(...items) {
  const root = new THREE.Group();
  const parts = items.flat().filter(Boolean);
  if (parts.length) root.add(...parts);
  return root;
}
export function placeAt(node, x, y, z, turn = 0, size = 1) {
  node.position.set(x, y, z);
  node.rotation.y = turn;
  node.scale.setScalar(size);
  return node;
}
export function pickable(node, id) {
  node.userData.pick = id;
  return node;
}

// A small sign that always faces the camera.
export function sign(text, { colour = '#ffffff', back = '#1c1640', size = 1 } = {}) {
  if (typeof document === 'undefined') return new THREE.Group();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const letterSize = 64;
  context.font = `800 ${letterSize}px system-ui, sans-serif`;
  const width = Math.ceil(context.measureText(text).width) + 56;
  canvas.width = width;
  canvas.height = 104;
  context.font = `800 ${letterSize}px system-ui, sans-serif`;
  context.fillStyle = back;
  context.beginPath();
  context.roundRect(4, 4, width - 8, 96, 34);
  context.fill();
  context.fillStyle = colour;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, width / 2, 55);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
  // Drawn last, so see-through water never covers the words.
  board.renderOrder = 2;
  board.scale.set((width / 104) * 0.62 * size, 0.62 * size, 1);
  return board;
}

export function tree(kind = 'round', seed = 1) {
  const green = pickRandom(['#3f9a55', '#57b061', '#2f8455', '#7cbf57'], seed);
  const trunk = tube(paint('#7a4f33'), 0, 0.45, 0, 0.09, 0.9, 0.14, 10);
  if (kind === 'pine') {
    return group(trunk, ...[0, 1, 2].map((i) => cone(paint(i % 2 ? '#2c7a5b' : '#358a62', { flat: true }), 0, 0.95 + i * 0.42, 0, 0.72 - i * 0.18, 0.78, 9)));
  }
  if (kind === 'blossom') {
    return group(trunk, ball(paint('#ffb3cf'), 0, 1.25, 0, 0.58), ball(paint('#ff9cc0'), 0.4, 1.05, 0.12, 0.36), ball(paint('#ffc9dd'), -0.36, 1.1, -0.1, 0.38));
  }
  return group(trunk, ball(paint(green), 0, 1.2, 0, 0.58), ball(paint(green), 0.36, 1.02, 0.15, 0.36), ball(paint(green), -0.34, 1.08, -0.12, 0.38));
}

/* Pip is the friendly guide who lives in every world. */
export function makePip({ colour = '#6d5bff', hat } = {}) {
  const skin = paint(colour, { rough: 0.5 });
  const white = paint('#ffffff', { rough: 0.25 });
  const dark = paint('#17132e', { rough: 0.2 });
  const body = pill(skin, 0, 0.62, 0, 0.34, 0.36);
  const belly = ball(paint('#fff4e4'), 0, 0.55, 0.16, 0.25);
  const eyes = [-0.13, 0.13].map((x) => group(ball(white, x, 0.84, 0.27, 0.105), ball(dark, x, 0.84, 0.35, 0.052), ball(paint('#ffffff', { glow: 0.6 }), x + 0.02, 0.87, 0.39, 0.016)));
  const smile = shape(new THREE.TorusGeometry(0.075, 0.017, 8, 16, HALF_TURN), dark, 0, 0.72, 0.335);
  smile.rotation.z = HALF_TURN;
  const cheeks = [-0.23, 0.23].map((x) => ball(paint('#ff9fb4'), x, 0.72, 0.25, 0.045));
  const arms = [-1, 1].map((side) => {
    const arm = group(pill(skin, 0, -0.17, 0, 0.075, 0.2));
    arm.position.set(side * 0.35, 0.72, 0);
    return arm;
  });
  const feet = [-0.14, 0.14].map((x) => {
    const foot = ball(dark, x, 0.09, 0.05, 0.115);
    foot.scale.set(1, 0.7, 1.35);
    return foot;
  });
  const upper = group(body, belly, ...eyes, smile, ...cheeks, ...arms);
  if (hat === 'leaf') {
    const leaf = ball(paint('#66c266'), 0.09, 1.3, 0, 0.13);
    leaf.scale.set(1.5, 0.35, 0.8);
    upper.add(tube(paint('#4a9a4a'), 0, 1.2, 0, 0.02, 0.16), leaf);
  } else if (hat === 'helmet') upper.add(shape(new THREE.SphereGeometry(0.37, 24, 12, 0, FULL_TURN, 0, HALF_TURN / 2), paint('#ffd23f', { rough: 0.35 }), 0, 0.92, 0), tube(paint('#ffd23f'), 0, 0.93, 0, 0.44, 0.03));
  else if (hat === 'antenna') upper.add(tube(dark, 0, 1.24, 0, 0.018, 0.22), ball(paint('#5cf2d6', { glow: 1.6 }), 0, 1.38, 0, 0.065));
  else if (hat === 'cap') upper.add(ball(paint('#ff5d73'), 0, 1.0, -0.02, 0.3), softBox('#ff5d73', 0, 1.02, 0.3, 0.42, 0.04, 0.3, 0.02));
  const root = group(upper, ...feet);
  root.userData.mood = 'idle';
  root.userData.animate = (time) => {
    const { mood } = root.userData;
    const beat = Math.sin(time * 2.4);
    const step = Math.sin(time * 9);
    const cheer = mood === 'cheer';
    const walk = mood === 'walk';
    upper.position.y = cheer ? Math.abs(Math.sin(time * 6)) * 0.32 : walk ? Math.abs(step) * 0.05 : beat * 0.018;
    upper.scale.set(1 - beat * 0.012, 1 + beat * 0.02, 1 - beat * 0.012);
    upper.rotation.z = mood === 'worry' ? Math.sin(time * 14) * 0.025 : walk ? step * 0.05 : 0;
    arms[0].rotation.z = cheer ? -2.6 + step * 0.2 : mood === 'worry' ? -2.2 : -0.35 - beat * 0.05;
    arms[1].rotation.z = cheer || mood === 'wave' ? 2.5 + step * 0.3 : mood === 'worry' ? 2.2 : 0.35 + beat * 0.05;
    arms[0].rotation.x = walk ? step * 0.7 : 0;
    arms[1].rotation.x = walk ? -step * 0.7 : 0;
    feet[0].position.z = 0.05 + (walk ? step * 0.14 : 0);
    feet[1].position.z = 0.05 - (walk ? step * 0.14 : 0);
    feet.forEach((foot) => { foot.position.y = 0.09 + (cheer ? upper.position.y * 0.8 : 0); });
    const blink = time % 3.7 < 0.13 ? 0.1 : 1;
    eyes.forEach((eye) => { eye.scale.y = blink; eye.position.y = 0.84 * (1 - blink); });
    smile.rotation.z = mood === 'worry' ? 0 : HALF_TURN;
  };
  return root;
}

/* Starts an empty world with sky, light and weather already working. */
export function startWorld(renderer, { sky = 'day', camera, clear = false } = {}) {
  const scene = new THREE.Scene();
  const light = SKIES[sky] || SKIES.day;
  const sunWay = new THREE.Vector3(Math.sin(light.turn) * Math.cos(light.height * 1.4), Math.sin(light.height * 1.4), Math.cos(light.turn) * Math.cos(light.height * 1.4));
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(light.top) }, horizon: { value: new THREE.Color(light.horizon) }, ground: { value: new THREE.Color(light.ground) },
      sun: { value: new THREE.Color(light.sun) }, sunPlace: { value: sunWay }, stars: { value: light.stars }, clouds: { value: light.clouds },
      ribbons: { value: light.ribbons || 0 }, time: { value: 0 },
    },
    vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: SKY_FRAGMENT,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), skyMaterial);
  dome.frustumCulled = false;
  if (renderer) {
    // Shiny things reflect this sky.
    const skyOnly = new THREE.Scene();
    skyOnly.add(dome);
    const mirror = new THREE.PMREMGenerator(renderer);
    scene.environment = mirror.fromScene(skyOnly, 0.03).texture;
    scene.environmentIntensity = light.fill * 0.62;
    mirror.dispose();
  }
  if (!clear) {
    scene.add(dome);
    scene.fog = new THREE.FogExp2(light.horizon, light.fog);
  }
  scene.add(new THREE.HemisphereLight(light.horizon, light.ground, light.fill * 1.15));
  const sun = new THREE.DirectionalLight(light.sun, light.power);
  sun.position.copy(sunWay).multiplyScalar(30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 70 });
  sun.shadow.normalBias = 0.04;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const moving = [];
  // Idle movement such as water, birds and floating things holds still for people who asked for less motion.
  const STILL_TIME = 1;
  const scenery = (action) => moving.push((time, seconds, options = {}) => action(options.calm ? STILL_TIME : time, seconds, options));
  scenery((time) => { skyMaterial.uniforms.time.value = time; });
  const world = {
    scene,
    camera: { yaw: 0.6, pitch: 0.36, distance: 13, target: [0, 1.2, 0], ...camera },
    add(...items) { scene.add(...items.flat()); return items[0]; },
    every: scenery,
    animate(time, seconds, options = {}) { for (const action of moving) action(time, seconds, options); },

    // Rolling land with a flat middle to build on.
    land({ low = '#4f8f4a', high = '#8cc26a', flat = 6, rise = 1.6, size = 90, edge = 0, round = 0 } = {}) {
      const geometry = new THREE.PlaneGeometry(size, size, 110, 110);
      geometry.rotateX(-HALF_TURN / 2);
      const places = geometry.attributes.position;
      const colours = [];
      const lowColour = new THREE.Color(low);
      const highColour = new THREE.Color(high);
      const mixed = new THREE.Color();
      for (let i = 0; i < places.count; i++) {
        const x = places.getX(i);
        const z = places.getZ(i);
        const reach = Math.hypot(x, z);
        const outside = THREE.MathUtils.smoothstep(reach, flat, flat + 9);
        let height = (hills(x, z) + 0.45) * rise * outside + outside * Math.max(0, reach - flat - 9) * 0.05 * rise;
        // Islands drop into the water at their rim.
        if (edge) height -= THREE.MathUtils.smoothstep(reach, edge, edge + 2.4) * 4;
        places.setY(i, height);
        mixed.lerpColors(lowColour, highColour, THREE.MathUtils.clamp(0.5 + hills(x * 1.7, z * 1.7) * 0.32 + height * 0.1 + (steadyRandom(i) - 0.5) * 0.14, 0, 1));
        colours.push(mixed.r, mixed.g, mixed.b);
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
      geometry.computeVertexNormals();
      const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: !round }));
      ground.receiveShadow = true;
      ground.userData.heightAt = (x, z) => {
        const outside = THREE.MathUtils.smoothstep(Math.hypot(x, z), flat, flat + 9);
        return (hills(x, z) + 0.45) * rise * outside + outside * Math.max(0, Math.hypot(x, z) - flat - 9) * 0.05 * rise;
      };
      scene.add(ground);
      return ground;
    },

    water({ colour = '#2c8fc7', height = -0.4, size = 120, x = 0, z = 0, deep = size } = {}) {
      const geometry = new THREE.PlaneGeometry(size, deep, 56, 56);
      geometry.rotateX(-HALF_TURN / 2);
      const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.86, flatShading: true }));
      surface.position.set(x, height, z);
      surface.receiveShadow = true;
      const places = geometry.attributes.position;
      scenery((time) => {
        for (let i = 0; i < places.count; i++) {
          const across = places.getX(i);
          const along = places.getZ(i);
          places.setY(i, Math.sin(across * 0.9 + time * 1.1) * 0.05 + Math.cos(along * 1.2 + time * 0.9 + across * 0.3) * 0.05);
        }
        places.needsUpdate = true;
        geometry.computeVertexNormals();
      });
      scene.add(surface);
      return surface;
    },

    // Many copies of one thing around the middle, resting on the land.
    scatter(make, count, { from = 8, to = 26, seed = 1, land, size = [0.8, 1.5], arc = FULL_TURN, turn = 0 } = {}) {
      const items = [];
      for (let i = 0; i < count; i++) {
        const angle = turn + steadyRandom(seed + i * 1.7) * arc;
        const reach = from + (to - from) * Math.sqrt(steadyRandom(seed + i * 2.9 + 40));
        // Leave a clear view between the camera and the middle.
        const fromCamera = Math.abs(Math.atan2(Math.sin(angle - world.camera.yaw), Math.cos(angle - world.camera.yaw)));
        if (fromCamera < 0.62 && reach > 4 && arc === FULL_TURN) continue;
        const x = Math.sin(angle) * reach;
        const z = Math.cos(angle) * reach;
        const item = make(seed + i);
        placeAt(item, x, land ? land.userData.heightAt(x, z) - 0.04 : 0, z, steadyRandom(i + seed) * FULL_TURN, size[0] + (size[1] - size[0]) * steadyRandom(i * 3.3 + seed));
        scene.add(item);
        items.push(item);
      }
      return items;
    },

    // Grass that sways in the wind. Thousands of blades in one drawing call.
    grass({ count = 2600, from = 1.6, to = 14, colour = '#69b34c', land, tall = 0.34 } = {}) {
      const blade = new THREE.ConeGeometry(0.035, tall, 3);
      blade.translate(0, tall / 2, 0);
      const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
      const wind = { value: 0 };
      material.onBeforeCompile = (program) => {
        program.uniforms.wind = wind;
        program.vertexShader = 'uniform float wind;\n' + program.vertexShader.replace('#include <begin_vertex>',
          `#include <begin_vertex>
          float bendPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
          transformed.x += sin(wind * 1.8 + bendPhase) * position.y * 0.42;
          transformed.z += cos(wind * 1.3 + bendPhase) * position.y * 0.24;`);
      };
      const field = new THREE.InstancedMesh(blade, material, count);
      const matrix = new THREE.Matrix4();
      const colourHere = new THREE.Color();
      const turn = new THREE.Quaternion();
      const upright = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < count; i++) {
        const angle = steadyRandom(i * 1.13) * FULL_TURN;
        const reach = from + (to - from) * Math.sqrt(steadyRandom(i * 2.71 + 9));
        const x = Math.sin(angle) * reach;
        const z = Math.cos(angle) * reach;
        const tallness = 0.6 + steadyRandom(i * 5.1) * 0.9;
        turn.setFromAxisAngle(upright, steadyRandom(i) * FULL_TURN);
        matrix.compose(new THREE.Vector3(x, (land ? land.userData.heightAt(x, z) : 0) - 0.02, z), turn, new THREE.Vector3(1, tallness, 1));
        field.setMatrixAt(i, matrix);
        field.setColorAt(i, colourHere.set(colour).offsetHSL((steadyRandom(i * 7) - 0.5) * 0.05, 0, (steadyRandom(i * 3) - 0.5) * 0.14));
      }
      field.receiveShadow = true;
      scene.add(field);
      scenery((time) => { wind.value = time; });
      return field;
    },

    // Drifting points: snow, fireflies, dust, bubbles, sparks.
    floaters({ count = 160, colour = '#fff2a8', size = 0.09, area = [16, 7, 16], fall = 0, drift = 0.35, glow = 2 } = {}) {
      const starts = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        starts[i * 3] = (steadyRandom(i * 1.9) - 0.5) * area[0];
        starts[i * 3 + 1] = steadyRandom(i * 4.7) * area[1];
        starts[i * 3 + 2] = (steadyRandom(i * 8.3) - 0.5) * area[2];
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(starts.slice(), 3));
      const points = new THREE.Points(geometry, new THREE.PointsMaterial({
        color: new THREE.Color(colour).multiplyScalar(glow), size, transparent: true, opacity: 0.9, map: roundDot(), alphaTest: 0.01, depthWrite: false,
      }));
      const places = geometry.attributes.position;
      scenery((time) => {
        for (let i = 0; i < count; i++) {
          const height = (((starts[i * 3 + 1] - fall * time * (0.6 + steadyRandom(i))) % area[1]) + area[1]) % area[1];
          places.setXYZ(i, starts[i * 3] + Math.sin(time * 0.6 + i) * drift, height, starts[i * 3 + 2] + Math.cos(time * 0.45 + i * 2) * drift);
        }
        places.needsUpdate = true;
      });
      points.frustumCulled = false;
      scene.add(points);
      return points;
    },

    birds(count = 5, { colour = '#2b2f4a', height = 7, reach = 11 } = {}) {
      for (let i = 0; i < count; i++) {
        const wings = [-1, 1].map((side) => {
          const wing = shape(new THREE.PlaneGeometry(0.5, 0.18), new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide }), side * 0.24, 0, 0);
          wing.rotation.x = -HALF_TURN / 2;
          return group(wing);
        });
        const bird = group(...wings);
        scene.add(bird);
        scenery((time) => {
          const angle = time * 0.16 + i * 0.42;
          bird.position.set(Math.sin(angle) * (reach + i), height + Math.sin(time * 0.7 + i) * 0.6, Math.cos(angle) * (reach + i));
          bird.rotation.y = angle + HALF_TURN / 2;
          wings[0].rotation.z = -Math.sin(time * 7 + i) * 0.6;
          wings[1].rotation.z = Math.sin(time * 7 + i) * 0.6;
        });
      }
    },

    pip(options, x, y, z, turn = 0, size = 1) {
      const guide = placeAt(makePip(options), x, y, z, turn, size);
      scene.add(guide);
      scenery((time) => guide.userData.animate(time));
      return guide;
    },

    lamp(colour, x, y, z, power = 14, reach = 9) {
      const lamp = new THREE.PointLight(colour, power, reach, 1.8);
      lamp.position.set(x, y, z);
      scene.add(lamp);
      return lamp;
    },
  };

  // A short burst of confetti for a win.
  const confetti = makeConfetti();
  scene.add(confetti.mesh);
  moving.push(confetti.animate);
  world.celebrate = confetti.start;
  return world;
}

let dotTexture;
function roundDot() {
  if (dotTexture || typeof document === 'undefined') return dotTexture || null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  const fade = context.createRadialGradient(16, 16, 1, 16, 16, 15);
  fade.addColorStop(0, '#ffffff');
  fade.addColorStop(0.4, '#ffffffcc');
  fade.addColorStop(1, '#ffffff00');
  context.fillStyle = fade;
  context.fillRect(0, 0, 32, 32);
  dotTexture = new THREE.CanvasTexture(canvas);
  // Several worlds share this picture, so clearing one world must not remove it.
  dotTexture.dispose = () => {};
  return dotTexture;
}

function makeConfetti(count = 130) {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), count);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Euler();
  const rotation = new THREE.Quaternion();
  const colours = ['#ff5d73', '#ffd23f', '#3ddc97', '#4da3ff', '#b06bff'];
  for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color(colours[i % colours.length]));
  mesh.visible = false;
  mesh.frustumCulled = false;
  let startedAt = -1;
  let waiting = false;
  let origin = [0, 1, 0];
  const LASTS = 3.4;
  return {
    mesh,
    start(place = [0, 1, 0]) { waiting = true; origin = place; },
    animate(time, seconds, { calm } = {}) {
      if (waiting) { waiting = false; startedAt = calm ? -1 : time; }
      const age = time - startedAt;
      mesh.visible = startedAt >= 0 && age < LASTS;
      if (!mesh.visible) return;
      for (let i = 0; i < count; i++) {
        const angle = steadyRandom(i) * FULL_TURN;
        const push = 1.2 + steadyRandom(i * 3) * 2.6;
        const spread = push * (1 - Math.exp(-age * 1.6));
        const height = origin[1] + (4 + steadyRandom(i * 5) * 4) * age * Math.exp(-age * 0.5) - 2.1 * age * age * 0.6;
        turn.set(age * 5 + i, age * 4 + i * 2, i);
        rotation.setFromEuler(turn);
        matrix.compose(new THREE.Vector3(origin[0] + Math.sin(angle) * spread, height, origin[2] + Math.cos(angle) * spread), rotation, new THREE.Vector3(1, 1, 1));
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
