// Scenery: turns the archipelago into flat-shaded polygons for the painter —
// terrain with patchwork fields, dawn sea, the airfield strip with edge lights,
// harbour houses with lit windows, hangars, the lighthouse and its beam, trees,
// sailboats, checkpoint rings and flat-bottomed clouds.

import { GRID_N, GRID_STEP, WORLD_HALF, gridHeight, heightAt, RUNWAY,
         HOUSES, HAMLET, TREES, HANGARS, TOWER, LIGHTHOUSE, BOATS } from './world.js';
import { clamp, lerp, fbm, hash2, DEG } from './rng.js';
import { shade, mixColor } from './render3d.js';

export const PALETTES = {
  dawn: {
    skyTop: [58, 74, 128], skyMid: [196, 138, 130], skyHorizon: [252, 196, 138],
    sun: [255, 214, 150], sunAz: 78 * DEG, sunEl: 9 * DEG,
    fog: [243, 196, 158], fogNear: 1100, fogFar: 5600,
    seaDeep: [44, 88, 118], seaShallow: [72, 130, 148],
    ambient: 0.58, warm: [255, 190, 130], cloud: [250, 214, 196], cloudShade: [176, 150, 168],
  },
  morning: {
    skyTop: [74, 128, 196], skyMid: [150, 190, 224], skyHorizon: [226, 238, 240],
    sun: [255, 244, 214], sunAz: 115 * DEG, sunEl: 32 * DEG,
    fog: [205, 224, 232], fogNear: 1500, fogFar: 6800,
    seaDeep: [30, 92, 138], seaShallow: [92, 172, 176],
    ambient: 0.66, warm: [255, 236, 196], cloud: [252, 252, 250], cloudShade: [188, 202, 218],
  },
  stormdusk: {
    skyTop: [44, 48, 74], skyMid: [104, 92, 112], skyHorizon: [232, 150, 104],
    sun: [255, 168, 104], sunAz: 262 * DEG, sunEl: 5 * DEG,
    fog: [168, 138, 138], fogNear: 700, fogFar: 4200,
    seaDeep: [30, 52, 76], seaShallow: [66, 104, 118],
    ambient: 0.5, warm: [255, 160, 104], cloud: [150, 138, 152], cloudShade: [96, 90, 108],
  },
};

export function sunDirection(pal) {
  return [
    Math.sin(pal.sunAz) * Math.cos(pal.sunEl),
    Math.sin(pal.sunEl),
    Math.cos(pal.sunAz) * Math.cos(pal.sunEl),
  ];
}

// ---- Terrain ---------------------------------------------------------------

const FIELD_COLORS = [
  [122, 168, 84],   // pasture
  [196, 178, 96],   // wheat
  [96, 148, 76],    // young crop
  [148, 116, 78],   // ploughed
  [110, 160, 96],   // meadow
];

function terrainColor(x, z, h, slope, pal) {
  if (h < 0.4) {
    const t = clamp(-h / 42, 0, 1);
    return mixColor(pal.seaShallow, pal.seaDeep, t);
  }
  let base;
  if (h < 2.2) base = [226, 204, 156];                       // sand
  else if (h > 255) base = [238, 242, 246];                  // snow cap
  else if (h > 185) base = mixColor([128, 124, 118], [238, 242, 246], (h - 185) / 70);
  else if (slope > 0.62) base = [116, 110, 104];             // bare rock
  else if (h < 95 && slope < 0.34) {
    // Patchwork fields on the gentle lowland, hedged by noise.
    const cell = hash2(Math.floor(x / 210), Math.floor(z / 210), 7);
    base = FIELD_COLORS[Math.floor(cell * FIELD_COLORS.length) % FIELD_COLORS.length];
    const hedge = fbm(x / 90, z / 90, 19, 2);
    if (hedge > 0.72) base = mixColor(base, [52, 92, 54], 0.55);
  } else {
    const forest = fbm(x / 300, z / 300, 31, 3);
    base = mixColor([86, 138, 74], [46, 96, 58], clamp(forest * 1.5 - 0.25, 0, 1));
    if (h > 130) base = mixColor(base, [110, 116, 96], (h - 130) / 90);
  }
  return base;
}

