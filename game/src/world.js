// The archipelago: a procedural heightmap of islands in a dawn sea, with one
// airfield, a harbour village, a lighthouse and scattered trees and boats.
// Coordinates: x east, z north, y up, metres. Heading 0 is north, clockwise.

import { fbm, makeRng, clamp, lerp } from './rng.js';

export const WORLD_HALF = 3600;          // world spans [-3600, 3600] in x and z
export const GRID_STEP = 50;             // heightmap cell size, metres
export const GRID_N = Math.floor((WORLD_HALF * 2) / GRID_STEP) + 1;

const ISLANDS = [
  { name: 'Port Lantern', x: -1500, z: -650, r: 1550, h: 150, seed: 11 },
  { name: 'Gull Rock',    x:  1500, z: 1400, r: 1350, h: 340, seed: 23 },
  { name: 'South Fields', x:   300, z: -2150, r: 1250, h: 125, seed: 37 },
  { name: 'West Sister',  x: -2650, z: 1350, r:  820, h: 195, seed: 41 },
  { name: 'East Sister',  x:  2450, z: -950, r:  780, h: 175, seed: 53 },
  { name: 'Midway Islet', x:   150, z:  250, r:  400, h:  62, seed: 67 },
  { name: 'North Cay',    x:  -650, z: 1950, r:  440, h:  85, seed: 71 },
  { name: 'Pebble',       x:  1150, z: -350, r:  320, h:  48, seed: 83 },
  { name: 'Far South',    x: -2450, z: -2150, r: 540, h:  95, seed: 97 },
];

export const RUNWAY = {
  cx: -1500, cz: -700,          // centre
  heading: Math.PI / 2,         // strip runs west-east; take off toward 090
  length: 780, width: 46, elev: 14,
};

// Raw island height before the airfield flattening.
function islandHeight(x, z) {
  let h = -30; // sea floor
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isl.r;
    if (d >= 1.25) continue;
    const profile = Math.pow(Math.max(0, 1 - d * d), 1.55);
    const rough = 0.5 + 1.05 * fbm(x / 620 + isl.seed, z / 620 - isl.seed, isl.seed);
    const ridge = 0.35 * Math.pow(fbm(x / 240 - isl.seed, z / 240 + isl.seed, isl.seed + 5), 2);
    h += isl.h * profile * (rough + ridge);
  }
  return h;
}

// Flatten a bench for the airfield so the strip sits level above the shore,
// and carve gentle approach corridors along the strip axis so a normal glide
// path clears the island's ridges at both ends.
function airfieldBlend(x, z, h) {
  const dx = (x - RUNWAY.cx) / 660, dz = (z - RUNWAY.cz) / 330;
  const d = Math.sqrt(dx * dx + dz * dz);
  let out = h;
  if (d < 1) {
    const t = clamp((1 - d) / 0.45, 0, 1);
    const s = t * t * (3 - 2 * t);
    out = lerp(h, RUNWAY.elev, s);
  }
  const along = Math.abs(x - RUNWAY.cx), across = Math.abs(z - RUNWAY.cz);
  if (along < 1750 && across < 340) {
    const ramp = RUNWAY.elev + Math.max(0, along - 430) * 0.026;
    const latT = clamp((340 - across) / 190, 0, 1);
    const lonT = clamp((1750 - along) / 420, 0, 1);
    const s = Math.min(latT, lonT);
    const smooth = s * s * (3 - 2 * s);
    out = Math.min(out, lerp(out, Math.min(out, ramp), smooth));
  }
  return out;
}

const heights = new Float32Array(GRID_N * GRID_N);
for (let j = 0; j < GRID_N; j++) {
  for (let i = 0; i < GRID_N; i++) {
    const x = -WORLD_HALF + i * GRID_STEP;
    const z = -WORLD_HALF + j * GRID_STEP;
    heights[j * GRID_N + i] = airfieldBlend(x, z, islandHeight(x, z));
  }
}

export function gridHeight(i, j) {
  i = clamp(i, 0, GRID_N - 1); j = clamp(j, 0, GRID_N - 1);
  return heights[j * GRID_N + i];
}

