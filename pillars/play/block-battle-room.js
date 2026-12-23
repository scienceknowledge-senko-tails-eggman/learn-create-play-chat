/*
 * Play Pillar — Block Battle match with friends online
 * What it does: Keeps one Block Battle match in step for everyone in a Work together room: who plays, who is out, and who won.
 * Branch: pillar/play (merges to main)
 * Connects to: ./game-room.js, ./games/block-battle.js, deploy/vercel/activity.js
 */
import { createGameRoom } from './game-room.js';
import { newSeed, validSeed } from './games/puzzles.js';

export const MOST_PLAYERS = 8;
const MOST_ROWS_SENT = 4;
// A board as 200 digits: 0 is empty, 1 to 8 are colours.
const BOARD_PICTURE = /^[0-8]{200}$/;

const wholeNumber = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

/*
 * The host starts each match and decides who won. Everyone plays their own board
 * on their own device and sends small pictures of it to the others.
 */
export function createBlockBattleRoom() {
  const room = createGameRoom('block-battle', () => ({ players: [], alive: new Set(), boards: new Map(), winner: null }));
  const { changed, nameOf } = room;
  const isPlaying = () => room.phase === 'playing' && room.alive.has(room.me);

  function begin(match, players) {
    const names = new Map(players.map((id) => [id, nameOf(id)]));
    Object.assign(room, { phase: 'playing', match, players, alive: new Set(players), winner: null });
    room.boards = new Map(players.map((id) => [id, { name: names.get(id), picture: '0'.repeat(200), score: 0, out: false }]));
    changed('started');
  }

  function finish(winner) {
    if (room.phase !== 'playing') return;
    room.phase = 'finished';
    room.winner = winner;
    changed('finished');
  }

  function markOut(id) {
    if (room.phase !== 'playing' || !room.alive.delete(id)) return;
    room.boards.get(id).out = true;
    changed('board', id);
    if (!room.host || room.alive.size > 1) return;
    // If the last two leave together, the one who lasted longer wins.
    finish([...room.alive][0] || id);
    sendResult();
  }

  const sendResult = (to) => room.send('end', { winner: room.winner }, { to });

  return Object.assign(room, {
    isPlaying,

    // --- Used by the Block Battle page ---

    start() {
      if (!room.isConnected() || !room.host || room.phase === 'playing' || room.people.length < 2) return false;
      const players = room.people.slice(0, MOST_PLAYERS).map((person) => person.id);
      // Friends must hear about the match before anything else about it.
      room.match = newSeed();
      room.send('start', { players });
      begin(room.match, players);
      return true;
    },
    report(picture, score) {
      if (isPlaying()) room.send('board', { picture, score }, { reliable: false });
    },
    /* Sends rows to the next player who is still in. */
    sendRows(rows, turn) {
      const rivals = room.players.filter((id) => id !== room.me && room.alive.has(id));
      if (!isPlaying() || !rivals.length) return;
      room.send('rows', { rows }, { to: rivals[turn % rivals.length] });
    },
    giveUp() {
      if (!isPlaying()) return;
      room.send('out');
      markOut(room.me);
    },

    // --- Used by the Work together room (deploy/vercel/activity.js) ---

    peopleChanged(people) {
      if (!room.isConnected()) return;
      room.people = people;
      const present = new Set(people.map((person) => person.id));
      if (!people.some((person) => person.host)) finish(null);
      for (const id of [...room.alive]) if (!present.has(id)) markOut(id);
      changed('people');
    },
    /* Tells a person who just joined, or came back, what is happening. */
    synchronize(to) {
      if (room.phase === 'playing') room.send('start', { players: room.players }, { to });
      else if (room.phase === 'finished') sendResult(to);
    },
    receive(packet, sender) {
      if (!room.isConnected()) return;
      if (packet.kind === 'block-battle-start') {
        const { match, players } = packet;
        if (!sender.host || room.host || !validSeed(match) || (match === room.match && room.phase !== 'waiting')) return;
        if (!Array.isArray(players) || players.length < 2 || players.length > MOST_PLAYERS) return;
        if (players.every((id) => typeof id === 'string' && id.length < 80)) begin(match, players);
        return;
      }
      if (packet.match !== room.match) return;
      if (packet.kind === 'block-battle-end') {
        if (sender.host && !room.host) finish(room.players.includes(packet.winner) ? packet.winner : null);
      } else if (!room.alive.has(sender.id)) return;
      else if (packet.kind === 'block-battle-out') markOut(sender.id);
      else if (packet.kind === 'block-battle-rows') {
        const rows = Math.min(MOST_ROWS_SENT, wholeNumber(packet.rows));
        if (rows && isPlaying()) changed('rows', rows);
      } else if (packet.kind === 'block-battle-board' && BOARD_PICTURE.test(packet.picture)) {
        Object.assign(room.boards.get(sender.id), { picture: packet.picture, score: wholeNumber(packet.score) });
        changed('board', sender.id);
      }
    },
  });
}

export const blockBattleRoom = createBlockBattleRoom();
