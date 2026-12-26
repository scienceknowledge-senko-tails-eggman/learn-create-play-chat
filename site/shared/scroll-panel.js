/*
 * What it does: Bring a panel into view using the current motion preference.
 * Branch: main
 * Connects to: workspace, activity invites and home customization.
 */
import { motionIsReduced } from './motion.js';

export function revealPanel(panel) {
  panel.scrollIntoView({ behavior: motionIsReduced() ? 'instant' : 'smooth', block: 'nearest' });
}
