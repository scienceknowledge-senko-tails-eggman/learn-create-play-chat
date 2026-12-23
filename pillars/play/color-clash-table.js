/*
 * Play Pillar — Color Clash 3D table
 * What it does: Draws the 3D table with everyone's cards, and moves cards when somebody plays or takes one.
 * Branch: pillar/play (merges to main)
 * Connects to: ./games/color-clash.js, ./games/color-clash-cards.js, ./scene.js
 */
import { THREE, cone, stage } from './scene.js';
import { motionIsReduced } from './motion.js';
import { COLOR_PAINT, drawCardBack, drawCardFront, drawNameSign } from './games/color-clash-cards.js';
import { playableCards } from './games/color-clash-rules.js';

const CARD_WIDTH = 0.96;
const CARD_HEIGHT = 1.4;
const CARD_THICKNESS = 0.025;
const FLIGHT_MS = 420;
const FLIGHT_GAP_MS = 90;
const MOST_CARDS_SHOWN = 12;
const MY_HAND_WIDTH = 6.4;
const RIVAL_DISTANCE = 3.9;
const DRAW_PILE = new THREE.Vector3(-0.72, 0.2, 0);
const PLAYED_PILE = new THREE.Vector3(0.72, 0.05, 0);
const MY_HAND = new THREE.Vector3(0, 0.55, 4.35);
const LYING_FLAT = -Math.PI / 2;

function roundTop(color, radius, thickness, y) {
  const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 80), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  top.position.y = y;
  top.userData.ownMaterial = true;
  return top;
}