function cellNormal(i, j) {
  const hl = gridHeight(i - 1, j), hr = gridHeight(i + 1, j);
  const hd = gridHeight(i, j - 1), hu = gridHeight(i, j + 1);
  const nx = (hl - hr) / (2 * GRID_STEP), nz = (hd - hu) / (2 * GRID_STEP);
  const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
  return [nx * inv, inv, nz * inv];
}

export function drawTerrain(painter, cam, pal, sunDir) {
  const ci = Math.round((cam.x + WORLD_HALF) / GRID_STEP);
  const cj = Math.round((cam.z + WORLD_HALF) / GRID_STEP);
  // Near field at full resolution, far field in 4x4 blocks.
  for (const pass of [{ step: 1, radius: 34 }, { step: 4, radius: 76 }]) {
    const { step, radius } = pass;
    const i0 = Math.max(0, ci - radius), i1 = Math.min(GRID_N - step, ci + radius);
    const j0 = Math.max(0, cj - radius), j1 = Math.min(GRID_N - step, cj + radius);
    for (let j = j0; j <= j1; j += step) {
      for (let i = i0; i <= i1; i += step) {
        if (step > 1 && Math.abs(i - ci) < 36 && Math.abs(j - cj) < 36) continue;
        const x0 = -WORLD_HALF + i * GRID_STEP, z0 = -WORLD_HALF + j * GRID_STEP;
        const x1 = x0 + step * GRID_STEP, z1 = z0 + step * GRID_STEP;
        const h00 = gridHeight(i, j), h10 = gridHeight(i + step, j);
        const h01 = gridHeight(i, j + step), h11 = gridHeight(i + step, j + step);
        const hAvg = (h00 + h10 + h01 + h11) / 4;
        const n = cellNormal(i + (step >> 1), j + (step >> 1));
        const slope = 1 - n[1];
        const base = terrainColor(x0 + step * 25, z0 + step * 25, hAvg, slope * 2.4, pal);
        // The sea is unlit (its colour already carries the depth); land is
        // flat per cell so the triangle split never reads as wireframe.
        const lit = hAvg < 0.4 ? 1
          : pal.ambient + 0.62 * Math.max(0, n[0] * sunDir[0] + n[1] * sunDir[1] + n[2] * sunDir[2]);
        const colA = shade(base, lit);
        const colB = colA;
        const y00 = Math.max(h00, -1.5), y10 = Math.max(h10, -1.5);
        const y01 = Math.max(h01, -1.5), y11 = Math.max(h11, -1.5);
        painter.poly([[x0, y00, z0], [x1, y10, z0], [x1, y11, z1]], colA);
        painter.poly([[x0, y00, z0], [x1, y11, z1], [x0, y01, z1]], colB);
      }
    }
  }
  // Open sea to the horizon: an annulus of wedges beyond the chart.
  const SEG = 28;
  for (let k = 0; k < SEG; k++) {
    const a0 = (k / SEG) * Math.PI * 2, a1 = ((k + 1) / SEG) * Math.PI * 2;
    const r0 = 3300, r1 = 15000;
    painter.poly([
      [Math.sin(a0) * r0, -0.6, Math.cos(a0) * r0],
      [Math.sin(a1) * r0, -0.6, Math.cos(a1) * r0],
      [Math.sin(a1) * r1, -0.6, Math.cos(a1) * r1],
      [Math.sin(a0) * r1, -0.6, Math.cos(a0) * r1],
    ], pal.seaDeep, { fog: 0.92 });
  }
}

// ---- Airfield ----------------------------------------------------------------

function flatQuad(painter, cx, cz, y, along, across, len, wid, color, opts) {
  const sx = Math.sin(RUNWAY.heading), sz = Math.cos(RUNWAY.heading);
  const px = Math.cos(RUNWAY.heading), pz = -Math.sin(RUNWAY.heading);
  const corner = (a, b) => [cx + sx * a + px * b, y, cz + sz * a + pz * b];
  painter.poly([
    corner(along - len / 2, across - wid / 2), corner(along + len / 2, across - wid / 2),
    corner(along + len / 2, across + wid / 2), corner(along - len / 2, across + wid / 2),
  ], color, opts);
}

