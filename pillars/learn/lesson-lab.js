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
    const uprights = [
      [-1.15, 0.15, 0],
      [1.15, 0.15, 0],
      [1.15, 1.93, 0],
      [-1.15, 1.93, 0],
    ];
    const parts = uprights.map((point, i) => beam(violet, point, uprights[(i + 1) % 4], 0.18));
    const brace = beam(amber, uprights[0], uprights[2], 0.18);
    return [
      group(...parts, brace),
      (step) => {
        brace.scale.y = Math.max(0.04, step);
        brace.visible = step > 0.03;
      },
    ];
  },
  math: () => {
    const halves = [-1.25, 1.25].map((x, i) => box(i ? snow : rose, x, 0.3, -0.48, 2.4, 0.55, 0.7));
    const quarters = [-1.88, -0.63, 0.63, 1.88].map((x) => box(mint, x, 0.3, 0.52, 1.17, 0.55, 0.7));
    return [
      group(...halves, ...quarters),
      (step) => {
        quarters[0].position.y = quarters[1].position.y = 0.3 + step * 0.7;
      },
    ];
  },
  science: () => {
    const ice = box('#afd7ff', -1.6, 0.52, 0, 1, 1, 1);
    const drop = ball('#338bda', 0, 0.35, 0, 0.52);
    const steam = [0, 1, 2, 3, 4].map((i) =>
      ball('#fff5ef', 1.23 + Math.sin(i * 2) * 0.25, 0.4 + i * 0.24, 0, 0.13 + i * 0.045),
    );
    return [
      group(ice, drop, ...steam),
      (step) => {
        ice.scale.y = 1 - step * 0.72;
        drop.scale.y = 0.45 + step;
        steam.forEach((item, i) => {
          item.position.y = 0.4 + i * 0.24 + step * (0.6 + i * 0.25);
        });
      },
    ];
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
    const tiles = [violet, amber, mint].map((color, i) => panel(color, (i - 1) * 1.47));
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
        speaker.scale.setScalar(1 + step * 0.17);
        fabric.rotation.y = step * 0.45;
      },
    ];
  },
  adhd: () => {
    const goal = panel(violet, -1.16, snow),
      first = panel(mint, 1.08);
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
        cover.rotation.x = -Math.PI * 0.78 * step;
      },
    ];
  },
  'color-vision': () => {
    const circle = ball('#e16c76', -1.35, 0.56, 0, 0.54);
    const square = box('#54a582', 0, 0.55, 0, 1.02, 1.02, 1.02);
    const cone = cylinder('#cf985d', 1.35, 0.55, 0, 0, 1.12, 0.57);
    return [
      group(circle, square, cone),
      (step) => {
        square.rotation.y = step * 1.2;
        cone.position.y = 0.55 + step * 0.38;
      },
    ];
  },
  'hearing-access': () => {
    const speaker = group(box(violet, -1.38, 0.67, 0, 1.03, 1.3, 0.8), ball(plum, -1.38, 0.67, 0.42, 0.33));
    const captions = panel(mint, 1.15);
    return [
      group(speaker, captions),
      (step) => {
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

export function buildLessonExhibit(id) {
  const [model, animate] = exhibits[id]();
  return { model:group(model, cylinder('#f5ecde', 0, -0.17, 0, 2.84, 0.32)), animate };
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
  const stepText = document.createElement('figcaption');
  stepText.setAttribute('role', 'status');
  const tools = document.createElement('div');
  tools.className = 'tool-actions';
  figure.append(canvas, tools, stepText);
  mount.append(figure);
  let view;
  try {
    view = stage(canvas, { size: 8.5 });
  } catch {
    figure.remove();
    return () => {};
  }
  const { model, animate } = buildLessonExhibit(lesson.id);
  const steps = lesson.steps || lesson.frames;
  view.scene.add(model);
  let step = 0,
    frame,
    shown = 0;
  function show(next) {
    step = next;
    stepText.textContent = t(steps[step]);
    const goal = step / (steps.length - 1);
    cancelAnimationFrame(frame);
    const start = performance.now(),
      old = shown;
    const reduced = document.documentElement.hasAttribute('data-reduced-motion');
    function draw(now) {
      const fraction = reduced ? 1 : Math.min(1, (now - start) / 540);
      shown = old + (goal - old) * (1 - (1 - fraction) ** 3);
      animate(shown);
      view.render();
      if (fraction < 1) frame = requestAnimationFrame(draw);
    }
    draw(start);
  }
  tools.append(
    action('Rotate left', () => view.turn(-0.32)),
    action('Rotate right', () => view.turn(0.32)),
    action('Next model step', () => show((step + 1) % steps.length)),
  );
  show(0);
  return () => {
    cancelAnimationFrame(frame);
    view.destroy();
  };
}
