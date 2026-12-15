/*
 * Learn — Interactive 3D Game Labs
 * What it does: Builds real-time 60fps playable 3D mini-games for all 14 topics,
 * scaling visuals, physics, and interactive goals across Easy, Medium, and Hard.
 * Branch: pillar/learn
 * Connects to: library.js, scene.js and lessons.json
 */
import {
  ball,
  beam,
  box,
  cone,
  crystal,
  cylinder,
  glassCylinder,
  glowBall,
  ring,
  shinyBox,
  stage,
  THREE,
} from './scene.js';
import { t } from './i18n.js';

const COLORS = {
  violet: '#7c52e8',
  indigo: '#31235c',
  mint: '#36c9a8',
  teal: '#178f85',
  amber: '#ffb84d',
  gold: '#f5c742',
  rose: '#ec5f92',
  coral: '#f47b60',
  sky: '#4aa8ff',
  blue: '#2663e0',
  green: '#4cb963',
  soil: '#8d5730',
  snow: '#fff8ec',
  slate: '#5e6b85',
  darkFloor: '#1c243b',
  midFloor: '#dfe8fb',
  lightFloor: '#f6f9ff',
};

const LEVEL_INDEX = { easy: 0, medium: 1, hard: 2 };

const TOPIC_THEMES = {
  robotics: { accent: '#36c9a8', sky: ['#d8f3ee', '#b9def0', '#131d33'], rim: '#42f5d4' },
  engineering: { accent: '#f5a623', sky: ['#f7ecd8', '#dfd9f3', '#1d1c30'], rim: '#ffc457' },
  math: { accent: '#ec5f92', sky: ['#f7e4ee', '#dce3fb', '#211833'], rim: '#ff85b3' },
  science: { accent: '#3699ff', sky: ['#dceeff', '#c7dcf7', '#101f38'], rim: '#61c8ff' },
  farming: { accent: '#4cb963', sky: ['#e2f5df', '#d7e8d6', '#162822'], rim: '#7fe38c' },
  technology: { accent: '#6272ff', sky: ['#dfe6ff', '#cbd5fa', '#121830'], rim: '#7d98ff' },
  autism: { accent: '#9d74f5', sky: ['#ece3ff', '#dcd3f8', '#1f1836'], rim: '#c4a6ff' },
  adhd: { accent: '#f47b60', sky: ['#ffebe2', '#f1d9dc', '#281829'], rim: '#ff9c7a' },
  healthcare: { accent: '#35a7e8', sky: ['#dff1ff', '#cee2f7', '#132238'], rim: '#5fd4ff' },
  philosophy: { accent: '#a264ed', sky: ['#ede3fc', '#dad2f5', '#1d1733'], rim: '#c89bff' },
  education: { accent: '#f2994a', sky: ['#fcebd9', '#e5d8f0', '#241a2e'], rim: '#ffbe73' },
  'color-vision': { accent: '#e5a93c', sky: ['#f4eedc', '#dce2ee', '#1d2230'], rim: '#ffd166' },
  'hearing-access': { accent: '#409cff', sky: ['#ddeeff', '#cdddf5', '#132036'], rim: '#66d1ff' },
  'vision-access': { accent: '#8364e8', sky: ['#e8e3ff', '#d5d2f2', '#191730'], rim: '#a799ff' },
};

function group(...items) {
  const root = new THREE.Group();
  root.add(...items);
  return root;
}

function normalizeLevel(level) {
  return Object.hasOwn(LEVEL_INDEX, level) ? level : 'easy';
}

function tierOf(level) {
  return LEVEL_INDEX[normalizeLevel(level)];
}

function clamp01(value) {
  return THREE.MathUtils.clamp(value, 0, 1);
}

function defaultPlay() {
  return { primary: 0, secondary: 0, toggle: false, pulse: 0, burst: 0 };
}

function makeCard(color, x, stripe = COLORS.indigo) {
  return group(
    shinyBox(color, x, 0.96, 0, 1.12, 1.52, 0.18, 0.14),
    ...[0.62, 0.94, 1.24].map((y) => box(stripe, x, y, 0.11, 0.68, 0.09, 0.05)),
  );
}

function makeArena(topicId, level) {
  const tier = tierOf(level);
  const theme = TOPIC_THEMES[topicId] || TOPIC_THEMES.technology;
  const deckColor = [COLORS.lightFloor, COLORS.midFloor, COLORS.darkFloor][tier];
  const rimBaseColor = ['#88a2d8', '#5c75be', '#2f3d6e'][tier];
  const radius = 2.82 + tier * 0.24;

  const base = group(
    cylinder(deckColor, 0, -0.1, 0, radius, 0.2),
    cylinder(rimBaseColor, 0, -0.26, 0, radius - 0.04, 0.14),
  );

  const outerRing = ring(theme.accent, 0, 0.01, 0, radius - 0.08, 0.045);
  outerRing.rotation.x = Math.PI / 2;
  base.add(outerRing);

  const beacons = [];
  const pylonCount = tier === 0 ? 2 : tier === 1 ? 4 : 6;
  for (let i = 0; i < pylonCount; i++) {
    const angle = (i / pylonCount) * Math.PI * 2 + Math.PI / 4;
    const px = Math.cos(angle) * (radius - 0.22);
    const pz = Math.sin(angle) * (radius - 0.22);
    const pylonHeight = 0.26 + tier * 0.16;
    const orb = glowBall(theme.accent, px, pylonHeight + 0.12, pz, 0.075, 0.9);
    base.add(cylinder(rimBaseColor, px, pylonHeight / 2, pz, 0.08, pylonHeight), orb);
    beacons.push({ orb, baseY: pylonHeight + 0.12, phase: i * 1.1 });
  }

  if (tier >= 1) {
    const innerRing = ring(theme.rim, 0, 0.015, 0, radius * 0.62, 0.025);
    innerRing.rotation.x = Math.PI / 2;
    base.add(innerRing);
  }

  const motes = Array.from({ length: 6 + tier * 4 }, (_, i) => {
    const angle = i * 1.7;
    const dist = 1.6 + (i % 3) * 0.45;
    const mote = crystal(i % 2 === 0 ? theme.accent : theme.rim, Math.cos(angle) * dist, 1.3 + (i % 4) * 0.35, Math.sin(angle) * dist, 0.055, 0.85);
    base.add(mote);
    return { mote, angle, dist, baseY: 1.15 + (i % 4) * 0.35, speed: 0.4 + (i % 3) * 0.22 };
  });

  const sparks = Array.from({ length: 10 }, (_, i) => {
    const spark = crystal(i % 2 === 0 ? COLORS.gold : theme.accent, 0, -5, 0, 0.08, 1.1);
    spark.visible = false;
    base.add(spark);
    return { spark, angle: (i / 10) * Math.PI * 2, lift: 1.4 + (i % 3) * 0.45, spread: 1.1 + (i % 2) * 0.5 };
  });

  function updateArena(clock, burst) {
    for (const item of beacons) {
      item.orb.position.y = item.baseY + Math.sin(clock * 2.4 + item.phase) * 0.04;
    }
    for (const item of motes) {
      const a = item.angle + clock * item.speed * 0.45;
      item.mote.position.set(
        Math.cos(a) * item.dist,
        item.baseY + Math.sin(clock * 1.8 + item.angle) * 0.14,
        Math.sin(a) * item.dist,
      );
      item.mote.rotation.y = clock * 1.6 + item.angle;
      item.mote.rotation.x = clock * 0.9;
    }
    const activeBurst = burst > 0 && burst < 1;
    for (const item of sparks) {
      item.spark.visible = activeBurst;
      if (!activeBurst) continue;
      const arc = burst * item.lift - burst * burst * 1.25;
      item.spark.position.set(
        Math.cos(item.angle) * burst * item.spread,
        0.95 + Math.max(-0.5, arc),
        Math.sin(item.angle) * burst * item.spread,
      );
      item.spark.scale.setScalar(Math.max(0.05, 1 - burst));
      item.spark.rotation.y = burst * 8;
    }
  }

  return { base, updateArena, theme };
}

/* -------------------------------------------------------------------------- */
/*  14 Topic Game Worlds (Every topic adapts visibly & mechanically to level) */
/* -------------------------------------------------------------------------- */

function buildRobotics(level) {
  const tier = tierOf(level);
  const wheelNodes = [];
  const wheels = [-0.48, 0.48].flatMap((z) =>
    [-0.36, 0.34].map((x) => {
      const tire = cylinder(COLORS.indigo, x, 0.22, z, 0.21, 0.16);
      tire.rotation.x = Math.PI / 2;
      wheelNodes.push(tire);
      return tire;
    }),
  );
  const eyeLeft = glowBall(COLORS.mint, 0.56, 0.78, 0.22, 0.11, 0.95);
  const eyeRight = glowBall(COLORS.mint, 0.56, 0.78, -0.22, 0.11, 0.95);
  const antenna = group(
    cylinder(COLORS.slate, -0.1, 1.32, 0, 0.04, 0.35),
    glowBall(COLORS.amber, -0.1, 1.54, 0, 0.095, 1),
  );
  const sonarCone = glassCylinder(COLORS.mint, 1.15, 0.76, 0, 0.42, 1.15, 0.28, 0.08);
  sonarCone.rotation.z = Math.PI / 2;
  const sonarRing = ring(COLORS.mint, 1.0, 0.76, 0, 0.24, 0.03);
  sonarRing.rotation.y = Math.PI / 2;

  const rover = group(
    shinyBox(COLORS.violet, 0, 0.62, 0, 1.16, 0.62, 0.88, 0.15),
    shinyBox(COLORS.snow, -0.04, 1.03, 0, 0.76, 0.32, 0.64, 0.08),
    eyeLeft,
    eyeRight,
    antenna,
    sonarCone,
    sonarRing,
    ...wheels,
  );
  rover.position.x = -1.6;

  const track = box('#9daed4', 0, 0.04, 0, 5.1, 0.08, 1.25);
  const obstacle = group(
    shinyBox(COLORS.amber, 0, 0.52, 0, 0.68, 1.04, 1.02, 0.18),
    box(COLORS.rose, 0, 0.82, 0, 0.72, 0.14, 1.06),
  );
  obstacle.position.x = 1.75;

  const extras = [];
  let stopGate;
  let restartGate;
  if (tier >= 1) {
    for (const mx of [-1.2, -0.5, 0.2, 0.9]) {
      extras.push(box(COLORS.snow, mx, 0.09, 0, 0.06, 0.02, 1.18));
    }
    stopGate = group(
      cylinder(COLORS.rose, 0.78, 0.55, 0.68, 0.05, 1.1),
      cylinder(COLORS.rose, 0.78, 0.55, -0.68, 0.05, 1.1),
      beam(COLORS.rose, [0.78, 0.88, -0.68], [0.78, 0.88, 0.68], 0.055),
    );
    extras.push(stopGate);
  }
  if (tier === 2) {
    restartGate = group(
      cylinder(COLORS.mint, 0.1, 0.55, 0.68, 0.05, 1.1),
      cylinder(COLORS.mint, 0.1, 0.55, -0.68, 0.05, 1.1),
      beam(COLORS.mint, [0.1, 0.88, -0.68], [0.1, 0.88, 0.68], 0.055),
    );
    extras.push(restartGate);
  }

  const root = group(track, rover, obstacle, ...extras);
  const maxDrive = tier === 2 ? 1.55 : tier === 1 ? 1.72 : 1.85;

  return {
    model: root,
    actions: tier === 0
      ? [
          { label: 'Drive rover', key: 'primary' },
          { label: 'Pulse sonar', key: 'pulse' },
          { label: 'Emergency stop', key: 'toggle' },
        ]
      : tier === 1
        ? [
            { label: 'Roll to 12 cm', key: 'primary' },
            { label: 'Measure beam', key: 'pulse' },
            { label: 'Brake at gate', key: 'toggle' },
          ]
        : [
            { label: 'Test buffer zone', key: 'primary' },
            { label: 'Jitter sensor', key: 'pulse' },
            { label: 'Lock hysteresis', key: 'toggle' },
          ],
    animate(step, clock = 0, play = defaultPlay()) {
      const manualShift = (play.primary % 3) * 0.28;
      const progress = clamp01(step * 0.86 + manualShift * 0.35);
      const stopped = play.toggle || step >= 0.85;
      const targetX = -1.6 + progress * maxDrive;
      const jitter = tier === 2 && !play.toggle ? Math.sin(clock * 7.5) * 0.06 : 0;
      rover.position.x = targetX + jitter;
      rover.position.y = stopped ? 0 : Math.abs(Math.sin(clock * 6)) * 0.03;
      const wheelSpin = targetX * 3.8 + (stopped ? 0 : clock * 3.5);
      for (const tire of wheelNodes) tire.rotation.y = wheelSpin;
      const pulseWave = (clock * 1.6 + play.pulse) % 1;
      sonarRing.position.x = 0.72 + pulseWave * 1.1;
      sonarRing.scale.setScalar(0.65 + pulseWave * 1.05);
      sonarCone.scale.set(1, 0.75 + Math.sin(clock * 4) * 0.15 + (play.pulse > 0 ? 0.25 : 0), 1);
      antenna.rotation.z = Math.sin(clock * 4) * 0.1;
      if (tier === 2) {
        obstacle.position.x = 1.78 + Math.sin(clock * 1.9 + step * 3) * 0.16;
      }
      const alertColor = stopped ? COLORS.rose : COLORS.mint;
      eyeLeft.material.color.set(alertColor);
      eyeLeft.material.emissive.set(alertColor);
      eyeRight.material.color.set(alertColor);
      eyeRight.material.emissive.set(alertColor);
    },
    hud(step, play) {
      const dist = Math.max(8, Math.round(22 - step * 12 - (play.primary % 3) * 2));
      if (tier === 0) {
        return {
          mission: 'Scan the block ahead and stop the rover safely.',
          readout: `${dist} cm · ${step >= 0.85 || play.toggle ? 'STOPPED' : 'SCANNING'}`,
        };
      }
      if (tier === 1) {
        return {
          mission: 'Stop right at the 12 cm threshold boundary.',
          readout: `${dist} cm <= 12 cm · ${dist <= 12 || play.toggle ? 'WHEELS LOCKED' : 'MOVING'}`,
        };
      }
      const inBuffer = dist > 9 && dist <= 13;
      return {
        mission: 'Keep motor state steady inside the 9–13 cm buffer zone.',
        readout: `${dist} cm · ${inBuffer ? 'BUFFER HOLD' : dist <= 9 ? 'BRAKE <=9 cm' : 'GO >13 cm'}`,
      };
    },
  };
}