export function drawAirfield(painter, pal, time) {
  const y = RUNWAY.elev + 0.22;
  // Apron and taxiway first (under the strip markings).
  flatQuad(painter, RUNWAY.cx, RUNWAY.cz, y - 0.06, -40, -95, 560, 120, [96, 98, 102]);
  flatQuad(painter, RUNWAY.cx, RUNWAY.cz, y - 0.05, -40, -52, 120, 26, [100, 102, 106]);
  // Asphalt strip.
  flatQuad(painter, RUNWAY.cx, RUNWAY.cz, y, 0, 0, RUNWAY.length, RUNWAY.width, [52, 54, 60]);
  // Threshold piano keys at both ends.
  for (const end of [-1, 1]) {
    for (let k = -2; k <= 2; k++) {
      flatQuad(painter, RUNWAY.cx, RUNWAY.cz, y + 0.05,
        end * (RUNWAY.length / 2 - 26), k * 8.4, 34, 3.6, [238, 240, 238], { fog: 0.7 });
    }
  }
  // Centreline dashes and edge lines.
  for (let a = -RUNWAY.length / 2 + 70; a < RUNWAY.length / 2 - 60; a += 56) {
    flatQuad(painter, RUNWAY.cx, RUNWAY.cz, y + 0.05, a, 0, 30, 1.7, [240, 242, 240], { fog: 0.7 });
  }
  for (const side of [-1, 1]) {
    flatQuad(painter, RUNWAY.cx, RUNWAY.cz, y + 0.04, 0, side * (RUNWAY.width / 2 - 1.4),
      RUNWAY.length, 1.1, [226, 228, 224], { fog: 0.7 });
  }
  // Edge lights, warm against the dawn; PAPI boxes beside the 09 threshold.
  const sx = Math.sin(RUNWAY.heading), sz = Math.cos(RUNWAY.heading);
  const px = Math.cos(RUNWAY.heading), pz = -Math.sin(RUNWAY.heading);
  for (let a = -RUNWAY.length / 2; a <= RUNWAY.length / 2; a += 65) {
    for (const side of [-1, 1]) {
      const lx = RUNWAY.cx + sx * a + px * side * (RUNWAY.width / 2 + 3);
      const lz = RUNWAY.cz + sz * a + pz * side * (RUNWAY.width / 2 + 3);
      painter.billboard(lx, y + 1.1, lz, 3.4, [255, 214, 140], 0.95);
    }
  }
  for (let k = 0; k < 4; k++) {
    const lx = RUNWAY.cx + sx * (-RUNWAY.length / 2 + 120) + px * (-RUNWAY.width / 2 - 14 - k * 7);
    const lz = RUNWAY.cz + sz * (-RUNWAY.length / 2 + 120) + pz * (-RUNWAY.width / 2 - 14 - k * 7);
    painter.billboard(lx, y + 1.4, lz, 3.0, k < 2 ? [255, 240, 220] : [255, 70, 60], 0.95);
  }
  // Windsleeve by the apron, swinging with the breeze.
  const wx = RUNWAY.cx + 210, wz = RUNWAY.cz - 78;
  const wy = heightAt(wx, wz);
  painter.poly([[wx, wy, wz], [wx + 0.5, wy, wz], [wx + 0.5, wy + 11, wz], [wx, wy + 11, wz]], [210, 212, 214]);
  const sway = Math.sin(time * 1.7) * 0.14;
  painter.poly([
    [wx, wy + 10.6, wz], [wx + Math.sin(2.4 + sway) * 7, wy + 10.1, wz + Math.cos(2.4 + sway) * 7],
    [wx + Math.sin(2.4 + sway) * 7, wy + 9.2, wz + Math.cos(2.4 + sway) * 7], [wx, wy + 9.7, wz],
  ], [246, 130, 48]);
}

// ---- Buildings ---------------------------------------------------------------

