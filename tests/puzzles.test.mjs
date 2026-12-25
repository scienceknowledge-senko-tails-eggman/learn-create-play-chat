/*
 * Play Pillar — Solitaire hint tests
 * What it does: Follows the hints through many deals to check that they never go in circles.
 * Branch: pillar/play (merges to main)
 * Connects to: pillars/play/games/puzzles.js
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { cardHint, deal, drawCard, moveCards } from '../pillars/play/games/puzzles.js';

const DEALS = 200;
const MOST_MOVES = 400;

test('following the solitaire hints always reaches an end, and wins some deals', () => {
  let won = 0;
  for (let number = 1; number <= DEALS; number += 1) {
    const cards = deal((number * 7919).toString(16).padStart(12, '0'));
    let moves = 0;
    let plan = cardHint(cards);
    while (plan) {
      assert.ok(plan.draw ? drawCard(cards) : moveCards(cards, plan.source, plan.destination), 'a hint must be a legal move');
      moves += 1;
      assert.ok(moves < MOST_MOVES, `the hints go in circles in deal ${number}`);
      plan = cardHint(cards);
    }
    if (cards.foundations.flat().length === 52) won += 1;
  }
  assert.ok(won > DEALS / 5, `only ${won} of ${DEALS} deals were won`);
});
