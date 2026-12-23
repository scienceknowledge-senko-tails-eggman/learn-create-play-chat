/*
 * Play Pillar — Color Clash rules
 * What it does: Deals the cards, checks every move, and says whose turn it is. It has no page code, so it can be tested alone.
 * Branch: pillar/play (merges to main)
 * Connects to: ./color-clash.js, ../color-clash-room.js, ./puzzles.js
 */
import { randomFor, shuffle } from './puzzles.js';

export const COLORS = ['red', 'yellow', 'green', 'blue'];
export const FEWEST_PLAYERS = 2;
export const MOST_PLAYERS = 8;
const FIRST_HAND = 7;
const FORGOT_CARDS = 2;

/*
 * A card is short text: a color, a dash, and what it does.
 * "red-7", "blue-skip", "green-reverse", "yellow-draw2", "wild-color" (pick a color) and "wild-draw4".
 */
export const colorOf = (card) => card.split('-')[0];
export const valueOf = (card) => card.split('-')[1];
export const isWild = (card) => colorOf(card) === 'wild';
const isNumber = (card) => /-\d$/.test(card);

/* 108 cards: each color has one 0 and two of everything else, plus four of each wild card. */
export function fullDeck() {
  const deck = [];
  for (const color of COLORS) {
    deck.push(`${color}-0`);
    for (const value of [1, 2, 3, 4, 5, 6, 7, 8, 9, 'skip', 'reverse', 'draw2']) deck.push(`${color}-${value}`, `${color}-${value}`);
  }
  for (let count = 0; count < 4; count += 1) deck.push('wild-color', 'wild-draw4');
  return deck;
}

export const KNOWN_CARDS = new Set(fullDeck());

/* color is the color in play, which can differ from the top card after a wild card. */
export function cardFits(card, top, color) {
  return isWild(card) || colorOf(card) === color || valueOf(card) === valueOf(top);
}

/*
 * Starts one game. Players are numbers from 0, called seats.
 * With forgiving on, nobody has to say "Last card!".
 */
