/*
 * Learn — Interactive topic models
 * What it does: Connects a movable model to each lesson's guided steps.
 * Branch: pillar/learn
 * Connects to: library.js, scene.js and lessons.json
 */
import { ball, beam, box, cylinder, stage, THREE } from './scene.js';
import { t } from './i18n.js';

const violet = '#7948d9',
  mint = '#50c6ac',
  amber = '#ffb84d',
  plum = '#38265c',
  rose = '#ea6e9d',
  snow = '#fff4dd';

function group(...items) {
  const root = new THREE.Group();
  root.add(...items);
  return root;
}

function panel(color, x, stripe = plum) {
  return group(
    box(color, x, 1, 0, 1.18, 1.62, 0.2),
    ...[0.65, 0.95, 1.25].map((y) => box(stripe, x, y, 0.12, 0.72, 0.1, 0.06)),
  );
}

const exhibits = {
  robotics: () => {
    const robot = group(
      box(violet, -1.06, 0.64, 0, 1.15, 0.72, 0.88),
      box(snow, -1.06, 1.08, 0, 0.82, 0.36, 0.67),
      ...[-0.46, 0.46].map((z) => cylinder(plum, -1.05, 0.23, z, 0.23, 0.17)),
      ball(mint, -0.67, 0.83, 0.25, 0.11),
      ball(mint, -0.67, 0.83, -0.25, 0.11),
    );
    return [
      group(robot, box(amber, 1.48, 0.5, 0, 0.7, 1, 1.05), box('#b8a4de', 0, 0.03, 0, 4.9, 0.06, 1.12)),
      (step) => {
        robot.position.x = step * 1.55;
      },
    ];
  },
  engineering: () => {
    const frame = new THREE.Group();
    const joints = Array.from({ length: 4 }, () => ball(plum, 0, 0, 0, 0.15));
    const bars = [violet, violet, violet, violet, amber].map(color => box(color, 0, 0, 0, 0.16, 1, 0.16));
    const load = group(box(rose, -1.94, 2.06, 0, 0.76, 0.12, 0.12),
      beam(rose, [-1.76, 2.26, 0], [-1.52, 2.06, 0], 0.12),
      beam(rose, [-1.76, 1.86, 0], [-1.52, 2.06, 0], 0.12));
    frame.add(...bars, ...joints, load);
    return [frame, step => {
      const lean = 0.85 * Math.max(0, 1 - 2 * step);
      const top = 0.16 + Math.sqrt(1.9 ** 2 - lean ** 2);
      joints[0].position.set(-1.25, 0.16, 0);
      joints[1].position.set(1.25, 0.16, 0);
      joints[2].position.set(1.25 + lean, top, 0);
      joints[3].position.set(-1.25 + lean, top, 0);
      bars.forEach((bar, index) => {
        const start = joints[index % 4].position;
        const end = joints[index === 4 ? 2 : (index + 1) % 4].position;
        bar.position.lerpVectors(start, end, 0.5);
        bar.rotation.z = Math.atan2(start.x - end.x, end.y - start.y);
        bar.scale.y = start.distanceTo(end);
      });
      bars[4].visible = step >= 0.5;
      load.visible = step > 0.75;
    }];
  },
  math: level => {
    const fractions = {
      easy: [[1, 2, 4.8], [2, 4, 4.8]],
      medium: [[3, 4, 4.8], [6, 8, 4.8]],
      // The hard example compares 600 g and 800 g loaves.
      hard: [[1, 2, 3.6], [3, 8, 4.8]],
    };
    const rows = fractions[level].map(([count, total, length], row) => {
      const width = length / total;
      const pieces = Array.from({ length: total }, (_, index) =>
        box(index < count ? mint : snow, (index + 0.5) * width - 2.4, 0.2, 0, width - 0.027, 0.38, 0.85));
      const strip = group(...pieces);
      strip.position.z = row ? 0.55 : -0.55;
      return { strip, selected: pieces.slice(0, count) };
    });
    return [group(...rows.map(row => row.strip)), step => {
      rows.forEach(({ selected }, row) => {
        const height = 0.2 + 0.54 * THREE.MathUtils.clamp(step * 2 - row, 0, 1);
        for (const piece of selected) piece.position.y = height;
      });
    }];
  },
  science: () => {
    const particles = Array.from({ length: 27 }, (_, index) => {
      const molecule = group(ball('#247bc7', 0, 0, 0, 0.15),
        ball(snow, -0.13, 0.11, 0, 0.085), ball(snow, 0.13, 0.11, 0, 0.085));
      molecule.rotation.y = index * 2.4;
      return molecule;
    });
    return [group(...particles), step => {
      particles.forEach((molecule, index) => {
        const angle = index * 2.4;
        const radius = Math.sqrt(index) * 0.31;
        const solid = new THREE.Vector3(index % 3 - 1, 0.22 + Math.floor(index / 9), Math.floor(index / 3) % 3 - 1);
        const liquid = new THREE.Vector3(radius * Math.cos(angle), 0.2 + (index % 3) * 0.15, radius * Math.sin(angle));
        const gas = new THREE.Vector3(liquid.x * 1.5, 0.3 + (index * 7 % 27) / 10, liquid.z * 1.5);
        molecule.position.lerpVectors(solid, liquid, Math.min(1, 2 * step)).lerp(gas, Math.max(0, 2 * step - 1));
      });
    }];
  },
  farming: () => {
    const plant = group(
      beam('#41935e', [0.65, 0.34, 0], [0.65, 1.65, 0], 0.105),
      ball(mint, 0.9, 1.32, 0.03, 0.33),
      ball('#6dba62', 0.39, 1.08, 0.04, 0.28),
      ball(amber, 0.68, 1.7, 0.01, 0.29),
    );
    return [
      group(
        box('#9e6232', 0, 0.14, 0, 4.6, 0.28, 1.6),
        plant,
        ...[-1.6, -1.1, -0.6].map((x) => ball('#ecc387', x, 0.29, 0.2, 0.1)),
      ),
      (step) => {
        plant.scale.y = 0.22 + step * 0.78;
      },
    ];
  },
  technology: () => {
    const tiles = [violet, amber, mint].map((color, index) => {
      const center = (index - 1) * 1.47;
      const tile = panel(color, center);
      for (let dot = 0; dot <= index; dot++) {
        tile.add(ball(snow, center + (dot - index / 2) * 0.24, 1.55, 0.13, 0.085));
      }
      return tile;
    });
    return [
      group(...tiles),
      (step) =>
        tiles.forEach((tile, i) => {
          tile.position.y = Math.max(0, 1 - Math.abs(i - step * 2)) * 0.62;
        }),
    ];
  },
  autism: () => {
    const light = group(
      cylinder(amber, -1.55, 0.17, 0, 0.43, 0.22),
      beam(plum, [-1.55, 0.28, 0], [-1.55, 1.5, 0]),
      cylinder(amber, -1.55, 1.34, 0, 0.42, 0.36, 0.6),
      ball(snow, -1.55, 1.06, 0, 0.22),
    );
    const speaker = group(
      box(violet, 0, 0.82, 0, 0.86, 1.5, 0.65),
      ball(plum, 0, 1.12, 0.34, 0.2),
      ball(plum, 0, 0.59, 0.34, 0.32),
    );
    const fabric = group(
      ...Array.from({ length: 6 }, (_, i) =>
        box(i % 2 ? mint : rose, 1.6, 0.3 + i * 0.15, 0, 1.15, 0.13, 0.57),
      ),
    );
    return [
      group(light, speaker, fabric),
      (step) => {
        light.children[3].scale.setScalar(1 - step * 0.65);
        speaker.scale.setScalar(1 - step * 0.35);
        fabric.rotation.y = step * 0.45;
      },
    ];
  },
  adhd: () => {
    const goal = group(...[0, 1, 2].map(index => {
      const page = panel(violet, -1.45 + index * 0.24, snow);
      page.position.set(0, index * 0.18, -index * 0.26);
      return page;
    }));
    const first = panel(mint, 1.08);
    first.add(beam(amber, [1.15, 0.25, 0.28], [1.83, 1.38, 0.28], 0.13));
    return [
      group(goal, first),
      (step) => {
        goal.scale.setScalar(1 - step * 0.25);
        first.position.z = step * 0.85;
      },
    ];
  },
  healthcare: () => {
    const cards = [panel('#c5e6ff', -1.55), panel(mint, 0), panel(amber, 1.55)];
    cards[0].add(box(rose, -1.55, 1.54, 0.16, 0.34, 0.1, 0.06), box(rose, -1.55, 1.54, 0.16, 0.1, 0.34, 0.06));
    cards[1].add(ball(snow, 0, 1.54, 0.1, 0.18), beam(plum, [0, 1.54, 0.29], [0.1, 1.62, 0.29], 0.04));
    cards[2].add(beam(plum, [1.4, 1.54, 0.16], [1.5, 1.44, 0.16], 0.06),
      beam(plum, [1.5, 1.44, 0.16], [1.7, 1.69, 0.16], 0.06));
    return [
      group(...cards),
      (step) =>
        cards.forEach((card, i) => {
          card.position.z = Math.max(0, 1 - Math.abs(step * 2 - i)) * 0.62;
        }),
    ];
  },
  philosophy: () => {
    const reason = panel(amber, -1.45),
      claim = panel(violet, 1.45, snow);
    const link = beam(mint, [-0.8, 0.8, 0], [0.8, 0.8, 0], 0.24);
    return [
      group(reason, claim, link),
      (step) => {
        link.scale.y = 0.15 + step * 0.85;
        claim.position.y = 0.5 * (1 - step);
      },
    ];
  },
  education: () => {
    const pages = box(snow, 0, 0.76, 0, 1.64, 0.08, 1.0);
    const cover = group(box(rose, 0, 0, -0.53, 1.75, 0.11, 1.06));
    cover.position.set(0, 0.83, 0.52);
    return [
      group(box(plum, 0, 0.52, 0, 1.78, 0.43, 1.08), pages, cover),
      (step) => {
        cover.rotation.x = Math.PI * 0.87 * step;
      },
    ];
  },
  'color-vision': () => {
    const pedestal = cylinder('#626b80', 0, 0.04, 0, 2.1, 0.08);
    const circle = ball('#e16c76', -1.35, 0.56, 0, 0.54);
    const square = box('#54a582', 0, 0.55, 0, 1.02, 1.02, 1.02);
    const cone = cylinder('#cf985d', 1.35, 0.55, 0, 0, 1.12, 0.57);
    const colors = [circle.material, square.material, cone.material];
    return [
      group(circle, square, cone, pedestal),
      (step) => {
        const shapes = [circle, square, cone];
        shapes.forEach((shape, index) => {
          shape.material = step < 0.5 ? colors[index] : pedestal.material;
        });
        square.rotation.y = step * 1.2;
        cone.position.y = 0.55 + step * 0.38;
      },
    ];
  },
  'hearing-access': () => {
    const speaker = group(box(violet, -1.38, 0.67, 0, 1.03, 1.3, 0.8), ball(plum, -1.38, 0.67, 0.42, 0.33));
    const captions = panel(mint, 1.15);
    const reply = panel(amber, 0);
    return [
      group(speaker, captions, reply),
      (step) => {
        captions.visible = step >= 0.3;
        reply.visible = step >= 0.8;
        reply.scale.setScalar(0.65);
        reply.position.set(0, 0, 0.7);
        captions.position.y = step * 0.55;
        captions.position.z = step * 0.52;
      },
    ];
  },
  'vision-access': () => {
    const route = [
      [-1.65, 0.12, -0.62],
      [-0.48, 0.12, -0.62],
      [-0.48, 0.12, 0.62],
      [1.36, 0.12, 0.62],
    ];
    const guide = ball(amber, -1.65, 0.29, -0.62, 0.25);
    return [
      group(
        guide,
        ...route.slice(1).map((to, i) => beam(mint, route[i], to, 0.23)),
        box(violet, 0.45, 0.45, -0.6, 0.8, 0.9, 0.72),
      ),
      (step) => {
        const start = route[Math.min(2, Math.floor(step * 3))];
        const end = route[Math.min(3, Math.floor(step * 3) + 1)];
        const p = step === 1 ? 1 : (step * 3) % 1;
        guide.position.set(start[0] + (end[0] - start[0]) * p, 0.29, start[2] + (end[2] - start[2]) * p);
      },
    ];
  },
};

