/*
 * Shared Pillar — 3D scene helpers
 * What it does: Small Three.js helpers (shapes, labels, stage) used by 3D pages.
 * Branch: main
 * Connects to: ./vendor/three.module.js, ../home/clubhouse-scene.js, ../play/games-table.js
 */
import * as THREE from './vendor/three.module.js';
import { frontViews } from './front-views.js';

export { THREE };
const materials = new Map();
const textures = new Map();

function drawProceduralPattern(context, kind, primary, secondary) {
  const size = context.canvas.width;
  context.fillStyle = primary;
  context.fillRect(0, 0, size, size);
  context.fillStyle = secondary;
  context.strokeStyle = secondary;

  if (kind === 'pixel') {
    const step = 16;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        if (((x / step) + (y / step)) % 2 === 0) {
          context.globalAlpha = 0.22;
          context.fillRect(x, y, step, step);
        }
        context.globalAlpha = 0.14;
        context.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
      }
    }
    return;
  }
  if (kind === 'retroGrid' || kind === 'blueprint') {
    const step = kind === 'blueprint' ? 16 : 24;
    context.lineWidth = kind === 'blueprint' ? 1 : 2;
    context.globalAlpha = kind === 'blueprint' ? 0.34 : 0.45;
    for (let i = 0; i <= size; i += step) {
      context.beginPath();
      context.moveTo(i, 0);
      context.lineTo(i, size);
      context.moveTo(0, i);
      context.lineTo(size, i);
      context.stroke();
    }
    return;
  }
  if (kind === 'wood') {
    context.globalAlpha = 0.2;
    for (let y = 0; y < size; y += 10) {
      context.fillRect(0, y, size, 3);
    }
    return;
  }
  if (kind === 'marble') {
    context.lineWidth = 2;
    context.globalAlpha = 0.25;
    for (let i = 0; i < 8; i++) {
      context.beginPath();
      context.moveTo(0, i * 18);
      context.bezierCurveTo(size * 0.3, i * 18 + 14, size * 0.7, i * 18 - 12, size, i * 18 + 6);
      context.stroke();
    }
    return;
  }
  if (kind === 'tactile') {
    context.globalAlpha = 0.5;
    for (let y = 12; y < size; y += 24) {
      for (let x = 12; x < size; x += 24) {
        context.beginPath();
        context.arc(x, y, 5, 0, Math.PI * 2);
        context.fill();
      }
    }
    return;
  }
  if (kind === 'soil') {
    const step = 16;
    context.fillStyle = '#4cb963';
    context.fillRect(0, 0, size, 24);
    context.fillStyle = secondary;
    for (let y = 24; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        if ((x * 3 + y * 5) % 48 === 0) {
          context.globalAlpha = 0.38;
          context.fillRect(x, y, step, step);
        }
      }
    }
    return;
  }
  if (kind === 'paper') {
    context.globalAlpha = 0.32;
    context.lineWidth = 1.5;
    for (let y = 18; y < size; y += 16) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(size, y);
      context.stroke();
    }
    context.strokeStyle = '#e06478';
    context.beginPath();
    context.moveTo(22, 0);
    context.lineTo(22, size);
    context.stroke();
    return;
  }
  // Brushed metal / studio tile default
  context.globalAlpha = 0.16;
  for (let y = 0; y < size; y += 4) context.fillRect(0, y, size, 1);
  context.globalAlpha = 0.24;
  context.strokeRect(2, 2, size - 4, size - 4);
}

export function proceduralTexture(kind, primary, secondary = '#ffffff') {
  if (typeof document === 'undefined') return null;
  const key = `${kind}|${primary}|${secondary}`;
  if (textures.has(key)) return textures.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return null;
  drawProceduralPattern(context, kind, primary, secondary);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if (kind === 'pixel' || kind === 'soil' || kind === 'retroGrid') {
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
  }
  textures.set(key, texture);
  return texture;
}

export function texturedBox(kind, primary, secondary, x, y, z, width = 1, height = 1, depth = 1, { roughness = 0.55, metalness = 0.12, repeat = 1 } = {}) {
  const map = proceduralTexture(kind, primary, secondary);
  if (map && repeat !== 1) map.repeat.set(repeat, repeat);
  const options = { color: map ? '#ffffff' : primary, roughness, metalness };
  if (map) options.map = map;
  return mesh(new THREE.BoxGeometry(width, height, depth), primary, x, y, z, new THREE.MeshStandardMaterial(options));
}

