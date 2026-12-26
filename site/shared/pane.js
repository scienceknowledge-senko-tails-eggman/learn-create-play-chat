/*
 * Shared Core — Pages inside the space
 * What it does: Tells a page whether it runs inside the space, and whether people can see it now or it waits.
 * Branch: main
 * Connects to: ./boot-appearance.js, ./space.js, ./presence.js
 */
const root = document.documentElement;
export const SHOWN_CHANGED = 'life-in-play:shown';

// boot-appearance.js sets this before the page is drawn.
export const inSpace = root.hasAttribute('data-in-space');

export function peopleCanSeeThis() {
  return !document.hidden && !root.hasAttribute('data-waiting');
}

/** Runs `listener(shown)` when the page goes in front or starts to wait. */
export function whenShownChanges(listener) {
  window.addEventListener(SHOWN_CHANGED, event => listener(event.detail));
}
