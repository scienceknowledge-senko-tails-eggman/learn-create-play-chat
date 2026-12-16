/*
 * Shared Pillar — 3D scene helpers
 * What it does: Small Three.js helpers (shapes, labels, stage) used by 3D pages.
 * Branch: main
 * Connects to: ./vendor/three.module.js, ../home/clubhouse-scene.js, ../play/games-table.js
 */
import * as THREE from './vendor/three.module.js';

export { THREE };
const materials = new Map();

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

export const box = (color, x, y, z, w = 1, h = 1, d = 1) =>
  mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z);
export const ball = (color, x, y, z, r = 0.5) => mesh(new THREE.SphereGeometry(r, 24, 16), color, x, y, z);
export const cylinder = (color, x, y, z, r = 0.5, h = 1, radiusBottom = r) =>
  mesh(new THREE.CylinderGeometry(r, radiusBottom, h, 24), color, x, y, z);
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
export const shinyBox = (color, x, y, z, w = 1, h = 1, d = 1, emissiveIntensity = 0.18) =>
  mesh(
    new THREE.BoxGeometry(w, h, d),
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
  } = {},
) {
  const renderer = new THREE.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(background);
  const scene = new THREE.Scene();
  if (fogDensity > 0) scene.fog = new THREE.FogExp2(background, fogDensity);
  scene.add(new THREE.HemisphereLight('#fff8f0', '#7068a8', 1.85));
  const sun = new THREE.DirectionalLight('#fffdff', 2.85);
  sun.position.set(-4.5, 9, 5.5);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(rimColor, 1.35);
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
    const w = Math.max(1, clientWidth),
      h = Math.max(1, clientHeight);
    if (w !== renderer.domElement.clientWidth || h !== renderer.domElement.clientHeight) {
      renderer.setSize(w, h);
      camera.aspect = w / h;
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
  container.append(canvas);
  let pointer;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointer = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointer) return;
    turn((pointer.x - e.clientX) * 0.008, (e.clientY - pointer.y) * 0.006);
    pointer = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('lostpointercapture', () => {
    pointer = undefined;
  });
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
    zoom(factor) {
      radius = THREE.MathUtils.clamp(radius * factor, size * 0.44, size * 2);
      render();
    },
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