export function texturedCylinder(kind, primary, secondary, x, y, z, radius = 0.5, height = 1, { roughness = 0.55, metalness = 0.12, segments = 24 } = {}) {
  const map = proceduralTexture(kind, primary, secondary);
  const options = { color: map ? '#ffffff' : primary, roughness, metalness };
  if (map) options.map = map;
  return mesh(new THREE.CylinderGeometry(radius, radius, height, segments), primary, x, y, z, new THREE.MeshStandardMaterial(options));
}

export function tagInteractive(node, hitAction, hint = '') {
  node.userData.hitAction = hitAction;
  if (hint) node.userData.hitHint = hint;
  return node;
}

function material(color) {
  if (!materials.has(color))
    materials.set(
      color,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.68,
        metalness: 0.06,
      }),
    );
  return materials.get(color);
}

function mesh(geometry, color, x, y, z, customMaterial) {
  const node = new THREE.Mesh(geometry, customMaterial || material(color));
  node.position.set(x, y, z);
  if (customMaterial) node.userData.ownMaterial = true;
  return node;
}

export const box = (color, x, y, z, width = 1, height = 1, depth = 1) =>
  mesh(new THREE.BoxGeometry(width, height, depth), color, x, y, z);
export const ball = (color, x, y, z, radius = 0.5) => mesh(new THREE.SphereGeometry(radius, 24, 16), color, x, y, z);
export const cylinder = (color, x, y, z, radius = 0.5, height = 1, radiusBottom = radius) =>
  mesh(new THREE.CylinderGeometry(radius, radiusBottom, height, 24), color, x, y, z);
export const ring = (color, x, y, z, radius = 0.8, tube = 0.055) =>
  mesh(
    new THREE.TorusGeometry(radius, tube, 14, 36),
    color,
    x,
    y,
    z,
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.25,
    }),
  );
export const cone = (color, x, y, z, radius = 0.5, height = 1, segments = 20) =>
  mesh(new THREE.ConeGeometry(radius, height, segments), color, x, y, z);
export const crystal = (color, x, y, z, radius = 0.24, emissiveIntensity = 0.72) =>
  mesh(
    new THREE.OctahedronGeometry(radius, 0),
    color,
    x,
    y,
    z,
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity,
      roughness: 0.22,
      metalness: 0.2,
    }),
  );
export const glowBall = (color, x, y, z, radius = 0.22, emissiveIntensity = 0.85) =>
  mesh(
    new THREE.SphereGeometry(radius, 20, 14),
    color,
    x,
    y,
    z,
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );
export const glassCylinder = (color, x, y, z, radius = 0.5, height = 1, opacity = 0.34, radiusBottom = radius) =>
  mesh(
    new THREE.CylinderGeometry(radius, radiusBottom, height, 24),
    color,
    x,
    y,
    z,
    new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity,
      roughness: 0.15,
      metalness: 0.1,
      depthWrite: false,
    }),
  );
export const shinyBox = (color, x, y, z, width = 1, height = 1, depth = 1, emissiveIntensity = 0.18) =>
  mesh(
    new THREE.BoxGeometry(width, height, depth),
    color,
    x,
    y,
    z,
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity,
      roughness: 0.3,
      metalness: 0.35,
    }),
  );

export function beam(color, from, to, thickness = 0.12) {
  const delta = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
  const node = box(color, 0, 0, 0, thickness, delta.length(), thickness);
  node.position.copy(new THREE.Vector3(...from).addScaledVector(delta, 0.5));
  node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return node;
}

export function textSprite(text, accent = '#341f58') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff8ed';
  context.beginPath();
  context.roundRect(2, 10, 508, 108, 28);
  context.fill();
  context.fillStyle = accent;
  context.font = 'bold 36px system-ui';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text.slice(0, 32), 256, 64, 474);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.scale.set(4, 1, 1);
  return sprite;
}

export function linkModels(view, models) {
  let start;
  view.canvas.addEventListener('pointerdown', event => {
    if (event.button === 0) start = [event.clientX, event.clientY];
  });
  view.canvas.addEventListener('pointerup', event => {
    if (!start) return;
    const distance = Math.hypot(event.clientX - start[0], event.clientY - start[1]);
    start = undefined;
    if (distance > 8 || event.button !== 0) return;
    let hit = view.pick(event.clientX, event.clientY, models);
    while (hit && !hit.userData.destination) hit = hit.parent;
    if (hit) location.assign(hit.userData.destination);
  });
  view.canvas.addEventListener('pointercancel', () => { start = undefined; });
}

