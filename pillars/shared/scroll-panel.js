/*
 * What it does: Bring a panel into view using the current motion preference.
 * Branch: main
 * Connects to: workspace, activity invites and home customization.
 */
export function revealPanel(panel) {
  const reduceMotion = document.documentElement.hasAttribute('data-reduced-motion')
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  panel.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'nearest' });
}
