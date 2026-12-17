/*
 * Shared Core — Motion preference
 * What it does: Tells scripts when to skip animations, so every page follows the same three settings.
 * Branch: main
 * Connects to: accessibility.js (Reduce Motion), custom-look.js (Look Studio "Motion: Off"), and every animated script.
 */

// True when the person asked for less motion in any of the places they can ask:
// the Reduce Motion switch, Look Studio's "Motion: Off", or their device settings.
export function motionIsReduced() {
  const html = document.documentElement;
  return html.hasAttribute('data-reduced-motion')
    || html.dataset.siteMotion === 'off'
    || matchMedia('(prefers-reduced-motion: reduce)').matches;
}
