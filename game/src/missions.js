// The three mail runs. Each is a chain of glowing checkpoint rings between the
// islands, then home to the strip at Port Lantern. Rings face along the route
// so a clean line threads them in order.

import { DEG } from './rng.js';

// Ring: centre x/y/z, radius, heading the pilot flies through it.
function ring(x, y, z, headingDeg, r = 34) {
  return { x, y, z, heading: headingDeg * DEG, r };
}

export const MISSIONS = [
  {
    id: 'first-light',
    name: 'First Light Post',
    blurb: 'Dawn over a calm sea. Six lanterns to light, then home for breakfast.',
    palette: 'dawn',
    fuel: 190,
    wind: { x: 1.5, z: 0.5, gust: 0.4 },
    parTime: 330,
    rings: [
      ring(-520, 210, -420, 80),
      ring(180, 260, 60, 62),
      ring(880, 300, 620, 48),
      ring(1420, 340, 1080, 30),
      ring(760, 280, 1420, 300),
      ring(-180, 230, 820, 252),
    ],
  },
  {
    id: 'harbour-hop',
    name: 'Harbour Hop',
    blurb: 'Morning breeze, eight drops around the sisters. Mind the fuel gauge.',
    palette: 'morning',
    fuel: 150,
    wind: { x: -4, z: 2.5, gust: 1.6 },
    parTime: 420,
    rings: [
      ring(-420, 180, -1180, 105),
      ring(420, 200, -1560, 88),
      ring(1330, 230, -1180, 55),
      ring(2050, 260, -760, 40, 32),
      ring(2280, 300, -180, 12, 32),
      ring(1560, 320, 420, 318),
      ring(620, 270, 240, 268),
      ring(-420, 210, -180, 238),
    ],
  },
  {
    id: 'storm-mail',
    name: 'Storm Mail',
    blurb: 'Dusk, gusts and a thin tank. Ten lanterns, no second chances.',
    palette: 'stormdusk',
    fuel: 128,
    wind: { x: 7, z: -4, gust: 4.2 },
    parTime: 510,
    rings: [
      ring(-760, 190, 180, 18, 32),
      ring(-980, 240, 980, 8, 32),
      ring(-1900, 290, 1420, 300, 32),
      ring(-2480, 320, 760, 222, 30),
      ring(-2050, 260, -260, 168, 30),
      ring(-1080, 220, -1240, 118, 30),
      ring(-60, 200, -1620, 92, 30),
      ring(980, 240, -1420, 66, 30),
      ring(1820, 290, -820, 38, 30),
      ring(1500, 320, 60, 332, 30),
    ],
  },
];

// Did the plane just pass through the ring? Checks the crossing of the ring
// plane between the previous and current position, within the hoop radius.
export function ringCrossed(ringDef, prev, pos) {
  const nx = Math.sin(ringDef.heading), nz = Math.cos(ringDef.heading);
  const dPrev = (prev.x - ringDef.x) * nx + (prev.z - ringDef.z) * nz;
  const dNow = (pos.x - ringDef.x) * nx + (pos.z - ringDef.z) * nz;
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return false;
  const t = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNow));
  const cx = prev.x + (pos.x - prev.x) * t;
  const cy = prev.y + (pos.y - prev.y) * t;
  const cz = prev.z + (pos.z - prev.z) * t;
  const rx = Math.cos(ringDef.heading), rz = -Math.sin(ringDef.heading);
  const lateral = (cx - ringDef.x) * rx + (cz - ringDef.z) * rz;
  const vertical = cy - ringDef.y;
  return Math.hypot(lateral, vertical) <= ringDef.r;
}

// Score a finished run: rings dominate, then time against par, fuel left and
// the touchdown. Returns { total, stars, lines } for the debrief screen.
export function scoreRun(mission, run) {
  const lines = [];
  const ringPts = run.ringsHit * 1000;
  lines.push([`Lanterns lit ${run.ringsHit}/${mission.rings.length}`, ringPts]);
  let timePts = 0;
  if (run.ringsHit === mission.rings.length) {
    timePts = Math.max(0, Math.round((mission.parTime - run.time) * 6));
    lines.push([`Time ${formatTime(run.time)} (par ${formatTime(mission.parTime)})`, timePts]);
  }
  const fuelPts = Math.round(run.fuelLeft * 4);
  lines.push([`Fuel remaining ${Math.round(run.fuelLeft)} L`, fuelPts]);
  const landingPts = { Greaser: 900, Smooth: 650, Firm: 350, Heavy: 120 }[run.landingGrade] ?? 0;
  if (run.landingGrade) lines.push([`${run.landingGrade} touchdown`, landingPts]);
  const total = ringPts + timePts + fuelPts + landingPts;
  const max = mission.rings.length * 1000 + 900 + 760;
  const stars = run.ringsHit < mission.rings.length ? 0
    : total > max * 0.78 ? 3 : total > max * 0.58 ? 2 : 1;
  return { total, stars, lines };
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
