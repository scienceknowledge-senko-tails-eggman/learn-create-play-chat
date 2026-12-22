/*
 * Home Pillar — Map paths
 * What it does: Knows the five islands on the home map, where a player can stand, and how to walk between them.
 * Branch: main (Home pillar)
 * Connects to: ./map-world.js, ./world-map.js
 */

export const PLAYER_START = { x: 0, z: 1.6 };

// `x` runs left to right and `z` runs towards the viewer.
export const ISLANDS = [
  { id: 'home', x: 0, z: 0, reach: 3.5 },
  { id: 'learn', x: -10.6, z: -0.6, reach: 3.2 },
  { id: 'create', x: -5.2, z: -8.6, reach: 3.2 },
  { id: 'play', x: 5.2, z: -8.6, reach: 3.2 },
  { id: 'chat', x: 10.6, z: -0.6, reach: 3.2 },
];
export const BRIDGE_WIDTH = 1.5;
// Keeps feet away from the very edge.
const EDGE = 0.35;

export const STAR_PLACES = [
  { x: -2.2, z: 1.7 }, { x: 2.2, z: 1.7 },
  { x: -5.5, z: -0.31 }, { x: 5.5, z: -0.31 }, { x: -2.6, z: -4.3 }, { x: 2.6, z: -4.3 },
  { x: -12, z: 1 }, { x: -6.6, z: -6.8 }, { x: 6.6, z: -6.8 }, { x: 12, z: 1 },
];

function distanceToBridge(spot, island) {
  const length = Math.hypot(island.x, island.z);
  const along = (spot.x * island.x + spot.z * island.z) / length;
  if (along < 0 || along > length) return Infinity;
  return Math.abs(spot.x * island.z - spot.z * island.x) / length;
}

export function islandAt(spot) {
  return ISLANDS.find((island) => Math.hypot(spot.x - island.x, spot.z - island.z) <= island.reach - EDGE) || null;
}

export function canStand(spot) {
  if (islandAt(spot)) return true;
  return ISLANDS.some((island) => island.id !== 'home' && distanceToBridge(spot, island) <= BRIDGE_WIDTH / 2 - EDGE / 2);
}

// When the way ahead is water, these turns (in radians) are tried in order, so the player slides along the shore.
const SHORE_TURNS = [0, 0.5, -0.5, 1, -1, 1.4, -1.4];

/* One step. Returns `from` itself when there is no way on. */
export function stepTo(from, move) {
  for (const turn of SHORE_TURNS) {
    const spot = {
      x: from.x + move.x * Math.cos(turn) - move.z * Math.sin(turn),
      z: from.z + move.x * Math.sin(turn) + move.z * Math.cos(turn),
    };
    if (canStand(spot)) return spot;
  }
  return from;
}

function nearestOnIsland(island, spot) {
  const away = Math.hypot(spot.x - island.x, spot.z - island.z);
  const reach = island.reach - EDGE * 2;
  if (away <= reach) return spot;
  return { x: island.x + ((spot.x - island.x) / away) * reach, z: island.z + ((spot.z - island.z) / away) * reach };
}

/* The corners to walk through from one spot to another. Every bridge starts at the middle island. */
export function pathBetween(from, target) {
  const nearest = ISLANDS.map((island) => ({ island, away: Math.hypot(target.x - island.x, target.z - island.z) - island.reach }))
    .sort((first, second) => first.away - second.away)[0].island;
  const end = canStand(target) ? target : nearestOnIsland(nearest, target);
  const here = islandAt(from);
  const there = islandAt(end);
  if (here && here === there) return [end];
  const path = [];
  if (here && here.id !== 'home') path.push({ x: here.x, z: here.z });
  path.push({ x: 0, z: 0 });
  if (there && there.id !== 'home') path.push({ x: there.x, z: there.z });
  path.push(end);
  return path;
}