const WALL_COLORS = [[240, 234, 220], [232, 208, 172], [214, 188, 160], [238, 226, 206], [206, 172, 150]];
const ROOF_COLORS = [[150, 74, 58], [96, 104, 116], [128, 66, 52], [84, 96, 104]];

function rotPoint(x, z, cx, cz, rot) {
  const dx = x - cx, dz = z - cz;
  const c = Math.cos(rot), s = Math.sin(rot);
  return [cx + dx * c - dz * s, cz + dx * s + dz * c];
}

// A house: four walls and a pitched roof, flat-shaded by the sun.
function drawHouse(painter, h, pal, sunDir, litWindows) {
  const { x, z, y, w, d, hgt, rot } = h;
  const hw = w / 2, hd = d / 2;
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
    .map(([lx, lz]) => rotPoint(x + lx, z + lz, x, z, rot));
  const wall = WALL_COLORS[Math.floor(h.tint * WALL_COLORS.length) % WALL_COLORS.length];
  const roof = ROOF_COLORS[Math.floor(h.tint * 7.3) % ROOF_COLORS.length];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const nx = bz - az, nz = -(bx - ax);
    const nl = Math.hypot(nx, nz) || 1;
    const lit = pal.ambient + 0.55 * Math.max(0, (nx / nl) * sunDir[0] + (nz / nl) * sunDir[2]);
    painter.poly([[ax, y - 1, az], [bx, y - 1, bz], [bx, y + hgt, bz], [ax, y + hgt, az]], shade(wall, lit));
  }
  const ridge = hgt + d * 0.34;
  const r0 = rotPoint(x - hw, z, x, z, rot), r1 = rotPoint(x + hw, z, x, z, rot);
  const litR = pal.ambient + 0.6 * Math.max(0, sunDir[1]);
  painter.poly([[corners[0][0], y + hgt, corners[0][1]], [corners[1][0], y + hgt, corners[1][1]],
                [r1[0], y + ridge, r1[1]], [r0[0], y + ridge, r0[1]]], shade(roof, litR));
  painter.poly([[corners[2][0], y + hgt, corners[2][1]], [corners[3][0], y + hgt, corners[3][1]],
                [r0[0], y + ridge, r0[1]], [r1[0], y + ridge, r1[1]]], shade(roof, litR * 0.82));
  painter.poly([[corners[1][0], y + hgt, corners[1][1]], [corners[2][0], y + hgt, corners[2][1]],
                [r1[0], y + ridge, r1[1]]], shade(wall, pal.ambient + 0.2));
  painter.poly([[corners[3][0], y + hgt, corners[3][1]], [corners[0][0], y + hgt, corners[0][1]],
                [r0[0], y + ridge, r0[1]]], shade(wall, pal.ambient + 0.2));
  if (litWindows && h.tint > 0.35) {
    const [wx, wz] = rotPoint(x + hw * 0.4, z + hd + 0.4, x, z, rot);
    painter.billboard(wx, y + hgt * 0.55, wz, 2.6, [255, 196, 110], 0.95);
  }
}

function drawHangar(painter, h, pal, sunDir) {
  const y = heightAt(h.x, h.z);
  const hw = h.w / 2, hd = h.d / 2;
  const wall = [168, 178, 176], roof = [74, 110, 112], door = [52, 92, 96];
  // Walls.
  painter.poly([[h.x - hw, y - 1, h.z + hd], [h.x + hw, y - 1, h.z + hd],
                [h.x + hw, y + h.hgt * 0.62, h.z + hd], [h.x - hw, y + h.hgt * 0.62, h.z + hd]],
               shade(door, pal.ambient + 0.42));
  painter.poly([[h.x - hw, y - 1, h.z - hd], [h.x - hw, y + h.hgt * 0.62, h.z - hd],
                [h.x + hw, y + h.hgt * 0.62, h.z - hd], [h.x + hw, y - 1, h.z - hd]],
               shade(wall, pal.ambient + 0.15));
  for (const s of [-1, 1]) {
    painter.poly([[h.x + s * hw, y - 1, h.z - hd], [h.x + s * hw, y - 1, h.z + hd],
                  [h.x + s * hw, y + h.hgt * 0.62, h.z + hd], [h.x + s * hw, y + h.hgt * 0.62, h.z - hd]],
                 shade(wall, pal.ambient + 0.3));
  }
  // Curved roof in three bands.
  const bands = [[-hd, 0.62], [-hd * 0.45, 0.94], [hd * 0.45, 0.94], [hd, 0.62]];
  for (let i = 0; i < 3; i++) {
    const [z0, f0] = bands[i], [z1, f1] = bands[i + 1];
    painter.poly([[h.x - hw, y + h.hgt * f0, h.z + z0], [h.x + hw, y + h.hgt * f0, h.z + z0],
                  [h.x + hw, y + h.hgt * f1, h.z + z1], [h.x - hw, y + h.hgt * f1, h.z + z1]],
                 shade(roof, pal.ambient + 0.5 - i * 0.07));
  }
}