export function buildLessonExhibit(id, level = 'easy') {
  const [model, animate] = exhibits[id](level);
  return { model:group(model, cylinder('#f9fcff', 0, -0.1, 0, 2.84, 0.2), cylinder('#718ac1', 0, -0.24, 0, 2.8, 0.1)), animate };
}

function action(text, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tool-button';
  button.textContent = t(text);
  button.addEventListener('click', run);
  return button;
}

export function addLessonModel(mount, lesson) {
  const figure = document.createElement('figure');
  figure.className = 'lesson-lab';
  const canvas = document.createElement('div');
  canvas.className = 'lesson-lab-canvas';
  const guide = document.createElement('div');
  guide.className = 'model-guide';
  const controls = document.createElement('div');
  controls.className = 'model-controls';
  const steps = lesson.steps || lesson.frames;
  const hint = document.createElement('figcaption');
  hint.textContent = t('Drag to rotate. Tap the model or choose a step.');
  figure.append(canvas, controls, guide, hint);
  mount.append(figure);
  const view = stage(canvas, {
    size: 8.6, angle: 0.28, pitch: lesson.id === 'math' ? 0.94 : 0.46,
    background: '#e1ebfa', target: [0, 0.85, 0],
  });
  const { model, animate } = buildLessonExhibit(lesson.id, lesson.level);
  view.scene.add(model);
  let frame;
  let shown = 0;
  let step = 0;
  const buttons = steps.map((description, index) => {
    const button = action(description, () => show(index));
    button.className = 'model-step';
    button.dataset.number = String(index + 1);
    guide.append(button);
    return button;
  });

  function show(next) {
    step = next;
    buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(step === index)));
    cancelAnimationFrame(frame);
    const reduced = document.documentElement.hasAttribute('data-reduced-motion') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goal = step / (steps.length - 1);
    const start = performance.now();
    const old = shown;
    function draw(now) {
      const fraction = reduced ? 1 : Math.min(1, (now - start) / 540);
      shown = old + (goal - old) * (1 - (1 - fraction) ** 3);
      animate(shown);
      view.render();
      if (fraction < 1) frame = requestAnimationFrame(draw);
    }
    if (goal === old) draw(start + 540);
    else draw(start);
  }

  function advance() {
    show((step + 1) % steps.length);
  }
  let startPoint;
  view.canvas.addEventListener('pointerdown', event => {
    startPoint = [event.clientX, event.clientY];
  });
  view.canvas.addEventListener('pointerup', event => {
    if (!startPoint || event.button !== 0) return;
    const distance = Math.hypot(event.clientX - startPoint[0], event.clientY - startPoint[1]);
    startPoint = undefined;
    if (distance < 6 && view.pick(event.clientX, event.clientY, [model])) advance();
  });
  controls.append(
    action('Rotate left', () => view.turn(-0.35)),
    action('Rotate right', () => view.turn(0.35)),
    action('Zoom in', () => view.zoom(0.83)),
    action('Zoom out', () => view.zoom(1 / 0.83)),
    action('Next model step', advance),
  );
  show(0);
  return () => {
    cancelAnimationFrame(frame);
    view.destroy();
  };
}
