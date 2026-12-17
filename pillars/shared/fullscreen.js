/*
 * Shared Pillar — Full view button
 * What it does: Switches a panel between normal size and full view.
 * Branch: main
 * Connects to: ../create/dashboards.js, ../create/media.js, ../create/games/godot/launch.js
 */
import { t } from './i18n.js';
import { bindFullView } from './full-view.js';

export function fullscreenControl(panel, button) {
  return bindFullView(panel, button, t);
}