function drawTower(painter, pal, sunDir) {
  const t = TOWER, y = heightAt(t.x, t.z);
  const hw = t.w / 2;
  const shaft = [226, 220, 208];
  for (const [ax, az, bx, bz, lit] of [
    [-hw, hw, hw, hw, 0.45], [hw, hw, hw, -hw, 0.3], [hw, -hw, -hw, -hw, 0.12], [-hw, -hw, -hw, hw, 0.25],
  ]) {
    painter.poly([[t.x + ax, y - 1, t.z + az], [t.x + bx, y - 1, t.z + bz],
                  [t.x + bx * 0.8, y + t.hgt, t.z + bz * 0.8], [t.x + ax * 0.8, y + t.hgt, t.z + az * 0.8]],
                 shade(shaft, pal.ambient + lit));
  }
  // Lit glass cab and roof.
  const cw = hw * 1.25, cy = y + t.hgt;
  for (const [ax, az, bx, bz] of [[-cw, cw, cw, cw], [cw, cw, cw, -cw], [cw, -cw, -cw, -cw], [-cw, -cw, -cw, cw]]) {
    painter.poly([[t.x + ax, cy, t.z + az], [t.x + bx, cy, t.z + bz],
                  [t.x + bx, cy + 5.5, t.z + bz], [t.x + ax, cy + 5.5, t.z + az]],
                 [255, 206, 128], { fog: 0.5 });
  }
  painter.poly([[t.x - cw * 1.15, cy + 5.5, t.z - cw * 1.15], [t.x + cw * 1.15, cy + 5.5, t.z - cw * 1.15],
                [t.x + cw * 1.15, cy + 5.5, t.z + cw * 1.15], [t.x - cw * 1.15, cy + 5.5, t.z + cw * 1.15]],
               shade([70, 84, 96], pal.ambient + 0.5));
}

