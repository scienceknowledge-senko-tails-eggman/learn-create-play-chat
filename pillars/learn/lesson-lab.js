/*
 * Learn — Interactive 3D Subject Game Labs
 * What it does: Runs 14 unique playable 3D puzzle/skill labs with distinct art
 * styles (Pixel, Retro, Real PBR, Blueprint, Painterly, Marble, Optical, Tactile),
 * real goals, mistake feedback, real-time scoring, and huge Easy/Medium/Hard gaps.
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
  tagInteractive,
  texturedBox,
  texturedCylinder,
  THREE,
} from './scene.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';

const COLORS = {
  violet: '#7c52e8',
  indigo: '#2c2154',
  mint: '#30c7a2',
  teal: '#14847a',
  amber: '#ffb648',
  gold: '#f5c742',
  rose: '#e8588b',
  coral: '#f47258',
  sky: '#45a3ff',
  blue: '#2560db',
  green: '#49b560',
  soil: '#7c4c28',
  snow: '#fff9ef',
  slate: '#5c6984',
  steel: '#8b99b3',
  darkFloor: '#171f36',
  blueprintFloor: '#14386e',
  woodFloor: '#b58454',
  marbleFloor: '#edeae4',
};

const LEVEL_INDEX = { easy: 0, medium: 1, hard: 2 };
const LEVEL_MAX_SCORE = { easy: 100, medium: 250, hard: 500 };

const TOPIC_ART = {
  robotics: { style: 'real', label: 'REAL LAB', floor: 'metal', accent: '#2ec7a2', sky: ['#d4e8f5', '#b9d4ea', '#121b2e'], rim: '#48f5d6' },
  engineering: { style: 'blueprint', label: 'BLUEPRINT', floor: 'blueprint', accent: '#f7b731', sky: ['#1a4685', '#133669', '#0c2347'], rim: '#5ed3ff' },
  math: { style: 'real', label: 'CRAFT 3D', floor: 'wood', accent: '#e8588b', sky: ['#f7e8d8', '#ead7c5', '#291c26'], rim: '#ffd085' },
  science: { style: 'real', label: 'CRYO LAB', floor: 'metal', accent: '#3699ff', sky: ['#d8eeff', '#bedaf5', '#0f1d36'], rim: '#6ad2ff' },
  farming: { style: 'pixel', label: 'PIXEL FARM', floor: 'soil', accent: '#56c465', sky: ['#cbeeff', '#a9def2', '#172924'], rim: '#8df096' },
  technology: { style: 'pixel', label: '8-BIT PIXEL', floor: 'pixel', accent: '#6979ff', sky: ['#1f2547', '#171c38', '#0e1126'], rim: '#78f0ff' },
  autism: { style: 'painterly', label: 'SOFT SANCTUARY', floor: 'paper', accent: '#9d74f5', sky: ['#f2ebff', '#e4dbf8', '#221c38'], rim: '#cfb8ff' },
  adhd: { style: 'retro', label: 'RETRO ARCADE', floor: 'retroGrid', accent: '#ff785a', sky: ['#2b1a42', '#201336', '#140c26'], rim: '#ff9b70' },
  healthcare: { style: 'real', label: 'CLINIC 3D', floor: 'metal', accent: '#35a7e8', sky: ['#dff1ff', '#cbe0f2', '#132236'], rim: '#63d8ff' },
  philosophy: { style: 'marble', label: 'MARBLE REALM', floor: 'marble', accent: '#a86ef2', sky: ['#ece6f7', '#d8d0ec', '#1d1833'], rim: '#ffd97d' },
  education: { style: 'retro', label: 'RETRO VAULT', floor: 'paper', accent: '#f2994a', sky: ['#fae9d7', '#e5d5ea', '#241a30'], rim: '#ffc478' },
  'color-vision': { style: 'optical', label: 'OPTICAL LAB', floor: 'metal', accent: '#e5a93c', sky: ['#f0eee6', '#d8dfe8', '#1b202e'], rim: '#ffd166' },
  'hearing-access': { style: 'retro', label: 'RETRO STUDIO', floor: 'retroGrid', accent: '#3fa2ff', sky: ['#1d2d4a', '#16233d', '#0f182b'], rim: '#61e0ff' },
  'vision-access': { style: 'tactile', label: 'TACTILE 3D', floor: 'tactile', accent: '#8364e8', sky: ['#ece8ff', '#d6d2f0', '#19172e'], rim: '#ffe066' },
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

function calculateScore(level, progress, solved, mistakes) {
  const max = LEVEL_MAX_SCORE[normalizeLevel(level)];
  if (solved) {
    const penalty = Math.min(Math.round(max * 0.45), mistakes * Math.round(max * 0.12));
    return Math.max(Math.round(max * 0.5), max - penalty);
  }
  return Math.max(0, Math.round(max * 0.65 * clamp01(progress)) - mistakes * 10);
}

function calculateRank(solved, mistakes) {
  if (!solved) return '';
  if (mistakes === 0) return 'S';
  if (mistakes <= 2) return 'A';
  return 'B';
}

function makeCard(color, x, stripe = COLORS.indigo, hitAction = '', hint = '') {
  const card = group(
    shinyBox(color, x, 0.96, 0, 1.12, 1.52, 0.18, 0.14),
    ...[0.62, 0.94, 1.24].map((y) => box(stripe, x, y, 0.11, 0.68, 0.09, 0.05)),
  );
  if (hitAction) tagInteractive(card, hitAction, hint);
  return card;
}

function makeArena(topicId, level) {
  const tier = tierOf(level);
  const art = TOPIC_ART[topicId] || TOPIC_ART.technology;
  const radius = 2.95 + tier * 0.25;
  const floorPair = {
    pixel: ['#242c54', '#5869b8'],
    retroGrid: ['#24173d', '#ff6495'],
    blueprint: ['#12386e', '#65c4ff'],
    wood: ['#c49260', '#8f5e32'],
    marble: ['#f2efe9', '#c9b58e'],
    soil: ['#784b29', '#5a3519'],
    tactile: ['#e8c547', '#352a5c'],
    paper: ['#fbf4e6', '#9bb7db'],
    metal: [tier === 2 ? '#1f2842' : '#dce5f5', tier === 2 ? '#4d659c' : '#9eb1d4'],
  }[art.floor] || ['#dfe7f5', '#8ca0c9'];

  const segments = art.style === 'pixel' ? 8 : art.style === 'retro' ? 12 : 32;
  const deck = texturedCylinder(art.floor, floorPair[0], floorPair[1], 0, -0.1, 0, radius, 0.2, {
    roughness: art.style === 'real' ? 0.35 : 0.65,
    metalness: art.style === 'real' ? 0.32 : 0.08,
    segments,
  });
  const underDeck = cylinder(floorPair[1], 0, -0.26, 0, radius - 0.05, 0.14);
  const outerRing = ring(art.accent, 0, 0.015, 0, radius - 0.08, 0.045);
  outerRing.rotation.x = Math.PI / 2;

  const base = group(deck, underDeck, outerRing);
  const beacons = [];
  const pylonCount = tier === 0 ? 2 : tier === 1 ? 4 : 6;
  for (let i = 0; i < pylonCount; i++) {
    const angle = (i / pylonCount) * Math.PI * 2 + Math.PI / 4;
    const pylonX = Math.cos(angle) * (radius - 0.22);
    const pylonZ = Math.sin(angle) * (radius - 0.22);
    const pylonHeight = 0.24 + tier * 0.16;
    const orb = art.style === 'pixel'
      ? shinyBox(art.accent, pylonX, pylonHeight + 0.14, pylonZ, 0.14, 0.14, 0.14, 0.9)
      : glowBall(art.accent, pylonX, pylonHeight + 0.12, pylonZ, 0.075, 0.9);
    base.add(cylinder(floorPair[1], pylonX, pylonHeight / 2, pylonZ, 0.07, pylonHeight), orb);
    beacons.push({ orb, baseY: pylonHeight + 0.12, phase: i * 1.1 });
  }

  const sparks = Array.from({ length: 12 }, (_, i) => {
    const spark = art.style === 'pixel'
      ? shinyBox(i % 2 === 0 ? COLORS.gold : art.accent, 0, -5, 0, 0.12, 0.12, 0.12, 1.0)
      : crystal(i % 2 === 0 ? COLORS.gold : art.accent, 0, -5, 0, 0.09, 1.1);
    spark.visible = false;
    base.add(spark);
    return { spark, angle: (i / 12) * Math.PI * 2, lift: 1.5 + (i % 3) * 0.45, spread: 1.2 + (i % 2) * 0.55 };
  });

  function updateArena(clock, burst) {
    for (const beacon of beacons) {
      beacon.orb.position.y = beacon.baseY + Math.sin(clock * 2.2 + beacon.phase) * 0.04;
    }
    const showBurst = burst > 0 && burst < 1;
    for (const sparkItem of sparks) {
      sparkItem.spark.visible = showBurst;
      if (!showBurst) continue;
      const arc = burst * sparkItem.lift - burst * burst * 1.3;
      sparkItem.spark.position.set(
        Math.cos(sparkItem.angle) * burst * sparkItem.spread,
        0.95 + Math.max(-0.4, arc),
        Math.sin(sparkItem.angle) * burst * sparkItem.spread,
      );
      sparkItem.spark.scale.setScalar(Math.max(0.05, 1 - burst));
      sparkItem.spark.rotation.y = burst * 7;
    }
  }

  return { base, updateArena, art };
}

/* -------------------------------------------------------------------------- */
/*  14 Unique Playable 3D Puzzle / Skill Worlds (Real Goals, No Random XP)    */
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
  const eyeL = glowBall(COLORS.mint, 0.56, 0.78, 0.22, 0.11, 0.95);
  const eyeR = glowBall(COLORS.mint, 0.56, 0.78, -0.22, 0.11, 0.95);
  const sonarCone = glassCylinder(COLORS.mint, 1.12, 0.76, 0, 0.4, 1.1, 0.28, 0.08);
  sonarCone.rotation.z = Math.PI / 2;
  const sonarRing = ring(COLORS.mint, 1.0, 0.76, 0, 0.24, 0.03);
  sonarRing.rotation.y = Math.PI / 2;

  const rover = tagInteractive(
    group(
      texturedBox('metal', COLORS.violet, '#b59cff', 0, 0.62, 0, 1.16, 0.62, 0.88, { roughness: 0.32, metalness: 0.45 }),
      shinyBox(COLORS.snow, -0.04, 1.03, 0, 0.76, 0.32, 0.64, 0.08),
      eyeL,
      eyeR,
      sonarCone,
      sonarRing,
      ...wheels,
    ),
    'brake',
    'Click rover to brake',
  );
  rover.position.x = -1.75;

  const track = texturedBox('metal', '#8fa3c7', '#dce7fa', 0, 0.04, 0, 5.2, 0.08, 1.25);
  const obstacle = group(
    shinyBox(COLORS.amber, 0, 0.52, 0, 0.68, 1.04, 1.02, 0.18),
    box(COLORS.rose, 0, 0.82, 0, 0.72, 0.14, 1.06),
  );
  obstacle.position.x = 1.85;

  const extras = [];
  let stopGate;
  let restartGate;
  if (tier >= 1) {
    for (const stripeX of [-1.2, -0.5, 0.2, 0.9]) extras.push(box(COLORS.snow, stripeX, 0.09, 0, 0.06, 0.02, 1.18));
    stopGate = tagInteractive(
      group(
        cylinder(COLORS.rose, 0.62, 0.55, 0.68, 0.06, 1.1),
        cylinder(COLORS.rose, 0.62, 0.55, -0.68, 0.06, 1.1),
        beam(COLORS.rose, [0.62, 0.9, -0.68], [0.62, 0.9, 0.68], 0.06),
      ),
      'stop-gate',
      'Click red stop gate (9 cm)',
    );
    extras.push(stopGate);
  }
  if (tier === 2) {
    restartGate = tagInteractive(
      group(
        cylinder(COLORS.mint, -0.08, 0.55, 0.68, 0.06, 1.1),
        cylinder(COLORS.mint, -0.08, 0.55, -0.68, 0.06, 1.1),
        beam(COLORS.mint, [-0.08, 0.9, -0.68], [-0.08, 0.9, 0.68], 0.06),
      ),
      'restart-gate',
      'Click green restart gate (13 cm)',
    );
    extras.push(restartGate);
  }

  const state = {
    pos: 0,
    moving: true,
    stopArmed: false,
    restartArmed: false,
    holdTime: 0,
    crashed: false,
    solved: false,
    mistakes: 0,
    feedback: tier === 0
      ? 'Rover is rolling! Brake in the 8–15 cm safe zone.'
      : tier === 1
        ? 'Stop right at the 12 cm threshold (10–12 cm).'
        : 'Arm BOTH red Stop (9 cm) and green Restart (13 cm) gates to stop jitter!',
    tone: 'info',
  };

  function measureDistanceCm() {
    return Math.max(4, Math.round(28 - state.pos * 23));
  }

  function reset() {
    state.pos = 0;
    state.moving = true;
    state.stopArmed = false;
    state.restartArmed = false;
    state.holdTime = 0;
    state.crashed = false;
    state.solved = false;
    state.mistakes = 0;
    state.tone = 'info';
    state.feedback = tier === 0
      ? 'Rover is rolling! Brake in the 8–15 cm safe zone.'
      : tier === 1
        ? 'Stop right at the 12 cm threshold (10–12 cm).'
        : 'Arm BOTH red Stop (9 cm) and green Restart (13 cm) gates to stop jitter!';
  }

  function interact(action) {
    if (action === 'reset') {
      reset();
      return { event: 'reset' };
    }
    if (state.solved) return { event: 'none' };
    if (tier === 2) {
      if (action === 'stop-gate') {
        state.stopArmed = true;
        state.feedback = state.restartArmed ? 'Buffer zone locked! Hold steady…' : 'Stop <=9 cm armed! Now arm Restart >13 cm.';
        state.tone = 'info';
        return { event: 'step' };
      }
      if (action === 'restart-gate') {
        state.restartArmed = true;
        state.feedback = state.stopArmed ? 'Buffer zone locked! Hold steady…' : 'Restart >13 cm armed! Now arm Stop <=9 cm.';
        state.tone = 'info';
        return { event: 'step' };
      }
      if (action === 'brake') {
        state.mistakes += 1;
        state.feedback = 'Manual braking still jitters with noise! Arm both red & green gates.';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
    }
    if (action === 'brake') {
      state.moving = false;
      const distanceCm = measureDistanceCm();
      const [minOk, maxOk] = tier === 0 ? [8, 15] : [10, 12];
      if (distanceCm >= minOk && distanceCm <= maxOk) {
        state.solved = true;
        state.feedback = `Perfect stop at ${distanceCm} cm! Obstacle avoided.`;
        state.tone = 'win';
        return { event: 'win' };
      }
      state.mistakes += 1;
      state.feedback = distanceCm > maxOk
        ? `Stopped too early at ${distanceCm} cm! Roll closer (${minOk}–${maxOk} cm).`
        : `Too close (${distanceCm} cm)! Reset and brake earlier.`;
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    if (action === 'drive') {
      state.moving = true;
      state.crashed = false;
      state.feedback = 'Rolling forward — watch the sonar distance!';
      state.tone = 'info';
      return { event: 'step' };
    }
    return { event: 'none' };
  }

  function tick(seconds) {
    if (state.solved) return null;
    if (tier === 2) {
      if (state.stopArmed && state.restartArmed) {
        state.holdTime += seconds;
        state.pos = THREE.MathUtils.lerp(state.pos, 0.72, Math.min(1, seconds * 3));
        if (state.holdTime >= 2.0) {
          state.solved = true;
          state.feedback = 'Hysteresis buffer stabilized the rover! Zero motor chatter.';
          state.tone = 'win';
          return { event: 'win' };
        }
      } else {
        state.pos = 0.65 + Math.sin(performance.now() * 0.006) * 0.14;
      }
      return null;
    }
    if (!state.moving) return null;
    const speed = tier === 0 ? 0.19 : 0.27;
    state.pos = Math.min(1, state.pos + seconds * speed);
    if (state.pos >= 0.96) {
      state.pos = 0.2;
      state.crashed = true;
      state.mistakes += 1;
      state.feedback = 'Crash! You passed the safe stop zone — try braking earlier.';
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    return null;
  }

  function animate(step, clock = 0, live = false) {
    const progress = live ? state.pos : step * 0.82;
    const x = -1.75 + progress * (tier === 2 ? 2.5 : 2.75);
    const jitter = tier === 2 && !(state.stopArmed && state.restartArmed) ? Math.sin(clock * 14) * 0.07 : 0;
    rover.position.x = x + jitter;
    rover.position.y = state.moving && live ? Math.abs(Math.sin(clock * 8)) * 0.03 : 0;
    for (const tire of wheelNodes) tire.rotation.y = x * 3.8;
    const pulse = (clock * 1.8) % 1;
    sonarRing.position.x = 0.72 + pulse * 1.1;
    sonarRing.scale.setScalar(0.65 + pulse * 1.05);
    if (tier === 2) obstacle.position.x = 1.85 + Math.sin(clock * 2.4 + step * 2) * 0.18;
    const color = state.solved ? COLORS.mint : state.tone === 'warn' ? COLORS.rose : COLORS.sky;
    eyeL.material.color.set(color);
    eyeL.material.emissive.set(color);
    eyeR.material.color.set(color);
    eyeR.material.emissive.set(color);
    if (stopGate) stopGate.scale.y = state.stopArmed ? 1.18 : 1;
    if (restartGate) restartGate.scale.y = state.restartArmed ? 1.18 : 1;
  }

  function getStatus() {
    const progress = tier === 2
      ? (state.stopArmed ? 0.35 : 0) + (state.restartArmed ? 0.35 : 0) + Math.min(0.3, (state.holdTime / 2) * 0.3)
      : state.solved ? 1 : clamp01(state.pos * 0.8);
    return {
      progress: state.solved ? 1 : progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: tier === 0
        ? 'Brake the rover inside 8–15 cm before it hits the crate.'
        : tier === 1
          ? 'Stop right on the 10–12 cm threshold boundary.'
          : 'Arm both Stop (9 cm) and Restart (13 cm) buffer gates.',
      readout: `${measureDistanceCm()} cm · ${state.solved ? 'CLEARED' : state.moving ? 'MOVING' : 'STOPPED'}`,
    };
  }

  return {
    model: group(track, rover, obstacle, ...extras),
    actions: tier === 2
      ? [
          { label: 'Arm Stop (9 cm)', id: 'stop-gate' },
          { label: 'Arm Restart (13 cm)', id: 'restart-gate' },
        ]
      : [
          { label: 'Brake Now (Space)', id: 'brake' },
          { label: 'Resume Roll', id: 'drive' },
        ],
    animate,
    tick,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildEngineering(level) {
  const tier = tierOf(level);
  const bays = tier === 0 ? 1 : 2;
  const bayWidth = bays === 1 ? 2.4 : 1.5;
  const startX = -(bays * bayWidth) / 2;

  const bottomJoints = Array.from({ length: bays + 1 }, (_, i) => ball(COLORS.snow, startX + i * bayWidth, 0.16, 0, 0.14));
  const topJoints = Array.from({ length: bays + 1 }, (_, i) => ball(COLORS.snow, startX + i * bayWidth, 2.0, 0, 0.14));
  const verticals = Array.from({ length: bays + 1 }, () => shinyBox('#69b8ff', 0, 0, 0, 0.14, 1, 0.14, 0.25));
  const horizontals = Array.from({ length: bays * 2 }, () => shinyBox('#69b8ff', 0, 0, 0, 0.14, 1, 0.14, 0.25));
  const bracesA = Array.from({ length: bays }, (_, i) =>
    tagInteractive(shinyBox(COLORS.gold, 0, 0, 0, 0.13, 1, 0.13, 0.4), `brace-a-${i}`, `Click to install diagonal brace ${i + 1}`),
  );
  const bracesB = tier === 2
    ? Array.from({ length: bays }, (_, i) =>
        tagInteractive(shinyBox(COLORS.mint, 0, 0, 0, 0.11, 1, 0.11, 0.45), `brace-b-${i}`, `Click to install reverse cable ${i + 1}`),
      )
    : [];
  // Clickable glowing bay targets so users can click right inside the frame in 3D!
  const bayTargets = Array.from({ length: bays }, (_, i) =>
    tagInteractive(
      glowBall(COLORS.gold, startX + (i + 0.5) * bayWidth, 1.05, 0, 0.22, 0.8),
      `bay-${i}`,
      tier === 2 ? `Click bay ${i + 1} to add cable` : `Click bay ${i + 1} to install brace`,
    ),
  );

  const windArrow = group(
    shinyBox(COLORS.rose, 0, 0, 0, 0.8, 0.14, 0.14, 0.4),
    cone(COLORS.rose, 0.52, 0, 0, 0.2, 0.42, 16),
  );
  windArrow.children[1].rotation.z = -Math.PI / 2;

  const state = {
    aLocked: Array(bays).fill(false),
    bLocked: Array(bays).fill(false),
    windDir: 1,
    windTimer: 0,
    survivedBoth: false,
    solved: false,
    mistakes: 0,
    feedback: tier === 0
      ? 'Wind is leaning the frame! Click the gold center node to lock a triangle.'
      : tier === 1
        ? 'Both bays are swaying! Click BOTH gold bay nodes to brace the full bridge.'
        : 'Wind reverses every 3.5s! Install BOTH forward & reverse X-cables in both bays.',
    tone: 'info',
  };

  function fitBar(bar, from, to) {
    bar.position.lerpVectors(from, to, 0.5);
    bar.rotation.z = Math.atan2(from.x - to.x, to.y - from.y);
    bar.scale.y = Math.max(0.01, from.distanceTo(to));
  }

  function checkSolved() {
    const allA = state.aLocked.every(Boolean);
    const allB = tier < 2 || state.bLocked.every(Boolean);
    if (allA && allB) {
      state.solved = true;
      state.feedback = tier === 2
        ? 'Crossed X-cables hold tension in BOTH wind directions!'
        : 'Triangles locked! The frame resists sideways wind.';
      state.tone = 'win';
      return true;
    }
    return false;
  }

  function reset() {
    state.aLocked.fill(false);
    state.bLocked.fill(false);
    state.windDir = 1;
    state.windTimer = 0;
    state.solved = false;
    state.mistakes = 0;
    state.tone = 'info';
    state.feedback = tier === 0
      ? 'Wind is leaning the frame! Click the gold center node to lock a triangle.'
      : tier === 1
        ? 'Both bays are swaying! Click BOTH gold bay nodes to brace the full bridge.'
        : 'Wind reverses every 3.5s! Install BOTH forward & reverse X-cables in both bays.';
  }

  function interact(action) {
    if (action === 'reset') {
      reset();
      return { event: 'reset' };
    }
    if (state.solved) return { event: 'none' };
    if (action === 'paint') {
      state.mistakes += 1;
      state.feedback = 'Painting changes color, not geometry! Add a diagonal brace.';
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    if (action === 'reverse-wind') {
      state.windDir *= -1;
      if (tier === 2 && !state.bLocked.every(Boolean) && state.windDir < 0) {
        state.feedback = 'Load reversed! Single cable went slack — add opposing X-cables!';
        state.tone = 'warn';
      }
      return { event: 'step' };
    }
    if (action.startsWith('bay-')) {
      const slot = Number(action.slice(4));
      if (!state.aLocked[slot]) state.aLocked[slot] = true;
      else if (tier === 2 && !state.bLocked[slot]) state.bLocked[slot] = true;
    } else if (action === 'lock-a') {
      const next = state.aLocked.indexOf(false);
      if (next >= 0) state.aLocked[next] = true;
    } else if (action === 'lock-b' && tier === 2) {
      const next = state.bLocked.indexOf(false);
      if (next >= 0) state.bLocked[next] = true;
    }
    if (checkSolved()) return { event: 'win' };
    state.feedback = tier === 2
      ? 'Good! Now complete the opposing X-cables so reversed gusts stay taut.'
      : 'Bay 1 braced! Now brace Bay 2.';
    state.tone = 'info';
    return { event: 'step' };
  }

  function tick(seconds) {
    if (tier === 2) {
      state.windTimer += seconds;
      if (state.windTimer >= 3.5) {
        state.windTimer = 0;
        state.windDir *= -1;
      }
    }
    return null;
  }

  function animate(step, clock = 0, live = false) {
    const dir = live ? state.windDir : (tier === 2 && step > 0.7 ? -1 : 1);
    const bracedA = live ? state.aLocked.every(Boolean) : step >= 0.45;
    const bracedB = live ? state.bLocked.every(Boolean) : (tier === 2 && step >= 0.85);
    const holds = tier === 2 ? (dir > 0 ? bracedA : bracedB) : bracedA;
    const gust = Math.sin(clock * 4.2) * (holds ? 0.02 : 0.16);
    const baseLean = holds ? 0.03 : 0.76 * (live ? 1 : Math.max(0.25, 1 - step * 0.9));
    const lean = dir * (baseLean + gust);
    const topY = 0.16 + Math.sqrt(Math.max(0.5, 1.86 ** 2 - lean ** 2));

    for (let i = 0; i <= bays; i++) {
      bottomJoints[i].position.set(startX + i * bayWidth, 0.16, 0);
      topJoints[i].position.set(startX + i * bayWidth + lean, topY, 0);
      fitBar(verticals[i], bottomJoints[i].position, topJoints[i].position);
    }
    for (let i = 0; i < bays; i++) {
      fitBar(horizontals[i], bottomJoints[i].position, bottomJoints[i + 1].position);
      fitBar(horizontals[bays + i], topJoints[i].position, topJoints[i + 1].position);
      fitBar(bracesA[i], bottomJoints[i].position, topJoints[i + 1].position);
      const showA = live ? state.aLocked[i] : step >= 0.45;
      bracesA[i].visible = showA;
      if (tier === 2) {
        bracesA[i].scale.x = dir < 0 ? 0.45 : 1.2;
        fitBar(bracesB[i], bottomJoints[i + 1].position, topJoints[i].position);
        const showB = live ? state.bLocked[i] : step >= 0.85;
        bracesB[i].visible = showB;
        bracesB[i].scale.x = dir > 0 ? 0.45 : 1.2;
      }
      const needsMore = tier === 2 ? !(state.aLocked[i] && state.bLocked[i]) : !state.aLocked[i];
      bayTargets[i].visible = live && needsMore;
      bayTargets[i].position.set(startX + (i + 0.5) * bayWidth + lean * 0.5, 1.05, 0);
      bayTargets[i].scale.setScalar(1 + Math.sin(clock * 4 + i) * 0.14);
    }
    windArrow.visible = live || step > 0.72 || (tier === 2 && step > 0.25);
    windArrow.position.set(dir > 0 ? -2.05 + step * 0.24 + Math.sin(clock * 5) * 0.1 : 2.05 - step * 0.24 - Math.sin(clock * 5) * 0.1, topY, 0);
    windArrow.rotation.y = dir > 0 ? 0 : Math.PI;
  }

  function getStatus() {
    const done = state.aLocked.filter(Boolean).length + (tier === 2 ? state.bLocked.filter(Boolean).length : 0);
    const total = bays * (tier === 2 ? 2 : 1);
    const progress = done / total;
    return {
      progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: tier === 0
        ? 'Stop the frame from leaning by installing a diagonal brace.'
        : tier === 1
          ? 'Brace both bridge bays directly in 3D.'
          : 'Install opposing X-cables to survive reversing wind loads.',
      readout: `${done}/${total} BRACES · WIND ${state.windDir > 0 ? 'RIGHT →' : '← LEFT'}`,
    };
  }

  return {
    model: group(...verticals, ...horizontals, ...bracesA, ...bracesB, ...bayTargets, ...bottomJoints, ...topJoints, windArrow),
    actions: tier === 0
      ? [
          { label: 'Install diagonal brace', id: 'lock-a' },
          { label: 'Paint frame (test)', id: 'paint' },
        ]
      : tier === 1
        ? [
            { label: 'Pin next bay brace', id: 'lock-a' },
            { label: 'Paint frame (test)', id: 'paint' },
          ]
        : [
            { label: 'Add / cable', id: 'lock-a' },
            { label: 'Add \\ reverse cable', id: 'lock-b' },
            { label: 'Reverse wind', id: 'reverse-wind' },
          ],
    animate,
    tick,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildMath(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    // Easy: Click quarter blocks directly until exactly 2/4 match 1/2!
    const topHalf = [
      shinyBox(COLORS.mint, -1.1, 0.35, -0.62, 2.12, 0.42, 0.82, 0.25),
      box(COLORS.snow, 1.1, 0.35, -0.62, 2.12, 0.42, 0.82),
    ];
    const quarters = Array.from({ length: 4 }, (_, i) =>
      tagInteractive(
        shinyBox(COLORS.snow, -1.65 + i * 1.1, 0.35, 0.62, 1.02, 0.42, 0.82, 0.1),
        `q-${i}`,
        `Click quarter ${i + 1} to toggle`,
      ),
    );
    const guideLine = beam(COLORS.gold, [0, 0.12, -1.2], [0, 0.12, 1.2], 0.06);
    const state = {
      selected: [false, false, false, false],
      solved: false,
      mistakes: 0,
      feedback: 'Click quarter blocks on the front bar to match exactly 1/2.',
      tone: 'info',
    };

    function reset() {
      state.selected = [false, false, false, false];
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'Click quarter blocks on the front bar to match exactly 1/2.';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action.startsWith('q-')) {
        const i = Number(action.slice(2));
        state.selected[i] = !state.selected[i];
      } else if (action === 'add') {
        const next = state.selected.indexOf(false);
        if (next >= 0) state.selected[next] = true;
      } else if (action === 'check') {
        const count = state.selected.filter(Boolean).length;
        if (count === 2) {
          state.solved = true;
          state.feedback = '2/4 equals 1/2! Exact match!';
          state.tone = 'win';
          return { event: 'win' };
        }
        state.mistakes += 1;
        state.feedback = count < 2 ? `${count}/4 is less than 1/2 — add another quarter.` : `${count}/4 is more than 1/2 — unselect extras.`;
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      const count = state.selected.filter(Boolean).length;
      state.feedback = `Selected ${count}/4. Press Check Match when equal to 1/2!`;
      state.tone = 'info';
      return { event: 'step' };
    }

    function animate(step, clock = 0, live = false) {
      quarters.forEach((quarter, i) => {
        const isPicked = live ? state.selected[i] : (step >= 0.5 && i < 2);
        quarter.material.color.set(isPicked ? COLORS.mint : COLORS.snow);
        quarter.material.emissive.set(isPicked ? COLORS.mint : '#000000');
        quarter.position.y = (isPicked ? 0.65 + (live ? 0 : step * 0.25) : 0.35) + (isPicked ? Math.sin(clock * 3 + i) * 0.03 : 0);
      });
      topHalf[0].position.y = 0.35 + (live ? 0.3 : step * 0.5);
    }

    function getStatus() {
      const count = state.selected.filter(Boolean).length;
      const progress = state.solved ? 1 : Math.min(0.85, count === 2 ? 0.85 : count * 0.35);
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Shade quarters on the front bar to equal 1/2.',
        readout: `TARGET 1/2 · YOUR BAR: ${count}/4`,
      };
    }

    return {
      model: group(guideLine, ...topHalf, ...quarters),
      actions: [
        { label: 'Toggle next 1/4', id: 'add' },
        { label: 'Check Match', id: 'check' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  if (tier === 1) {
    // Medium: Interactive 8-slice Pizza — select exactly 6/8 to match 3/4!
    const crust = ring('#d48a42', 0, 0.28, 0, 1.56, 0.13);
    crust.rotation.x = Math.PI / 2;
    const slices = Array.from({ length: 8 }, (_, index) => {
      const angle = (index / 8) * Math.PI * 2;
      const wedge = tagInteractive(
        group(
          shinyBox(COLORS.snow, 0.66, 0.28, 0, 1.18, 0.22, 0.42, 0.14),
          glowBall(COLORS.gold, 0.82, 0.43, 0, 0.085, 0.4),
        ),
        `s-${index}`,
        `Click pizza slice ${index + 1}`,
      );
      wedge.rotation.y = angle;
      return { wedge, angle };
    });
    const wheel = group(crust, ...slices.map((slice) => slice.wedge));
    const state = {
      picked: Array(8).fill(false),
      solved: false,
      mistakes: 0,
      feedback: 'Click slices directly on the 8-slice pizza to match 3/4!',
      tone: 'info',
    };

    function reset() {
      state.picked.fill(false);
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'Click slices directly on the 8-slice pizza to match 3/4!';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action.startsWith('s-')) {
        const i = Number(action.slice(2));
        state.picked[i] = !state.picked[i];
      } else if (action === 'add') {
        const next = state.picked.indexOf(false);
        if (next >= 0) state.picked[next] = true;
      } else if (action === 'check') {
        const count = state.picked.filter(Boolean).length;
        if (count === 6) {
          state.solved = true;
          state.feedback = '6/8 equals 3/4 of the pizza! Delicious math.';
          state.tone = 'win';
          return { event: 'win' };
        }
        state.mistakes += 1;
        state.feedback = `${count}/8 does not equal 3/4! Hint: split each of 3 quarters in two.`;
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      const count = state.picked.filter(Boolean).length;
      state.feedback = `Selected ${count}/8 slices. Click Check when it matches 3/4.`;
      state.tone = 'info';
      return { event: 'step' };
    }

    function animate(step, clock = 0, live = false) {
      wheel.rotation.y = clock * 0.24;
      slices.forEach(({ wedge, angle }, i) => {
        const isPicked = live ? state.picked[i] : i < Math.round(step * 6);
        wedge.children[0].material.color.set(isPicked ? COLORS.rose : COLORS.snow);
        wedge.children[0].material.emissive.set(isPicked ? COLORS.rose : '#000000');
        const gap = isPicked ? 0.2 : 0.04;
        wedge.position.set(Math.cos(-angle) * gap, isPicked ? 0.28 + Math.sin(clock * 3 + i) * 0.03 : 0, Math.sin(-angle) * gap);
      });
    }

    function getStatus() {
      const count = state.picked.filter(Boolean).length;
      const progress = state.solved ? 1 : Math.min(0.85, (Math.min(count, 6) / 6) * 0.85);
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Click slices on the 8-slice pizza to match 3/4.',
        readout: `TARGET 3/4 · SELECTED: ${count}/8`,
      };
    }

    return {
      model: wheel,
      actions: [
        { label: 'Pick next 1/8 slice', id: 'add' },
        { label: 'Check Pizza', id: 'check' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  // Hard: Brass Balance Scale — left has 1/2 of 600g (=300g). Adjust 800g loaf (100g per 1/8) to balance!
  const fulcrum = cone(COLORS.indigo, 0, 0.42, 0, 0.38, 0.84, 16);
  const beamBar = shinyBox(COLORS.gold, 0, 0, 0, 3.6, 0.12, 0.26, 0.25);
  const leftPan = group(
    cylinder(COLORS.steel, -1.6, -0.18, 0, 0.72, 0.08),
    shinyBox(COLORS.mint, -1.6, 0.16, 0, 0.96, 0.44, 0.62, 0.22),
  );
  const rightSlices = Array.from({ length: 6 }, (_, i) =>
    tagInteractive(
      shinyBox(COLORS.rose, 1.05 + i * 0.22, 0.16, 0, 0.19, 0.44, 0.62, 0.22),
      'remove',
      'Click right loaf to remove 1/8 (100 g)',
    ),
  );
  const rightPan = group(cylinder(COLORS.steel, 1.6, -0.18, 0, 0.72, 0.08), ...rightSlices);
  const scaleArm = group(beamBar, leftPan, rightPan);
  scaleArm.position.y = 0.92;

  const state = {
    eighths: 4, // starts at 4/8 (= 2/4 = 400g -> tilted!)
    solved: false,
    mistakes: 0,
    feedback: 'Left: 1/2 of 600 g (300 g). Right: 2/4 of 800 g (400 g). Adjust eighths to balance!',
    tone: 'info',
  };

  function reset() {
    state.eighths = 4;
    state.solved = false;
    state.mistakes = 0;
    state.feedback = 'Left: 1/2 of 600 g (300 g). Right: 2/4 of 800 g (400 g). Adjust eighths to balance!';
    state.tone = 'info';
  }

  function interact(action) {
    if (action === 'reset') { reset(); return { event: 'reset' }; }
    if (state.solved) return { event: 'none' };
    if (action === 'add' && state.eighths < 6) state.eighths += 1;
    if (action === 'remove' && state.eighths > 1) state.eighths -= 1;
    if (action === 'check') {
      if (state.eighths === 3) {
        state.solved = true;
        state.feedback = '3/8 of 800 g = 300 g! Different fraction, exact same weight!';
        state.tone = 'win';
        return { event: 'win' };
      }
      state.mistakes += 1;
      state.feedback = `${state.eighths}/8 of 800 g is ${state.eighths * 100} g — target is 300 g!`;
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    state.feedback = `Right pan now holds ${state.eighths}/8 of 800 g (${state.eighths * 100} g).`;
    state.tone = state.eighths === 3 ? 'info' : 'warn';
    return { event: 'step' };
  }

  function animate(step, clock = 0, live = false) {
    const shown = live ? state.eighths : (step < 0.4 ? 5 : step < 0.8 ? 4 : 3);
    rightSlices.forEach((slice, i) => { slice.visible = i < shown; });
    const diff = shown - 3;
    const tilt = THREE.MathUtils.clamp(-diff * 0.14, -0.35, 0.35);
    scaleArm.rotation.z = tilt + Math.sin(clock * 3) * (diff === 0 ? 0.01 : 0.035);
  }

  function getStatus() {
    const grams = state.eighths * 100;
    const progress = state.solved ? 1 : (state.eighths === 3 ? 0.85 : 0);
    return {
      progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: 'Balance 1/2 of a 600 g loaf (300 g) using eighths of an 800 g loaf.',
      readout: `300 g vs ${state.eighths}/8 (${grams} g)`,
    };
  }

  return {
    model: group(fulcrum, scaleArm),
    actions: [
      { label: '− 1/8 (−100 g)', id: 'remove' },
      { label: '+ 1/8 (+100 g)', id: 'add' },
      { label: 'Lock Balance', id: 'check' },
    ],
    animate,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildScience(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    const molecules = Array.from({ length: 18 }, (_, index) => {
      const molecule = group(
        glowBall(COLORS.sky, 0, 0, 0, 0.14, 0.55),
        ball(COLORS.snow, -0.12, 0.1, 0, 0.08),
        ball(COLORS.snow, 0.12, 0.1, 0, 0.08),
      );
      molecule.rotation.y = index * 1.9;
      return molecule;
    });
    const heaterRing = tagInteractive(ring(COLORS.sky, 0, 0.08, 0, 1.48, 0.065), 'heat', 'Click thermal ring to heat');
    heaterRing.rotation.x = Math.PI / 2;
    const state = {
      temp: -10,
      stage: 0, // 0: need ice (done at start? require melt->boil->freeze or ice->liquid->gas)
      seenIce: false,
      seenLiquid: false,
      seenGas: false,
      solved: false,
      mistakes: 0,
      feedback: 'Step 1: Confirm Solid Ice (<=0 °C), then Melt to Liquid, then Evaporate to Gas!',
      tone: 'info',
    };

    function reset() {
      state.temp = -10;
      state.seenIce = false;
      state.seenLiquid = false;
      state.seenGas = false;
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'Confirm Ice (<=0 °C), Melt to Liquid (25–80 °C), then Vapor (>=100 °C)!';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action === 'heat') state.temp = Math.min(120, state.temp + 25);
      if (action === 'cool') state.temp = Math.max(-20, state.temp - 25);
      if (state.temp <= 0) state.seenIce = true;
      else if (state.temp >= 20 && state.temp <= 85 && state.seenIce) state.seenLiquid = true;
      else if (state.temp >= 100 && state.seenLiquid) {
        state.seenGas = true;
        state.solved = true;
        state.feedback = 'All 3 water states mastered: Ice → Liquid → Water Vapor!';
        state.tone = 'win';
        return { event: 'win' };
      } else if (state.temp >= 100 && !state.seenLiquid) {
        state.mistakes += 1;
        state.feedback = 'Skipped a state! Observe Ice first, then Liquid, then Gas.';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      state.feedback = !state.seenIce
        ? 'Cool down to 0 °C to freeze solid ice first.'
        : !state.seenLiquid
          ? 'Ice confirmed! Heat to 20–85 °C to melt into liquid.'
          : 'Liquid confirmed! Heat to 100 °C to evaporate into gas.';
      state.tone = 'info';
      return { event: 'step' };
    }

    function animate(step, clock = 0, live = false) {
      const phase = live ? clamp01((state.temp + 10) / 115) : step;
      molecules.forEach((molecule, i) => {
        const gridX = (i % 3) - 1;
        const gridY = Math.floor(i / 9);
        const gridZ = (Math.floor(i / 3) % 3) - 1;
        const solid = new THREE.Vector3(gridX * 0.56, 0.35 + gridY * 0.56, gridZ * 0.56);
        const liquidAngle = i * 1.6 + clock * 0.9;
        const liquidRadius = 0.42 + (i % 4) * 0.26;
        const liquid = new THREE.Vector3(Math.cos(liquidAngle) * liquidRadius, 0.32 + Math.sin(clock * 2.5 + i) * 0.14, Math.sin(liquidAngle) * liquidRadius);
        const gasAngle = i * 2.1 + clock * 2.2;
        const gas = new THREE.Vector3(Math.cos(gasAngle) * (0.7 + (i % 3) * 0.45), 0.7 + ((i * 5 + clock * 4) % 16) * 0.12, Math.sin(gasAngle) * (0.7 + (i % 3) * 0.45));
        molecule.position.lerpVectors(solid, liquid, clamp01(phase * 2)).lerp(gas, clamp01(phase * 2 - 1));
        molecule.rotation.y = i + clock * (0.4 + phase * 2.4);
      });
      const heaterColor = phase < 0.3 ? COLORS.sky : phase < 0.75 ? COLORS.amber : COLORS.coral;
      heaterRing.material.color.set(heaterColor);
      heaterRing.material.emissive.set(heaterColor);
    }

    function getStatus() {
      const count = (state.seenIce ? 1 : 0) + (state.seenLiquid ? 1 : 0) + (state.seenGas ? 1 : 0);
      const progress = count / 3;
      const mode = state.temp <= 0 ? 'SOLID ICE' : state.temp < 100 ? 'LIQUID WATER' : 'WATER VAPOR';
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Guide water through Ice → Liquid → Gas in order.',
        readout: `${state.temp} °C · ${mode} (${count}/3)`,
      };
    }

    return {
      model: group(heaterRing, ...molecules),
      actions: [
        { label: 'Cool −25°', id: 'cool' },
        { label: 'Heat +25°', id: 'heat' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  if (tier === 1) {
    // Medium: Condensation experiment — wipe dry, add humid air, click the bottle where drops form!
    const coldBottle = tagInteractive(
      group(
        glassCylinder('#9cd8ff', -0.95, 1.0, 0, 0.52, 1.65, 0.36),
        cylinder(COLORS.blue, -0.95, 1.88, 0, 0.24, 0.18),
        shinyBox('#dff5ff', -0.95, 0.55, 0, 0.52, 0.52, 0.52, 0.3),
      ),
      'pick-cold',
      'Click the sealed cold bottle',
    );
    const warmBottle = tagInteractive(
      group(
        glassCylinder('#ffe2bd', 1.05, 1.0, 0, 0.52, 1.65, 0.32),
        cylinder(COLORS.amber, 1.05, 1.88, 0, 0.24, 0.18),
      ),
      'pick-warm',
      'Click the warm control bottle',
    );
    const drops = Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      return glowBall(COLORS.sky, -0.95 + Math.cos(angle) * 0.56, 0.45 + (i % 4) * 0.32, Math.sin(angle) * 0.56, 0.065, 0.85);
    });
    const state = {
      wiped: false,
      humid: false,
      solved: false,
      mistakes: 0,
      feedback: '1) Wipe outside dry, 2) Add humid air, 3) Click the bottle that condenses droplets!',
      tone: 'info',
    };

    function reset() {
      state.wiped = false;
      state.humid = false;
      state.solved = false;
      state.mistakes = 0;
      state.feedback = '1) Wipe outside dry, 2) Add humid air, 3) Click the bottle that condenses droplets!';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action === 'wipe') {
        state.wiped = true;
        state.feedback = 'Outside wiped dry! Now add humid air.';
        state.tone = 'info';
        return { event: 'step' };
      }
      if (action === 'humid') {
        if (!state.wiped) {
          state.mistakes += 1;
          state.feedback = 'Wipe the outside dry first so you know new drops came from the air!';
          state.tone = 'warn';
          return { event: 'mistake' };
        }
        state.humid = true;
        state.feedback = 'Humid air added! Click the bottle where droplets condense.';
        state.tone = 'info';
        return { event: 'step' };
      }
      if (action === 'pick-warm') {
        state.mistakes += 1;
        state.feedback = 'The warm bottle does not cool nearby water vapor — try the cold one!';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      if (action === 'pick-cold') {
        if (!state.humid) {
          state.mistakes += 1;
          state.feedback = 'Wipe dry and add humid air first to test condensation!';
          state.tone = 'warn';
          return { event: 'mistake' };
        }
        state.solved = true;
        state.feedback = 'Correct! Cool surface condensed invisible water vapor from humid air!';
        state.tone = 'win';
        return { event: 'win' };
      }
      return { event: 'none' };
    }

    function animate(step, clock = 0, live = false) {
      const showDrops = live ? state.humid : step >= 0.55;
      coldBottle.children[2].scale.setScalar(1 - (live ? (state.humid ? 0.25 : 0) : step * 0.35));
      drops.forEach((drop, i) => {
        drop.visible = showDrops;
        drop.scale.setScalar(showDrops ? 0.9 + Math.sin(clock * 3 + i) * 0.14 : 0.01);
      });
    }

    function getStatus() {
      const progress = (state.wiped ? 0.33 : 0) + (state.humid ? 0.34 : 0) + (state.solved ? 0.33 : 0);
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Run a fair condensation test on the sealed cold bottle.',
        readout: state.solved ? 'VAPOR -> DROPLETS!' : state.humid ? 'CLICK COLD BOTTLE' : 'PREPARE EXPERIMENT',
      };
    }

    return {
      model: group(coldBottle, warmBottle, ...drops),
      actions: [
        { label: '1. Wipe Outside Dry', id: 'wipe' },
        { label: '2. Add Humid Air', id: 'humid' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  // Hard: Sealed vs Open jar on 250g digital scale with 0°C thermometer!
  const scaleDeck = group(
    texturedBox('metal', COLORS.slate, '#a9b8d4', -0.35, 0.16, 0, 1.9, 0.28, 1.45),
    shinyBox(COLORS.mint, -0.35, 0.2, 0.74, 0.92, 0.16, 0.04, 0.7),
  );
  const jar = glassCylinder('#b4e2ff', -0.35, 1.05, 0, 0.58, 1.4, 0.34);
  const lid = tagInteractive(cylinder(COLORS.amber, -0.35, 1.82, 0, 0.6, 0.14), 'toggle-lid', 'Click lid to open or seal jar');
  const iceCube = tagInteractive(shinyBox('#e3f7ff', -0.35, 0.95, 0, 0.56, 0.56, 0.56, 0.35), 'heat-sealed', 'Click jar to transfer melting heat');
  const waterPool = cylinder(COLORS.sky, -0.35, 0.52, 0, 0.52, 0.36);
  const thermo = group(
    cylinder(COLORS.snow, 1.35, 1.05, 0, 0.09, 1.6),
    glowBall(COLORS.rose, 1.35, 0.32, 0, 0.19, 0.8),
    cylinder(COLORS.rose, 1.35, 0.78, 0, 0.055, 0.8),
  );
  const vapor = Array.from({ length: 6 }, () => glowBall(COLORS.snow, -0.35, 1.8, 0, 0.07, 0.7));

  const state = {
    open: false,
    meltedSealed: false,
    testedOpen: false,
    solved: false,
    mistakes: 0,
    feedback: 'Step 1: Transfer heat while SEALED to observe 0 °C & constant 250 g.',
    tone: 'info',
  };

  function reset() {
    state.open = false;
    state.meltedSealed = false;
    state.testedOpen = false;
    state.solved = false;
    state.mistakes = 0;
    state.feedback = 'Step 1: Transfer heat while SEALED to observe 0 °C & constant 250 g.';
    state.tone = 'info';
  }

  function interact(action) {
    if (action === 'reset') { reset(); return { event: 'reset' }; }
    if (state.solved) return { event: 'none' };
    if (action === 'heat-sealed') {
      if (state.open) {
        state.mistakes += 1;
        state.feedback = 'Seal the lid first to verify mass stays 250 g during melting!';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      state.meltedSealed = true;
      state.feedback = 'Ice melted at steady 0 °C while sealed mass stayed 250 g! Now click the lid to open.';
      state.tone = 'info';
      return { event: 'step' };
    }
    if (action === 'toggle-lid') {
      state.open = !state.open;
      if (state.open && state.meltedSealed) {
        state.testedOpen = true;
        state.solved = true;
        state.feedback = 'Open jar dropped to 247 g as vapor crossed the boundary! Experiment complete.';
        state.tone = 'win';
        return { event: 'win' };
      }
      if (state.open && !state.meltedSealed) {
        state.mistakes += 1;
        state.feedback = 'Run the sealed melting check before opening the jar!';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      return { event: 'step' };
    }
    return { event: 'none' };
  }

  function animate(step, clock = 0, live = false) {
    const isOpen = live ? state.open : step >= 0.85;
    const melt = live ? (state.meltedSealed ? 0.85 : 0.15) : step;
    lid.position.set(isOpen ? 0.55 : -0.35, isOpen ? 2.15 : 1.82, 0);
    lid.rotation.z = isOpen ? -0.45 : 0;
    iceCube.scale.setScalar(Math.max(0.22, 1 - melt * 0.65));
    iceCube.position.y = 0.75 + (1 - melt) * 0.22 + Math.sin(clock * 2.5) * 0.03;
    waterPool.scale.y = 0.4 + melt * 1.1;
    vapor.forEach((puff, i) => {
      puff.visible = isOpen;
      const rise = (clock * 0.9 + i / 6) % 1;
      puff.position.set(-0.35 + Math.sin(clock * 3 + i) * 0.26, 1.65 + rise * 1.1, Math.cos(clock * 2 + i) * 0.2);
      puff.scale.setScalar(Math.max(0.05, 1 - rise * 0.8));
    });
  }

  function getStatus() {
    const progress = (state.meltedSealed ? 0.5 : 0) + (state.solved ? 0.5 : 0);
    return {
      progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: 'Verify sealed melting (0 °C, 250 g), then open lid to test vapor loss.',
      readout: state.open ? '0 °C · OPEN: 247 g' : '0 °C · SEALED: 250 g',
    };
  }

  return {
    model: group(scaleDeck, jar, lid, iceCube, waterPool, thermo, ...vapor),
    actions: [
      { label: 'Transfer Melting Heat', id: 'heat-sealed' },
      { label: 'Open / Seal Lid', id: 'toggle-lid' },
    ],
    animate,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildFarming(level) {
  const tier = tierOf(level);
  function makeVoxelPlant(x, z, pale = false) {
    const stem = box(pale ? '#9bc98d' : '#3a9954', 0, 0.72, 0, pale ? 0.1 : 0.16, 1.0, pale ? 0.1 : 0.16);
    const leafL = box(pale ? '#c2dfa7' : COLORS.mint, -0.3, 0.95, 0, 0.48, 0.14, 0.28);
    const leafR = box(pale ? '#c2dfa7' : COLORS.green, 0.3, 1.12, 0, 0.48, 0.14, 0.28);
    const flower = shinyBox(pale ? '#f0e292' : COLORS.gold, 0, 1.38, 0, 0.28, 0.28, 0.28, 0.45);
    const plant = group(stem, leafL, leafR, flower);
    plant.position.set(x, 0, z);
    return { plant, leafL, leafR, flower };
  }

  if (tier === 0) {
    const soil = texturedBox('soil', COLORS.soil, '#5c361a', 0, 0.22, 0, 4.0, 0.44, 1.8);
    const sprout = makeVoxelPlant(0, 0);
    const sun = tagInteractive(shinyBox(COLORS.gold, -1.45, 2.2, -0.3, 0.56, 0.56, 0.56, 0.95), 'sun', 'Click pixel sun for light');
    const cloud = tagInteractive(box(COLORS.snow, 1.3, 2.15, 0, 0.95, 0.38, 0.55), 'water', 'Click cloud to water');
    const drops = Array.from({ length: 5 }, (_, i) => box(COLORS.sky, -0.6 + i * 0.3, 1.8, 0.1, 0.1, 0.14, 0.1));

    const state = {
      sun: 0,
      water: 0,
      solved: false,
      mistakes: 0,
      feedback: 'Click the pixel Sun and Cloud once each to grow the seedling (don’t flood it!).',
      tone: 'info',
    };

    function reset() {
      state.sun = 0;
      state.water = 0;
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'Click the pixel Sun and Cloud once each to grow the seedling (don’t flood it!).';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action === 'sun') state.sun = Math.min(2, state.sun + 1);
      if (action === 'water') {
        state.water += 1;
        if (state.water > 2) {
          state.water = 1;
          state.mistakes += 1;
          state.feedback = 'Soil got soaked! Excess water pushes out air around roots.';
          state.tone = 'warn';
          return { event: 'mistake' };
        }
      }
      if (state.sun >= 1 && state.water === 1) {
        state.solved = true;
        state.feedback = 'Balanced light, moist soil, and root air! Pixel bean bloomed!';
        state.tone = 'win';
        return { event: 'win' };
      }
      state.feedback = state.sun < 1 ? 'Good moisture! Now click the Sun for light.' : 'Great sunlight! Click Cloud once for gentle water.';
      state.tone = 'info';
      return { event: 'step' };
    }

    function animate(step, clock = 0, live = false) {
      const growth = live ? (0.35 + (state.sun > 0 ? 0.35 : 0) + (state.water === 1 ? 0.35 : 0)) : 0.3 + step * 0.7;
      sprout.plant.scale.set(0.8 + growth * 0.25, growth, 0.8 + growth * 0.25);
      sprout.plant.rotation.z = Math.sin(clock * 2) * 0.05;
      sun.rotation.y = clock * 0.7;
      drops.forEach((drop, i) => {
        const fall = (clock * 1.4 + i * 0.2) % 1;
        drop.position.y = 1.9 - fall * 1.5;
        drop.visible = live ? state.water > 0 : step >= 0.35;
      });
    }

    function getStatus() {
      const progress = (state.sun > 0 ? 0.5 : 0) + (state.water === 1 ? 0.5 : 0);
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Give the seedling sunlight and moist (not soaked!) soil.',
        readout: `SUN ${state.sun > 0 ? 'OK' : 'LOW'} · WATER ${state.water === 1 ? 'MOIST' : state.water === 0 ? 'DRY' : 'SOAKED'}`,
      };
    }

    return {
      model: group(soil, sprout.plant, sun, cloud, ...drops),
      actions: [
        { label: 'Shine Sun', id: 'sun' },
        { label: 'Water Soil', id: 'water' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  if (tier === 1) {
    // Medium: Drooping seedling in soaked tray — click tray to drain, NOT add more water!
    const pot = box('#b86442', 0, 0.45, 0, 1.25, 0.72, 1.25);
    const tray = tagInteractive(box(COLORS.slate, 0, 0.08, 0, 1.8, 0.16, 1.8), 'drain', 'Click flooded tray to drain');
    const standing = tagInteractive(shinyBox(COLORS.sky, 0, 0.19, 0, 1.66, 0.1, 1.66, 0.4), 'drain', 'Click standing water to drain');
    const sprout = makeVoxelPlant(0, 0);
    sprout.plant.position.y = 0.62;
    const bubbles = Array.from({ length: 5 }, (_, i) => box(COLORS.mint, (i - 2) * 0.22, 0.8, 0.25, 0.12, 0.12, 0.12));

    const state = {
      drained: false,
      sunChecked: false,
      solved: false,
      mistakes: 0,
      feedback: 'The seedling is drooping in SOAKED soil! Click the flooded tray to drain it.',
      tone: 'info',
    };

    function reset() {
      state.drained = false;
      state.sunChecked = false;
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'The seedling is drooping in SOAKED soil! Click the flooded tray to drain it.';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action === 'overwater') {
        state.mistakes += 1;
        state.feedback = 'Adding more water suffocates the roots! Drain the flooded tray instead.';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      if (action === 'drain') {
        state.drained = true;
        state.feedback = 'Tray drained! Oxygen reached the roots — now check window light.';
        state.tone = 'info';
        return { event: 'step' };
      }
      if (action === 'light') {
        if (!state.drained) {
          state.mistakes += 1;
          state.feedback = 'Check the standing water in the tray first!';
          state.tone = 'warn';
          return { event: 'mistake' };
        }
        state.sunChecked = true;
        state.solved = true;
        state.feedback = 'Drained roots + steady light! The seedling perked right up!';
        state.tone = 'win';
        return { event: 'win' };
      }
      return { event: 'none' };
    }

    function animate(step, clock = 0, live = false) {
      const ok = live ? state.drained : step >= 0.7;
      standing.visible = !ok;
      standing.scale.y = ok ? 0.1 : Math.max(0.35, 1 - step * 0.6);
      const droop = ok ? 0.1 : -0.6;
      sprout.leafL.rotation.z = droop;
      sprout.leafR.rotation.z = -droop;
      sprout.plant.rotation.z = ok ? Math.sin(clock * 2) * 0.04 : 0.25;
      bubbles.forEach((bubble, i) => {
        bubble.visible = ok;
        bubble.position.y = 0.6 + ((clock * 1.1 + i * 0.2) % 1) * 0.9;
      });
    }

    function getStatus() {
      const progress = (state.drained ? 0.55 : 0) + (state.solved ? 0.45 : 0);
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Fix the drooping seedling in soaked soil without overwatering.',
        readout: state.drained ? 'ROOTS OXYGENATED' : 'TRAY FLOODED!',
      };
    }

    return {
      model: group(tray, standing, pot, sprout.plant, ...bubbles),
      actions: [
        { label: 'Drain Standing Water', id: 'drain' },
        { label: 'Add More Water', id: 'overwater' },
        { label: 'Check Window Light', id: 'light' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  // Hard: Controlled experiment — match temperatures first before running 7-day comparison!
  const dimBed = texturedBox('soil', '#5a4335', '#3e2d22', -1.25, 0.2, 0, 1.8, 0.4, 1.45);
  const brightBed = texturedBox('soil', COLORS.soil, '#5c361a', 1.25, 0.2, 0, 1.8, 0.4, 1.45);
  const dimPlants = [-1.7, -1.25, -0.8].map((x) => makeVoxelPlant(x, 0, true));
  const brightPlants = [0.8, 1.25, 1.7].map((x) => makeVoxelPlant(x, 0, false));
  const thermoBox = tagInteractive(shinyBox(COLORS.coral, 1.25, 2.25, 0, 0.62, 0.42, 0.42, 0.8), 'match-temp', 'Click thermostat to match 22 °C');

  const state = {
    tempMatched: false,
    day: 1,
    solved: false,
    mistakes: 0,
    feedback: 'Unfair trial! Bright side is 32 °C vs Dim 22 °C. Click Thermostat to match temps first!',
    tone: 'info',
  };

  function reset() {
    state.tempMatched = false;
    state.day = 1;
    state.solved = false;
    state.mistakes = 0;
    state.feedback = 'Unfair trial! Bright side is 32 °C vs Dim 22 °C. Click Thermostat to match temps first!';
    state.tone = 'info';
  }

  function interact(action) {
    if (action === 'reset') { reset(); return { event: 'reset' }; }
    if (state.solved) return { event: 'none' };
    if (action === 'match-temp') {
      state.tempMatched = true;
      state.feedback = 'Both chambers set to 22 °C! Now run the 7-day light comparison.';
      state.tone = 'info';
      return { event: 'step' };
    }
    if (action === 'run-week') {
      if (!state.tempMatched) {
        state.mistakes += 1;
        state.feedback = 'Temperature wasn’t controlled — you can’t isolate light yet! Match temps first.';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      state.day = 7;
      state.solved = true;
      state.feedback = 'Fair trial! Dim stretched 14 cm pale; Bright grew 10 cm sturdy with 4 green leaves!';
      state.tone = 'win';
      return { event: 'win' };
    }
    return { event: 'none' };
  }

  function animate(step, clock = 0, live = false) {
    const week = live ? (state.day / 7) : (0.25 + step * 0.75);
    dimPlants.forEach((pot, i) => { pot.plant.scale.set(0.68, 0.5 + week * 0.95, 0.68); pot.plant.rotation.z = 0.14 + Math.sin(clock * 2 + i) * 0.05; });
    brightPlants.forEach((pot, i) => { pot.plant.scale.set(1.12, 0.45 + week * 0.58, 1.12); pot.plant.rotation.z = Math.sin(clock * 1.8 + i) * 0.03; });
    const thermoColor = (live ? state.tempMatched : step >= 0.5) ? COLORS.mint : COLORS.coral;
    thermoBox.material.color.set(thermoColor);
    thermoBox.material.emissive.set(thermoColor);
  }

  function getStatus() {
    const progress = (state.tempMatched ? 0.5 : 0) + (state.solved ? 0.5 : 0);
    return {
      progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: 'Control temperature first, then run a fair 7-day light trial.',
      readout: state.tempMatched ? `22 °C MATCHED · DAY ${state.day}/7` : 'TEMP MISMATCH (22° vs 32°)',
    };
  }

  return {
    model: group(dimBed, brightBed, thermoBox, ...dimPlants.map((pot) => pot.plant), ...brightPlants.map((pot) => pot.plant)),
    actions: [
      { label: 'Match Temp (22 °C)', id: 'match-temp' },
      { label: 'Run 7-Day Trial', id: 'run-week' },
    ],
    animate,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildTechnology(level) {
  const tier = tierOf(level);
  if (tier === 0) {
    // Easy: 8-bit Pixel Arcade — click pads in exact algorithm order: Open -> Type -> Send!
    const order = ['open', 'type', 'send'];
    const labels = ['1. Open Chat', '2. Type Message', '3. Press Send'];
    const pads = [
      tagInteractive(shinyBox(COLORS.mint, -1.5, 0.72, 0, 1.0, 1.2, 0.4, 0.3), 'send', 'Click: Press Send'),
      tagInteractive(shinyBox(COLORS.violet, 0, 0.72, 0, 1.0, 1.2, 0.4, 0.3), 'open', 'Click: Open Chat'),
      tagInteractive(shinyBox(COLORS.amber, 1.5, 0.72, 0, 1.0, 1.2, 0.4, 0.3), 'type', 'Click: Type Message'),
    ];
    const orb = shinyBox(COLORS.gold, 0, 1.9, 0.2, 0.28, 0.28, 0.28, 1.0);
    const state = {
      stepIdx: 0,
      solved: false,
      mistakes: 0,
      feedback: 'Scrambled 8-bit algorithm! Run steps in exact order: Open → Type → Send.',
      tone: 'info',
    };

    function reset() {
      state.stepIdx = 0;
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'Scrambled 8-bit algorithm! Run steps in exact order: Open → Type → Send.';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      const expected = order[state.stepIdx];
      if (action === expected) {
        state.stepIdx += 1;
        if (state.stepIdx === 3) {
          state.solved = true;
          state.feedback = 'Algorithm executed in exact order! Message sent!';
          state.tone = 'win';
          return { event: 'win' };
        }
        state.feedback = `Nice! Next step: ${labels[state.stepIdx]}.`;
        state.tone = 'info';
        return { event: 'step' };
      }
      state.mistakes += 1;
      state.feedback = `Wrong order! You need "${labels[state.stepIdx]}" next.`;
      state.tone = 'warn';
      return { event: 'mistake' };
    }

    function animate(step, clock = 0, live = false) {
      const progress = live ? state.stepIdx / 3 : step;
      pads.forEach((pad, i) => {
        const done = live ? order.indexOf(pad.userData.hitAction) < state.stepIdx : i <= Math.floor(step * 2);
        pad.position.y = (done ? 1.08 : 0.72) + Math.sin(clock * 3 + i) * 0.04;
      });
      orb.position.set(-1.5 + progress * 3, 1.95 + Math.sin(clock * 5) * 0.1, 0.2);
      orb.rotation.y = clock * 3;
    }

    function getStatus() {
      const progress = state.stepIdx / 3;
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Execute Open → Type → Send in exact algorithm order.',
        readout: `STEP ${state.stepIdx}/3`,
      };
    }

    return {
      model: group(box('#5263a8', 0, 0.14, 0, 4.4, 0.16, 0.9), ...pads, orb),
      actions: [
        { label: 'Press Send', id: 'send' },
        { label: 'Open Chat', id: 'open' },
        { label: 'Type Message', id: 'type' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  if (tier === 1) {
    // Medium: Pixel Conditional Gate — enable Trim Laser, accept "  Hi  " & " ? ", block "   "!
    const drafts = [
      { label: '"   " (3 spaces)', valid: false },
      { label: '"  Hi  "', valid: true },
      { label: '"  ?  "', valid: true },
    ];
    const draftCube = shinyBox(COLORS.amber, -1.2, 0.95, 0, 0.65, 0.65, 0.65, 0.4);
    const trimGate = tagInteractive(ring(COLORS.sky, 0, 0.95, 0, 0.9, 0.07), 'trim', 'Click Trim Laser to arm');
    trimGate.rotation.y = Math.PI / 2;
    const sendPad = tagInteractive(shinyBox(COLORS.mint, 1.55, 0.8, 0, 0.9, 1.2, 0.35, 0.4), 'allow', 'Click SEND gate');

    const state = {
      trimmed: false,
      idx: 0,
      cleared: 0,
      solved: false,
      mistakes: 0,
      feedback: 'Arm the Trim Laser first, then Block spaces-only drafts and Allow real text!',
      tone: 'info',
    };

    function reset() {
      state.trimmed = false;
      state.idx = 0;
      state.cleared = 0;
      state.solved = false;
      state.mistakes = 0;
      state.feedback = 'Arm the Trim Laser first, then Block spaces-only drafts and Allow real text!';
      state.tone = 'info';
    }

    function interact(action) {
      if (action === 'reset') { reset(); return { event: 'reset' }; }
      if (state.solved) return { event: 'none' };
      if (action === 'trim') {
        state.trimmed = true;
        state.feedback = `Trim active! Inspect ${drafts[state.idx].label}: Block or Allow?`;
        state.tone = 'info';
        return { event: 'step' };
      }
      if (!state.trimmed) {
        state.mistakes += 1;
        state.feedback = 'Enable the Trim Spaces Laser before deciding!';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      const item = drafts[state.idx];
      const ok = (action === 'allow' && item.valid) || (action === 'block' && !item.valid);
      if (!ok) {
        state.mistakes += 1;
        state.feedback = item.valid
          ? `${item.label} still has text after trimming — Allow it!`
          : `${item.label} becomes empty after trimming — Block it!`;
        state.tone = 'warn';
        return { event: 'mistake' };
      }
      state.cleared += 1;
      state.idx += 1;
      if (state.cleared >= drafts.length) {
        state.solved = true;
        state.feedback = 'All 3 drafts checked accurately with trim-before-send!';
        state.tone = 'win';
        return { event: 'win' };
      }
      state.feedback = `Correct! Next draft: ${drafts[state.idx].label}`;
      state.tone = 'info';
      return { event: 'step' };
    }

    function animate(step, clock = 0, live = false) {
      const progress = live ? (state.cleared / drafts.length) : step;
      draftCube.position.x = -1.4 + progress * 2.2;
      draftCube.rotation.y = clock * 2;
      trimGate.rotation.x = clock * 1.5;
      const active = live ? state.trimmed : step >= 0.45;
      trimGate.material.color.set(active ? COLORS.mint : COLORS.rose);
      trimGate.material.emissive.set(active ? COLORS.mint : COLORS.rose);
      sendPad.position.y = 0.8 + (active ? 0.15 : 0);
    }

    function getStatus() {
      const progress = (state.trimmed ? 0.25 : 0) + (state.cleared / drafts.length) * 0.75;
      const current = drafts[Math.min(drafts.length - 1, state.idx)];
      return {
        progress,
        solved: state.solved,
        score: calculateScore(level, progress, state.solved, state.mistakes),
        rank: calculateRank(state.solved, state.mistakes),
        feedback: state.feedback,
        tone: state.tone,
        mission: 'Trim outer spaces and filter 3 incoming drafts accurately.',
        readout: state.solved ? '3/3 FILTERED!' : `DRAFT: ${current.label}`,
      };
    }

    return {
      model: group(box(COLORS.slate, 0, 0.16, 0, 4.4, 0.16, 0.8), draftCube, trimGate, sendPad),
      actions: [
        { label: 'Trim Laser', id: 'trim' },
        { label: 'Block Send', id: 'block' },
        { label: 'Allow Send', id: 'allow' },
      ],
      animate,
      interact,
      reset,
      getStatus,
      hud: () => getStatus(),
    };
  }

  // Hard: Deduplication Server — arm ID-Key Guard, route #17, #18, retry #17, #19 -> store exactly 3!
  const packets = [
    { id: '#17', dup: false },
    { id: '#18', dup: false },
    { id: '#17 (retry)', dup: true },
    { id: '#19', dup: false },
  ];
  const vault = tagInteractive(shinyBox(COLORS.indigo, 1.55, 0.95, 0, 1.15, 1.65, 1.15, 0.3), 'arm-id', 'Click server vault to enable ID guard');
  const shield = ring(COLORS.mint, 1.55, 0.95, 0, 0.95, 0.06);
  const packetBox = shinyBox(COLORS.amber, -1.6, 1.0, 0, 0.56, 0.56, 0.56, 0.5);

  const state = {
    idGuard: false,
    idx: 0,
    saved: 0,
    solved: false,
    mistakes: 0,
    feedback: 'Arm the Unique-ID Guard on the server, then process packets #17, #18, retry #17, #19!',
    tone: 'info',
  };

  function reset() {
    state.idGuard = false;
    state.idx = 0;
    state.saved = 0;
    state.solved = false;
    state.mistakes = 0;
    state.feedback = 'Arm the Unique-ID Guard on the server, then process packets #17, #18, retry #17, #19!';
    state.tone = 'info';
  }

  function interact(action) {
    if (action === 'reset') { reset(); return { event: 'reset' }; }
    if (state.solved) return { event: 'none' };
    if (action === 'arm-id') {
      state.idGuard = true;
      state.feedback = 'Unique-ID Guard ON! Now Save new IDs and Deduplicate retries.';
      state.tone = 'info';
      return { event: 'step' };
    }
    if (!state.idGuard) {
      state.mistakes += 1;
      state.feedback = 'Enable the Unique-ID Guard first so retries won’t duplicate!';
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    const packet = packets[state.idx];
    const ok = (action === 'save' && !packet.dup) || (action === 'dedup' && packet.dup);
    if (!ok) {
      state.mistakes += 1;
      state.feedback = packet.dup
        ? `${packet.id} was already saved! Return the cached receipt (Deduplicate).`
        : `${packet.id} has a brand-new ID — Save it as a new entry!`;
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    if (!packet.dup) state.saved += 1;
    state.idx += 1;
    if (state.idx >= packets.length) {
      state.solved = true;
      state.feedback = 'Exact-once delivery! 4 attempts stored as 3 unique messages.';
      state.tone = 'win';
      return { event: 'win' };
    }
    state.feedback = `Handled ${packet.id}! Next packet: ${packets[state.idx].id}`;
    state.tone = 'info';
    return { event: 'step' };
  }

  function animate(step, clock = 0, live = false) {
    const progress = live ? (state.idx / packets.length) : step;
    packetBox.position.set(-1.6 + progress * 2.3, 1.0 + Math.sin(clock * 4) * 0.1, 0);
    packetBox.rotation.y = clock * 2.5;
    shield.visible = live ? state.idGuard : step >= 0.45;
    shield.rotation.y = clock * 1.8;
  }

  function getStatus() {
    const progress = (state.idGuard ? 0.2 : 0) + (state.idx / packets.length) * 0.8;
    const current = packets[Math.min(packets.length - 1, state.idx)];
    return {
      progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: 'Store unique IDs (#17, #18, #19) and deduplicate retry #17.',
      readout: state.solved ? 'SAVED: 3 UNIQUE IDs' : `INCOMING: ${current.id} · SAVED: ${state.saved}`,
    };
  }

  return {
    model: group(box(COLORS.sky, 0, 0.18, 0, 4.4, 0.16, 0.9), vault, shield, packetBox),
    actions: [
      { label: 'Enable ID Guard', id: 'arm-id' },
      { label: 'Save New ID', id: 'save' },
      { label: 'Deduplicate Retry', id: 'dedup' },
    ],
    animate,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildChecklistPuzzle(level, config) {
  // Clean reusable 3D interactive world builder for multi-step choice/order puzzles
  // with unique topic-specific 3D props, real mistake states, and real win logic!
  const tier = tierOf(level);
  const spec = config[tier];
  const props = spec.buildProps();
  const state = {
    flags: new Set(),
    solved: false,
    mistakes: 0,
    feedback: spec.startHint,
    tone: 'info',
  };

  function reset() {
    state.flags.clear();
    state.solved = false;
    state.mistakes = 0;
    state.feedback = spec.startHint;
    state.tone = 'info';
  }

  function interact(action) {
    if (action === 'reset') { reset(); return { event: 'reset' }; }
    if (state.solved) return { event: 'none' };
    if (spec.traps && spec.traps[action]) {
      state.mistakes += 1;
      state.feedback = spec.traps[action];
      state.tone = 'warn';
      return { event: 'mistake' };
    }
    if (spec.requiredOrder) {
      const nextNeeded = spec.required[state.flags.size];
      if (action !== nextNeeded) {
        state.mistakes += 1;
        state.feedback = spec.orderHint || 'Try the earlier step first!';
        state.tone = 'warn';
        return { event: 'mistake' };
      }
    }
    if (spec.required.includes(action)) {
      state.flags.add(action);
      if (spec.required.every((key) => state.flags.has(key))) {
        state.solved = true;
        state.feedback = spec.winText;
        state.tone = 'win';
        return { event: 'win' };
      }
      state.feedback = spec.progressHint(state.flags);
      state.tone = 'info';
      return { event: 'step' };
    }
    return { event: 'none' };
  }

  function animate(step, clock = 0, live = false) {
    spec.animate(props, step, clock, live, state);
  }

  function getStatus() {
    const progress = state.flags.size / spec.required.length;
    return {
      progress,
      solved: state.solved,
      score: calculateScore(level, progress, state.solved, state.mistakes),
      rank: calculateRank(state.solved, state.mistakes),
      feedback: state.feedback,
      tone: state.tone,
      mission: spec.mission,
      readout: spec.readout(state),
    };
  }

  return {
    model: props.root,
    actions: spec.actions,
    animate,
    interact,
    reset,
    getStatus,
    hud: () => getStatus(),
  };
}

function buildAutism(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Click the glaring lamp and loud speaker to calm the room.',
      startHint: 'Click the bright Lamp and loud Speaker in 3D to reach the Calm Zone.',
      winText: 'Sensory sanctuary balanced! Comfortable light and gentle sound.',
      required: ['dim-lamp', 'calm-sound'],
      traps: { 'force-stay': 'Ignoring sensory overload increases stress! Offer calm adjustments.' },
      progressHint: () => 'One input calmed — adjust the other sensory input too!',
      readout: (puzzle) => `CALM ${Math.round(35 + (puzzle.flags.size / 2) * 65)}%`,
      actions: [
        { label: 'Dim Lamp', id: 'dim-lamp' },
        { label: 'Lower Volume', id: 'calm-sound' },
        { label: 'Ignore Discomfort', id: 'force-stay' },
      ],
      buildProps() {
        const bulb = glowBall(COLORS.gold, -1.5, 1.15, 0, 0.28, 1.0);
        const lamp = tagInteractive(group(cylinder(COLORS.amber, -1.5, 0.16, 0, 0.42, 0.2), beam(COLORS.indigo, [-1.5, 0.26, 0], [-1.5, 1.48, 0], 0.1), cylinder(COLORS.amber, -1.5, 1.38, 0, 0.38, 0.36, 0.58), bulb), 'dim-lamp', 'Click lamp to dim');
        const wave = ring(COLORS.violet, 0, 0.85, 0.45, 0.45, 0.035);
        const speaker = tagInteractive(group(shinyBox(COLORS.violet, 0, 0.82, 0, 0.86, 1.46, 0.62, 0.14), ball(COLORS.indigo, 0, 0.85, 0.33, 0.26), wave), 'calm-sound', 'Click speaker to soften');
        const fabrics = group(...Array.from({ length: 5 }, (_, i) => shinyBox(i % 2 ? COLORS.mint : COLORS.rose, 1.5, 0.3 + i * 0.16, 0, 1.05, 0.12, 0.55, 0.1)));
        return { root: group(lamp, speaker, fabrics), bulb, speaker, wave, fabrics };
      },
      animate(props, step, clock, live, puzzle) {
        const dim = live ? puzzle.flags.has('dim-lamp') : step >= 0.45;
        const quiet = live ? puzzle.flags.has('calm-sound') : step >= 0.85;
        props.bulb.scale.setScalar(dim ? 0.42 : 1.05 + Math.sin(clock * 4) * 0.08);
        props.speaker.scale.setScalar(quiet ? 0.72 : 1);
        props.wave.scale.setScalar(0.55 + ((clock * (quiet ? 0.5 : 1.8)) % 1) * (quiet ? 0.4 : 1.1));
        props.fabrics.rotation.y = step * 0.6 + clock * 0.25;
      },
    },
    {
      mission: 'Move Noor’s seat away from the sharp coffee grinder while keeping the music.',
      startHint: 'Click the Quiet Music Table (right) — don’t cancel the outing or blast volume!',
      winText: 'Great match! Quiet seat away from the grinder while still enjoying music.',
      required: ['quiet-seat'],
      traps: {
        'turn-up': 'Turning up music adds more noise and keeps the grinder close!',
        cancel: 'Noor wants to stay for the music — offer a quieter seat first!',
      },
      progressHint: () => 'Select the quiet seat near the music!',
      readout: (puzzle) => puzzle.solved ? 'QUIET SEAT · MUSIC KEPT!' : 'NEAR LOUD GRINDER',
      actions: [
        { label: 'Quiet Music Seat', id: 'quiet-seat' },
        { label: 'Turn Up Music', id: 'turn-up' },
        { label: 'Cancel Outing', id: 'cancel' },
      ],
      buildProps() {
        const counter = shinyBox(COLORS.soil, -1.65, 0.45, 0, 0.9, 0.9, 2.1, 0.08);
        const grinder = group(cylinder(COLORS.rose, -1.65, 1.15, -0.3, 0.24, 0.54), ring(COLORS.rose, -1.65, 1.25, -0.3, 0.44, 0.035));
        const musicBox = tagInteractive(group(shinyBox(COLORS.mint, 1.55, 0.95, -0.75, 0.55, 0.9, 0.45, 0.25), glowBall(COLORS.mint, 1.55, 1.6, -0.75, 0.14, 0.9)), 'quiet-seat', 'Click quiet table near music');
        const seat = group(shinyBox(COLORS.violet, 0, 0.35, 0.5, 0.72, 0.14, 0.72, 0.2), glowBall(COLORS.gold, 0, 0.92, 0.5, 0.24, 0.65));
        return { root: group(counter, grinder, musicBox, seat), grinder, seat };
      },
      animate(props, step, clock, live, puzzle) {
        const moved = live ? puzzle.solved : step >= 0.85;
        props.seat.position.x = moved ? 1.35 : (-0.65 + step * 1.4);
        props.grinder.position.x = Math.sin(clock * 20) * 0.035;
      },
    },
    {
      mission: 'Honor Sam’s agreed pause signal with silent applause and written options.',
      startHint: 'Click Silent Applause, then honor the glowing Pause Signal Beacon!',
      winText: 'Flexible plan honored! Sam paused calmly with written choices.',
      required: ['silent', 'pause-beacon'],
      requiredOrder: true,
      orderHint: 'Set up Silent Applause first, then respond to the Pause Beacon!',
      traps: { 'explain-aloud': 'Under stress, Sam may lose speech — don’t require speaking to pause!' },
      progressHint: () => 'Silent applause ready! Now click the Pause Beacon when signaled.',
      readout: (puzzle) => puzzle.solved ? 'PAUSED · WRITTEN OPTIONS' : 'LIVE PRESENTATION STAGE',
      actions: [
        { label: 'Silent Applause', id: 'silent' },
        { label: 'Honor Pause Signal', id: 'pause-beacon' },
        { label: 'Ask to Explain Aloud', id: 'explain-aloud' },
      ],
      buildProps() {
        const deck = shinyBox(COLORS.indigo, 0, 0.22, -0.4, 3.5, 0.42, 1.5, 0.15);
        const beacon = tagInteractive(group(cylinder(COLORS.mint, 0, 0.5, 1.1, 0.42, 0.24), glowBall(COLORS.mint, 0, 0.84, 1.1, 0.22, 1.0)), 'pause-beacon', 'Click to honor pause signal');
        const waves = [-1.2, 0, 1.2].map((x) => tagInteractive(crystal(COLORS.sky, x, 1.3, -0.4, 0.22, 0.85), 'silent', 'Click for silent applause'));
        const spot = glowBall(COLORS.amber, 0, 2.2, -0.4, 0.24, 1.0);
        return { root: group(deck, beacon, spot, ...waves), beacon, waves, spot };
      },
      animate(props, step, clock, live, puzzle) {
        const paused = live ? puzzle.flags.has('pause-beacon') : step >= 0.72;
        props.spot.scale.setScalar(paused ? 0.5 : 1.08 - step * 0.25);
        props.beacon.position.y = paused ? 0.18 : step * 0.14;
        props.waves.forEach((wave, i) => {
          wave.position.y = 1.1 + step * 0.35 + Math.sin(clock * (paused ? 1 : 3.2) + i) * 0.18;
          wave.rotation.y = step + clock * (paused ? 0.4 : 2.2) + i;
        });
      },
    },
  ]);
}

function buildAdhd(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Shrink the huge report task and launch one tiny first action.',
      startHint: 'Trying to finish the whole report at once feels overwhelming — split & launch Step 1!',
      winText: 'Liftoff! Opening the document broke inertia cleanly.',
      required: ['split', 'launch'],
      requiredOrder: true,
      orderHint: 'Break the big goal down first, then launch the tiny First Step!',
      traps: { 'finish-all': 'That’s the giant end goal! Pick a tiny starting action instead.' },
      progressHint: () => 'Task shrunk! Now click the glowing Mint Rocket Card to start!',
      readout: (puzzle) => puzzle.solved ? 'FIRST STEP LAUNCHED!' : 'TASK FEELS HUGE',
      actions: [
        { label: 'Break Down Task', id: 'split' },
        { label: 'Launch: Open Doc', id: 'launch' },
        { label: 'Finish Whole Report', id: 'finish-all' },
      ],
      buildProps() {
        const stack = tagInteractive(group(...[0, 1, 2, 3].map((i) => {
          const card = makeCard(COLORS.violet, -1.25 + i * 0.16, COLORS.snow);
          card.position.set(0, i * 0.18, -i * 0.22);
          return card;
        })), 'split', 'Click stack to break down');
        const rocket = tagInteractive(group(makeCard(COLORS.mint, 1.15), cone(COLORS.amber, 1.15, 1.98, 0, 0.26, 0.48, 16)), 'launch', 'Click rocket to launch 1st step');
        return { root: group(stack, rocket), stack, rocket };
      },
      animate(props, step, clock, live, puzzle) {
        const shrunk = live ? puzzle.flags.has('split') : step >= 0.45;
        const launched = live ? puzzle.flags.has('launch') : step >= 0.85;
        props.stack.scale.setScalar(shrunk ? 0.62 : 1);
        props.rocket.position.set(0, (launched ? 0.65 : step * 0.4) + Math.sin(clock * 3.5) * 0.05, launched ? 0.85 : step * 0.6);
      },
    },
    {
      mission: 'Move hidden decisions outside your head onto a visible desk cue.',
      startHint: 'Click "Write 2 Topics" and "Place Visible Cue" — don’t redesign the whole filing system!',
      winText: 'Decision externalized! Clear visible cue right beside your keyboard.',
      required: ['topics', 'cue'],
      traps: { redesign: 'Redesigning everything adds a brand-new barrier before starting!' },
      progressHint: () => 'Almost there — place the visible cue on the desk!',
      readout: (puzzle) => `${puzzle.flags.size}/2 DECISIONS VISIBLE`,
      actions: [
        { label: 'Write 2 Topics', id: 'topics' },
        { label: 'Place Visible Cue', id: 'cue' },
        { label: 'Redesign Filing System', id: 'redesign' },
      ],
      buildProps() {
        const orbs = [COLORS.violet, COLORS.rose, COLORS.amber].map((color, i) => tagInteractive(crystal(color, (i - 1) * 1.1, 1.45, 0, 0.24, 0.9), 'topics', 'Click orb to externalize topic choice'));
        const desk = shinyBox('#352654', 0, 0.22, 0, 2.8, 0.36, 1.5, 0.14);
        const pad = tagInteractive(shinyBox(COLORS.mint, 0, 0.56, 0.2, 1.1, 0.14, 0.72, 0.45), 'cue', 'Click desk pad to place cue');
        return { root: group(desk, pad, ...orbs), orbs, pad };
      },
      animate(props, step, clock, live, puzzle) {
        const ok = live ? puzzle.flags.has('cue') : step >= 0.55;
        props.orbs.forEach((orb, i) => {
          const angle = clock * (ok ? 0.5 : 1.9) + i * 2.1;
          orb.position.set(Math.cos(angle) * (ok ? 1.5 : 0.9), 1.45 + Math.sin(clock * 2.5 + i) * 0.14, Math.sin(angle) * 0.7);
        });
        props.pad.scale.setScalar(ok ? 1.12 : 0.65 + step * 0.4);
      },
    },
    {
      mission: 'Match meeting loads before comparing Reminder-Only vs Written-Next-Action.',
      startHint: 'Match daily meeting loads FIRST so your 5-day comparison is fair!',
      winText: 'Fair experiment! Matched schedule proves the written next action boosted starts 20% → 80%.',
      required: ['match-load', 'compare'],
      requiredOrder: true,
      orderHint: 'Match meeting loads on comparable days before drawing conclusions!',
      traps: { 'more-reminders': 'Lee already noticed all 5 reminders — the cue wasn’t the problem!' },
      progressHint: () => 'Schedules matched! Now run the 5-day comparison.',
      readout: (puzzle) => puzzle.solved ? 'FAIR TEST: 20% vs 80%' : 'UNMATCHED SCHEDULES',
      actions: [
        { label: 'Match Meeting Load', id: 'match-load' },
        { label: 'Compare 5 Days', id: 'compare' },
        { label: 'Add 3 More Alarms', id: 'more-reminders' },
      ],
      buildProps() {
        const weekA = [1, 0, 0, 0, 0].map((hit, i) => shinyBox(hit ? COLORS.amber : COLORS.slate, -1.6 + i * 0.34, hit ? 0.65 : 0.25, -0.55, 0.24, hit ? 1.1 : 0.3, 0.36, hit ? 0.35 : 0.05));
        const weekB = [1, 1, 1, 0, 1].map((hit, i) => shinyBox(hit ? COLORS.mint : COLORS.slate, 0.3 + i * 0.34, hit ? 0.85 : 0.25, 0.55, 0.24, hit ? 1.5 : 0.3, 0.36, hit ? 0.4 : 0.05));
        const beamBar = tagInteractive(beam(COLORS.violet, [-1.8, 1.85, 0], [1.8, 1.85, 0], 0.09), 'match-load', 'Click beam to match daily load');
        return { root: group(beamBar, ...weekA, ...weekB), beamBar, weekB };
      },
      animate(props, step, clock, live, puzzle) {
        const matched = live ? puzzle.flags.has('match-load') : step >= 0.5;
        const done = live ? puzzle.solved : step >= 0.9;
        props.beamBar.rotation.z = matched ? 0 : 0.2 + Math.sin(clock * 2.4) * 0.04;
        props.weekB.forEach((bar) => { bar.scale.y = done ? 1.05 : 0.35 + step * 0.6; });
      },
    },
  ]);
}

function buildHealthcare(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Pick the 3 cards that build a clear appointment note.',
      startHint: 'Click Concern, Example, and Question cards in 3D — skip waiting until leaving!',
      winText: 'Appointment folio ready to read aloud or show your clinician!',
      required: ['concern', 'example', 'question'],
      traps: { wait: 'Waiting until you leave means less time to talk — write it ahead!' },
      progressHint: (flags) => `${flags.size}/3 note parts added! Pick the remaining helpful card(s).`,
      readout: (puzzle) => `FOLIO: ${puzzle.flags.size}/3 PARTS`,
      actions: [
        { label: '+ Main Concern', id: 'concern' },
        { label: '+ When It Happens', id: 'example' },
        { label: '+ Key Question', id: 'question' },
        { label: 'Wait Until Leaving', id: 'wait' },
      ],
      buildProps() {
        const concernCard = makeCard('#bae3ff', -1.5, COLORS.indigo, 'concern', 'Click: Main Concern');
        const exampleCard = makeCard(COLORS.mint, 0, COLORS.indigo, 'example', 'Click: Example & Time');
        const questionCard = makeCard(COLORS.amber, 1.5, COLORS.indigo, 'question', 'Click: Key Question');
        return { root: group(concernCard, exampleCard, questionCard), cards: [concernCard, exampleCard, questionCard] };
      },
      animate(props, step, clock, live, puzzle) {
        const keys = ['concern', 'example', 'question'];
        props.cards.forEach((card, i) => {
          const isOpen = live ? puzzle.flags.has(keys[i]) : i <= Math.floor(step * 2);
          card.position.z = isOpen ? 0.58 : 0;
          card.position.y = (isOpen ? 0.25 : 0) + Math.sin(clock * 2.5 + i) * 0.04;
        });
      },
    },
    {
      mission: 'Log a specific time pattern (3 nights) plus a written question.',
      startHint: 'Click the 3-Night Timeline and Written Question — avoid vague "I feel different".',
      winText: 'Clear timeline + question gives the clinician actionable details!',
      required: ['timeline', 'question'],
      traps: { vague: '"I feel different" leaves out when it happened and what you want to ask!' },
      progressHint: () => 'Good! Now add your specific question and preferred format.',
      readout: (puzzle) => `${puzzle.flags.size}/2 NOTE SECTIONS`,
      actions: [
        { label: 'Log 3 Nights', id: 'timeline' },
        { label: 'Add Clear Question', id: 'question' },
        { label: '"I feel different"', id: 'vague' },
      ],
      buildProps() {
        const bar = beam(COLORS.sky, [-1.9, 0.45, 0], [1.9, 0.45, 0], 0.12);
        const events = [-1.1, -0.2, 0.85].map((x) => tagInteractive(glowBall(COLORS.rose, x, 0.88, 0, 0.2, 0.9), 'timeline', 'Click to log 3 nights'));
        const note = makeCard(COLORS.mint, 0, COLORS.indigo, 'question', 'Click to add written question');
        note.position.set(0, 0.15, -0.95);
        return { root: group(bar, note, ...events), events, note };
      },
      animate(props, step, clock, live, puzzle) {
        const logged = live ? puzzle.flags.has('timeline') : step >= 0.4;
        const asked = live ? puzzle.flags.has('question') : step >= 0.8;
        props.events.forEach((eventMarker, i) => { eventMarker.scale.setScalar(logged ? 1.15 : 0.55); eventMarker.position.y = (logged ? 0.95 : 0.52) + Math.sin(clock * 3 + i) * 0.06; });
        props.note.position.z = asked ? -0.25 : -1.0;
      },
    },
    {
      mission: 'Resolve conflicting follow-up instructions by confirming responsibility in writing.',
      startHint: 'Paper says clinic calls; memory says you book. Show BOTH and confirm in writing!',
      winText: 'Conflict resolved! Written confirmation clarifies who books and when.',
      required: ['compare', 'confirm'],
      requiredOrder: true,
      orderHint: 'Show both conflicting versions first, then confirm the plan in writing!',
      traps: { guess: 'Memory alone can’t settle two conflicting instructions!' },
      progressHint: () => 'Both versions shown! Now confirm responsibility in writing.',
      readout: (puzzle) => puzzle.solved ? 'WRITTEN PLAN CONFIRMED' : 'CONFLICT UNRESOLVED',
      actions: [
        { label: 'Show Both Versions', id: 'compare' },
        { label: 'Confirm in Writing', id: 'confirm' },
        { label: 'Trust Memory Only', id: 'guess' },
      ],
      buildProps() {
        const leftPlan = makeCard(COLORS.amber, -1.35, COLORS.indigo, 'compare', 'Click to compare both');
        const rightPlan = makeCard(COLORS.rose, 1.35, COLORS.indigo, 'compare', 'Click to compare both');
        const ok = makeCard(COLORS.mint, 0, COLORS.indigo, 'confirm', 'Click to confirm in writing');
        return { root: group(leftPlan, rightPlan, ok), leftPlan, rightPlan, ok };
      },
      animate(props, step, clock, live, puzzle) {
        const compared = live ? puzzle.flags.has('compare') : step >= 0.45;
        const done = live ? puzzle.solved : step >= 0.85;
        props.leftPlan.position.x = compared ? 0.7 : 0;
        props.rightPlan.position.x = compared ? -0.7 : 0;
        props.ok.visible = compared || done;
        props.ok.position.z = done ? 0.6 : -0.25;
      },
    },
  ]);
}

function buildPhilosophy(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Connect a checkable, relevant reason to the claim.',
      startHint: 'Which marble stone supports staying open evenings? Click Strong Survey!',
      winText: 'Solid marble bridge! Survey evidence connects directly to the claim.',
      required: ['survey'],
      traps: { door: 'The blue door can be checked, but it says nothing about evening hours!' },
      progressHint: () => 'Pick the relevant checkable reason!',
      readout: (puzzle) => puzzle.solved ? 'STRONG BRIDGE BUILT!' : 'CHOOSE EVIDENCE',
      actions: [
        { label: 'Evening Survey', id: 'survey' },
        { label: 'Blue Door Color', id: 'door' },
      ],
      buildProps() {
        const reason = makeCard(COLORS.amber, -1.55, COLORS.indigo, 'survey', 'Click: Evening Survey');
        const claim = makeCard(COLORS.violet, 1.55, COLORS.snow);
        const bridge = shinyBox(COLORS.gold, 0, 0.92, 0, 1.95, 0.22, 0.36, 0.35);
        return { root: group(reason, claim, bridge), claim, bridge };
      },
      animate(props, step, clock, live, puzzle) {
        const ok = live ? puzzle.solved : step >= 0.8;
        props.bridge.scale.x = ok ? 1 : 0.18 + step * 0.65;
        props.claim.position.y = (ok ? 0 : 0.45 * (1 - step)) + Math.sin(clock * 2.4) * 0.04;
      },
    },
    {
      mission: 'Drop the hidden assumption keystone into the center gap.',
      startHint: 'What must ALSO be true for "full at noon" to justify permanent expansion?',
      winText: 'Keystone locked! Naming the hidden assumption tells you what to test next.',
      required: ['assumption'],
      traps: { wood: 'Whether desks are made of wood has nothing to do with demand!' },
      progressHint: () => 'Drop the missing assumption keystone!',
      readout: (puzzle) => puzzle.solved ? 'ASSUMPTION LOCKED!' : 'GAP IN ARGUMENT',
      actions: [
        { label: 'Shortage Happens Often', id: 'assumption' },
        { label: 'Desks Are Wood', id: 'wood' },
      ],
      buildProps() {
        const reason = makeCard(COLORS.amber, -1.55);
        const claim = makeCard(COLORS.violet, 1.55, COLORS.snow);
        const keystone = tagInteractive(crystal(COLORS.gold, 0, 1.9, 0, 0.34, 0.9), 'assumption', 'Click keystone to drop into gap');
        return { root: group(reason, claim, keystone), keystone };
      },
      animate(props, step, clock, live, puzzle) {
        const ok = live ? puzzle.solved : step >= 0.72;
        props.keystone.position.y = ok ? 0.95 : 1.95 - step * 0.7 + Math.sin(clock * 3) * 0.08;
        props.keystone.rotation.y = step + clock * 1.8;
      },
    },
    {
      mission: 'Include missing community voices and pilot both schedules fairly.',
      startHint: 'Afternoon survey missed weekend workers! Click Missing Voices, then Run Fair Pilot.',
      winText: 'Balanced evidence and values! Now both schedules are fairly tested.',
      required: ['voices', 'pilot'],
      requiredOrder: true,
      orderHint: 'Acknowledge who the afternoon sample missed first, then pilot both!',
      traps: { force: 'An afternoon sample alone cannot prove weekend hours have no value!' },
      progressHint: () => 'Missing voices included! Now run a fair two-schedule pilot.',
      readout: (puzzle) => puzzle.solved ? 'FAIR PILOT BALANCED!' : 'BIASED SAMPLE',
      actions: [
        { label: 'Include Missing Voices', id: 'voices' },
        { label: 'Pilot Both Schedules', id: 'pilot' },
        { label: 'Must Choose Evenings', id: 'force' },
      ],
      buildProps() {
        const pivot = cone(COLORS.indigo, 0, 0.45, 0, 0.35, 0.85, 16);
        const bar = shinyBox(COLORS.gold, 0, 0.9, 0, 3.3, 0.14, 0.3, 0.25);
        const left = [-1.4, -1.1, -0.8].map((x) => glowBall(COLORS.amber, x, 1.25, 0, 0.16, 0.85));
        const right = [0.85, 1.15, 1.45].map((x) => tagInteractive(glowBall(COLORS.sky, x, 1.25, 0, 0.16, 0.75), 'voices', 'Click to include missing voices'));
        const scale = group(bar, ...left, ...right);
        return { root: group(pivot, scale), scale, right };
      },
      animate(props, step, clock, live, puzzle) {
        const voicesIncluded = live ? puzzle.flags.has('voices') : step >= 0.45;
        const balanced = live ? puzzle.solved : step >= 0.85;
        props.right.forEach((weight) => { weight.scale.setScalar(voicesIncluded ? 1 : 0.4); });
        props.scale.rotation.z = (balanced ? 0 : 0.24) + Math.sin(clock * 2.4) * 0.03;
      },
    },
  ]);
}

function buildEducation(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Close your notes, recall from memory, then reopen to check.',
      startHint: 'Step 1: Close the notebook BEFORE trying to recall!',
      winText: 'Retrieval practice complete! Trying before peeking strengthens memory.',
      required: ['close', 'recall', 'check'],
      requiredOrder: true,
      orderHint: 'Follow the sequence: 1. Close notes → 2. Recall → 3. Open & Check!',
      traps: { copy: 'Reading and copying keeps the answer visible — try closing notes first!' },
      progressHint: (flags) => flags.size === 1 ? 'Notes closed! Now click Recall from Memory.' : 'Idea recalled! Now reopen the notebook to check.',
      readout: (puzzle) => `RETRIEVAL ${puzzle.flags.size}/3`,
      actions: [
        { label: '1. Close Notes', id: 'close' },
        { label: '2. Recall Idea', id: 'recall' },
        { label: '3. Open & Check', id: 'check' },
        { label: 'Copy Visible Answer', id: 'copy' },
      ],
      buildProps() {
        const pages = texturedBox('paper', COLORS.snow, '#8ea9d4', 0, 0.74, 0, 1.62, 0.1, 1.0);
        const cover = tagInteractive(group(shinyBox(COLORS.rose, 0, 0, -0.52, 1.74, 0.12, 1.06, 0.2)), 'close', 'Click cover to close/open');
        cover.position.set(0, 0.82, 0.52);
        const spark = tagInteractive(crystal(COLORS.gold, 0, 1.65, 0, 0.24, 1.0), 'recall', 'Click spark to recall');
        return { root: group(shinyBox(COLORS.indigo, 0, 0.5, 0, 1.76, 0.42, 1.08, 0.12), pages, cover, spark), cover, spark };
      },
      animate(props, step, clock, live, puzzle) {
        const openValue = live ? (puzzle.flags.has('check') ? 1 : puzzle.flags.has('close') ? 0 : 0.85) : step;
        props.cover.rotation.x = Math.PI * 0.86 * openValue;
        props.spark.position.y = 1.5 + Math.sin(clock * 3.5) * 0.14;
        props.spark.rotation.y = clock * 2.4;
      },
    },
    {
      mission: 'Hide the card, spot one missing detail, and test a fresh example.',
      startHint: 'Flip the flashcard face-down, patch the missed detail, then test a fresh example!',
      winText: 'Recall + correction + fresh attempt mastered!',
      required: ['flip', 'patch', 'fresh'],
      requiredOrder: true,
      orderHint: 'Flip face-down → Patch gap → Try fresh example!',
      traps: { highlight: 'Highlighting helps locate text later, not test retrieval from memory!' },
      progressHint: (flags) => flags.size === 1 ? 'Good! Now click the Gold Crystal to patch the difference.' : 'Patched! Now test a fresh example.',
      readout: (puzzle) => `LOOP ${puzzle.flags.size}/3`,
      actions: [
        { label: '1. Hide & Recall', id: 'flip' },
        { label: '2. Patch Gap', id: 'patch' },
        { label: '3. Fresh Example', id: 'fresh' },
        { label: 'Just Highlight', id: 'highlight' },
      ],
      buildProps() {
        const card = tagInteractive(group(shinyBox(COLORS.violet, 0, 1.0, 0, 1.75, 1.15, 0.12, 0.18), shinyBox(COLORS.mint, 0, 1.0, -0.08, 1.55, 0.95, 0.06, 0.3)), 'flip', 'Click flashcard to flip');
        const patch = tagInteractive(crystal(COLORS.gold, 0, 1.85, 0.25, 0.22, 0.95), 'patch', 'Click crystal to patch gap');
        return { root: group(card, patch), card, patch };
      },
      animate(props, step, clock, live, puzzle) {
        const flipped = live ? puzzle.flags.has('flip') : step >= 0.45;
        const patched = live ? puzzle.flags.has('patch') : step >= 0.85;
        props.card.rotation.y = (flipped ? Math.PI : 0) + Math.sin(clock * 2) * 0.06;
        props.patch.position.y = (patched ? 1.3 : 1.85) + Math.sin(clock * 3) * 0.08;
      },
    },
    {
      mission: 'Choose the question that truly tests Transfer to an unfamiliar problem.',
      startHint: 'Which challenge tests applying evaporation somewhere brand new?',
      winText: 'Transfer unlocked! Explaining laundry drying in wind applies the principle anew.',
      required: ['transfer'],
      traps: {
        spell: 'Spelling tests another skill, not transfer!',
        repeat: 'Repeating yesterday’s exact wording only tests recall, not transfer!',
      },
      progressHint: () => 'Choose the unfamiliar real-world application!',
      readout: (puzzle) => puzzle.solved ? 'TRANSFER BRIDGE CROSSED!' : 'PICK TRANSFER TASK',
      actions: [
        { label: 'Laundry in Moving Air', id: 'transfer' },
        { label: 'Repeat Definition', id: 'repeat' },
        { label: 'Spell Evaporation', id: 'spell' },
      ],
      buildProps() {
        const roseTower = shinyBox(COLORS.rose, -1.2, 0.7, -0.35, 0.45, 1.4, 0.45, 0.2);
        const mintTower = shinyBox(COLORS.mint, 0.2, 0.65, 0.35, 0.45, 1.3, 0.45, 0.25);
        const island = tagInteractive(group(shinyBox(COLORS.gold, 1.65, 0.95, 0.35, 0.58, 0.58, 0.58, 0.4), crystal(COLORS.gold, 1.65, 1.55, 0.35, 0.2, 1.0)), 'transfer', 'Click Transfer Island');
        const bridge = beam(COLORS.sky, [0.2, 0.95, 0.35], [1.65, 0.95, 0.35], 0.1);
        return { root: group(roseTower, mintTower, bridge, island), bridge, island };
      },
      animate(props, step, clock, live, puzzle) {
        const ok = live ? puzzle.solved : step >= 0.8;
        props.bridge.visible = ok;
        props.island.scale.setScalar(ok ? 1.15 : 0.55 + step * 0.45);
        props.island.children[1].rotation.y = step * 1.2 + clock * 3;
      },
    },
  ]);
}

function buildColorVision(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Test grayscale, then add distinct shapes & labels so signals stay clear.',
      startHint: 'Turn ON Grayscale Test first — see how color dots blend, then Add Distinct Shapes!',
      winText: 'Readable in full color AND grayscale thanks to distinct shapes & labels!',
      required: ['gray', 'shapes'],
      requiredOrder: true,
      orderHint: 'Turn on Grayscale Test first to see the problem!',
      traps: { brighten: 'Brighter colors still collapse to similar shades of gray!' },
      progressHint: () => 'See how identical the dots look in gray? Now click Add Distinct Shapes!',
      readout: (puzzle) => puzzle.solved ? 'GRAYSCALE AUDIT: PASS!' : puzzle.flags.has('gray') ? 'GRAYSCALE ON' : 'COLOR ONLY',
      actions: [
        { label: '1. Grayscale Test', id: 'gray' },
        { label: '2. Distinct Shapes', id: 'shapes' },
        { label: 'Brighten Dots Only', id: 'brighten' },
      ],
      buildProps() {
        const base = cylinder(COLORS.slate, 0, 0.05, 0, 2.1, 0.1);
        const orb = ball('#e15c6d', -1.35, 0.62, 0, 0.5);
        const cube = tagInteractive(shinyBox('#44b383', 0, 0.62, 0, 0.92, 0.92, 0.92, 0.14), 'shapes', 'Click to verify shapes');
        const pyramid = cone('#e39c43', 1.35, 0.65, 0, 0.55, 1.08, 16);
        return { root: group(base, orb, cube, pyramid), shapes: [orb, cube, pyramid], colors: ['#e15c6d', '#44b383', '#e39c43'] };
      },
      animate(props, step, clock, live, puzzle) {
        const gray = live ? puzzle.flags.has('gray') : step >= 0.45;
        const distinct = live ? puzzle.flags.has('shapes') : step >= 0.85;
        props.shapes.forEach((shape, i) => {
          shape.material.color.set(gray ? '#858f9f' : props.colors[i]);
          shape.position.y = (distinct ? 0.62 + i * 0.2 : 0.62) + Math.sin(clock * 2.5 + i) * 0.04;
        });
        props.shapes[1].rotation.y = step * 1.3 + clock * 0.6;
      },
    },
    {
      mission: 'Make the 3×3 booking calendar unmistakable in grayscale.',
      startHint: 'Run Grayscale Audit, then stamp unique Free / Booked / Wait 3D icons!',
      winText: 'Every calendar tile is now unmistakable with or without color!',
      required: ['gray', 'icons'],
      requiredOrder: true,
      orderHint: 'Switch to Grayscale first to inspect the calendar!',
      traps: { key: 'A color-only key still forces the reader to match hues!' },
      progressHint: () => 'All tiles look gray! Click Stamp 3D Icons & Labels.',
      readout: (puzzle) => puzzle.solved ? 'CALENDAR AUDIT: PASS!' : 'NEEDS TEXT/ICONS',
      actions: [
        { label: '1. Grayscale View', id: 'gray' },
        { label: '2. Stamp Icons', id: 'icons' },
        { label: 'Color Key Only', id: 'key' },
      ],
      buildProps() {
        const palette = ['#44b383', '#e15c6d', '#e5a93c'];
        const tiles = [];
        const icons = [];
        for (let i = 0; i < 9; i++) {
          const row = Math.floor(i / 3) - 1;
          const column = (i % 3) - 1;
          const kind = i % 3;
          const tile = tagInteractive(shinyBox(palette[kind], column * 1.05, 0.2, row * 1.05, 0.86, 0.22, 0.86, 0.14), 'icons', 'Click grid to stamp icons');
          const icon = kind === 0
            ? crystal(COLORS.snow, column * 1.05, 0.56, row * 1.05, 0.16, 0.7)
            : kind === 1
              ? cylinder(COLORS.snow, column * 1.05, 0.52, row * 1.05, 0.16, 0.14)
              : cone(COLORS.snow, column * 1.05, 0.56, row * 1.05, 0.16, 0.34, 12);
          tiles.push({ tile, kind });
          icons.push(icon);
        }
        return { root: group(...tiles.map((tItem) => tItem.tile), ...icons), tiles, icons, palette };
      },
      animate(props, step, clock, live, puzzle) {
        const gray = live ? puzzle.flags.has('gray') : step >= 0.45;
        const stamped = live ? puzzle.flags.has('icons') : step >= 0.8;
        props.tiles.forEach(({ tile, kind }) => { tile.material.color.set(gray ? '#7e8796' : props.palette[kind]); });
        props.icons.forEach((icon, i) => { icon.visible = stamped; icon.rotation.y = clock * 1.8 + i; });
      },
    },
    {
      mission: 'Prevent readers from swapping two crossing bus-route lines.',
      startHint: 'Audit in Grayscale, then add repeating Sphere vs Triangle markers & endpoint labels!',
      winText: 'Crossing chart fixed! Readers can trace either bus route past the intersection.',
      required: ['gray', 'markers'],
      requiredOrder: true,
      orderHint: 'Switch to Grayscale first to see the crossing ambiguity!',
      traps: { darken: 'Darkening both lines still leaves them indistinguishable where they cross!' },
      progressHint: () => 'Hard to trace after the crossing! Add Distinct Point Markers.',
      readout: (puzzle) => puzzle.solved ? 'CROSSING TRACEABLE!' : 'LINES SWAP AT CROSSING',
      actions: [
        { label: '1. Grayscale Audit', id: 'gray' },
        { label: '2. Distinct Markers', id: 'markers' },
        { label: 'Darken Both Lines', id: 'darken' },
      ],
      buildProps() {
        const routeA = [[-1.8, 1.35, -0.2], [0, 0.85, -0.2], [1.8, 0.45, -0.2]];
        const routeB = [[-1.8, 0.45, 0.2], [0, 0.85, 0.2], [1.8, 1.45, 0.2]];
        const routeABeams = routeA.slice(1).map((to, i) => beam('#2f78e8', routeA[i], to, 0.1));
        const routeBBeams = routeB.slice(1).map((to, i) => beam('#e86842', routeB[i], to, 0.08));
        const routeAMarkers = routeA.map((point) => glowBall('#2f78e8', point[0], point[1], point[2], 0.18, 0.6));
        const routeBMarkers = routeB.map((point) => cone('#e86842', point[0], point[1], point[2], 0.2, 0.38, 12));
        return { root: group(...routeABeams, ...routeBBeams, ...routeAMarkers, ...routeBMarkers), routeABeams, routeBBeams, routeAMarkers, routeBMarkers };
      },
      animate(props, step, clock, live, puzzle) {
        const gray = live ? puzzle.flags.has('gray') : step >= 0.45;
        const marked = live ? puzzle.flags.has('markers') : step >= 0.8;
        for (const routeBeam of props.routeABeams) routeBeam.material.color.set(gray ? '#6e788a' : '#2f78e8');
        for (const routeBeam of props.routeBBeams) routeBeam.material.color.set(gray ? '#9098a8' : '#e86842');
        props.routeAMarkers.forEach((marker) => { marker.visible = marked; });
        props.routeBMarkers.forEach((marker, i) => { marker.visible = marked; marker.rotation.y = clock * 2 + i; });
      },
    },
  ]);
}

function buildHearingAccess(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Give the participant visual ways to follow and reply (Captions + Room Chat).',
      startHint: 'Click Live Captions and Room Chat — turning up volume alone won’t solve it!',
      winText: 'Accessible call! Everyone can follow via captions and reply in chat.',
      required: ['captions', 'chat'],
      traps: { volume: 'Volume alone may not help — offer captions and text chat!' },
      progressHint: () => 'One channel active! Enable the second visual channel too.',
      readout: (puzzle) => `CHANNELS: ${puzzle.flags.size}/2`,
      actions: [
        { label: 'Enable Captions', id: 'captions' },
        { label: 'Open Room Chat', id: 'chat' },
        { label: 'Turn Up Volume', id: 'volume' },
      ],
      buildProps() {
        const wave = ring(COLORS.sky, -1.35, 0.75, 0.45, 0.35, 0.035);
        const speaker = group(shinyBox(COLORS.violet, -1.35, 0.72, 0, 0.96, 1.28, 0.75, 0.16), ball(COLORS.indigo, -1.35, 0.72, 0.4, 0.3), wave);
        const captions = makeCard(COLORS.mint, 1.15, COLORS.indigo, 'captions', 'Click for Captions');
        const reply = makeCard(COLORS.amber, 0, COLORS.indigo, 'chat', 'Click for Room Chat');
        return { root: group(speaker, captions, reply), wave, captions, reply };
      },
      animate(props, step, clock, live, puzzle) {
        props.wave.scale.setScalar(0.6 + ((clock * 1.4) % 1) * 1.2);
        const cap = live ? puzzle.flags.has('captions') : step >= 0.35;
        const replied = live ? puzzle.flags.has('chat') : step >= 0.75;
        props.captions.visible = cap;
        props.captions.position.set(0, cap ? 0.35 : 0, cap ? 0.35 : 0);
        props.reply.visible = replied;
        props.reply.scale.setScalar(0.68);
        props.reply.position.set(0, 0.15 + Math.sin(clock * 3) * 0.05, 0.78);
      },
    },
    {
      mission: 'Add a pause and check chat before the study group moves on.',
      startHint: 'The group moves too fast! Click Pause & Check Chat so typed answers count.',
      winText: 'Inclusive pace! Typed replies are now read before every group decision.',
      required: ['pause-chat'],
      traps: { bigger: 'Larger captions alone still leave zero time to finish typing a reply!' },
      progressHint: () => 'Pause before moving on so chat replies arrive!',
      readout: (puzzle) => puzzle.solved ? 'PAUSED · CHAT READ!' : 'GROUP TOO FAST',
      actions: [
        { label: 'Pause & Check Chat', id: 'pause-chat' },
        { label: 'Bigger Captions Only', id: 'bigger' },
      ],
      buildProps() {
        const table = cylinder(COLORS.indigo, 0, 0.36, 0, 1.35, 0.22);
        const seats = [0, 1, 2, 3].map((i) => {
          const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
          return glowBall(i === 2 ? COLORS.mint : COLORS.sky, Math.cos(angle) * 1.65, 0.78, Math.sin(angle) * 1.65, 0.26, 0.65);
        });
        const beacon = tagInteractive(crystal(COLORS.gold, 0, 1.15, 0, 0.26, 1.0), 'pause-chat', 'Click center beacon to pause for chat');
        return { root: group(table, beacon, ...seats), seats, beacon };
      },
      animate(props, step, clock, live, puzzle) {
        const ok = live ? puzzle.solved : step >= 0.8;
        props.beacon.scale.setScalar(ok ? 1.25 : 0.72 + step * 0.35);
        props.beacon.rotation.y = step * 1.4 + clock * (ok ? 1 : 3.4);
        props.seats.forEach((seat, i) => { seat.position.y = (ok && i === 2 ? 1.1 : 0.78 + step * 0.1) + Math.sin(clock * 2.5 + i) * 0.04; });
      },
    },
    {
      mission: 'Pause the live demo, fix the "50" → "15 cm" caption error, then sync all 3 channels.',
      startHint: '1) Pause demo, 2) Click the red Caption Card to fix "50" → "15 cm", 3) Sync!',
      winText: 'All 3 channels (Demo, Interpreter, Corrected Captions) cleanly aligned!',
      required: ['pause', 'fix', 'sync'],
      requiredOrder: true,
      orderHint: 'Pause movement first, fix the caption mismatch, then sync!',
      traps: { faster: 'Speeding up slides steals visual attention from the interpreter!' },
      progressHint: (flags) => flags.size === 1 ? 'Paused! Now click the red Caption Card to correct "50" → "15 cm".' : 'Caption fixed! Now click Sync Channels.',
      readout: (puzzle) => puzzle.solved ? 'SYNCED: 15 cm!' : 'MISMATCH: "50" vs "15 cm"',
      actions: [
        { label: '1. Pause Demo', id: 'pause' },
        { label: '2. Fix "50"→"15 cm"', id: 'fix' },
        { label: '3. Sync Channels', id: 'sync' },
        { label: 'Faster Slides', id: 'faster' },
      ],
      buildProps() {
        const demo = makeCard(COLORS.violet, -1.65, COLORS.indigo, 'pause', 'Click to pause demo');
        const interp = makeCard(COLORS.sky, 0);
        const cap = makeCard(COLORS.rose, 1.65, COLORS.indigo, 'fix', 'Click to fix caption');
        const syncRing = tagInteractive(ring(COLORS.mint, 0, 1.95, 0, 1.68, 0.045), 'sync', 'Click ring to sync');
        syncRing.rotation.x = Math.PI / 2;
        return { root: group(demo, interp, cap, syncRing), demo, cap, syncRing };
      },
      animate(props, step, clock, live, puzzle) {
        const paused = live ? puzzle.flags.has('pause') : step >= 0.45;
        const fixed = live ? puzzle.flags.has('fix') : step >= 0.8;
        props.cap.children[0].material.color.set(fixed ? COLORS.mint : COLORS.rose);
        props.cap.children[0].material.emissive.set(fixed ? COLORS.mint : COLORS.rose);
        props.demo.position.y = paused ? 0.18 : step * 0.35 + Math.sin(clock * 5) * 0.22;
        props.syncRing.scale.setScalar(fixed ? 1 : 0.65);
        props.syncRing.rotation.z = step + clock * (fixed ? 0.5 : 2.2);
      },
    },
  ]);
}

function buildVisionAccess(level) {
  return buildChecklistPuzzle(level, [
    {
      mission: 'Add a text summary and clear keyboard route (not just brighter colors).',
      startHint: 'Click Add Text Summary and Keyboard Route to guide the beacon around the obstacle!',
      winText: 'Accessible design! Screen readers and keyboard users get full trend & navigation.',
      required: ['summary', 'route'],
      traps: { bright: 'A brighter color alone doesn’t give a screen reader the chart trend!' },
      progressHint: () => 'Nice! Now complete the second access control.',
      readout: (puzzle) => `ACCESS ${puzzle.flags.size}/2`,
      actions: [
        { label: 'Add Text Summary', id: 'summary' },
        { label: 'Keyboard Focus Path', id: 'route' },
        { label: 'Brighter Color Only', id: 'bright' },
      ],
      buildProps() {
        const route = [[-1.65, 0.14, -0.62], [-0.45, 0.14, -0.62], [-0.45, 0.14, 0.62], [1.45, 0.14, 0.62]];
        const guide = tagInteractive(glowBall(COLORS.gold, -1.65, 0.36, -0.62, 0.24, 0.95), 'route', 'Click to advance keyboard focus');
        const focus = ring(COLORS.mint, -1.65, 0.2, -0.62, 0.42, 0.04);
        focus.rotation.x = Math.PI / 2;
        return { root: group(guide, focus, ...route.slice(1).map((to, i) => beam(COLORS.mint, route[i], to, 0.22)), shinyBox(COLORS.violet, 0.55, 0.48, -0.6, 0.76, 0.92, 0.7, 0.15)), route, guide, focus };
      },
      animate(props, step, clock, live, puzzle) {
        const progress = live ? (puzzle.flags.size / 2) : step;
        const segment = Math.min(2, Math.floor(progress * 3));
        const fraction = progress === 1 ? 1 : (progress * 3) % 1;
        const x = props.route[segment][0] + (props.route[segment + 1][0] - props.route[segment][0]) * fraction;
        const z = props.route[segment][2] + (props.route[segment + 1][2] - props.route[segment][2]) * fraction;
        props.guide.position.set(x, 0.36 + Math.sin(clock * 3.5) * 0.04, z);
        props.focus.position.set(x, 0.2, z);
      },
    },
    {
      mission: 'Click the task-essential feature (Left Ramp) for useful alt-text.',
      startHint: 'A visitor needs to find the wheelchair ramp — click the Ramp, not decorative bricks!',
      winText: 'Concise, useful alt-text: "Ramp begins to the left of the main steps."',
      required: ['ramp'],
      traps: { brick: 'Brick color is decorative here — describe where the ramp begins!' },
      progressHint: () => 'Click the green wheelchair ramp on the left!',
      readout: (puzzle) => puzzle.solved ? '"RAMP LEFT OF STEPS"' : 'CHOOSE KEY FEATURE',
      actions: [
        { label: 'Describe Left Ramp', id: 'ramp' },
        { label: 'Describe Brick Color', id: 'brick' },
      ],
      buildProps() {
        const steps = [0, 1, 2].map((i) => box(COLORS.slate, 0.55, 0.14 + i * 0.22, 0.3 - i * 0.32, 1.6, 0.2, 0.45));
        const ramp = tagInteractive(shinyBox(COLORS.mint, -1.05, 0.44, -0.05, 0.85, 0.14, 1.75, 0.4), 'ramp', 'Click wheelchair ramp');
        ramp.rotation.x = 0.36;
        const decor = [tagInteractive(cylinder(COLORS.rose, 1.55, 0.65, 0.45, 0.16, 1.2), 'brick', 'Decorative pillar'), tagInteractive(cylinder(COLORS.rose, 1.55, 0.65, -0.55, 0.16, 1.2), 'brick', 'Decorative pillar')];
        const beacon = glowBall(COLORS.gold, -1.05, 1.1, 0.4, 0.2, 1.0);
        return { root: group(...steps, ramp, ...decor, beacon), decor, beacon };
      },
      animate(props, step, clock, live, puzzle) {
        const ok = live ? puzzle.solved : step >= 0.5;
        for (const decoration of props.decor) decoration.scale.setScalar(ok ? 0.5 : 1 - step * 0.45);
        props.beacon.position.set(-1.05, 0.9 + step * 0.4 + Math.sin(clock * 3.5) * 0.08, 0.55 - step * 0.9);
      },
    },
    {
      mission: 'Move keyboard focus to March and sync the accessible table + live announcement.',
      startHint: 'Step 1: Tab to March (42 mm), Step 2: Update Table & Announce Result (keep focus)!',
      winText: 'Synced! Focus stayed on March while table and live region announced "March, 42 mm".',
      required: ['tab-mar', 'sync-table'],
      requiredOrder: true,
      orderHint: 'Select March with keyboard focus first, then sync the table & announcement!',
      traps: { jump: 'Jumping focus back to the top interrupts magnifier & keyboard users!' },
      progressHint: () => 'March selected! Now update the accessible table & announce.',
      readout: (puzzle) => puzzle.solved ? 'MAR · 42 mm (SYNCED)' : puzzle.flags.has('tab-mar') ? 'MAR FOCUSED · STALE TABLE' : 'FEB · 28 mm',
      actions: [
        { label: '1. Tab to March', id: 'tab-mar' },
        { label: '2. Sync Table & Announce', id: 'sync-table' },
        { label: 'Jump Focus to Top', id: 'jump' },
      ],
      buildProps() {
        const bars = [
          shinyBox(COLORS.sky, -1.35, 0.45, 0, 0.55, 0.9, 0.55, 0.22),
          tagInteractive(shinyBox(COLORS.sky, -0.45, 0.72, 0, 0.55, 1.45, 0.55, 0.22), 'tab-mar', 'Click March bar'),
          shinyBox(COLORS.sky, 0.45, 0.59, 0, 0.55, 1.18, 0.55, 0.22),
        ];
        const focus = ring(COLORS.gold, -1.35, 0.12, 0, 0.46, 0.055);
        focus.rotation.x = Math.PI / 2;
        const table = makeCard(COLORS.mint, 1.55, COLORS.indigo, 'sync-table', 'Click table to sync');
        const wave = ring(COLORS.mint, 1.55, 1.65, 0.18, 0.34, 0.035);
        return { root: group(...bars, focus, table, wave), bars, focus, table, wave };
      },
      animate(props, step, clock, live, puzzle) {
        const focusIndex = live ? (puzzle.flags.has('tab-mar') ? 1 : 0) : Math.min(2, Math.round(step * 2));
        const synced = live ? puzzle.solved : step >= 0.75;
        props.focus.position.set([-1.35, -0.45, 0.45][focusIndex], 0.12, 0);
        props.bars.forEach((bar, i) => {
          bar.material.color.set(i === focusIndex ? COLORS.gold : COLORS.sky);
          bar.material.emissive.set(i === focusIndex ? COLORS.gold : COLORS.sky);
        });
        props.table.position.y = synced ? 0.25 : 0;
        props.wave.visible = synced;
        props.wave.scale.setScalar(0.65 + ((clock * 1.6) % 1) * 0.9);
      },
    },
  ]);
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

let audioContext = null;
function playLabTone(kind, artStyle) {
  if (typeof document === 'undefined' || document.documentElement.hasAttribute('data-quiet-effects')) return;
  const AudioCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtor) return;
  try {
    audioContext ||= new AudioCtor();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = artStyle === 'pixel' || artStyle === 'retro' ? 'square' : 'sine';
    const notes = kind === 'win' ? [523, 659, 784] : kind === 'mistake' ? [220, 175] : [440];
    notes.forEach((frequency, i) => oscillator.frequency.setValueAtTime(frequency, now + i * 0.08));
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + notes.length * 0.09 + 0.12);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + notes.length * 0.09 + 0.14);
  } catch {
    // Audio feedback is optional.
  }
}

export function buildLessonExhibit(id, level = 'easy') {
  const safeLevel = normalizeLevel(level);
  const builder = EXHIBIT_BUILDERS[id] || buildTechnology;
  const built = builder(safeLevel);
  const arena = makeArena(id, safeLevel);
  const root = group(built.model, arena.base);

  function animate(step, clock = 0, options = false) {
    const isLive = typeof options === 'boolean' ? options : Boolean(options?.live);
    const burstValue = typeof options === 'object' && options ? options.burst || 0 : 0;
    built.animate(step, clock, isLive);
    arena.updateArena(clock, burstValue);
  }

  return {
    model: root,
    animate,
    tick: built.tick || (() => null),
    interact: built.interact || (() => ({ event: 'none' })),
    reset: built.reset || (() => {}),
    getStatus: built.getStatus || (() => ({ progress: 0, solved: false, score: 0, rank: '', feedback: '', tone: 'info', mission: '', readout: '' })),
    actions: built.actions || [],
    hud: built.hud || (() => ({ mission: '', readout: '' })),
    theme: arena.art,
    artStyle: arena.art.style,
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
  const exhibit = buildLessonExhibit(lesson.id, level);

  const figure = document.createElement('figure');
  figure.className = 'lesson-lab';
  figure.dataset.labLevel = level;
  figure.dataset.artStyle = exhibit.artStyle;

  const viewport = document.createElement('div');
  viewport.className = 'lesson-lab-viewport';
  viewport.dataset.artStyle = exhibit.artStyle;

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

  const cornerTools = document.createElement('div');
  cornerTools.className = 'lab-corner-tools';

  const hudTopRight = document.createElement('div');
  hudTopRight.className = 'lab-hud-top-right';
  hudTopRight.append(scoreBadge, cornerTools);
  hudTop.append(levelBadge, hudTopRight);

  const hoverPill = document.createElement('div');
  hoverPill.className = 'lab-hover-hint';
  hoverPill.hidden = true;

  const hudBottom = document.createElement('div');
  hudBottom.className = 'lab-hud-bottom';
  const progressTrack = document.createElement('div');
  progressTrack.className = 'lab-progress-track';
  const progressFill = document.createElement('div');
  progressFill.className = 'lab-progress-fill';
  progressTrack.append(progressFill);

  const bottomRow = document.createElement('div');
  bottomRow.className = 'lab-hud-bottom-row';
  const feedbackText = document.createElement('span');
  feedbackText.className = 'lab-mission';
  feedbackText.setAttribute('role', 'status');
  const readoutBadge = document.createElement('span');
  readoutBadge.className = 'lab-readout';
  bottomRow.append(feedbackText, readoutBadge);
  hudBottom.append(progressTrack, bottomRow);

  hud.append(hudTop, hoverPill, hudBottom);
  viewport.append(canvas, hud);

  const gameActions = document.createElement('div');
  gameActions.className = 'lab-game-actions';
  const guide = document.createElement('div');
  guide.className = 'model-guide';
  const steps = lesson.steps || lesson.frames;
  const hint = document.createElement('figcaption');
  hint.textContent = t('Tap a glowing object. Drag to turn or pinch to zoom. Left and right choose actions, Enter plays them. Up and down zoom. W A S D turn. P pauses. Escape moves to controls.');
  hint.id = 'lab-instructions';
  canvas.setAttribute('aria-describedby', hint.id);
  hoverPill.setAttribute('role', 'status');
  figure.append(viewport, gameActions, guide, hint);
  mount.append(figure);

  const view = stage(canvas, {
    size: 8.6 + tier * 0.45,
    angle: 0.3 + tier * 0.08,
    pitch: lesson.id === 'math' && tier < 2 ? 0.8 : 0.46,
    background: exhibit.theme.sky[tier],
    rimColor: exhibit.theme.rim,
    fogDensity: tier === 2 ? 0.022 : 0.008,
    target: [0, 0.85, 0],
    artStyle: exhibit.artStyle,
  });
  view.scene.add(exhibit.model);


  let frameId = 0;
  let burst = 0;
  let clock = 0;
  let lastFrame = performance.now();
  let visible = true;
  let destroyed = false;
  let stepPreview = 0;
  let liveMode = true;

  const resetButton = makeButton('↺', () => {
    liveMode = true;
    exhibit.reset();
    view.resetView();
    refreshHud();
  }, 'lab-icon-btn');
  resetButton.title = t('Restart challenge');
  resetButton.setAttribute('aria-label', t('Restart challenge'));

  const zoomInButton = makeButton('+', () => view.zoom(0.84), 'lab-icon-btn');
  zoomInButton.title = t('Zoom in');
  zoomInButton.setAttribute('aria-label', t('Zoom in'));

  const zoomOutButton = makeButton('−', () => view.zoom(1 / 0.84), 'lab-icon-btn');
  zoomOutButton.title = t('Zoom out');
  zoomOutButton.setAttribute('aria-label', t('Zoom out'));
  cornerTools.append(resetButton, zoomInButton, zoomOutButton);

  function refreshHud() {
    const levelNames = { easy: t('Easy'), medium: t('Medium'), hard: t('Hard') };
    const status = exhibit.getStatus();
    levelBadge.textContent = `${exhibit.theme.label} · ${levelNames[level]}`;
    const rankPart = status.rank ? ` · Rank ${status.rank}` : '';
    scoreBadge.textContent = `${status.score} / ${LEVEL_MAX_SCORE[level]} pts${rankPart}`;
    progressFill.style.width = `${Math.round(clamp01(status.progress) * 100)}%`;
    const message = t(status.feedback || status.mission);
    if (feedbackText.textContent !== message) feedbackText.textContent = message;
    feedbackText.dataset.tone = status.tone || 'info';
    readoutBadge.textContent = status.readout;
    viewport.classList.toggle('is-solved', Boolean(status.solved));
  }

  function dispatchAction(actionId) {
    liveMode = true;
    const outcome = exhibit.interact(actionId);
    if (outcome?.event === 'win') {
      if (!motionIsReduced()) burst = 0.01;
      playLabTone('win', exhibit.artStyle);
    } else if (outcome?.event === 'mistake') {
      playLabTone('mistake', exhibit.artStyle);
      if (!paused && !motionIsReduced()) {
        viewport.classList.remove('is-shake');
        void viewport.offsetWidth;
        viewport.classList.add('is-shake');
      }
    } else if (outcome?.event === 'step') {
      playLabTone('step', exhibit.artStyle);
    }
    refreshHud();
    if (paused || motionIsReduced()) {
      exhibit.animate(stepPreview, clock, true);
      view.render();
    }
  }

  for (const act of exhibit.actions) {
    gameActions.append(makeButton(act.label, () => dispatchAction(act.id), 'lab-action-btn'));
  }
  const replayButton = makeButton('Play Again', () => dispatchAction('reset'), 'lab-replay-btn');
  gameActions.append(replayButton);

  const stepButtons = steps.map((description, index) => {
    const button = makeButton(description, () => {
      liveMode = false;
      stepPreview = steps.length > 1 ? index / (steps.length - 1) : 0;
      stepButtons.forEach((stepButton, i) => stepButton.setAttribute('aria-pressed', String(i === index)));
      exhibit.animate(stepPreview, clock, false);
      view.render();
    }, 'model-step');
    button.dataset.number = String(index + 1);
    button.setAttribute('aria-pressed', String(index === 0));
    guide.append(button);
    return button;
  });

  let selected = 0;
  let paused = false;
  const pause = makeButton('Pause', () => {
    paused = !paused;
    pause.textContent = t(paused ? 'Resume' : 'Pause');
  }, 'lab-icon-btn');
  pause.style.width = 'auto';
  const advance = makeButton('Step', () => {
    paused = true;
    pause.textContent = t('Resume');
    liveMode = true;
    // Timed challenges remain playable without continuous motion.
    const stepSeconds = 0.05;
    for (let i = 0; i < 5; i++) {
      clock += stepSeconds;
      if (exhibit.tick(stepSeconds, clock)?.event) break;
    }
    refreshHud();
    exhibit.animate(stepPreview, clock, true);
    view.render();
  }, 'lab-icon-btn');
  advance.style.width = 'auto';
  advance.title = t('Advance the challenge by a quarter second');
  cornerTools.append(pause, advance);

  // Outline the actual object so colour alone never identifies the target.
  const outline = new THREE.BoxHelper(exhibit.model, 0xffdc39);
  outline.visible = false;
  outline.userData.ownMaterial = true;
  outline.material.depthTest = false;
  outline.renderOrder = 10;
  let highlighted;
  view.scene.add(outline);
  function highlight(object) {
    if (highlighted === object) return;
    highlighted = object;
    outline.visible = Boolean(object);
    if (object) outline.setFromObject(object);
    view.render();
  }
  function chooseAction(direction) {
    const count = exhibit.actions.length;
    if (!count) return;
    selected = (selected + direction + count) % count;
    const action = exhibit.actions[selected];
    hoverPill.textContent = t(action.label);
    hoverPill.hidden = false;
    let target;
    exhibit.model.traverse(node => {
      if (!target && node.userData.hitAction === action.id) target = node;
    });
    highlight(target);
  }

  let startPoint;
  view.canvas.addEventListener('pointerdown', (event) => {
    canvas.focus({ preventScroll: true });
    startPoint = event.isPrimary ? [event.clientX, event.clientY] : undefined;
  });
  view.canvas.addEventListener('pointermove', (event) => {
    if (event.buttons) {
      if (startPoint && Math.hypot(event.clientX - startPoint[0], event.clientY - startPoint[1]) >= 7) startPoint = undefined;
      return;
    }
    const hit = view.pickHit(event.clientX, event.clientY, [exhibit.model]);
    highlight(hit?.hitAction ? hit.object : null);
    if (hit?.hitAction) {
      view.canvas.style.cursor = 'pointer';
      if (hit.hint) {
        hoverPill.textContent = t(hit.hint);
        hoverPill.hidden = false;
      }
    } else {
      view.canvas.style.cursor = 'grab';
      hoverPill.hidden = true;
    }
  });
  view.canvas.addEventListener('pointercancel', () => { startPoint = undefined; });
  view.canvas.addEventListener('pointerleave', () => {
    highlight(null);
    hoverPill.hidden = true;
  });
  view.canvas.addEventListener('pointerup', (event) => {
    if (!startPoint || event.button !== 0) return;
    const distance = Math.hypot(event.clientX - startPoint[0], event.clientY - startPoint[1]);
    startPoint = undefined;
    if (distance >= 7) return;
    const hit = view.pickHit(event.clientX, event.clientY, [exhibit.model]);
    if (hit?.hitAction) dispatchAction(hit.hitAction);
  });

  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const commands = {
      Escape: () => pause.focus(),
      ArrowLeft: () => chooseAction(-1),
      ArrowRight: () => chooseAction(1),
      ArrowUp: () => view.zoom(0.84),
      ArrowDown: () => view.zoom(1 / 0.84),
      a: () => view.turn(-0.2), d: () => view.turn(0.2),
      w: () => view.turn(0, 0.12), s: () => view.turn(0, -0.12),
      r: () => resetButton.click(), p: () => pause.click(),
      Enter: () => activate(), ' ': () => activate(),
    };
    function activate() {
      if (!event.repeat && exhibit.actions[selected]) dispatchAction(exhibit.actions[selected].id);
    }
    if (!Object.hasOwn(commands, event.key)) return;
    event.preventDefault();
    commands[event.key]();
  });

  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => { visible = entries[0]?.isIntersecting !== false; })
    : null;
  observer?.observe(viewport);

  function tick(now) {
    if (destroyed) return;
    frameId = requestAnimationFrame(tick);
    const seconds = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    if (paused || document.hidden || !visible || motionIsReduced()) return;
    clock += seconds;
    if (burst > 0) {
      burst += seconds * 1.3;
      if (burst >= 1) burst = 0;
    }
    if (liveMode) {
      const tickResult = exhibit.tick(seconds, clock);
      if (tickResult?.event === 'win') {
        burst = 0.01;
        playLabTone('win', exhibit.artStyle);
      } else if (tickResult?.event === 'mistake') {
        playLabTone('mistake', exhibit.artStyle);
      }
      refreshHud();
    }
    exhibit.animate(stepPreview, clock, { live: liveMode, burst });
    if (highlighted) outline.setFromObject(highlighted);
    view.render();
  }

  refreshHud();
  exhibit.animate(0, 0, true);
  view.render();
  frameId = requestAnimationFrame(tick);

  return () => {
    destroyed = true;
    cancelAnimationFrame(frameId);
    observer?.disconnect();
    view.destroy();
  };
}
