/*
 * Play Pillar — Roblox link tests
 * What it does: Checks that only real Roblox game links are opened, and that Play shows both Roblox cards.
 * Branch: pillar/play (merges to main)
 * Connects to: ../pillars/play/games/roblox-link.js, ../pillars/play/games.html
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { placeNumberFrom, robloxGameLink } from '../pillars/play/games/roblox-link.js';

test('Roblox game links and place numbers are understood', () => {
  for (const link of ['1818', ' 1818 ', 'https://www.roblox.com/games/1818/Crossroads', 'roblox.com/games/1818',
    'https://www.roblox.com/es/games/1818/Crossroads?x=1', 'https://www.roblox.com/pt-br/games/1818',
    'https://www.roblox.com/games/start?placeId=1818', robloxGameLink('1818')]) assert.equal(placeNumberFrom(link), '1818', link);
});

test('other links are refused', () => {
  for (const link of ['', 'hello', '0', '-5', '12345678901234567', 'https://example.com/games/1818', 'https://roblox.com.example.com/games/1818',
    'https://www.roblox.com/users/1818/profile', 'https://www.roblox.com/games/start?placeId=abc',
    'javascript:alert(1)', 'roblox://placeId=1818']) assert.equal(placeNumberFrom(link), '', link);
});

test('the Play page has a card for Roblox and one for Roblox Studio', async () => {
  const page = await readFile('pillars/play/games.html', 'utf8');
  assert.equal(page.split('data-web-tool="roblox"').length - 1, 2);
  assert.match(page, /create\.roblox\.com\/docs\/studio\/setup/);
});