function drawLighthouse(painter, pal, time) {
  const L = LIGHTHOUSE, baseY = L.y - 1, H = 42;
  const SEG = 10;
  for (let band = 0; band < 4; band++) {
    const y0 = baseY + (H * band) / 4, y1 = baseY + (H * (band + 1)) / 4;
    const r0 = 6.4 - band * 0.85, r1 = 6.4 - (band + 1) * 0.85;
    const col = band % 2 === 0 ? [238, 236, 230] : [196, 64, 52];
    for (let k = 0; k < SEG; k++) {
      const a0 = (k / SEG) * Math.PI * 2, a1 = ((k + 1) / SEG) * Math.PI * 2;
      const lit = pal.ambient + 0.5 * Math.max(0, Math.sin((a0 + a1) / 2) * 0.8 + 0.35);
      painter.poly([
        [L.x + Math.sin(a0) * r0, y0, L.z + Math.cos(a0) * r0],
        [L.x + Math.sin(a1) * r0, y0, L.z + Math.cos(a1) * r0],
        [L.x + Math.sin(a1) * r1, y1, L.z + Math.cos(a1) * r1],
        [L.x + Math.sin(a0) * r1, y1, L.z + Math.cos(a0) * r1],
      ], shade(col, lit));
    }
  }
  const lampY = baseY + H + 3.4;
  painter.billboard(L.x, lampY, L.z, 9, [255, 226, 160], 0.98);
  painter.poly([[L.x - 4.4, baseY + H + 6.4, L.z - 4.4], [L.x + 4.4, baseY + H + 6.4, L.z - 4.4],
                [L.x, baseY + H + 11, L.z]], shade([52, 58, 68], pal.ambient + 0.4));
  painter.poly([[L.x + 4.4, baseY + H + 6.4, L.z + 4.4], [L.x - 4.4, baseY + H + 6.4, L.z + 4.4],
                [L.x, baseY + H + 11, L.z]], shade([52, 58, 68], pal.ambient + 0.25));
  // The rotating beam: two translucent fans sweeping the dawn sea.
  const ang = time * 0.45;
  for (const dir of [ang, ang + Math.PI]) {
    const ex = L.x + Math.sin(dir) * 1500, ez = L.z + Math.cos(dir) * 1500;
    const px = Math.cos(dir) * 95, pz = -Math.sin(dir) * 95;
    painter.poly([[L.x, lampY, L.z], [ex + px, 2, ez + pz], [ex - px, 2, ez - pz]],
      [255, 232, 178], { alpha: 0.13, fog: 0.25 });
  }
}

// ---- Trees, boats --------------------------------------------------------------

function drawTrees(painter, cam, pal) {
  for (const t of TREES) {
    const dx = t.x - cam.x, dz = t.z - cam.z;
    if (dx * dx + dz * dz > 2300 * 2300) continue;
    const hgt = 15 * t.s, rad = 5.2 * t.s;
    const col = shade(mixColor([38, 92, 52], [74, 128, 62], t.tint), pal.ambient + 0.42);
    const colD = shade(col, 0.78);
    for (let k = 0; k < 4; k++) {
      const a0 = t.rot + (k / 4) * Math.PI * 2, a1 = t.rot + ((k + 1) / 4) * Math.PI * 2;
      painter.poly([
        [t.x + Math.sin(a0) * rad, t.y - 0.5, t.z + Math.cos(a0) * rad],
        [t.x + Math.sin(a1) * rad, t.y - 0.5, t.z + Math.cos(a1) * rad],
        [t.x, t.y + hgt, t.z],
      ], k % 2 ? col : colD);
    }
  }
}

function drawBoats(painter, pal, time) {
  for (const b of BOATS) {
    const bob = Math.sin(time * 0.8 + b.x * 0.01) * 0.35;
    const s = b.s, c = Math.cos(b.rot), sn = Math.sin(b.rot);
    const P = (lx, ly, lz) => [b.x + (lx * c - lz * sn) * s, ly + bob, b.z + (lx * sn + lz * c) * s];
    const hull = shade([240, 238, 232], pal.ambient + 0.4);
    painter.poly([P(-2.2, 0.2, -8), P(2.2, 0.2, -8), P(1.4, 2.2, 6), P(-1.4, 2.2, 6)], hull);
    painter.poly([P(-1.4, 2.2, 6), P(1.4, 2.2, 6), P(0, 2.6, 10.5)], shade([196, 64, 52], pal.ambient + 0.4));
    painter.poly([P(0, 2.4, 2.5), P(0, 17, 2.5), P(0, 3.2, -7.5)],
      shade([250, 248, 240], pal.ambient + 0.55), { fog: 0.8 });
    painter.poly([P(0, 2.4, 3.2), P(0, 13.5, 3.2), P(0, 3.0, 9.6)],
      shade([244, 236, 220], pal.ambient + 0.45), { fog: 0.8 });
  }
}

// ---- Checkpoint rings ------------------------------------------------------------

