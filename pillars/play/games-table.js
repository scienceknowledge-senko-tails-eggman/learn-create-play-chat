/*
 * Play Pillar — 3D game table
 * What it does: Draws the 3D table and pieces behind chess and Sudoku.
 * Branch: pillar/play (merges to main)
 * Connects to: ./games.js, ./scene.js
 */
import { ball, box, cylinder, stage, THREE } from './scene.js';
import { motionIsReduced } from './motion.js';

const purple = '#6146a2',
  pale = '#fcf3df',
  green = '#88d1aa',
  gold = '#ffe193';

function pieceModel(kind, x, z) {
  const color = kind[0] === 'w' ? '#fff1d9' : '#422d63';
  const root = new THREE.Group();
  root.position.set(x, 0.12, z);
  root.add(cylinder(color, 0, 0.09, 0, 0.32, 0.13, 0.38));
  const type = kind[1];
  const scale = { p: 0.49, n: 0.67, b: 0.75, r: 0.67, q: 0.86, k: 0.91 }[type];
  root.add(cylinder(color, 0, scale / 2, 0, type === 'r' ? 0.25 : 0.17, scale, 0.25));
  if (type === 'r') {
    root.add(cylinder(color, 0, scale, 0, 0.32, 0.16));
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        root.add(box(color, i * 0.18, scale + 0.09, j * 0.18, 0.14, 0.17, 0.14));
      }
  } else if (type === 'k') {
    root.add(
      box(color, 0, scale + 0.11, 0, 0.13, 0.34, 0.12),
      box(color, 0, scale + 0.14, 0, 0.32, 0.09, 0.12),
    );
  } else if (type === 'n') {
    const neck = box(color, 0, scale - 0.02, 0, 0.3, 0.43, 0.29);
    neck.rotation.x = 0.35;
    root.add(neck, box(color, 0, scale + 0.15, 0.09, 0.31, 0.22, 0.46));
  } else if (type === 'b') {
    root.add(cylinder(color, 0, scale + 0.05, 0, 0.12, 0.25, 0.25));
  } else {
    root.add(ball(color, 0, scale + 0.06, 0, type === 'q' ? 0.24 : 0.21));
  }
  return root;
}

function labelSurface(raw, color, x, y, z, size = 0.75) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.font = '700 48px system-ui';
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  context.fillText(raw, 48, 49, 92);
  const texture = new THREE.CanvasTexture(canvas);
  const item = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  item.position.set(x, y, z);
  item.rotation.x = -Math.PI / 2;
  return item;
}

export function createTable(mount, board) {
  mount.replaceChildren();
  const view = stage(mount, { size: 19, angle: 0.03, pitch: 1, target: [0, 0, 0], background: '#e9e0f9' });
  const pieces = new THREE.Group();
  view.scene.add(pieces);
  let frame;
  let raised;
  function dispose() {
    for (const item of [...pieces.children]) {
      item.traverse((node) => {
        node.geometry?.dispose();
        if (node.material?.map) {
          node.material.map.dispose();
          node.material.dispose();
        }
      });
      pieces.remove(item);
    }
  }
  function tile(control, x, z, width, depth, color, y = 0) {
    const surface = box(color, x, y, z, width, 0.14, depth);
    surface.userData.control = control;
    pieces.add(surface);
    return surface;
  }
  function draw() {
    cancelAnimationFrame(frame);
    raised = undefined;
    dispose();
    const chess = board.querySelector('.chess-board');
    const sudoku = board.querySelector('.sudoku-board');
    view.scene.background = new THREE.Color(chess ? '#e5c59d' : sudoku ? '#cbe1f5' : '#a9ccad');
    if (chess || sudoku) {
      const count = chess ? 8 : 9;
      const cells = board.querySelectorAll('[data-cell]');
      pieces.add(box(chess ? '#674630' : '#365f86', 0, -0.24, 0, count + 0.42, 0.35, count + 0.42));
      const darkTile = chess ? '#af8056' : '#9abfda';
      const lightTile = chess ? pale : '#e2f2ff';
      for (const [i, control] of [...cells].entries()) {
        const row = Math.floor(i / count),
          column = i % count;
        const x = column - (count - 1) / 2,
          z = row - (count - 1) / 2;
        const selected = control.getAttribute('aria-pressed') === 'true';
        const dark = chess ? (row + column) % 2 : (Math.floor(row / 3) + Math.floor(column / 3)) % 2;
        const color = selected ? gold : control.dataset.legal === 'true' ? green : dark ? darkTile : lightTile;
        const base = tile(control, x, z, 0.97, 0.97, color);
        const value = control.dataset.piece;
        if (value) {
          const piece = pieceModel(value, x, z);
          piece.traverse((node) => {
            node.userData.control = control;
          });
          pieces.add(piece);
          if (selected) raised = piece;
        } else if (!chess && control.textContent.trim()) {
          const ink = control.dataset.conflict === 'true' ? '#9e263c' : '#331c58';
          const number = labelSurface(control.textContent.trim(), ink, x, 0.08, z);
          number.userData.control = control;
          pieces.add(number);
        }
        if (selected && !raised) raised = base;
      }
    } else {
      pieces.add(box('#458275', 0, -0.22, 0.6, 10.8, 0.34, 9.5));
      const renderCard = (control, column, row, position) => {
        const x = (column - 3) * 1.37;
        const z = row + position * 0.39;
        const y = position * 0.12;
        const selected = control.getAttribute('aria-pressed') === 'true';
        const concealed = control.classList.contains('card-back') || control.classList.contains('stock');
        const color = selected ? gold : concealed ? purple : pale;
        const card = tile(control, x, z, 1.13, 1.61, color, y);
        const face = control.textContent.trim() || (concealed ? '✧' : '·');
        const ink = concealed ? '#fff5e5' : control.classList.contains('red-card') ? '#a32843' : '#342448';
        const mark = labelSurface(face, ink, x, y + 0.075, z, 1.14);
        mark.userData.control = control;
        pieces.add(mark);
        if (selected) {
          const layer = new THREE.Group();
          layer.add(card, mark);
          pieces.add(layer);
          raised = layer;
        }
      };
      const tracks = board.querySelectorAll('.card-piles');
      [...(tracks[0]?.children || [])].forEach((item, index) => {
        if (item.matches('button')) renderCard(item, index, -2.6, 0);
      });
      [...(tracks[1]?.children || [])].forEach((lane, index) => {
        [...lane.children].forEach((card, position) => renderCard(card, index, -0.2, position));
      });
    }
    view.render();
    if (raised && !motionIsReduced()) {
      const start = performance.now(),
        rest = raised.position.y;
      const lift = (now) => {
        const progress = Math.min(1, (now - start) / 230);
        raised.position.y = rest + 0.18 * Math.sin((progress * Math.PI) / 2);
        view.render();
        if (progress < 1) frame = requestAnimationFrame(lift);
      };
      frame = requestAnimationFrame(lift);
    }
  }
  let start;
  view.canvas.addEventListener('pointerdown', (event) => {
    start = [event.clientX, event.clientY];
  });
  view.canvas.addEventListener('pointerup', (event) => {
    if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 8) return;
    const hit = view.pick(event.clientX, event.clientY, pieces.children);
    const control = hit?.userData.control;
    if (control?.isConnected && !control.disabled) control.click();
  });
  const observe = new MutationObserver(draw);
  observe.observe(board, { childList: true });
  draw();
  return {
    destroy() {
      observe.disconnect();
      cancelAnimationFrame(frame);
      dispose();
      view.destroy();
    },
  };
}