export function stage(
  container,
  {
    background = '#eae1ff',
    size = 8,
    target = [0, 1, 0],
    angle = 0.65,
    pitch = 0.58,
    rimColor = '#66b8ff',
    fogDensity = 0,
    artStyle = 'real',
  } = {},
) {
  const viewName = Symbol('scene');
  frontViews.add(viewName);
  const isPixel = artStyle === 'pixel';
  const isRetro = artStyle === 'retro';
  const renderer = new THREE.WebGLRenderer({
    alpha: false,
    antialias: !isPixel,
    powerPreference: 'low-power',
  });
  const targetRatio = isPixel ? 0.42 : isRetro ? 0.72 : Math.min(devicePixelRatio, 1.8);
  renderer.setPixelRatio(targetRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = isPixel || isRetro ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = artStyle === 'painterly' ? 1.12 : 1.05;
  renderer.setClearColor(background);
  const scene = new THREE.Scene();
  if (fogDensity > 0) scene.fog = new THREE.FogExp2(background, fogDensity);
  const hemiIntensity = artStyle === 'painterly' ? 2.25 : isPixel ? 1.95 : 1.85;
  const sunIntensity = artStyle === 'painterly' ? 2.1 : isRetro ? 3.2 : 2.85;
  scene.add(new THREE.HemisphereLight('#fff8f0', artStyle === 'blueprint' ? '#33599c' : '#7068a8', hemiIntensity));
  const sun = new THREE.DirectionalLight('#fffdff', sunIntensity);
  sun.position.set(-4.5, 9, 5.5);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(rimColor, isRetro || artStyle === 'blueprint' ? 1.75 : 1.35);
  rim.position.set(5, 4.5, -5.5);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 180);
  let yaw = angle;
  let elevation = pitch;
  let radius = size;
  const focus = new THREE.Vector3(...target);
  let destroyed = false;
  function render() {
    if (destroyed) return;
    const { clientWidth, clientHeight } = container;
    const width = Math.max(1, clientWidth),
      height = Math.max(1, clientHeight);
    if (width !== renderer.domElement.clientWidth || height !== renderer.domElement.clientHeight) {
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    camera.position.set(
      focus.x + radius * Math.sin(yaw) * Math.cos(elevation),
      focus.y + radius * Math.sin(elevation),
      focus.z + radius * Math.cos(yaw) * Math.cos(elevation),
    );
    camera.lookAt(focus);
    renderer.render(scene, camera);
  }
  function turn(x, y = 0) {
    yaw += x;
    elevation = THREE.MathUtils.clamp(elevation + y, 0.18, 1.36);
    render();
  }
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  if (isPixel) canvas.style.imageRendering = 'pixelated';
  container.append(canvas);
  const pointers = new Map();
  function span() {
    const [first, second] = pointers.values();
    return Math.hypot(first.x - second.x, first.y - second.y);
  }
  function zoom(factor) {
    radius = THREE.MathUtils.clamp(radius * factor, size * 0.44, size * 2);
    render();
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const distance = pointers.size === 2 ? span() : 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      turn((previous.x - event.clientX) * 0.008, (event.clientY - previous.y) * 0.006);
    } else if (distance > 0 && span() > 0) zoom(distance / span());
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => pointers.delete(event.pointerId));
  }
  const observer = new ResizeObserver(render);
  observer.observe(container);
  render();
  return {
    scene,
    canvas,
    render,
    turn,
    pick(clientX, clientY, objects) {
      const rect = canvas.getBoundingClientRect();
      const position = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        (-(clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(position, camera);
      return ray.intersectObjects(objects, true)[0]?.object;
    },
    pickPoint(clientX, clientY, objects) {
      const rect = canvas.getBoundingClientRect();
      const position = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        (-(clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(position, camera);
      const hit = ray.intersectObjects(objects, true)[0];
      return hit ? hit.point : null;
    },
    pickHit(clientX, clientY, objects) {
      const rect = canvas.getBoundingClientRect();
      const position = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        (-(clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(position, camera);
      const hits = ray.intersectObjects(objects, true);
      for (const hit of hits) {
        let node = hit.object;
        while (node) {
          if (node.userData?.hitAction) {
            return { object: hit.object, hitAction: node.userData.hitAction, hint: node.userData.hitHint || '' };
          }
          node = node.parent;
        }
      }
      return hits[0] ? { object: hits[0].object, hitAction: null, hint: '' } : null;
    },
    zoom,
    focus(x, y, z) {
      focus.set(x, y, z);
    },
    resetView() {
      yaw = angle;
      elevation = pitch;
      radius = size;
      focus.set(...target);
      render();
    },
    destroy() {
      destroyed = true;
      frontViews.delete(viewName);
      observer.disconnect();
      scene.traverse((node) => {
        node.geometry?.dispose();
        if (node.isSprite) {
          node.material.map?.dispose();
          node.material.dispose();
        } else if (node.userData?.ownMaterial) {
          node.material?.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