export function drawRings(painter, rings, nextIndex, pal, time) {
  rings.forEach((ring, idx) => {
    if (idx < nextIndex) return;                    // collected rings vanish
    const isNext = idx === nextIndex;
    const pulse = isNext ? 1 + Math.sin(time * 3.2) * 0.045 : 1;
    const R = ring.r * pulse, tube = isNext ? 2.6 : 1.7;
    const SEG = isNext ? 22 : 14;
    const col = isNext ? [255, 196, 84] : [96, 216, 208];
    // Ring plane faces along its heading: local axes right/up around centre.
    const rx = Math.cos(ring.heading), rz = -Math.sin(ring.heading);
    for (let k = 0; k < SEG; k++) {
      const a0 = (k / SEG) * Math.PI * 2, a1 = ((k + 1) / SEG) * Math.PI * 2;
      const pt = (a, rr) => [
        ring.x + rx * Math.cos(a) * rr,
        ring.y + Math.sin(a) * rr,
        ring.z + rz * Math.cos(a) * rr,
      ];
      const lit = 0.82 + 0.3 * Math.sin(a0 * 2 + time * 2);
      painter.poly([pt(a0, R - tube), pt(a1, R - tube), pt(a1, R + tube), pt(a0, R + tube)],
        shade(col, lit), { alpha: isNext ? 0.98 : 0.75, fog: 0.35 });
    }
    if (isNext) {
      // A shimmering disc inside the ring and a light pillar to the sea,
      // so the next gate reads from miles away.
      const disc = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        disc.push([ring.x + rx * Math.cos(a) * (R - tube), ring.y + Math.sin(a) * (R - tube),
                   ring.z + rz * Math.cos(a) * (R - tube)]);
      }
      painter.poly(disc, [255, 220, 150], { alpha: 0.13 + 0.05 * Math.sin(time * 3.2), fog: 0.2 });
      painter.poly([
        [ring.x - 3, 0, ring.z], [ring.x + 3, 0, ring.z],
        [ring.x + 3, ring.y - R, ring.z], [ring.x - 3, ring.y - R, ring.z],
      ], [255, 210, 130], { alpha: 0.16, fog: 0.3 });
      painter.billboard(ring.x, ring.y, ring.z, R * 0.9, [255, 214, 140], 0.16);
    }
  });
}

// ---- Clouds ------------------------------------------------------------------------

const CLOUDS = [];
{
  let seed = 4242;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 42; i++) {
    CLOUDS.push({
      x: (rnd() * 2 - 1) * 4200, z: (rnd() * 2 - 1) * 4200,
      y: 520 + rnd() * 380, r: 260 + rnd() * 420, squash: 0.32 + rnd() * 0.2,
    });
  }
}

export function drawClouds(painter, pal, time, drift) {
  for (const c of CLOUDS) {
    const cx = ((c.x + time * drift + 4600) % 9200) - 4600;
    for (const [dy, rr, col, alpha] of [
      [0, 1, pal.cloudShade, 0.82],
      [c.r * c.squash * 0.55, 0.78, pal.cloud, 0.9],
      [c.r * c.squash * 1.05, 0.52, pal.cloud, 0.95],
    ]) {
      const pts = [];
      const SEG = 12;
      for (let k = 0; k < SEG; k++) {
        const a = (k / SEG) * Math.PI * 2;
        pts.push([cx + Math.sin(a) * c.r * rr, c.y + dy + Math.sin(a * 3 + c.x) * 7,
                  c.z + Math.cos(a) * c.r * rr * 0.72]);
      }
      painter.poly(pts, col, { alpha, fog: 0.55 });
    }
  }
}

// Everything static in one call, in painter order (the sort decides).
export function drawWorld(painter, cam, pal, time) {
  const sunDir = sunDirection(pal);
  drawTerrain(painter, cam, pal, sunDir);
  drawAirfield(painter, pal, time);
  const litWindows = pal === PALETTES.dawn || pal === PALETTES.stormdusk;
  for (const h of HOUSES) drawHouse(painter, h, pal, sunDir, litWindows);
  for (const h of HAMLET) drawHouse(painter, h, pal, sunDir, litWindows);
  for (const h of HANGARS) drawHangar(painter, h, pal, sunDir);
  drawTower(painter, pal, sunDir);
  drawLighthouse(painter, pal, time);
  drawTrees(painter, cam, pal);
  drawBoats(painter, pal, time);
  drawClouds(painter, pal, time, 7);
}