/* pickCard runs when the player taps one of their cards, and pickPile when they tap the pile. */
export function createCardTable(mount, { pickCard, pickPile }) {
  const view = stage(mount, { size: 15.8, angle: 0, pitch: 0.86, target: [0, 0, 0.15], background: '#8e7be0' });
  const cardShape = new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_THICKNESS);
  const edge = new THREE.MeshBasicMaterial({ color: '#e9e6f5' });
  const paints = new Map();
  const cards = new THREE.Group();
  const signs = new THREE.Group();
  let previousTop = null;
  let frame = 0;

  function paintFor(name) {
    if (!paints.has(name)) {
      const [card, dimmed] = name.split('|');
      const picture = new THREE.CanvasTexture(card === 'back' ? drawCardBack() : drawCardFront(card));
      picture.colorSpace = THREE.SRGBColorSpace;
      paints.set(name, new THREE.MeshBasicMaterial({ map: picture, toneMapped: false, color: dimmed ? '#a19cb5' : '#ffffff' }));
    }
    return paints.get(name);
  }

  function cardModel(front, back = 'back') {
    // A box has six sides: four thin edges, then the front and the back.
    return new THREE.Mesh(cardShape, [edge, edge, edge, edge, paintFor(front), paintFor(back)]);
  }

  // --- The parts that never change ---

  const colorRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.09, 12, 64), new THREE.MeshBasicMaterial({ toneMapped: false }));
  colorRing.rotation.x = LYING_FLAT;
  colorRing.position.y = 0.05;
  // Two arrows on the ring show which way the game goes round.
  const arrows = [0, Math.PI].map((angle) => {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 20), colorRing.material);
    arrow.position.set(Math.sin(angle) * 2.05, 0.1, Math.cos(angle) * 2.05);
    arrow.userData.angle = angle;
    return arrow;
  });
  const turnMarker = cone('#ffd34d', 0, 0.3, 0, 0.2, 0.45);
  turnMarker.rotation.x = Math.PI;
  view.scene.add(
    roundTop('#5b3a8c', 5.35, 0.4, -0.32), roundTop('#2f7f73', 5, 0.12, -0.1),
    colorRing, ...arrows, turnMarker, cards, signs,
  );
  for (let layer = 0; layer < 8; layer += 1) {
    const card = cardModel('back');
    card.rotation.x = LYING_FLAT;
    card.position.set(DRAW_PILE.x, layer * 0.026, DRAW_PILE.z);
    card.userData.isPile = true;
    view.scene.add(card);
  }

  // --- Cards on the table ---

  const angleOf = (seat, table) => ((seat - Math.max(0, table.view.seat)) * Math.PI * 2) / table.view.counts.length;
  const isMe = (seat, table) => seat === table.view.seat;

  function handPlace(seat, table) {
    if (isMe(seat, table)) return MY_HAND.clone();
    const angle = angleOf(seat, table);
    return new THREE.Vector3(Math.sin(angle) * RIVAL_DISTANCE, 0.72, Math.cos(angle) * RIVAL_DISTANCE);
  }

  function addMyHand(table) {
    const { hand } = table.view;
    const playable = new Set(playableCards(table.view));
    const gap = Math.min(CARD_WIDTH * 0.9, MY_HAND_WIDTH / Math.max(1, hand.length));
    hand.forEach((name, index) => {
      const canPlay = playable.has(name);
      const isWaitingForMe = table.view.turn === table.view.seat;
      const front = isWaitingForMe && !canPlay ? `${name}|dimmed` : name;
      const card = cardModel(table.handIsHidden ? 'back' : front);
      const across = (index - (hand.length - 1) / 2) * gap;
      card.position.set(across, MY_HAND.y + (canPlay ? 0.26 : 0), MY_HAND.z + index * 0.012);
      card.rotation.set(-0.8, 0, -across * 0.02);
      if (!table.handIsHidden) card.userData.card = name;
      cards.add(card);
    });
  }

  function addRivalHand(seat, table) {
    const amount = Math.min(MOST_CARDS_SHOWN, table.view.counts[seat]);
    const fan = new THREE.Group();
    fan.position.copy(handPlace(seat, table));
    fan.rotation.y = angleOf(seat, table);
    const gap = Math.min(0.3, 2.1 / Math.max(1, amount));
    for (let index = 0; index < amount; index += 1) {
      const across = index - (amount - 1) / 2;
      const card = cardModel('back');
      card.position.set(across * gap, -Math.abs(across) * 0.012, index * 0.03);
      card.rotation.z = -across * 0.06;
      fan.add(card);
    }
    cards.add(fan);
  }

  function addSign(seat, table) {
    const { counts, turn, winner, left } = table.view;
    const words = left[seat] ? table.nameOf(seat) : `${table.nameOf(seat).slice(0, 12)} · ${counts[seat]}`;
    const picture = new THREE.CanvasTexture(drawNameSign(words, seat === turn && winner === null));
    picture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: picture, toneMapped: false, depthTest: false }));
    sign.scale.set(2.3, 0.67, 1);
    // Signs sit a little inside the table, so they fit on narrow screens.
    sign.position.copy(handPlace(seat, table)).multiplyScalar(0.84).setY(1.95);
    signs.add(sign);
  }

  function clearSigns() {
    for (const sign of signs.children) {
      sign.material.map.dispose();
      sign.material.dispose();
    }
    signs.clear();
  }

  function showTurn(table) {
    const { color, direction, turn, winner } = table.view;
    colorRing.material.color.set(COLOR_PAINT[color]);
    for (const arrow of arrows) {
      // Seats go round from the front to the right, so arrows turn to match.
      arrow.rotation.set(0, arrow.userData.angle, (-Math.PI / 2) * direction);
    }
    const angle = angleOf(turn, table);
    turnMarker.visible = winner === null;
    turnMarker.position.set(Math.sin(angle) * 2.75, 0.45, Math.cos(angle) * 2.75);
  }

  // --- Moving cards ---

  function flightsFor(table) {
    const flights = [];
    for (const event of table.view.events) {
      const place = handPlace(event.seat, table);
      if (event.kind === 'play') flights.push({ front: event.card, from: place, to: PLAYED_PILE });
      if (event.kind === 'draw') for (let count = 0; count < event.amount; count += 1) flights.push({ front: 'back', from: DRAW_PILE, to: place });
    }
    return flights.map((flight, index) => ({ ...flight, card: cardModel(flight.front), startsAt: index * FLIGHT_GAP_MS }));
  }

  function fly(flights, topCard) {
    const start = performance.now();
    for (const { card } of flights) {
      card.visible = false;
      cards.add(card);
    }
    const playing = flights.find((flight) => flight.front !== 'back');
    if (playing) topCard.visible = false;
    const step = (now) => {
      let moving = false;
      for (const { card, from, to, startsAt } of flights) {
        const progress = Math.min(1, Math.max(0, (now - start - startsAt) / FLIGHT_MS));
        const eased = 1 - (1 - progress) ** 3;
        card.position.lerpVectors(from, to, eased);
        card.position.y += Math.sin(eased * Math.PI) * 1.1;
        card.rotation.x = LYING_FLAT * eased;
        card.visible = progress > 0 && progress < 1;
        moving ||= progress < 1;
        if (card === playing?.card && progress === 1) topCard.visible = true;
      }
      view.render();
      frame = moving ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }

  function addPlayedCards(table) {
    const { top } = table.view;
    const under = cardModel(previousTop && previousTop !== top ? previousTop : top);
    under.position.copy(PLAYED_PILE);
    under.rotation.set(LYING_FLAT, 0, 0.16);
    const topCard = cardModel(top);
    topCard.position.copy(PLAYED_PILE).setY(PLAYED_PILE.y + 0.05);
    topCard.rotation.set(LYING_FLAT, 0, -0.05);
    cards.add(under, topCard);
    previousTop = top;
    return topCard;
  }

  // Dragging turns the table, so only a short tap picks a card.
  let pressedAt = null;
  view.canvas.addEventListener('pointerdown', (event) => { pressedAt = [event.clientX, event.clientY]; });
  view.canvas.addEventListener('pointerup', (event) => {
    if (!pressedAt || Math.hypot(event.clientX - pressedAt[0], event.clientY - pressedAt[1]) > 8) return;
    const hit = view.pick(event.clientX, event.clientY, view.scene.children.filter((node) => node !== signs));
    if (hit?.userData.card) pickCard(hit.userData.card);
    else if (hit?.userData.isPile) pickPile();
  });

  return {
    /* table has view (what this player may see), nameOf(seat), handIsHidden, and isNews when cards just moved. */
    draw(table) {
      cancelAnimationFrame(frame);
      cards.clear();
      clearSigns();
      const topCard = addPlayedCards(table);
      table.view.counts.forEach((count, seat) => {
        if (isMe(seat, table)) addMyHand(table);
        else {
          addRivalHand(seat, table);
          addSign(seat, table);
        }
      });
      showTurn(table);
      const flights = table.isNews && !motionIsReduced() ? flightsFor(table) : [];
      if (flights.length) fly(flights, topCard);
      else view.render();
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearSigns();
      for (const paint of paints.values()) {
        paint.map.dispose();
        paint.dispose();
      }
      view.destroy();
    },
  };
}
