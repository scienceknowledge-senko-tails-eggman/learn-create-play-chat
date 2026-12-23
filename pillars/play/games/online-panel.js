/*
 * Play Pillar — Online match panel
 * What it does: Shows the buttons for opening a room, inviting friends and starting a match. Every online game uses the same panel.
 * Branch: pillar/play (merges to main)
 * Connects to: ../games.html, ../game-room.js, ./block-battle.js, ./color-clash.js
 */
import { t } from '../i18n.js';

const panel = document.getElementById('online-panel');
const roomButton = document.getElementById('online-open-room');
const inviteButton = document.getElementById('online-copy-invite');
const startButton = document.getElementById('online-start-match');
const peopleLine = document.getElementById('online-people');

// True when this page was opened from a friend's invite link.
export const wasInvited = new URL(location.href).searchParams.has('together');
let shownRoom = null;

roomButton.addEventListener('click', () => shownRoom?.open());
inviteButton.addEventListener('click', () => shownRoom?.copyInvite());
startButton.addEventListener('click', () => shownRoom?.start());

export function hideOnlinePanel() {
  shownRoom = null;
  panel.hidden = true;
}

/* Shows the panel for one game. Returns what to tell the player, or nothing during and after a match. */
export function showOnlinePanel(room) {
  shownRoom = room;
  const { phase, host, people, problem } = room;
  const connected = room.isConnected();
  panel.hidden = false;
  roomButton.hidden = connected;
  roomButton.disabled = phase === 'opening';
  roomButton.textContent = t(wasInvited ? 'Join the match' : 'Open a room');
  inviteButton.hidden = !connected;
  startButton.hidden = !connected || !host || phase === 'playing';
  startButton.disabled = people.length < 2;
  startButton.textContent = t(phase === 'finished' ? 'Play again' : 'Start match');
  peopleLine.textContent = connected ? t('In the room: {names}', { names: people.map((person) => person.name).join(', ') }) : '';
  if (phase === 'playing' || phase === 'finished') return '';
  if (problem) return problem;
  if (phase === 'opening') return 'Opening the room…';
  if (!connected) return wasInvited ? 'A friend invited you. Join the match to play.' : 'Open a room, then send the invite link to your friends. Up to 8 people can play.';
  if (people.length < 2) return 'Send the invite link to a friend. You can start when they are here.';
  return host ? 'Everyone here? Start the match.' : 'The host starts the match.';
}