// Bilinear terrain height anywhere; -30 (sea floor) outside the chart.
export function heightAt(x, z) {
  const fx = (x + WORLD_HALF) / GRID_STEP, fz = (z + WORLD_HALF) / GRID_STEP;
  if (fx < 0 || fz < 0 || fx > GRID_N - 1 || fz > GRID_N - 1) return -30;
  const i = Math.min(Math.floor(fx), GRID_N - 2), j = Math.min(Math.floor(fz), GRID_N - 2);
  const tx = fx - i, tz = fz - j;
  const a = heights[j * GRID_N + i], b = heights[j * GRID_N + i + 1];
  const c = heights[(j + 1) * GRID_N + i], d = heights[(j + 1) * GRID_N + i + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

export function slopeAt(x, z) {
  const e = 26;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

// Is (x,z) on the runway strip itself (with a margin)?
export function onRunway(x, z, margin = 0) {
  const dx = x - RUNWAY.cx, dz = z - RUNWAY.cz;
  const along = dx * Math.sin(RUNWAY.heading) + dz * Math.cos(RUNWAY.heading);
  const across = dx * Math.cos(RUNWAY.heading) - dz * Math.sin(RUNWAY.heading);
  return Math.abs(along) <= RUNWAY.length / 2 + margin &&
         Math.abs(across) <= RUNWAY.width / 2 + margin;
}

// ---- Set dressing, placed once with a fixed seed ---------------------------

const rng = makeRng(20261221);

function scatterOnLand(count, minH, maxH, maxSlope, area) {
  const out = [];
  let guard = count * 60;
  while (out.length < count && guard-- > 0) {
    const x = area.x + (rng() * 2 - 1) * area.rx;
    const z = area.z + (rng() * 2 - 1) * area.rz;
    const h = heightAt(x, z);
    if (h < minH || h > maxH) continue;
    if (slopeAt(x, z) > maxSlope) continue;
    if (onRunway(x, z, 90)) continue;
    out.push({ x, z, y: h, s: 0.75 + rng() * 0.7, rot: rng() * Math.PI * 2, tint: rng() });
  }
  return out;
}

// Harbour village south-east of the strip, houses facing the water.
export const HOUSES = scatterOnLand(46, 2.5, 60, 0.55, { x: -880, z: -1280, rx: 430, rz: 300 })
  .map((p) => ({ ...p, w: 14 + rng() * 12, d: 12 + rng() * 10, hgt: 8 + rng() * 7 }));

// A second hamlet on South Fields, by its shore.
export const HAMLET = scatterOnLand(20, 2.5, 50, 0.5, { x: 60, z: -1720, rx: 380, rz: 260 })
  .map((p) => ({ ...p, w: 13 + rng() * 11, d: 11 + rng() * 9, hgt: 7 + rng() * 6 }));

export const TREES = [
  ...scatterOnLand(200, 4, 130, 0.8, { x: -1500, z: -650, rx: 1450, rz: 1450 }),
  ...scatterOnLand(120, 4, 210, 0.9, { x: 1500, z: 1400, rx: 1250, rz: 1250 }),
  ...scatterOnLand(90, 4, 110, 0.8, { x: 300, z: -2150, rx: 1150, rz: 1150 }),
  ...scatterOnLand(60, 4, 160, 0.9, { x: -2650, z: 1350, rx: 760, rz: 760 }),
  ...scatterOnLand(60, 4, 150, 0.9, { x: 2450, z: -950, rx: 720, rz: 720 }),
];

export const HANGARS = [
  { x: -1720, z: -815, w: 64, d: 42, hgt: 17, rot: 0 },
  { x: -1560, z: -825, w: 64, d: 42, hgt: 17, rot: 0 },
  { x: -1280, z: -820, w: 46, d: 34, hgt: 13, rot: 0 },
];
export const TOWER = { x: -1405, z: -812, w: 16, d: 16, hgt: 34 };

// Lighthouse on the eastern point of Port Lantern island.
export const LIGHTHOUSE = (() => {
  let best = { x: -120, z: -520, y: -99 };
  for (let x = -420; x < 260; x += 20) {
    for (let z = -820; z < -220; z += 20) {
      const h = heightAt(x, z);
      if (h > 3 && h < 46 && x > best.x) best = { x, z, y: h };
    }
  }
  return best;
})();

// Sailboats at anchor in the harbour and off South Fields.
export const BOATS = [];
{
  let guard = 400;
  while (BOATS.length < 9 && guard-- > 0) {
    const near = BOATS.length < 6 ? { x: -520, z: -1420 } : { x: -180, z: -1560 };
    const x = near.x + (rng() * 2 - 1) * 420;
    const z = near.z + (rng() * 2 - 1) * 320;
    if (heightAt(x, z) > -4) continue;
    BOATS.push({ x, z, rot: rng() * Math.PI * 2, s: 0.8 + rng() * 0.6 });
  }
}

export { ISLANDS };
