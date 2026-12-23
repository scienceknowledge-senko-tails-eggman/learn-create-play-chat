/*
 * Play Pillar — Online game room
 * What it does: The part every online game shares: opening a room, inviting friends, and knowing who is here.
 * Branch: pillar/play (merges to main)
 * Connects to: ./block-battle-room.js, ./color-clash-room.js, deploy/vercel/activity.js
 */

/*
 * prefix starts the name of every packet, such as "block-battle-start", so games never read each other's packets.
 * noMatch() gives the values a game has when no match is running.
 * Each game adds its own peopleChanged, synchronize and receive.
 */
export function createGameRoom(prefix, noMatch) {
  let link = null;
  let actions = null;
  let wantsRoom = false;
  let listener = () => {};
  const room = {
    prefix,
    phase: 'closed', // closed, opening, waiting, playing or finished
    host: false,
    me: '',
    people: [],
    match: '',
    problem: '',
    ...noMatch(),
  };
  const changed = (what, details) => listener(what, details);

  function openRoom() {
    wantsRoom = false;
    Object.assign(room, { phase: 'opening', problem: '' });
    changed('people');
    actions.open();
  }

  return Object.assign(room, {
    changed,
    nameOf: (id) => room.people.find((person) => person.id === id)?.name || '',
    isConnected: () => Boolean(link),
    /* Sends to everyone, or to one person when "to" is given. */
    send(kind, details, { reliable = true, to } = {}) {
      link?.send({ kind: `${prefix}-${kind}`, match: room.match, ...details }, reliable, to);
    },

    // --- Used by the game page ---

    watch(callback) { listener = callback; },
    /* Opens a new room, or joins the one from an invite link. It waits if the room script is still loading. */
    open() {
      if (link || room.phase === 'opening') return;
      if (actions) openRoom();
      else wantsRoom = true;
    },
    copyInvite: () => actions?.copyInvite(),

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
      Object.assign(room, { phase: 'closed', host: false, people: [], ...noMatch() });
      changed('closed');
    },
  });
}