export function createColorClash(seed, playerCount, { forgiving = false } = {}) {
  const random = randomFor(seed);
  let drawPile = shuffle(fullDeck(), random);
  const hands = Array.from({ length: playerCount }, () => drawPile.splice(-FIRST_HAND));
  const saidLastCard = hands.map(() => false);
  const left = hands.map(() => false);
  // The first card is always a number, so nobody starts with a surprise.
  const firstNumber = drawPile.findLastIndex(isNumber);
  const played = drawPile.splice(firstNumber, 1);
  let color = colorOf(played[0]);
  let turn = 0;
  let direction = 1;
  let winner = null;
  // The card the current player just took and may still play.
  let taken = null;
  let events = [];

  const seatsLeft = () => left.filter((gone) => !gone).length;
  const top = () => played.at(-1);
  const mayAct = (seat) => winner === null && seat === turn && !left[seat];

  function seatAfter(seat, steps = 1) {
    let next = seat;
    for (let step = 0; step < steps; step += 1) {
      do next = (next + direction + playerCount) % playerCount; while (left[next]);
    }
    return next;
  }

  function takeCards(seat, amount) {
    const cards = [];
    while (cards.length < amount) {
      if (!drawPile.length) drawPile = shuffle(played.splice(0, played.length - 1), random);
      if (!drawPile.length) break; // Every card is in someone's hand.
      cards.push(drawPile.pop());
    }
    hands[seat].push(...cards);
    if (hands[seat].length > 1) saidLastCard[seat] = false;
    if (cards.length) events.push({ kind: 'draw', seat, amount: cards.length });
    return cards;
  }

  /* Anyone with one card who did not say so takes two more when the next move is made. */
  function catchForgotten() {
    events = [];
    if (forgiving) return;
    hands.forEach((hand, seat) => {
      if (left[seat] || hand.length !== 1 || saidLastCard[seat]) return;
      events.push({ kind: 'forgot', seat });
      takeCards(seat, FORGOT_CARDS);
    });
  }

  function endTurn(steps = 1) {
    taken = null;
    turn = seatAfter(turn, steps);
  }

  function useCard(value) {
    if (value === 'reverse') direction = -direction;
    // With two players, reverse gives the same player another turn.
    if (value === 'skip' || (value === 'reverse' && seatsLeft() === 2)) return endTurn(2);
    if (value === 'draw2' || value === 'draw4') {
      takeCards(seatAfter(turn), Number(value.at(-1)));
      return endTurn(2);
    }
    return endTurn();
  }

  function canPlay(seat, card) {
    if (!mayAct(seat) || !hands[seat].includes(card)) return false;
    return (taken === null || card === taken) && cardFits(card, top(), color);
  }

  return {
    get turn() { return turn; },
    get winner() { return winner; },
    get direction() { return direction; },
    handOf: (seat) => [...hands[seat]],
    canPlay,

    /* A wild card also needs the next color. Returns false when the move is not allowed. */
    play(seat, card, nextColor) {
      if (!canPlay(seat, card) || (isWild(card) && !COLORS.includes(nextColor))) return false;
      catchForgotten();
      hands[seat].splice(hands[seat].indexOf(card), 1);
      played.push(card);
      color = isWild(card) ? nextColor : colorOf(card);
      events.push({ kind: 'play', seat, card });
      if (hands[seat].length) useCard(valueOf(card));
      else winner = seat;
      return true;
    },

    /* Takes one card. If it fits, the player may play it now; if not, the turn ends. */
    draw(seat) {
      if (!mayAct(seat) || taken !== null) return false;
      catchForgotten();
      const [card] = takeCards(seat, 1);
      if (card && cardFits(card, top(), color)) taken = card;
      else endTurn();
      return true;
    },

    /* Ends the turn after taking a card that fits. */
    keep(seat) {
      if (!mayAct(seat) || taken === null) return false;
      events = [{ kind: 'keep', seat }];
      endTurn();
      return true;
    },

    /* "Last card!" can be said just before playing the second-last card, or right after. */
    sayLastCard(seat) {
      const count = hands[seat].length;
      if (winner !== null || saidLastCard[seat] || !(count === 1 || (count === 2 && mayAct(seat)))) return false;
      saidLastCard[seat] = true;
      events = [{ kind: 'last', seat }];
      return true;
    },

    /* The host can use this when a player is away: they take a card and the game goes on. */
    skipTurn(seat) {
      if (!mayAct(seat)) return false;
      if (taken === null) this.draw(seat);
      if (taken !== null) endTurn();
      return true;
    },

    leave(seat) {
      if (left[seat] || winner !== null) return false;
      const wasTheirTurn = seat === turn;
      left[seat] = true;
      drawPile.unshift(...hands[seat].splice(0));
      events = [{ kind: 'left', seat }];
      if (seatsLeft() === 1) winner = left.indexOf(false);
      else if (wasTheirTurn) endTurn();
      return true;
    },

    /* Everything one seat may know. Other hands are only counted. Seat -1 watches and has no cards. */
    view(seat) {
      return {
        seat,
        turn,
        direction,
        color,
        top: top(),
        hand: hands[seat] ? [...hands[seat]] : [],
        taken: seat === turn ? taken : null,
        counts: hands.map((hand) => hand.length),
        saidLastCard: [...saidLastCard],
        left: [...left],
        winner,
        events: structuredClone(events),
      };
    },
  };
}

/* The cards a seat may play now, worked out from its view alone. */
export function playableCards({ seat, turn, winner, hand, taken, top, color }) {
  if (seat !== turn || winner !== null) return [];
  return hand.filter((card) => (taken === null || card === taken) && cardFits(card, top, color));
}

/* Picks a move for a computer player. It only uses that player's own view. */
export function computerMove(view) {
  const { hand, counts, turn, direction, left, taken } = view;
  const playable = playableCards(view);
  const counted = COLORS.map((color) => ({ color, count: hand.filter((card) => colorOf(card) === color).length }));
  const favorite = counted.reduce((best, next) => (next.count > best.count ? next : best), counted[0]).color;
  if (!playable.length) return { kind: taken === null ? 'draw' : 'keep' };
  let next = turn;
  do next = (next + direction + counts.length) % counts.length; while (left[next]);
  const rivalIsClose = counts[next] <= 2;
  // Normal cards first, and wild cards last, unless the next player is about to win.
  const score = (card) => {
    if (isWild(card)) return rivalIsClose && valueOf(card) === 'draw4' ? 5 : 0;
    const stopsRival = !isNumber(card);
    return (stopsRival === rivalIsClose ? 3 : 2) + (colorOf(card) === favorite ? 1 : 0);
  };
  const card = playable.reduce((best, other) => (score(other) > score(best) ? other : best), playable[0]);
  return { kind: 'play', card, color: isWild(card) ? favorite : undefined };
}