function buildEngineering(level) {
  const tier = tierOf(level);
  const frame = new THREE.Group();
  const bays = tier === 0 ? 1 : 2;
  const bayWidth = bays === 1 ? 2.4 : 1.5;
  const startX = -(bays * bayWidth) / 2;

  const bottomJoints = Array.from({ length: bays + 1 }, (_, i) => ball(COLORS.indigo, startX + i * bayWidth, 0.16, 0, 0.14));
  const topJoints = Array.from({ length: bays + 1 }, (_, i) => ball(COLORS.indigo, startX + i * bayWidth, 2.0, 0, 0.14));

  const verticals = Array.from({ length: bays + 1 }, () => shinyBox(COLORS.violet, 0, 0, 0, 0.15, 1, 0.15, 0.12));
  const horizontals = Array.from({ length: bays * 2 }, () => shinyBox(COLORS.violet, 0, 0, 0, 0.15, 1, 0.15, 0.12));
  const primaryBraces = Array.from({ length: bays }, () => shinyBox(COLORS.amber, 0, 0, 0, 0.13, 1, 0.13, 0.25));
  const reverseBraces = tier === 2
    ? Array.from({ length: bays }, () => shinyBox(COLORS.sky, 0, 0, 0, 0.1, 1, 0.1, 0.35))
    : [];

  const windArrow = group(
    shinyBox(COLORS.rose, 0, 0, 0, 0.78, 0.14, 0.14, 0.3),
    cone(COLORS.rose, 0.52, 0, 0, 0.2, 0.42, 16),
  );
  windArrow.children[1].rotation.z = -Math.PI / 2;
  windArrow.position.set(-2.05, 1.95, 0);

  frame.add(...verticals, ...horizontals, ...primaryBraces, ...reverseBraces, ...bottomJoints, ...topJoints, windArrow);

  function fitBar(bar, from, to) {
    bar.position.lerpVectors(from, to, 0.5);
    bar.rotation.z = Math.atan2(from.x - to.x, to.y - from.y);
    bar.scale.y = Math.max(0.01, from.distanceTo(to));
  }

  return {
    model: frame,
    actions: tier === 0
      ? [
          { label: 'Wind gust', key: 'pulse' },
          { label: 'Lock diagonal brace', key: 'toggle' },
          { label: 'Test stability', key: 'primary' },
        ]
      : tier === 1
        ? [
            { label: 'Push frame', key: 'pulse' },
            { label: 'Pin 2-bay braces', key: 'toggle' },
            { label: 'Measure span', key: 'primary' },
          ]
        : [
            { label: 'Reverse load', key: 'primary' },
            { label: 'Cross-cable X', key: 'toggle' },
            { label: 'Wind surge', key: 'pulse' },
          ],
    animate(step, clock = 0, play = defaultPlay()) {
      const reversed = tier === 2 && (play.primary % 2 === 1 || step > 0.75);
      const dir = reversed ? -1 : 1;
      const braced = play.toggle || step >= 0.48;
      const bothCrossed = tier === 2 && (play.toggle || step >= 0.85);
      const resist = tier === 2
        ? (dir > 0 ? braced : bothCrossed)
        : braced;
      const gust = Math.sin(clock * 3.8) * (resist ? 0.025 : 0.14) + (play.pulse > 0 ? 0.12 : 0);
      const lean = dir * (resist ? 0.04 : 0.78 * Math.max(0.25, 1 - step * 0.9)) + dir * gust;
      const topY = 0.16 + Math.sqrt(Math.max(0.5, 1.86 ** 2 - lean ** 2));

      for (let i = 0; i <= bays; i++) {
        bottomJoints[i].position.set(startX + i * bayWidth, 0.16, 0);
        topJoints[i].position.set(startX + i * bayWidth + lean, topY, 0);
        fitBar(verticals[i], bottomJoints[i].position, topJoints[i].position);
      }
      for (let i = 0; i < bays; i++) {
        fitBar(horizontals[i], bottomJoints[i].position, bottomJoints[i + 1].position);
        fitBar(horizontals[bays + i], topJoints[i].position, topJoints[i + 1].position);
        fitBar(primaryBraces[i], bottomJoints[i].position, topJoints[i + 1].position);
        primaryBraces[i].visible = braced;
        if (tier === 2) {
          // Slack appearance when reversed without cross cable
          primaryBraces[i].scale.x = dir < 0 ? 0.55 : 1.15;
          fitBar(reverseBraces[i], bottomJoints[i + 1].position, topJoints[i].position);
          reverseBraces[i].visible = bothCrossed;
        }
      }
      windArrow.visible = step > 0.72 || play.pulse > 0 || (tier === 2 && step > 0.25);
      windArrow.position.set(dir > 0 ? -2.05 + step * 0.28 + Math.sin(clock * 5) * 0.12 : 2.05 - step * 0.28 - Math.sin(clock * 5) * 0.12, topY, 0);
      windArrow.rotation.y = dir > 0 ? 0 : Math.PI;
    },
    hud(step, play) {
      const braced = play.toggle || step >= 0.48;
      if (tier === 0) {
        return {
          mission: 'Add a diagonal brace to turn the square into two triangles.',
          readout: braced ? '2 TRIANGLES · LOCKED' : 'UNBRACED · LEANING',
        };
      }
      if (tier === 1) {
        return {
          mission: 'Brace both bays to hold the diagonal corner distance fixed.',
          readout: braced ? '2-BAY TRUSS · RIGID' : 'SWAYING FRAME',
        };
      }
      const reversed = play.primary % 2 === 1 || step > 0.75;
      const crossed = play.toggle || step >= 0.85;
      return {
        mission: 'Reverse the wind load and test single cable vs crossed cables.',
        readout: `${reversed ? 'PUSH LEFT' : 'PUSH RIGHT'} · ${crossed ? 'X-CABLES TAUT' : reversed ? 'CABLE SLACK!' : '1 CABLE TAUT'}`,
      };
    },
  };
}

