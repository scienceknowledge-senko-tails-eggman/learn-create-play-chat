/*
 * Play Pillar — Block Battle match with friends online
 * What it does: Keeps one Block Battle match in step for everyone in a Work together room: who plays, who is out, and who won.
 * Branch: pillar/play (merges to main)
 * Connects to: ./games/block-battle.js, deploy/vercel/activity.js
 */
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
  let link = null;
  let actions = null;
  let wantsRoom = false;
  let listener = () => {};
  const room = {
    phase: 'closed', // closed, opening, waiting, playing or finished
    host: false,
    me: '',
    people: [],
    match: '',
    players: [],
    alive: new Set(),
    boards: new Map(),
    winner: null,
    problem: '',
  };

  const changed = (what, details) => listener(what, details);
  const nameOf = (id) => room.people.find((person) => person.id === id)?.name || '';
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
    link.send(resultPacket(), true);
  }

  const resultPacket = () => ({ kind: 'block-battle-end', match: room.match, winner: room.winner });

  function openRoom() {
    wantsRoom = false;
    Object.assign(room, { phase: 'opening', problem: '' });
    changed('people');
    actions.open();
  }

  return Object.assign(room, {
    nameOf,
    isPlaying,
    watch(callback) { listener = callback; },

    // --- Used by the Block Battle page ---

    /* Opens a new room, or joins the one from an invite link. It waits if the room script is still loading. */
    open() {
      if (link || room.phase === 'opening') return;
      if (actions) openRoom();
      else wantsRoom = true;
    },
    copyInvite: () => actions?.copyInvite(),
    start() {
      if (!link || !room.host || room.phase === 'playing' || room.people.length < 2) return false;
      const players = room.people.slice(0, MOST_PLAYERS).map((person) => person.id);
      const match = newSeed();
      link.send({ kind: 'block-battle-start', match, players }, true);
      begin(match, players);
      return true;
    },
    report(picture, score) {
      if (isPlaying()) link?.send({ kind: 'block-battle-board', match: room.match, picture, score }, false);
    },
    /* Sends rows to the next player who is still in. */
    sendRows(rows, turn) {
      const rivals = room.players.filter((id) => id !== room.me && room.alive.has(id));
      if (!isPlaying() || !rivals.length) return;
      link.send({ kind: 'block-battle-rows', match: room.match, rows }, true, rivals[turn % rivals.length]);
    },
    giveUp() {
      if (!isPlaying()) return;
      link?.send({ kind: 'block-battle-out', match: room.match }, true);
      markOut(room.me);
    },

    // --- Used by the Work together room (deploy/vercel/activity.js) ---

    ready(roomActions) {
      actions = roomActions;
      if (wantsRoom) openRoom();
    },
    failed(problem) {
      Object.assign(room, { phase: 'closed', problem });
      changed('people');
    },
    connect({ host, me, send }) {
      link = { send };
      Object.assign(room, { phase: 'waiting', host, me, problem: '' });
    },
    disconnect() {
      if (!link) return;
      link = null;
      Object.assign(room, { phase: 'closed', host: false, people: [], players: [], winner: null });
      changed('closed');
    },
    peopleChanged(people) {
      if (!link) return;
      room.people = people;
      const present = new Set(people.map((person) => person.id));
      if (!people.some((person) => person.host)) finish(null);
      for (const id of [...room.alive]) if (!present.has(id)) markOut(id);
      changed('people');
    },
    /* Tells a person who just joined, or came back, what is happening. */
    synchronize(to) {
      if (room.phase === 'playing') link.send({ kind: 'block-battle-start', match: room.match, players: room.players }, true, to);
      else if (room.phase === 'finished') link.send(resultPacket(), true, to);
    },
    receive(packet, sender) {
      if (!link) return;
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