function buildMath(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const specs = [
      [1, 2, 4.4],
      [2, 4, 4.4],
    ];
    const rows = specs.map(([count, total, length], row) => {
      const width = length / total;
      const pieces = Array.from({ length: total }, (_, index) =>
        shinyBox(index < count ? COLORS.mint : COLORS.snow, (index + 0.5) * width - length / 2, 0.25, 0, width - 0.05, 0.4, 0.85, index < count ? 0.22 : 0.04),
      );
      const strip = group(...pieces);
      strip.position.z = row === 0 ? -0.62 : 0.62;
      return { strip, selected: pieces.slice(0, count) };
    });
    const marker = beam(COLORS.gold, [0, 0.08, -1.2], [0, 0.08, 1.2], 0.06);
    return {
      model: group(marker, ...rows.map((row) => row.strip)),
      actions: [
        { label: 'Lift 1/2 bar', key: 'primary' },
        { label: 'Align quarters', key: 'toggle' },
        { label: 'Check equal', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const align = play.toggle ? 0.18 : 0.62;
        rows.forEach(({ strip, selected }, row) => {
          strip.position.z = row === 0 ? -align : align;
          const lift = 0.25 + 0.65 * clamp01(step * 2 - row + (play.primary % 2) * 0.25);
          for (const piece of selected) {
            piece.position.y = lift + Math.sin(clock * 3 + row) * 0.03;
          }
        });
        marker.position.y = 0.65 + step * 0.35;
      },
      hud(step) {
        return {
          mission: 'Compare 1/2 and 2/4 on equal-sized fraction bars.',
          readout: step >= 0.8 ? '1/2 = 2/4 · EQUAL SHARE!' : '1/2 vs 2/4',
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: 3D Pizza Wheel slicing 3/4 into 6/8!
    const crust = ring('#d9934c', 0, 0.28, 0, 1.58, 0.13);
    crust.rotation.x = Math.PI / 2;
    const slices = Array.from({ length: 8 }, (_, index) => {
      const angle = (index / 8) * Math.PI * 2;
      const selected = index < 6;
      const wedge = group(
        shinyBox(selected ? COLORS.rose : COLORS.snow, 0.66, 0.28, 0, 1.22, 0.22, 0.44, selected ? 0.25 : 0.05),
        selected ? glowBall(COLORS.gold, 0.82, 0.43, 0, 0.09, 0.7) : box('#e5dec8', 0.82, 0.41, 0, 0.12, 0.04, 0.12),
      );
      wedge.rotation.y = angle;
      return { wedge, selected, angle };
    });
    const wheel = group(crust, ...slices.map((item) => item.wedge));
    return {
      model: wheel,
      actions: [
        { label: 'Cut into 8ths', key: 'toggle' },
        { label: 'Spin pizza', key: 'primary' },
        { label: 'Count 6/8', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const split = clamp01(step + (play.toggle ? 0.5 : 0));
        wheel.rotation.y = clock * 0.35 + (play.primary % 4) * 0.75;
        slices.forEach(({ wedge, selected, angle }, index) => {
          const gap = (index % 2 === 1 ? split : split * 0.45) * 0.22;
          wedge.position.set(
            Math.cos(-angle) * gap,
            selected ? 0.1 + step * 0.45 + Math.sin(clock * 3 + index) * 0.025 : 0,
            Math.sin(-angle) * gap,
          );
        });
      },
      hud(step, play) {
        const cut = step >= 0.45 || play.toggle;
        return {
          mission: 'Slice every quarter in two to turn 3/4 into 6/8.',
          readout: cut ? '6/8 SLICES = 3/4 PIZZA' : '3/4 QUARTERS',
        };
      },
    };
  }

  // Hard: 3D Balance Scale comparing 600 g loaf (1/2 = 300 g) vs 800 g loaf (2/4 = 400 g -> 3/8 = 300 g)!
  const fulcrum = cone(COLORS.indigo, 0, 0.42, 0, 0.38, 0.84, 16);
  const beamBar = shinyBox(COLORS.gold, 0, 0, 0, 3.6, 0.12, 0.26, 0.25);
  const leftPan = group(
    cylinder(COLORS.slate, -1.6, -0.18, 0, 0.72, 0.08),
    shinyBox(COLORS.mint, -1.6, 0.14, 0, 0.96, 0.44, 0.62, 0.22),
  );
  const rightSlices = Array.from({ length: 4 }, (_, index) =>
    shinyBox(COLORS.rose, 1.18 + index * 0.28, 0.14, 0, 0.24, 0.44, 0.62, 0.22),
  );
  const rightPan = group(cylinder(COLORS.slate, 1.6, -0.18, 0, 0.72, 0.08), ...rightSlices);
  const scaleArm = group(beamBar, leftPan, rightPan);
  scaleArm.position.y = 0.88;

  return {
    model: group(fulcrum, scaleArm),
    actions: [
      { label: 'Set 3/8 (300 g)', key: 'toggle' },
      { label: 'Weigh loaves', key: 'primary' },
      { label: 'Check balance', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const balanced = play.toggle || step >= 0.8;
      rightSlices[3].visible = !balanced;
      const targetTilt = balanced ? 0 : -0.26;
      const wobble = Math.sin(clock * 3.2) * (balanced ? 0.015 : 0.045);
      scaleArm.rotation.z = targetTilt * clamp01(step * 1.4 + 0.35) + wobble;
      for (let i = 0; i < 3; i++) {
        rightSlices[i].position.y = 0.14 + (balanced ? 0.08 : 0);
      }
    },
    hud(step, play) {
      const balanced = play.toggle || step >= 0.8;
      return {
        mission: 'Match 1/2 of a 600 g loaf (300 g) using slices of an 800 g loaf.',
        readout: balanced ? '300 g = 300 g (3/8) · BALANCED!' : '300 g vs 400 g (2/4) · TILTED',
      };
    },
  };
}

function buildScience(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const molecules = Array.from({ length: 18 }, (_, index) => {
      const mol = group(
        glowBall(COLORS.sky, 0, 0, 0, 0.14, 0.5),
        ball(COLORS.snow, -0.12, 0.1, 0, 0.08),
        ball(COLORS.snow, 0.12, 0.1, 0, 0.08),
      );
      mol.rotation.y = index * 1.9;
      return mol;
    });
    const heaterRing = ring(COLORS.coral, 0, 0.08, 0, 1.45, 0.06);
    heaterRing.rotation.x = Math.PI / 2;
    return {
      model: group(heaterRing, ...molecules),
      actions: [
        { label: 'Add heat', key: 'primary' },
        { label: 'Freeze solid', key: 'toggle' },
        { label: 'Energize', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const phase = play.toggle ? 0 : clamp01(step + (play.primary % 3) * 0.25);
        molecules.forEach((mol, index) => {
          const gx = (index % 3) - 1;
          const gy = Math.floor(index / 9);
          const gz = (Math.floor(index / 3) % 3) - 1;
          const solid = new THREE.Vector3(gx * 0.56, 0.35 + gy * 0.56, gz * 0.56);
          const a = index * 1.6 + clock * 0.9;
          const r = 0.42 + (index % 4) * 0.26;
          const liquid = new THREE.Vector3(Math.cos(a) * r, 0.32 + Math.sin(clock * 2.5 + index) * 0.14, Math.sin(a) * r);
          const ga = index * 2.1 + clock * 2.2;
          const gas = new THREE.Vector3(Math.cos(ga) * (0.7 + (index % 3) * 0.45), 0.7 + ((index * 5 + clock * 4) % 16) * 0.12, Math.sin(ga) * (0.7 + (index % 3) * 0.45));
          mol.position.lerpVectors(solid, liquid, clamp01(phase * 2)).lerp(gas, clamp01(phase * 2 - 1));
          mol.rotation.y = index + clock * (0.4 + phase * 2.4);
        });
        heaterRing.material.color.set(phase < 0.3 ? COLORS.sky : phase < 0.75 ? COLORS.amber : COLORS.coral);
        heaterRing.material.emissive.set(phase < 0.3 ? COLORS.sky : phase < 0.75 ? COLORS.amber : COLORS.coral);
      },
      hud(step, play) {
        const phase = play.toggle ? 0 : clamp01(step + (play.primary % 3) * 0.25);
        const state = phase < 0.33 ? 'ICE (SOLID)' : phase < 0.72 ? 'WATER (LIQUID)' : 'VAPOR (GAS)';
        return {
          mission: 'Heat or freeze water molecules to change their state.',
          readout: state,
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Sealed cold bottle in humid air condensing droplets vs warm control bottle
    const coldBottle = group(
      glassCylinder('#9cd8ff', -0.95, 1.0, 0, 0.52, 1.65, 0.36),
      cylinder(COLORS.blue, -0.95, 1.88, 0, 0.24, 0.18),
      shinyBox('#d9f3ff', -0.95, 0.55, 0, 0.52, 0.52, 0.52, 0.3),
    );
    const warmBottle = group(
      glassCylinder('#ffe2bd', 1.05, 1.0, 0, 0.52, 1.65, 0.32),
      cylinder(COLORS.amber, 1.05, 1.88, 0, 0.24, 0.18),
    );
    const drops = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return glowBall(COLORS.sky, -0.95 + Math.cos(a) * 0.56, 0.45 + (i % 4) * 0.32, Math.sin(a) * 0.56, 0.065, 0.85);
    });
    const wisps = Array.from({ length: 8 }, (_, i) =>
      ball(COLORS.snow, -0.95, 1.0, 0, 0.055),
    );
    return {
      model: group(coldBottle, warmBottle, ...drops, ...wisps),
      actions: [
        { label: 'Add humid air', key: 'primary' },
        { label: 'Wipe bottle dry', key: 'toggle' },
        { label: 'Cool surface', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const wetness = play.toggle ? 0.15 : clamp01(step + (play.primary % 2) * 0.25);
        coldBottle.children[2].scale.setScalar(1 - step * 0.35);
        drops.forEach((drop, i) => {
          const threshold = (i % 6) / 6;
          const size = clamp01((wetness - threshold * 0.6) * 2.2);
          drop.scale.setScalar(Math.max(0.01, size));
          drop.visible = size > 0.08;
        });
        wisps.forEach((wisp, i) => {
          const a = i * 0.9 + clock * 1.1;
          const rad = 1.15 - wetness * 0.45;
          wisp.position.set(-0.95 + Math.cos(a) * rad, 0.5 + (i % 4) * 0.36 + Math.sin(clock * 2 + i) * 0.08, Math.sin(a) * rad);
        });
      },
      hud(step, play) {
        const dry = play.toggle;
        return {
          mission: 'Watch humid air condense into droplets on the sealed cold bottle.',
          readout: dry ? 'OUTSIDE WIPED DRY' : step >= 0.7 ? 'VAPOR CONDENSING!' : 'SEALED COLD vs WARM',
        };
      },
    };
  }

  // Hard: Sealed vs Open jar on 250 g mass scale with 0 °C thermometer
  const scaleDeck = group(
    shinyBox(COLORS.slate, -0.35, 0.16, 0, 1.9, 0.28, 1.45, 0.12),
    shinyBox(COLORS.mint, -0.35, 0.2, 0.74, 0.92, 0.16, 0.04, 0.65),
  );
  const jar = glassCylinder('#b4e2ff', -0.35, 1.05, 0, 0.58, 1.4, 0.34);
  const lid = cylinder(COLORS.amber, -0.35, 1.82, 0, 0.6, 0.14);
  const iceCube = shinyBox('#e3f7ff', -0.35, 0.95, 0, 0.56, 0.56, 0.56, 0.35);
  const waterPool = cylinder(COLORS.sky, -0.35, 0.52, 0, 0.52, 0.36);
  const thermometer = group(
    cylinder(COLORS.snow, 1.35, 1.05, 0, 0.09, 1.6),
    glowBall(COLORS.rose, 1.35, 0.32, 0, 0.19, 0.8),
    cylinder(COLORS.rose, 1.35, 0.78, 0, 0.055, 0.8),
  );
  const escapingVapor = Array.from({ length: 6 }, (_, i) => glowBall(COLORS.snow, -0.35, 1.8, 0, 0.07, 0.7));

  return {
    model: group(scaleDeck, jar, lid, iceCube, waterPool, thermometer, ...escapingVapor),
    actions: [
      { label: 'Transfer heat', key: 'primary' },
      { label: 'Toggle open lid', key: 'toggle' },
      { label: 'Check scale', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const open = play.toggle || step >= 0.85;
      const melt = clamp01(step + (play.primary % 3) * 0.2);
      lid.position.set(open ? 0.55 : -0.35, open ? 2.15 : 1.82, 0);
      lid.rotation.z = open ? -0.45 : 0;
      iceCube.scale.setScalar(Math.max(0.22, 1 - melt * 0.7));
      iceCube.position.y = 0.75 + (1 - melt) * 0.24 + Math.sin(clock * 2.5) * 0.03;
      waterPool.scale.y = 0.4 + melt * 1.1;
      scaleDeck.position.y = open ? 0.04 : 0;
      escapingVapor.forEach((v, i) => {
        v.visible = open;
        const progress = (clock * 0.9 + i / 6) % 1;
        v.position.set(-0.35 + Math.sin(clock * 3 + i) * 0.26, 1.65 + progress * 1.15, Math.cos(clock * 2 + i) * 0.2);
        v.scale.setScalar(Math.max(0.05, 1 - progress * 0.8));
      });
    },
    hud(step, play) {
      const open = play.toggle || step >= 0.85;
      return {
        mission: 'Track temperature (0 °C) and mass in a sealed vs open system.',
        readout: open ? '0 °C · OPEN: 247 g (-3 g VAPOR)' : '0 °C · SEALED: 250 g CONSTANT',
      };
    },
  };
}

function buildFarming(level) {
  const tier = tierOf(level);
  function makePlant(x, z, tallPale = false) {
    const stem = beam(tallPale ? '#98c98a' : '#3d9957', [0, 0.24, 0], [0, 1.35, 0], tallPale ? 0.07 : 0.11);
    const leafL = shinyBox(tallPale ? '#c2dfa7' : COLORS.mint, -0.3, 0.95, 0, 0.52, 0.1, 0.26, 0.12);
    leafL.rotation.z = 0.35;
    const leafR = shinyBox(tallPale ? '#c2dfa7' : COLORS.green, 0.3, 1.12, 0, 0.52, 0.1, 0.26, 0.12);
    leafR.rotation.z = -0.35;
    const crown = glowBall(tallPale ? '#f3e59a' : COLORS.amber, 0, 1.42, 0, tallPale ? 0.16 : 0.24, 0.55);
    const plant = group(stem, leafL, leafR, crown);
    plant.position.set(x, 0, z);
    return { plant, leafL, leafR, crown };
  }

  if (tier === 0) {
    const soil = box(COLORS.soil, 0, 0.2, 0, 4.2, 0.4, 1.8);
    const roots = [-0.35, 0, 0.35].map((rx) => beam('#e2c290', [0, 0.22, 0.65], [rx, 0.04, 0.86], 0.055));
    const sprout = makePlant(0, 0);
    const sun = glowBall(COLORS.gold, -1.55, 2.25, -0.4, 0.34, 1.1);
    const raindrops = Array.from({ length: 6 }, (_, i) => glowBall(COLORS.sky, -0.7 + i * 0.28, 1.9, 0.15, 0.06, 0.7));
    return {
      model: group(soil, ...roots, sprout.plant, sun, ...raindrops),
      actions: [
        { label: 'Shine sun', key: 'primary' },
        { label: 'Water soil', key: 'pulse' },
        { label: 'Drain air', key: 'toggle' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const growth = clamp01(0.28 + step * 0.72 + (play.primary % 2) * 0.15);
        sprout.plant.scale.set(0.75 + growth * 0.35, growth, 0.75 + growth * 0.35);
        sprout.plant.rotation.z = Math.sin(clock * 2.2) * 0.06;
        sun.position.x = -1.4 + step * 2.8;
        sun.scale.setScalar(1 + Math.sin(clock * 3) * 0.08);
        raindrops.forEach((drop, i) => {
          const p = (clock * 1.3 + i * 0.22) % 1;
          drop.position.y = 2.0 - p * 1.65;
          drop.visible = !play.toggle || play.pulse > 0;
        });
      },
      hud(step, play) {
        return {
          mission: 'Give the bean seedling light, moist soil, and air for roots.',
          readout: play.toggle ? 'WELL DRAINED · ROOTS BREATHING' : `GROWTH ${Math.round(35 + step * 65)}%`,
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Drooping potted seedling with standing water in tray -> Drain tray to perk up!
    const pot = cylinder('#b96745', 0, 0.42, 0, 0.74, 0.72, 0.56);
    const tray = cylinder(COLORS.slate, 0, 0.06, 0, 0.98, 0.12);
    const standingWater = cylinder(COLORS.sky, 0, 0.14, 0, 0.92, 0.08);
    const sprout = makePlant(0, 0);
    sprout.plant.position.y = 0.52;
    const bubbles = Array.from({ length: 6 }, (_, i) => glowBall(COLORS.mint, (i - 2.5) * 0.18, 0.65, 0.2, 0.055, 0.85));
    return {
      model: group(tray, standingWater, pot, sprout.plant, ...bubbles),
      actions: [
        { label: 'Drain tray', key: 'toggle' },
        { label: 'Check soil', key: 'primary' },
        { label: 'Turn to sun', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const drained = play.toggle || step >= 0.7;
        standingWater.visible = !drained;
        standingWater.scale.y = drained ? 0.1 : Math.max(0.35, 1 - step * 0.6) + Math.sin(clock * 3) * 0.08;
        const droop = drained ? 0.35 : -0.68 + step * 0.45;
        sprout.leafL.rotation.z = droop + Math.sin(clock * 2) * 0.05;
        sprout.leafR.rotation.z = -droop - Math.sin(clock * 2) * 0.05;
        sprout.plant.rotation.z = drained ? Math.sin(clock * 1.8) * 0.04 : 0.28 * (1 - step * 0.6);
        bubbles.forEach((b, i) => {
          b.visible = drained;
          const p = (clock * 1.1 + i * 0.2) % 1;
          b.position.y = 0.52 + p * 0.9;
        });
      },
      hud(step, play) {
        const drained = play.toggle || step >= 0.7;
        return {
          mission: 'Empty the soaked tray so oxygen can reach the drooping roots.',
          readout: drained ? 'TRAY DRAINED · LEAF PERKED UP!' : 'SOAKED TRAY · ROOTS LOW O2',
        };
      },
    };
  }

  // Hard: Side-by-side fair experiment: Low-Light (tall & pale) vs Bright-Light (sturdy & leafy)
  const dimBed = box('#5f4738', -1.25, 0.18, 0, 1.85, 0.36, 1.45);
  const brightBed = box(COLORS.soil, 1.25, 0.18, 0, 1.85, 0.36, 1.45);
  const dimPlants = [-1.75, -1.25, -0.75].map((x) => makePlant(x, 0, true));
  const brightPlants = [0.75, 1.25, 1.75].map((x) => makePlant(x, 0, false));
  const brightSun = glowBall(COLORS.gold, 1.25, 2.35, 0, 0.34, 1.1);
  const dimCloud = ball(COLORS.slate, -1.25, 2.25, 0, 0.34);

  return {
    model: group(
      dimBed,
      brightBed,
      brightSun,
      dimCloud,
      ...dimPlants.map((item) => item.plant),
      ...brightPlants.map((item) => item.plant),
    ),
    actions: [
      { label: 'Advance 1 week', key: 'primary' },
      { label: 'Match temp', key: 'toggle' },
      { label: 'Measure stems', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const week = clamp01(0.35 + step * 0.65 + (play.primary % 2) * 0.12);
      dimPlants.forEach((item, i) => {
        item.plant.scale.set(0.68, 0.55 + week * 0.95, 0.68);
        item.plant.rotation.z = 0.16 + Math.sin(clock * 2.4 + i) * 0.08;
      });
      brightPlants.forEach((item, i) => {
        item.plant.scale.set(1.12, 0.45 + week * 0.58, 1.12);
        item.plant.rotation.z = Math.sin(clock * 1.8 + i) * 0.03;
      });
      brightSun.scale.setScalar(1 + Math.sin(clock * 3.2) * 0.08);
    },
    hud(step, play) {
      return {
        mission: 'Compare dim (14 cm, 2 pale leaves) vs bright (10 cm, 4 sturdy leaves).',
        readout: play.toggle ? 'TEMP MATCHED · FAIR TRIAL' : `DAY ${Math.round(1 + step * 6)} · COMPARE GROUPS`,
      };
    },
  };
}

function buildTechnology(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const pads = [COLORS.violet, COLORS.amber, COLORS.mint].map((color, index) => {
      const x = (index - 1) * 1.55;
      const pad = makeCard(color, x);
      for (let d = 0; d <= index; d++) pad.add(glowBall(COLORS.snow, x + (d - index / 2) * 0.24, 1.52, 0.13, 0.085, 0.8));
      return pad;
    });
    const orb = glowBall(COLORS.gold, -1.55, 2.0, 0.2, 0.17, 1.1);
    const rail = beam(COLORS.sky, [-1.6, 0.16, 0], [1.6, 0.16, 0], 0.1);
    return {
      model: group(rail, ...pads, orb),
      actions: [
        { label: 'Run next step', key: 'primary' },
        { label: 'Send orb', key: 'pulse' },
        { label: 'Verify order', key: 'toggle' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const progress = clamp01(step + (play.primary % 3) * 0.12);
        pads.forEach((pad, i) => {
          pad.position.y = Math.max(0, 1 - Math.abs(i - progress * 2)) * 0.55;
        });
        orb.position.set(-1.55 + progress * 3.1, 2.0 + Math.sin(clock * 4) * 0.1, 0.25);
      },
      hud(step) {
        const names = ['1. OPEN CHAT', '2. TYPE MESSAGE', '3. PRESS SEND'];
        return {
          mission: 'Run the algorithm steps in the exact right order.',
          readout: names[Math.min(2, Math.round(step * 2))],
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Trimming spaces before enabling Send gate!
    const draftSpaces = [-0.52, 0.52].map((x) => box('#a9b8db', x, 0.9, 0, 0.34, 0.34, 0.34));
    const draftText = shinyBox(COLORS.amber, 0, 0.9, 0, 0.44, 0.44, 0.44, 0.35);
    const draftGroup = group(...draftSpaces, draftText);
    const trimLaser = ring(COLORS.sky, 0, 0.9, 0, 0.88, 0.05);
    trimLaser.rotation.y = Math.PI / 2;
    const sendPad = shinyBox(COLORS.mint, 1.65, 0.72, 0, 0.95, 1.15, 0.24, 0.35);
    return {
      model: group(beam(COLORS.slate, [-1.9, 0.2, 0], [1.7, 0.2, 0], 0.1), draftGroup, trimLaser, sendPad),
      actions: [
        { label: 'Trim spaces', key: 'primary' },
        { label: 'Test spaces-only', key: 'toggle' },
        { label: 'Check rule', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const spacesOnly = play.toggle;
        const trimmed = step >= 0.45 || play.primary % 2 === 1;
        draftText.visible = !spacesOnly;
        draftGroup.position.x = -1.45 + step * 1.75;
        draftSpaces.forEach((cube, i) => {
          cube.scale.setScalar(trimmed ? 0.12 : 1);
          cube.position.y = trimmed ? 0.2 : 0.9 + Math.sin(clock * 3 + i) * 0.05;
        });
        trimLaser.rotation.x = clock * 1.4;
        const sendReady = trimmed && !spacesOnly;
        sendPad.material.color.set(sendReady ? COLORS.mint : COLORS.rose);
        sendPad.material.emissive.set(sendReady ? COLORS.mint : COLORS.rose);
        sendPad.position.y = sendReady ? 0.92 + Math.sin(clock * 4) * 0.06 : 0.65;
      },
      hud(step, play) {
        const sendReady = (step >= 0.45 || play.primary % 2 === 1) && !play.toggle;
        return {
          mission: 'Trim outer spaces before deciding whether Send turns on.',
          readout: play.toggle ? 'DRAFT "   " · SEND OFF' : sendReady ? 'DRAFT "Hi" · SEND ON!' : 'DRAFT "  Hi  " · CHECKING',
        };
      },
    };
  }

  // Hard: Message Queue with stable IDs (#17, #18, retry #17) -> Deduplication server!
  const vault = group(
    shinyBox(COLORS.indigo, 1.6, 0.95, 0, 1.15, 1.65, 1.15, 0.22),
    glowBall(COLORS.mint, 1.6, 1.92, 0, 0.18, 0.9),
  );
  const packetA = shinyBox(COLORS.mint, -1.8, 0.95, -0.45, 0.46, 0.46, 0.46, 0.35);
  const packetB = shinyBox(COLORS.amber, -1.8, 0.95, 0.45, 0.46, 0.46, 0.46, 0.35);
  const retryA = crystal(COLORS.mint, -1.8, 1.58, -0.45, 0.24, 0.9);
  const bridge = beam(COLORS.sky, [-1.9, 0.22, 0], [1.5, 0.22, 0], 0.14);

  return {
    model: group(bridge, vault, packetA, packetB, retryA),
    actions: [
      { label: 'Send ID #17 & #18', key: 'primary' },
      { label: 'Retry #17', key: 'toggle' },
      { label: 'Verify vault', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const p = clamp01(step + (play.primary % 2) * 0.15);
      packetA.position.x = -1.75 + clamp01(p * 1.4) * 2.55;
      packetB.position.x = -1.75 + clamp01(p * 1.2 - 0.15) * 2.55;
      const retryActive = play.toggle || step >= 0.72;
      retryA.visible = retryActive;
      retryA.position.set(-1.3 + Math.sin(clock * 2.8) * 0.8 + (step >= 0.9 ? 1.5 : 0), 1.55 + Math.abs(Math.sin(clock * 3.5)) * 0.35, -0.45);
      retryA.rotation.y = clock * 3;
      vault.children[1].scale.setScalar(1 + Math.sin(clock * 4) * 0.12);
    },
    hud(step, play) {
      const dedup = play.toggle || step >= 0.72;
      return {
        mission: 'Use stable message IDs so retrying #17 never saves a duplicate.',
        readout: dedup ? 'SEEN: 17, 18, 17 -> SAVED: 2' : 'QUEUE: ID #17, ID #18',
      };
    },
  };
}

function buildAutism(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const bulb = glowBall(COLORS.gold, -1.55, 1.15, 0, 0.26, 1.0);
    const lamp = group(
      cylinder(COLORS.amber, -1.55, 0.16, 0, 0.42, 0.2),
      beam(COLORS.indigo, [-1.55, 0.26, 0], [-1.55, 1.48, 0], 0.1),
      cylinder(COLORS.amber, -1.55, 1.38, 0, 0.38, 0.36, 0.58),
      bulb,
    );
    const wave = ring(COLORS.violet, 0, 0.85, 0.45, 0.45, 0.035);
    const speaker = group(
      shinyBox(COLORS.violet, 0, 0.82, 0, 0.86, 1.46, 0.62, 0.14),
      ball(COLORS.indigo, 0, 1.12, 0.33, 0.19),
      ball(COLORS.indigo, 0, 0.58, 0.33, 0.3),
      wave,
    );
    const fabrics = group(
      ...Array.from({ length: 6 }, (_, i) =>
        shinyBox(i % 2 ? COLORS.mint : COLORS.rose, 1.55, 0.28 + i * 0.16, 0, 1.1, 0.12, 0.58, 0.1),
      ),
    );
    return {
      model: group(lamp, speaker, fabrics),
      actions: [
        { label: 'Dim light', key: 'primary' },
        { label: 'Calm sound', key: 'toggle' },
        { label: 'Pick texture', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const calm = clamp01(step + (play.toggle ? 0.4 : 0));
        bulb.scale.setScalar(Math.max(0.32, 1 - calm * 0.62));
        speaker.scale.setScalar(Math.max(0.62, 1 - calm * 0.34));
        wave.scale.setScalar(0.55 + ((clock * (1.2 - calm * 0.7)) % 1) * (1.1 - calm * 0.6));
        fabrics.rotation.y = calm * 0.8 + (play.primary % 3) * 0.4;
      },
      hud(step, play) {
        const comfort = Math.min(100, Math.round(42 + step * 50 + (play.toggle ? 16 : 0)));
        return {
          mission: 'Tune light, sound, and texture to what feels comfortable.',
          readout: `COMFORT ${comfort}%`,
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Café floorplan — vibrating coffee grinder vs pleasant music speaker + movable seat!
    const counter = shinyBox(COLORS.soil, -1.6, 0.45, 0, 0.9, 0.9, 2.2, 0.08);
    const grinder = group(
      cylinder(COLORS.rose, -1.6, 1.15, -0.35, 0.24, 0.54),
      ring(COLORS.rose, -1.6, 1.25, -0.35, 0.44, 0.035),
    );
    const musicSpeaker = group(
      shinyBox(COLORS.mint, 1.55, 0.95, -0.85, 0.55, 0.9, 0.45, 0.25),
      glowBall(COLORS.mint, 1.55, 1.6, -0.85, 0.14, 0.9),
    );
    const seat = group(
      shinyBox(COLORS.violet, 0, 0.35, 0.55, 0.72, 0.14, 0.72, 0.2),
      shinyBox(COLORS.violet, 0, 0.78, 0.86, 0.72, 0.76, 0.12, 0.2),
      glowBall(COLORS.gold, 0, 1.0, 0.52, 0.24, 0.65),
    );
    return {
      model: group(counter, grinder, musicSpeaker, seat),
      actions: [
        { label: 'Move seat away', key: 'primary' },
        { label: 'Keep music on', key: 'toggle' },
        { label: 'Check comfort', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const move = clamp01(step + (play.primary % 2) * 0.35);
        seat.position.x = -0.65 + move * 2.1;
        grinder.position.x = Math.sin(clock * 22) * 0.035;
        grinder.children[1].scale.setScalar(0.7 + ((clock * 2.2) % 1) * 0.8);
        musicSpeaker.children[1].position.y = 1.58 + Math.sin(clock * 3.2) * 0.14;
      },
      hud(step, play) {
        const away = step >= 0.6 || play.primary % 2 === 1;
        return {
          mission: 'Move away from the loud grinder while still enjoying the music.',
          readout: away ? 'QUIET SEAT · MUSIC KEPT!' : 'NEAR GRINDER · TOO SHARP',
        };
      },
    };
  }

  // Hard: Flexible Presentation Plan — Stage + Silent-Applause Waves + Pause Beacon!
  const stageDeck = shinyBox(COLORS.indigo, 0, 0.22, -0.4, 3.6, 0.44, 1.6, 0.15);
  const pauseBeacon = group(
    cylinder(COLORS.mint, 0, 0.5, 1.15, 0.42, 0.24),
    glowBall(COLORS.mint, 0, 0.84, 1.15, 0.22, 1.0),
  );
  const silentWaves = [-1.2, 0, 1.2].map((x) => {
    const wave = crystal(COLORS.sky, x, 1.35, -0.4, 0.22, 0.85);
    return wave;
  });
  const spotLight = glowBall(COLORS.amber, 0, 2.2, -0.4, 0.24, 1.0);

  return {
    model: group(stageDeck, pauseBeacon, spotLight, ...silentWaves),
    actions: [
      { label: 'Send pause signal', key: 'toggle' },
      { label: 'Silent applause', key: 'primary' },
      { label: 'Share schedule', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const paused = play.toggle || step >= 0.72;
      spotLight.scale.setScalar(paused ? 0.52 : 1.1 - step * 0.32 + Math.sin(clock * 4) * 0.08);
      pauseBeacon.children[1].material.color.set(paused ? COLORS.amber : COLORS.mint);
      pauseBeacon.children[1].material.emissive.set(paused ? COLORS.amber : COLORS.mint);
      pauseBeacon.position.y = step * 0.14;
      silentWaves.forEach((wave, i) => {
        wave.position.y = 1.0 + step * 0.42 + Math.sin(clock * (paused ? 1.0 : 3.2) + i) * 0.22;
        wave.rotation.y = step * 1.1 + clock * (paused ? 0.4 : 2.2) + i;
      });
    },
    hud(step, play) {
      const paused = play.toggle || step >= 0.72;
      return {
        mission: 'Use the agreed low-effort pause signal and offer written choices.',
        readout: paused ? 'PAUSED · WRITTEN OPTIONS READY' : 'LIVE STAGE · SILENT APPLAUSE',
      };
    },
  };
}

function buildAdhd(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const tower = group(
      ...[0, 1, 2, 3].map((i) => {
        const slab = makeCard(COLORS.violet, -1.25 + i * 0.18, COLORS.snow);
        slab.position.set(0, i * 0.2, -i * 0.24);
        return slab;
      }),
    );
    const rocketCard = group(
      makeCard(COLORS.mint, 1.15),
      beam(COLORS.gold, [1.18, 0.3, 0.26], [1.76, 1.32, 0.26], 0.12),
      cone(COLORS.amber, 1.15, 1.98, 0, 0.26, 0.48, 16),
    );
    return {
      model: group(tower, rocketCard),
      actions: [
        { label: 'Launch 1st step', key: 'primary' },
        { label: 'Shrink big list', key: 'toggle' },
        { label: 'Focus boost', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const focus = clamp01(step + (play.toggle ? 0.35 : 0));
        tower.scale.setScalar(1 - focus * 0.38);
        rocketCard.position.set(0, focus * 0.55 + Math.sin(clock * 3.5) * 0.05, focus * 0.85);
      },
      hud(step, play) {
        return {
          mission: 'Shrink the big task and launch one tiny first action.',
          readout: step >= 0.7 || play.toggle ? 'FIRST STEP: OPEN DOC!' : 'TASK FEELS BIG',
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Orbiting hidden decisions -> lock one visible tool onto workbench pad!
    const decisions = [COLORS.violet, COLORS.rose, COLORS.amber].map((c, i) =>
      crystal(c, Math.cos(i * 2.1) * 1.1, 1.5, Math.sin(i * 2.1) * 1.1, 0.24, 0.85),
    );
    const desk = shinyBox('#d4ddf5', 0, 0.22, 0, 2.8, 0.36, 1.5, 0.08);
    const visibleNote = group(
      shinyBox(COLORS.mint, 0, 0.58, 0.2, 1.05, 0.14, 0.72, 0.35),
      glowBall(COLORS.gold, 0, 0.92, 0.2, 0.14, 0.95),
    );
    return {
      model: group(desk, visibleNote, ...decisions),
      actions: [
        { label: 'Place visible cue', key: 'toggle' },
        { label: 'Pick 1 decision', key: 'primary' },
        { label: 'Start timer', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const placed = play.toggle || step >= 0.55;
        decisions.forEach((orb, i) => {
          const a = clock * (placed ? 0.5 : 1.9) + i * 2.1;
          const r = placed ? 1.65 : 0.95;
          orb.position.set(Math.cos(a) * r, (placed ? 1.85 : 1.35) + Math.sin(clock * 2.5 + i) * 0.15, Math.sin(a) * r * 0.6);
          orb.scale.setScalar(placed ? 0.65 : 1.05);
        });
        visibleNote.scale.setScalar(0.55 + clamp01(step + (placed ? 0.45 : 0)) * 0.55);
        visibleNote.position.y = placed ? 0.12 : -0.1;
      },
      hud(step, play) {
        const placed = play.toggle || step >= 0.55;
        return {
          mission: 'Move one hidden decision outside your head onto a visible cue.',
          readout: placed ? 'CUE VISIBLE · READY TO START!' : '3 HIDDEN DECISIONS',
        };
      },
    };
  }

  // Hard: 5-Day Personal Experiment Tracker (20% vs 80% with matched meeting load)
  const weekA = [1, 0, 0, 0, 0].map((hit, i) =>
    shinyBox(hit ? COLORS.amber : COLORS.slate, -1.6 + i * 0.34, hit ? 0.65 : 0.25, -0.55, 0.24, hit ? 1.1 : 0.3, 0.36, hit ? 0.3 : 0.05),
  );
  const weekB = [1, 1, 1, 0, 1].map((hit, i) =>
    shinyBox(hit ? COLORS.mint : COLORS.slate, 0.3 + i * 0.34, hit ? 0.85 : 0.25, 0.55, 0.24, hit ? 1.5 : 0.3, 0.36, hit ? 0.35 : 0.05),
  );
  const meetingBeam = beam(COLORS.violet, [-1.8, 1.85, 0], [1.8, 1.85, 0], 0.08);
  return {
    model: group(meetingBeam, ...weekA, ...weekB),
    actions: [
      { label: 'Compare weeks', key: 'primary' },
      { label: 'Match meeting load', key: 'toggle' },
      { label: 'Log 5 days', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const reveal = clamp01(0.25 + step * 0.75 + (play.primary % 2) * 0.15);
      weekA.forEach((bar, i) => {
        bar.scale.y = 0.25 + reveal * 0.75;
      });
      weekB.forEach((bar, i) => {
        const rise = clamp01(reveal * 1.4 - i * 0.12);
        bar.scale.y = 0.25 + rise * 0.85;
      });
      meetingBeam.rotation.z = play.toggle || step >= 0.8 ? 0 : 0.18 + Math.sin(clock * 2.5) * 0.04;
    },
    hud(step, play) {
      const matched = play.toggle || step >= 0.8;
      return {
        mission: 'Alternate both strategies on days with similar meeting loads.',
        readout: matched ? 'CONTEXT MATCHED · 20% vs 80%' : 'REMINDER (1/5) vs NOTE (4/5)',
      };
    },
  };
}

function buildHealthcare(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const cards = [makeCard('#bae3ff', -1.5), makeCard(COLORS.mint, 0), makeCard(COLORS.amber, 1.5)];
    cards[0].add(box(COLORS.rose, -1.5, 1.54, 0.16, 0.36, 0.1, 0.06), box(COLORS.rose, -1.5, 1.54, 0.16, 0.1, 0.36, 0.06));
    cards[1].add(glowBall(COLORS.snow, 0, 1.54, 0.14, 0.18, 0.6));
    cards[2].add(crystal(COLORS.indigo, 1.5, 1.56, 0.16, 0.18, 0.6));
    return {
      model: group(...cards),
      actions: [
        { label: 'Highlight card', key: 'primary' },
        { label: 'Pack note folio', key: 'toggle' },
        { label: 'Check ready', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const focus = clamp01(step + (play.primary % 3) * 0.15);
        cards.forEach((card, i) => {
          const active = Math.max(0, 1 - Math.abs(focus * 2 - i));
          card.position.z = play.toggle ? 0.3 : active * 0.68;
          card.position.y = active * 0.25 + Math.sin(clock * 2.5 + i) * 0.04;
        });
      },
      hud(step) {
        const labels = ['1. CONCERN', '2. EXAMPLE & TIME', '3. KEY QUESTION'];
        return {
          mission: 'Build a 3-part appointment note before you go.',
          readout: labels[Math.min(2, Math.round(step * 2))],
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: 7-day timeline bar with 3 waking events + structured clinician card
    const bar = beam(COLORS.sky, [-1.9, 0.45, 0], [1.9, 0.45, 0], 0.12);
    const events = [-1.1, -0.2, 0.85].map((x) => glowBall(COLORS.rose, x, 0.88, 0, 0.2, 0.9));
    const note = makeCard(COLORS.mint, 0);
    note.position.set(0, 0.15, -0.95);
    return {
      model: group(bar, note, ...events),
      actions: [
        { label: 'Log 3 nights', key: 'primary' },
        { label: 'Add question', key: 'toggle' },
        { label: 'Share timeline', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        events.forEach((orb, i) => {
          const shown = step >= i * 0.32 || play.primary > i;
          orb.scale.setScalar(shown ? 1 + Math.sin(clock * 4 + i) * 0.12 : 0.3);
          orb.position.y = shown ? 0.95 + Math.sin(clock * 3 + i) * 0.08 : 0.48;
        });
        note.position.z = play.toggle || step >= 0.8 ? -0.35 : -1.05;
      },
      hud(step, play) {
        return {
          mission: 'Combine observation, frequency (3 nights), and a written question.',
          readout: play.toggle || step >= 0.8 ? 'TIMELINE + QUESTION READY!' : 'LOGGING 3 NIGHTS',
        };
      },
    };
  }

  // Hard: Dual conflicting plans merge into one verified written follow-up!
  const paperPlan = makeCard(COLORS.amber, -1.35);
  const memoryPlan = makeCard(COLORS.rose, 1.35);
  const confirmedPlan = makeCard(COLORS.mint, 0);
  const checkOrb = glowBall(COLORS.gold, 0, 1.95, 0.2, 0.22, 1.0);
  return {
    model: group(paperPlan, memoryPlan, confirmedPlan, checkOrb),
    actions: [
      { label: 'Compare both', key: 'primary' },
      { label: 'Confirm in writing', key: 'toggle' },
      { label: 'Check owner', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const merged = play.toggle || step >= 0.78;
      const spread = merged ? 0.55 : 1.35;
      paperPlan.position.x = -spread + 1.35;
      memoryPlan.position.x = spread - 1.35;
      confirmedPlan.visible = merged || step >= 0.4;
      confirmedPlan.position.z = merged ? 0.55 : -0.3;
      checkOrb.visible = merged;
      checkOrb.position.y = 1.95 + Math.sin(clock * 3.8) * 0.1;
    },
    hud(step, play) {
      const merged = play.toggle || step >= 0.78;
      return {
        mission: 'Show both conflicting instructions and confirm who books in writing.',
        readout: merged ? 'CONFIRMED WRITTEN PLAN!' : 'CONFLICT: CALL vs BOOK',
      };
    },
  };
}

function buildPhilosophy(level) {
  const tier = tierOf(level);
  const reason = makeCard(COLORS.amber, -1.55);
  const claim = makeCard(COLORS.violet, 1.55, COLORS.snow);
  const bridge = shinyBox(COLORS.mint, 0, 0.92, 0, 1.95, 0.22, 0.36, 0.35);

  if (tier === 0) {
    return {
      model: group(reason, claim, bridge),
      actions: [
        { label: 'Connect survey', key: 'primary' },
        { label: 'Test weak clue', key: 'toggle' },
        { label: 'Check link', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const strong = !play.toggle && (step >= 0.45 || play.primary % 2 === 1);
        bridge.scale.x = strong ? 0.3 + step * 0.7 : 0.2;
        bridge.material.color.set(strong ? COLORS.mint : COLORS.rose);
        bridge.material.emissive.set(strong ? COLORS.mint : COLORS.rose);
        claim.position.y = (1 - step) * 0.4 + Math.sin(clock * 2.5) * 0.04;
      },
      hud(step, play) {
        return {
          mission: 'Connect a checkable reason directly to the claim.',
          readout: play.toggle ? 'WEAK LINK (BLUE DOOR)' : step >= 0.5 ? 'STRONG LINK (SURVEY)!' : 'TEST THE REASON',
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Hidden Assumption keystone drops into center gap!
    const keystone = crystal(COLORS.gold, 0, 1.9, 0, 0.34, 0.9);
    const leftSpan = shinyBox(COLORS.mint, -0.68, 0.9, 0, 0.75, 0.2, 0.34, 0.25);
    const rightSpan = shinyBox(COLORS.mint, 0.68, 0.9, 0, 0.75, 0.2, 0.34, 0.25);
    return {
      model: group(reason, claim, leftSpan, rightSpan, keystone),
      actions: [
        { label: 'Drop assumption', key: 'toggle' },
        { label: 'Test argument', key: 'primary' },
        { label: 'Check gap', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const locked = play.toggle || step >= 0.72;
        const drop = locked ? 1 : step * 0.65;
        keystone.position.y = 1.98 - drop * 1.02 + (locked ? 0 : Math.sin(clock * 3) * 0.1);
        keystone.rotation.y = step * 1.2 + clock * 1.8;
        leftSpan.position.y = 0.78 + drop * 0.12;
        rightSpan.position.y = 0.78 + drop * 0.12;
      },
      hud(step, play) {
        const locked = play.toggle || step >= 0.72;
        return {
          mission: 'Spot the hidden assumption needed to bridge evidence to claim.',
          readout: locked ? 'ASSUMPTION NAMED · SOLID!' : 'GAP IN BRIDGE!',
        };
      },
    };
  }

  // Hard: Competing priorities (Evening vs Weekend) + missing community sample orbs!
  const beamScale = shinyBox(COLORS.gold, 0, 0.9, 0, 3.3, 0.14, 0.3, 0.25);
  const pivot = cone(COLORS.indigo, 0, 0.45, 0, 0.35, 0.85, 16);
  const eveningOrbs = [-1.4, -1.1, -0.8].map((x) => glowBall(COLORS.amber, x, 1.25, 0, 0.16, 0.85));
  const missingOrbs = [0.85, 1.15, 1.45].map((x) => glowBall(COLORS.sky, x, 1.25, 0, 0.16, 0.75));
  const scaleGroup = group(beamScale, ...eveningOrbs, ...missingOrbs);
  return {
    model: group(pivot, scaleGroup),
    actions: [
      { label: 'Survey missing voices', key: 'toggle' },
      { label: 'Run pilot test', key: 'primary' },
      { label: 'Weigh values', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const pilot = play.toggle || step >= 0.65;
      missingOrbs.forEach((orb, i) => {
        orb.visible = pilot || step >= 0.35;
        orb.scale.setScalar(pilot ? 1 : 0.45);
      });
      scaleGroup.rotation.z = (pilot ? 0.02 : 0.24) + Math.sin(clock * 2.4) * 0.03;
    },
    hud(step, play) {
      const pilot = play.toggle || step >= 0.65;
      return {
        mission: 'Check who the survey missed and compare both schedules fairly.',
        readout: pilot ? 'BOTH GROUPS IN PILOT!' : 'AFTERNOON SAMPLE ONLY',
      };
    },
  };
}

function buildEducation(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const pages = box(COLORS.snow, 0, 0.74, 0, 1.62, 0.09, 1.0);
    const cover = group(shinyBox(COLORS.rose, 0, 0, -0.52, 1.74, 0.12, 1.06, 0.2));
    cover.position.set(0, 0.82, 0.52);
    const spark = crystal(COLORS.gold, 0, 1.65, 0, 0.24, 1.0);
    return {
      model: group(shinyBox(COLORS.indigo, 0, 0.5, 0, 1.76, 0.42, 1.08, 0.12), pages, cover, spark),
      actions: [
        { label: 'Close & recall', key: 'primary' },
        { label: 'Open to check', key: 'toggle' },
        { label: 'Spark memory', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const openAngle = play.toggle ? 1 : step;
        cover.rotation.x = Math.PI * 0.86 * openAngle;
        spark.position.y = 1.45 + Math.sin(clock * 3.5) * 0.14 + (step >= 0.45 && step < 0.85 ? 0.35 : 0);
        spark.rotation.y = clock * 2.4;
      },
      hud(step, play) {
        return {
          mission: 'Close your notes, recall the idea, then open to check.',
          readout: play.toggle || step >= 0.85 ? 'CHECKED & CONFIRMED!' : step >= 0.4 ? 'RECALLING FROM MEMORY' : 'NOTES CLOSED',
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Flipping 3D flashcard + error patch crystal + fresh example card!
    const card = group(
      shinyBox(COLORS.violet, 0, 1.0, 0, 1.75, 1.15, 0.12, 0.18),
      shinyBox(COLORS.mint, 0, 1.0, -0.08, 1.55, 0.95, 0.06, 0.3),
    );
    const patch = crystal(COLORS.gold, 0, 1.85, 0.25, 0.22, 0.95);
    return {
      model: group(card, patch),
      actions: [
        { label: 'Flip card', key: 'toggle' },
        { label: 'Patch gap', key: 'primary' },
        { label: 'Fresh try', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const flipped = play.toggle || step >= 0.48;
        card.rotation.y = (flipped ? Math.PI : 0) * clamp01(step * 1.8 + (play.toggle ? 1 : 0)) + Math.sin(clock * 2) * 0.08;
        patch.position.y = 1.85 - (step >= 0.8 ? 0.55 : 0) + Math.sin(clock * 3.4) * 0.08;
        patch.rotation.y = clock * 2.5;
      },
      hud(step, play) {
        return {
          mission: 'Hide the answer, spot one difference, then try a fresh example.',
          readout: step >= 0.85 ? 'PATCHED & RETESTED!' : play.toggle || step >= 0.45 ? 'CHECKING DIFFERENCE' : 'RECALL HIDDEN CARD',
        };
      },
    };
  }

  // Hard: 3-stage comparison (Immediate -> Delayed Recall -> Transfer Bridge!)
  const rereadImmediate = shinyBox(COLORS.rose, -1.5, 0.9, -0.45, 0.42, 1.8, 0.42, 0.2);
  const rereadDelayed = shinyBox(COLORS.rose, -0.8, 0.5, -0.45, 0.42, 1.0, 0.42, 0.15);
  const recallImmediate = shinyBox(COLORS.mint, 0.2, 0.7, 0.45, 0.42, 1.4, 0.42, 0.22);
  const recallDelayed = shinyBox(COLORS.mint, 0.9, 0.62, 0.45, 0.42, 1.24, 0.42, 0.3);
  const transferIsland = group(
    shinyBox(COLORS.gold, 1.75, 0.95, 0.45, 0.56, 0.56, 0.56, 0.4),
    crystal(COLORS.gold, 1.75, 1.55, 0.45, 0.2, 1.0),
  );
  const transferBridge = beam(COLORS.sky, [0.9, 0.95, 0.45], [1.7, 0.95, 0.45], 0.1);

  return {
    model: group(rereadImmediate, rereadDelayed, recallImmediate, recallDelayed, transferBridge, transferIsland),
    actions: [
      { label: 'Next-day test', key: 'primary' },
      { label: 'Test transfer', key: 'toggle' },
      { label: 'Swap sets', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const delayed = step >= 0.45 || play.primary % 2 === 1;
      const transfer = play.toggle || step >= 0.8;
      rereadDelayed.scale.y = delayed ? 1 : 0.2;
      recallDelayed.scale.y = delayed ? 1.1 : 0.2;
      transferBridge.visible = transfer;
      transferIsland.scale.setScalar(transfer ? 1.08 : 0.55);
      transferIsland.children[1].rotation.y = clock * 3;
      transferIsland.children[1].position.y = 1.55 + Math.sin(clock * 3.2) * 0.12;
    },
    hud(step, play) {
      const transfer = play.toggle || step >= 0.8;
      return {
        mission: 'Separate immediate score, next-day recall, and transfer to a new problem.',
        readout: transfer ? 'TRANSFER UNLOCKED!' : 'REREAD 9->5 vs RECALL 7->6',
      };
    },
  };
}

function buildColorVision(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const pedestal = cylinder(COLORS.slate, 0, 0.05, 0, 2.15, 0.1);
    const orb = ball('#e15c6d', -1.35, 0.62, 0, 0.5);
    const cube = shinyBox('#44b383', 0, 0.62, 0, 0.94, 0.94, 0.94, 0.14);
    const pyramid = cone('#e39c43', 1.35, 0.65, 0, 0.56, 1.08, 16);
    const originals = ['#e15c6d', '#44b383', '#e39c43'];
    return {
      model: group(pedestal, orb, cube, pyramid),
      actions: [
        { label: 'Grayscale mode', key: 'toggle' },
        { label: 'Spin shapes', key: 'primary' },
        { label: 'Verify clarity', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const gray = play.toggle || step >= 0.5;
        const shapes = [orb, cube, pyramid];
        shapes.forEach((shape, i) => {
          shape.material.color.set(gray ? '#858f9f' : originals[i]);
          shape.position.y = 0.62 + (step >= 0.85 ? i * 0.18 : 0) + Math.sin(clock * 2.6 + i) * 0.05;
        });
        cube.rotation.y = step * 1.4 + clock * 0.7 + (play.primary % 4) * 0.6;
        pyramid.rotation.y = -clock * 0.7;
      },
      hud(step, play) {
        const gray = play.toggle || step >= 0.5;
        return {
          mission: 'Switch to grayscale and see how distinct shapes still stay clear.',
          readout: gray ? 'GRAYSCALE ON · SHAPES CLEAR!' : 'FULL COLOR VIEW',
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: 3x3 Calendar Booking Grid with grayscale toggle + 3D status icons!
    const tiles = [];
    const icons = [];
    const palette = ['#44b383', '#e15c6d', '#e5a93c'];
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3) - 1;
      const c = (i % 3) - 1;
      const kind = i % 3;
      const tile = shinyBox(palette[kind], c * 1.05, 0.2, r * 1.05, 0.86, 0.22, 0.86, 0.14);
      const icon = kind === 0
        ? crystal(COLORS.snow, c * 1.05, 0.56, r * 1.05, 0.16, 0.7)
        : kind === 1
          ? cylinder(COLORS.snow, c * 1.05, 0.52, r * 1.05, 0.16, 0.14)
          : cone(COLORS.snow, c * 1.05, 0.56, r * 1.05, 0.16, 0.34, 12);
      tiles.push({ tile, kind });
      icons.push(icon);
    }
    return {
      model: group(...tiles.map((item) => item.tile), ...icons),
      actions: [
        { label: 'Grayscale view', key: 'toggle' },
        { label: 'Stamp icons', key: 'primary' },
        { label: 'Audit grid', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const gray = play.toggle || step >= 0.7;
        const stamped = step >= 0.35 || play.primary % 2 === 1;
        tiles.forEach(({ tile, kind }) => {
          tile.material.color.set(gray ? '#7e8796' : palette[kind]);
        });
        icons.forEach((icon, i) => {
          icon.visible = stamped;
          icon.rotation.y = clock * 1.8 + i;
          icon.position.y = 0.54 + Math.sin(clock * 2.5 + i) * 0.04;
        });
      },
      hud(step, play) {
        return {
          mission: 'Add shape icons so every calendar date works in grayscale.',
          readout: (play.toggle || step >= 0.7) ? 'GRAYSCALE AUDIT · PASS!' : 'STAMPING STATUS ICONS',
        };
      },
    };
  }

  // Hard: Crossing dual-route chart with solid+sphere vs dashed+pyramid markers!
  const routeA = [[-1.8, 1.35, -0.2], [0, 0.85, -0.2], [1.8, 0.45, -0.2]];
  const routeB = [[-1.8, 0.45, 0.2], [0, 0.85, 0.2], [1.8, 1.45, 0.2]];
  const segA = routeA.slice(1).map((to, i) => beam('#2f78e8', routeA[i], to, 0.1));
  const segB = routeB.slice(1).map((to, i) => beam('#e86842', routeB[i], to, 0.08));
  const markersA = routeA.map((p) => glowBall('#2f78e8', p[0], p[1], p[2], 0.18, 0.6));
  const markersB = routeB.map((p) => cone('#e86842', p[0], p[1], p[2], 0.2, 0.38, 12));
  return {
    model: group(...segA, ...segB, ...markersA, ...markersB),
    actions: [
      { label: 'Grayscale chart', key: 'toggle' },
      { label: 'Add markers', key: 'primary' },
      { label: 'Trace crossing', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const gray = play.toggle || step >= 0.75;
      const marked = step >= 0.35 || play.primary % 2 === 1;
      for (const s of segA) s.material.color.set(gray ? '#6e788a' : '#2f78e8');
      for (const s of segB) s.material.color.set(gray ? '#9098a8' : '#e86842');
      markersA.forEach((m, i) => {
        m.visible = marked;
        m.scale.setScalar(1 + Math.sin(clock * 3 + i) * 0.14);
      });
      markersB.forEach((m, i) => {
        m.visible = marked;
        m.rotation.y = clock * 2 + i;
      });
    },
    hud(step, play) {
      return {
        mission: 'Use distinct point markers so crossing chart lines never get swapped.',
        readout: (play.toggle || step >= 0.75) ? 'GRAYSCALE CROSSING · CLEAR!' : 'SPHERES vs TRIANGLES',
      };
    },
  };
}

function buildHearingAccess(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const waveRing = ring(COLORS.sky, -1.35, 0.75, 0.45, 0.35, 0.035);
    const speaker = group(
      shinyBox(COLORS.violet, -1.35, 0.72, 0, 0.96, 1.28, 0.75, 0.16),
      ball(COLORS.indigo, -1.35, 0.72, 0.4, 0.3),
      waveRing,
    );
    const captions = makeCard(COLORS.mint, 1.15);
    const chatReply = makeCard(COLORS.amber, 0);
    return {
      model: group(speaker, captions, chatReply),
      actions: [
        { label: 'Show captions', key: 'primary' },
        { label: 'Send chat reply', key: 'toggle' },
        { label: 'Pulse audio', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const wave = (clock * 1.4) % 1;
        waveRing.scale.setScalar(0.6 + wave * 1.2);
        captions.visible = step >= 0.25 || play.primary > 0;
        captions.position.set(0, step * 0.45, step * 0.42);
        chatReply.visible = step >= 0.7 || play.toggle;
        chatReply.scale.setScalar(0.68);
        chatReply.position.set(0, 0.15 + Math.sin(clock * 3) * 0.06, 0.78);
      },
      hud(step, play) {
        return {
          mission: 'Combine spoken audio with live captions and text chat replies.',
          readout: play.toggle || step >= 0.7 ? 'AUDIO + CAPTIONS + CHAT!' : 'TURN ON CAPTIONS',
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: 4-seat study table with turn-taking spotlight + pause gate for typed chat!
    const table = cylinder(COLORS.indigo, 0, 0.36, 0, 1.35, 0.22);
    const seats = [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      return glowBall(i === 2 ? COLORS.mint : COLORS.sky, Math.cos(a) * 1.65, 0.78, Math.sin(a) * 1.65, 0.26, 0.65);
    });
    const chatBeacon = crystal(COLORS.gold, 0, 1.15, 0, 0.26, 1.0);
    return {
      model: group(table, chatBeacon, ...seats),
      actions: [
        { label: 'Pause for chat', key: 'toggle' },
        { label: 'Next speaker', key: 'primary' },
        { label: 'Save to notes', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const paused = play.toggle || step >= 0.65;
        const activeSeat = (Math.round(step * 2) + play.primary) % 4;
        seats.forEach((seat, i) => {
          seat.position.y = (i === activeSeat ? 1.08 : 0.78) + Math.sin(clock * 2.5 + i) * 0.04;
        });
        chatBeacon.scale.setScalar(paused ? 1.25 : 0.72);
        chatBeacon.rotation.y = clock * (paused ? 1.2 : 3.2);
      },
      hud(step, play) {
        return {
          mission: 'Add a short pause to check chat before each group decision.',
          readout: (play.toggle || step >= 0.65) ? 'PAUSED · CHAT INCLUDED!' : 'GROUP SPEAKING FAST',
        };
      },
    };
  }

  // Hard: 3-Channel Live Demo Sync (Demo Model + Interpreter + Caption Fix "50" -> "15 cm")
  const demo = makeCard(COLORS.violet, -1.65);
  const interpreter = makeCard(COLORS.sky, 0);
  const caption = makeCard(COLORS.rose, 1.65);
  const syncRing = ring(COLORS.mint, 0, 1.95, 0, 1.7, 0.045);
  syncRing.rotation.x = Math.PI / 2;
  return {
    model: group(demo, interpreter, caption, syncRing),
    actions: [
      { label: 'Pause demo', key: 'primary' },
      { label: 'Fix "50"->"15cm"', key: 'toggle' },
      { label: 'Sync channels', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const fixed = play.toggle || step >= 0.78;
      caption.children[0].material.color.set(fixed ? COLORS.mint : COLORS.rose);
      caption.children[0].material.emissive.set(fixed ? COLORS.mint : COLORS.rose);
      demo.position.y = fixed ? 0.18 : step * 0.42 + Math.sin(clock * 5) * 0.2;
      interpreter.position.y = 0.12 + step * 0.25 + Math.sin(clock * 2.4) * 0.06;
      syncRing.scale.setScalar(0.65 + step * 0.35);
      syncRing.rotation.z = step * 1.5 + clock * (fixed ? 0.5 : 2.2);
    },
    hud(step, play) {
      const fixed = play.toggle || step >= 0.78;
      return {
        mission: 'Pause movement, fix the caption mismatch, and align all 3 channels.',
        readout: fixed ? '3 CHANNELS SYNCED: 15 cm!' : 'MISMATCH: "50" vs "15 cm"',
      };
    },
  };
}

function buildVisionAccess(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const route = [
      [-1.65, 0.14, -0.62],
      [-0.45, 0.14, -0.62],
      [-0.45, 0.14, 0.62],
      [1.45, 0.14, 0.62],
    ];
    const guide = glowBall(COLORS.gold, -1.65, 0.36, -0.62, 0.24, 0.95);
    const focusRing = ring(COLORS.mint, -1.65, 0.36, -0.62, 0.42, 0.04);
    focusRing.rotation.x = Math.PI / 2;
    return {
      model: group(
        guide,
        focusRing,
        ...route.slice(1).map((to, i) => beam(COLORS.mint, route[i], to, 0.22)),
        shinyBox(COLORS.violet, 0.55, 0.48, -0.6, 0.76, 0.92, 0.7, 0.15),
      ),
      actions: [
        { label: 'Tab forward', key: 'primary' },
        { label: 'Magnify focus', key: 'toggle' },
        { label: 'Read aloud', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const progress = clamp01(step + (play.primary % 3) * 0.15);
        const seg = Math.min(2, Math.floor(progress * 3));
        const p = progress === 1 ? 1 : (progress * 3) % 1;
        const x = route[seg][0] + (route[seg + 1][0] - route[seg][0]) * p;
        const z = route[seg][2] + (route[seg + 1][2] - route[seg][2]) * p;
        guide.position.set(x, 0.36 + Math.sin(clock * 3.5) * 0.04, z);
        focusRing.position.set(x, 0.18, z);
        focusRing.scale.setScalar((play.toggle ? 1.45 : 1.0) + Math.sin(clock * 4) * 0.08);
      },
      hud(step, play) {
        return {
          mission: 'Follow the clear keyboard route with large focus & text summary.',
          readout: play.toggle ? 'HIGH ZOOM FOCUS ON' : `WAYPOINT ${Math.min(3, Math.round(step * 2) + 1)}/3`,
        };
      },
    };
  }

  if (tier === 1) {
    // Medium: Library entrance with main steps + left ramp -> Highlight task-essential ramp!
    const steps = [0, 1, 2].map((i) => box(COLORS.slate, 0.55, 0.14 + i * 0.22, 0.3 - i * 0.32, 1.6, 0.2, 0.45));
    const ramp = shinyBox(COLORS.mint, -1.05, 0.44, -0.05, 0.85, 0.14, 1.75, 0.35);
    ramp.rotation.x = 0.36;
    const decor = [cylinder(COLORS.rose, 1.55, 0.65, 0.45, 0.16, 1.2), cylinder(COLORS.rose, 1.55, 0.65, -0.55, 0.16, 1.2)];
    const beacon = glowBall(COLORS.gold, -1.05, 1.15, 0.4, 0.2, 1.0);
    return {
      model: group(...steps, ramp, ...decor, beacon),
      actions: [
        { label: 'Focus on ramp', key: 'toggle' },
        { label: 'Cut extra words', key: 'primary' },
        { label: 'Read alt text', key: 'pulse' },
      ],
      animate(step, clock = 0, play = defaultPlay()) {
        const focused = play.toggle || step >= 0.5;
        for (const pillar of decor) pillar.scale.setScalar(1 - step * 0.48);
        beacon.position.set(-1.05, 0.85 + step * 0.45 + Math.sin(clock * 3.5) * 0.1, 0.55 - step * 0.95);
        beacon.scale.setScalar((focused ? 1.2 : 0.75) + step * 0.15);
      },
      hud(step, play) {
        return {
          mission: 'Describe what the visitor needs (left ramp) without visual clutter.',
          readout: (play.toggle || step >= 0.5) ? '"RAMP LEFT OF MAIN STEPS"' : 'TOO MUCH DECOR DETAIL',
        };
      },
    };
  }

  // Hard: Keyboard-accessible rainfall chart + synced live table & screen reader wave!
  const months = [
    { name: 'FEB', mm: 28, h: 0.9, x: -1.35 },
    { name: 'MAR', mm: 42, h: 1.45, x: -0.45 },
    { name: 'APR', mm: 35, h: 1.18, x: 0.45 },
  ];
  const bars = months.map((m) => shinyBox(COLORS.sky, m.x, m.h / 2, 0, 0.55, m.h, 0.55, 0.22));
  const focusRing = ring(COLORS.gold, -1.35, 0.12, 0, 0.46, 0.055);
  focusRing.rotation.x = Math.PI / 2;
  const tableCard = makeCard(COLORS.mint, 1.55);
  const announceWave = ring(COLORS.mint, 1.55, 1.65, 0.18, 0.34, 0.035);

  return {
    model: group(...bars, focusRing, tableCard, announceWave),
    actions: [
      { label: 'Next month (Tab)', key: 'primary' },
      { label: 'Sync table', key: 'toggle' },
      { label: 'Announce value', key: 'pulse' },
    ],
    animate(step, clock = 0, play = defaultPlay()) {
      const idx = (Math.round(step * 2) + play.primary) % 3;
      const selected = months[idx];
      focusRing.position.set(selected.x, 0.12, 0);
      bars.forEach((bar, i) => {
        bar.material.color.set(i === idx ? COLORS.gold : COLORS.sky);
        bar.material.emissive.set(i === idx ? COLORS.gold : COLORS.sky);
      });
      const synced = play.toggle || step >= 0.55;
      tableCard.position.y = synced ? 0.2 + idx * 0.1 : 0;
      announceWave.visible = synced;
      announceWave.scale.setScalar(0.65 + ((clock * 1.6) % 1) * 0.9);
    },
    hud(step, play) {
      const idx = (Math.round(step * 2) + play.primary) % 3;
      const m = months[idx];
      return {
        mission: 'Keep keyboard focus, table data, and live announcement in sync.',
        readout: `FOCUS: ${m.name} · ${m.mm} mm (SYNCED)`,
      };
    },
  };
}

const EXHIBIT_BUILDERS = {
  robotics: buildRobotics,
  engineering: buildEngineering,
  math: buildMath,
  science: buildScience,
  farming: buildFarming,
  technology: buildTechnology,
  autism: buildAutism,
  adhd: buildAdhd,
  healthcare: buildHealthcare,
  philosophy: buildPhilosophy,
  education: buildEducation,
  'color-vision': buildColorVision,
  'hearing-access': buildHearingAccess,
  'vision-access': buildVisionAccess,
};

export function buildLessonExhibit(id, level = 'easy') {
  const safeLevel = normalizeLevel(level);
  const builder = EXHIBIT_BUILDERS[id] || buildTechnology;
  const built = builder(safeLevel);
  const arena = makeArena(id, safeLevel);
  const root = group(built.model, arena.base);

  function animate(step, clock = 0, play = defaultPlay()) {
    built.animate(step, clock, play);
    arena.updateArena(clock, play.burst || 0);
  }

  return {
    model: root,
    animate,
    actions: built.actions || [],
    hud: built.hud || (() => ({ mission: '', readout: '' })),
    theme: arena.theme,
    level: safeLevel,
  };
}

function makeButton(text, run, className = 'tool-button') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = t(text);
  button.addEventListener('click', run);
  return button;
}

export function addLessonModel(mount, lesson) {
  const level = normalizeLevel(lesson.level);
  const tier = tierOf(level);
  const figure = document.createElement('figure');
  figure.className = 'lesson-lab';
  figure.dataset.labLevel = level;

  const viewport = document.createElement('div');
  viewport.className = 'lesson-lab-viewport';

  const canvas = document.createElement('div');
  canvas.className = 'lesson-lab-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', t('Interactive 3D game lab'));

  const hud = document.createElement('div');
  hud.className = 'lab-hud';
  const hudTop = document.createElement('div');
  hudTop.className = 'lab-hud-top';
  const levelBadge = document.createElement('span');
  levelBadge.className = `lab-level-badge is-${level}`;
  const scoreBadge = document.createElement('span');
  scoreBadge.className = 'lab-score-badge';
  hudTop.append(levelBadge, scoreBadge);

  const hudBottom = document.createElement('div');
  hudBottom.className = 'lab-hud-bottom';
  const missionText = document.createElement('span');
  missionText.className = 'lab-mission';
  const readoutBadge = document.createElement('span');
  readoutBadge.className = 'lab-readout';
  hudBottom.append(missionText, readoutBadge);

  hud.append(hudTop, hudBottom);
  viewport.append(canvas, hud);

  const gameActions = document.createElement('div');
  gameActions.className = 'lab-game-actions';
  const controls = document.createElement('div');
  controls.className = 'model-controls';
  const guide = document.createElement('div');
  guide.className = 'model-guide';
  const steps = lesson.steps || lesson.frames;
  const hint = document.createElement('figcaption');
  hint.textContent = t('Play with the controls, click the 3D scene, or drag to orbit. Arrow keys & Space work too.');
  figure.append(viewport, gameActions, controls, guide, hint);
  mount.append(figure);

  const exhibit = buildLessonExhibit(lesson.id, level);
  const view = stage(canvas, {
    size: 8.6 + tier * 0.45,
    angle: 0.32 + tier * 0.1,
    pitch: lesson.id === 'math' && tier < 2 ? 0.82 : 0.46,
    background: exhibit.theme.sky[tier],
    rimColor: exhibit.theme.rim,
    fogDensity: tier === 2 ? 0.025 : 0.01,
    target: [0, 0.85, 0],
  });
  view.scene.add(exhibit.model);

  const playState = defaultPlay();
  const visitedSteps = new Set([0]);
  let frameId = 0;
  let shownStep = 0;
  let targetStep = 0;
  let stepIndex = 0;
  let score = 0;
  let autoPlay = false;
  let autoTimer = 0;
  let visible = true;
  let destroyed = false;
  let clock = 0;
  let lastFrameTime = performance.now();

  const isReducedMotion = () =>
    document.documentElement.hasAttribute('data-reduced-motion') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stepButtons = steps.map((description, index) => {
    const button = makeButton(description, () => selectStep(index), 'model-step');
    button.dataset.number = String(index + 1);
    guide.append(button);
    return button;
  });

  function refreshHud() {
    const levelNames = { easy: t('Easy'), medium: t('Medium'), hard: t('Hard') };
    levelBadge.textContent = `${levelNames[level]} · ${t('Stage')} ${stepIndex + 1}/${steps.length}`;
    const stars = '★'.repeat(visitedSteps.size) + '☆'.repeat(Math.max(0, steps.length - visitedSteps.size));
    scoreBadge.textContent = `${stars}  ${score} XP`;
    const info = exhibit.hud(targetStep, playState);
    missionText.textContent = t(info.mission);
    readoutBadge.textContent = info.readout;
  }

  function reward(points = 25) {
    score += points;
    if (!isReducedMotion()) playState.burst = 0.01;
    refreshHud();
  }

  function selectStep(next, fromAuto = false) {
    stepIndex = next;
    targetStep = steps.length > 1 ? stepIndex / (steps.length - 1) : 0;
    visitedSteps.add(stepIndex);
    stepButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(stepIndex === index)));
    if (!fromAuto) reward(20);
    else refreshHud();
    if (isReducedMotion()) {
      shownStep = targetStep;
      exhibit.animate(shownStep, clock, playState);
      view.render();
    }
  }

  function advanceStep() {
    selectStep((stepIndex + 1) % steps.length);
  }

  function triggerGameAction(actionDef, button) {
    if (actionDef.key === 'primary') {
      playState.primary += 1;
    } else if (actionDef.key === 'toggle') {
      playState.toggle = !playState.toggle;
      button?.setAttribute('aria-pressed', String(playState.toggle));
    } else {
      playState.pulse = 1;
    }
    reward(25);
    if (isReducedMotion()) {
      exhibit.animate(shownStep, clock, playState);
      view.render();
    }
  }

  const actionButtons = exhibit.actions.map((actionDef) => {
    const btn = makeButton(actionDef.label, () => triggerGameAction(actionDef, btn), 'lab-action-btn');
    if (actionDef.key === 'toggle') btn.setAttribute('aria-pressed', 'false');
    gameActions.append(btn);
    return btn;
  });

  const autoBtn = makeButton('Auto-play', () => {
    autoPlay = !autoPlay;
    autoTimer = 0;
    autoBtn.setAttribute('aria-pressed', String(autoPlay));
    autoBtn.textContent = t(autoPlay ? 'Pause demo' : 'Auto-play');
  });
  autoBtn.setAttribute('aria-pressed', 'false');

  controls.append(
    autoBtn,
    makeButton('Rotate left', () => view.turn(-0.35)),
    makeButton('Rotate right', () => view.turn(0.35)),
    makeButton('Zoom in', () => view.zoom(0.84)),
    makeButton('Zoom out', () => view.zoom(1 / 0.84)),
    makeButton('Reset view', () => view.resetView()),
    makeButton('Next model step', advanceStep),
  );

  let startPoint;
  view.canvas.addEventListener('pointerdown', (event) => {
    startPoint = [event.clientX, event.clientY];
  });
  view.canvas.addEventListener('pointerup', (event) => {
    if (!startPoint || event.button !== 0) return;
    const distance = Math.hypot(event.clientX - startPoint[0], event.clientY - startPoint[1]);
    startPoint = undefined;
    if (distance < 7 && view.pick(event.clientX, event.clientY, [exhibit.model])) {
      if (exhibit.actions.length) triggerGameAction(exhibit.actions[0], actionButtons[0]);
      else advanceStep();
    }
  });

  canvas.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      advanceStep();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectStep((stepIndex - 1 + steps.length) % steps.length);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (exhibit.actions.length) triggerGameAction(exhibit.actions[0], actionButtons[0]);
    } else if (event.key.toLowerCase() === 'r') {
      view.resetView();
    }
  });

  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting !== false;
      })
    : null;
  observer?.observe(viewport);

  function tick(now) {
    if (destroyed) return;
    frameId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    if (document.hidden || !visible || isReducedMotion()) return;

    clock += dt;
    shownStep += (targetStep - shownStep) * Math.min(1, dt * 6.5);
    if (playState.pulse > 0) playState.pulse = Math.max(0, playState.pulse - dt * 1.4);
    if (playState.burst > 0) {
      playState.burst += dt * 1.35;
      if (playState.burst >= 1) playState.burst = 0;
    }
    if (autoPlay) {
      autoTimer += dt;
      if (autoTimer >= 3.2) {
        autoTimer = 0;
        selectStep((stepIndex + 1) % steps.length, true);
      }
    }
    exhibit.animate(shownStep, clock, playState);
    view.render();
  }

  selectStep(0, true);
  exhibit.animate(0, 0, playState);
  view.render();
  frameId = requestAnimationFrame(tick);

  return () => {
    destroyed = true;
    cancelAnimationFrame(frameId);
    observer?.disconnect();
    view.destroy();
  };
}
