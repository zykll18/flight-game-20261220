// The mail plane: a cream-and-teal float biplane built from flat-shaded boxes
// and prisms — twin floats, cabane and interplane struts, a spinning prop disc,
// nav lights, and the pilot with a fluttering scarf. Local axes: x right,
// y up, z toward the nose.

import { clamp } from './rng.js';
import { shade } from './render3d.js';
import { sunDirection } from './scenery.js';

const CREAM = [246, 238, 220];
const TEAL = [28, 122, 128];
const TEAL_DARK = [20, 92, 100];
const RED = [198, 64, 52];
const WOOD = [122, 86, 56];
const DARK = [44, 46, 52];

function basis(heading, pitch, roll) {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const fwd = [sh * cp, sp, ch * cp];
  const right0 = [ch, 0, -sh];
  const up0 = [ // fwd × right0
    fwd[1] * right0[2] - fwd[2] * right0[1],
    fwd[2] * right0[0] - fwd[0] * right0[2],
    fwd[0] * right0[1] - fwd[1] * right0[0],
  ];
  return {
    fwd,
    right: [right0[0] * cr + up0[0] * sr, right0[1] * cr + up0[1] * sr, right0[2] * cr + up0[2] * sr],
    up: [up0[0] * cr - right0[0] * sr, up0[1] * cr - right0[1] * sr, up0[2] * cr - right0[2] * sr],
  };
}

// opts.parts: 'full' for chase view, 'cockpit' draws only what the pilot sees
// over the nose (cowling, upper wing, float tips), 'none' skips the model.
export function drawBiplane(painter, s, pal, time, opts = {}) {
  const parts = opts.parts ?? 'full';
  if (parts === 'none') return;
  const B = basis(s.heading, s.pitch, s.roll);
  const sun = sunDirection(pal);
  const P = (lx, ly, lz) => [
    s.x + B.right[0] * lx + B.up[0] * ly + B.fwd[0] * lz,
    s.y + B.right[1] * lx + B.up[1] * ly + B.fwd[1] * lz,
    s.z + B.right[2] * lx + B.up[2] * ly + B.fwd[2] * lz,
  ];

  // One flat-shaded quad from local points, lit by its world normal.
  const quad = (a, b, c, d, color, alpha = 1) => {
    const A = P(...a), Bp = P(...b), C = P(...c), D = P(...d);
    const ux = Bp[0] - A[0], uy = Bp[1] - A[1], uz = Bp[2] - A[2];
    const vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const lit = pal.ambient + 0.58 * Math.abs(nx * sun[0] + ny * sun[1] + nz * sun[2]);
    painter.poly([A, Bp, C, D], shade(color, lit), { alpha, fog: 0.25 });
  };
  const tri = (a, b, c, color, alpha = 1) => quad(a, b, c, c, color, alpha);

  // A tapered box between two stations: [z, halfWidth, yBottom, yTop].
  const hullSection = (s0, s1, colorTop, colorSide) => {
    const [z0, w0, b0, t0] = s0, [z1, w1, b1, t1] = s1;
    quad([-w0, t0, z0], [w0, t0, z0], [w1, t1, z1], [-w1, t1, z1], colorTop);            // deck
    quad([-w0, b0, z0], [-w1, b1, z1], [w1, b1, z1], [w0, b0, z0], shade(colorSide, 0.8)); // belly
    quad([w0, b0, z0], [w1, b1, z1], [w1, t1, z1], [w0, t0, z0], colorSide);              // right
    quad([-w1, b1, z1], [-w0, b0, z0], [-w0, t0, z0], [-w1, t1, z1], colorSide);          // left
  };

  if (parts === 'full') {
    // Fuselage stations, tail to nose.
    hullSection([-4.6, 0.16, 0.28, 0.78], [-2.6, 0.42, -0.05, 0.95], TEAL, CREAM);
    hullSection([-2.6, 0.42, -0.05, 0.95], [-0.6, 0.56, -0.32, 1.02], TEAL, CREAM);
    hullSection([-0.6, 0.56, -0.32, 1.02], [1.5, 0.6, -0.38, 1.0], TEAL, CREAM);
    hullSection([1.5, 0.6, -0.38, 1.0], [2.9, 0.58, -0.3, 0.92], RED, CREAM);
    // Teal cheatline along the flank.
    quad([0.57, 0.18, -2.6], [0.61, 0.18, 1.5], [0.61, 0.44, 1.5], [0.57, 0.44, -2.6], TEAL);
    quad([-0.61, 0.18, 1.5], [-0.57, 0.18, -2.6], [-0.57, 0.44, -2.6], [-0.61, 0.44, 1.5], TEAL);
    // Tail feathers: tailplane, elevators, fin and striped rudder.
    quad([-1.9, 0.62, -4.9], [1.9, 0.62, -4.9], [1.7, 0.62, -3.9], [-1.7, 0.62, -3.9], TEAL);
    quad([-1.9, 0.56, -4.9], [1.9, 0.56, -4.9], [1.7, 0.56, -3.9], [-1.7, 0.56, -3.9], TEAL_DARK);
    quad([0.07, 0.7, -4.95], [0.07, 0.7, -3.7], [0.07, 1.95, -4.15], [0.07, 1.95, -4.95], RED);
    quad([-0.07, 0.7, -3.7], [-0.07, 0.7, -4.95], [-0.07, 1.95, -4.95], [-0.07, 1.95, -4.15], RED);
    quad([0.08, 1.28, -4.95], [0.08, 1.28, -4.32], [0.08, 1.62, -4.32], [0.08, 1.62, -4.95], CREAM);
    quad([-0.08, 1.28, -4.32], [-0.08, 1.28, -4.95], [-0.08, 1.62, -4.95], [-0.08, 1.62, -4.32], CREAM);
  }

  // Engine cowling and spinner.
  hullSection([2.9, 0.58, -0.3, 0.92], [3.75, 0.5, -0.18, 0.82], RED, RED);
  tri([0, 0.34, 4.45], [-0.3, 0.62, 3.78], [0.3, 0.62, 3.78], shade(RED, 1.1));
  tri([0, 0.34, 4.45], [0.3, 0.06, 3.78], [-0.3, 0.06, 3.78], shade(RED, 0.85));

  // Propeller: translucent disc plus two blurred blades when turning.
  const rpmFrac = s.engineOn ? 0.25 + s.throttle * 0.75 : 0;
  if (rpmFrac > 0.03) {
    const disc = [];
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      disc.push(P(Math.cos(a) * 1.62, 0.34 + Math.sin(a) * 1.62, 3.86));
    }
    painter.poly(disc, [70, 62, 58], { alpha: 0.16 + rpmFrac * 0.13, fog: 0.1 });
    const ba = time * (14 + rpmFrac * 46);
    for (const off of [0, Math.PI]) {
      const a = ba + off;
      quad([Math.cos(a) * 0.24, 0.34 + Math.sin(a) * 0.24, 3.88],
           [Math.cos(a + 0.055) * 1.58, 0.34 + Math.sin(a + 0.055) * 1.58, 3.88],
           [Math.cos(a - 0.055) * 1.58, 0.34 + Math.sin(a - 0.055) * 1.58, 3.88],
           [Math.cos(a) * 0.24, 0.34 + Math.sin(a) * 0.24, 3.88], WOOD, 0.34);
    }
  } else {
    quad([-0.13, 0.34 - 1.55, 3.88], [0.13, 0.34 - 1.55, 3.88],
         [0.13, 0.34 + 1.55, 3.88], [-0.13, 0.34 + 1.55, 3.88], WOOD);
  }

  // Wings: upper on cabane struts, lower through the fuselage. Cream tips.
  // In cockpit view the upper wing keeps a centre-section cutout, as many
  // mail biplanes had, so the pilot can see the strip over the nose.
  const wing = (span, y, zLead, chord, color, centreGap = 0) => {
    const hs = span / 2, tip = span * 0.16;
    const zTrail = zLead - chord;
    const spans = centreGap > 0
      ? [[-hs, -hs + tip, CREAM], [-hs + tip, -centreGap, color],
         [centreGap, hs - tip, color], [hs - tip, hs, CREAM]]
      : [[-hs, -hs + tip, CREAM], [-hs + tip, hs - tip, color], [hs - tip, hs, CREAM]];
    for (const [x0, x1, col] of spans) {
      quad([x0, y, zLead], [x1, y, zLead], [x1, y - 0.05, zTrail], [x0, y - 0.05, zTrail], col);
      quad([x0, y - 0.13, zTrail], [x1, y - 0.13, zTrail], [x1, y - 0.13, zLead], [x0, y - 0.13, zLead],
           shade(col, 0.72));
      quad([x0, y - 0.13, zLead], [x1, y - 0.13, zLead], [x1, y, zLead], [x0, y, zLead], shade(col, 0.9));
    }
  };
  wing(11.6, 2.06, 1.95, 1.75, TEAL, parts === 'cockpit' ? 2.3 : 0); // upper wing
  if (parts === 'full') wing(9.8, -0.18, 1.8, 1.6, TEAL);  // lower wing

  if (parts === 'full') {
    // Struts: cabane pair and two interplane bays each side.
    const strut = (a, b) => {
      const wdt = 0.055;
      quad([a[0] - wdt, a[1], a[2]], [a[0] + wdt, a[1], a[2]],
           [b[0] + wdt, b[1], b[2]], [b[0] - wdt, b[1], b[2]], WOOD);
    };
    for (const sgn of [-1, 1]) {
      strut([sgn * 0.42, 0.95, 1.7], [sgn * 0.85, 2.0, 1.75]);
      strut([sgn * 0.42, 0.95, 0.55], [sgn * 0.85, 2.0, 0.6]);
      for (const bx of [2.5, 4.35]) {
        strut([sgn * bx, -0.12, 1.62], [sgn * (bx + 0.35), 2.0, 1.78]);
        strut([sgn * bx, -0.12, 0.42], [sgn * (bx + 0.35), 2.0, 0.58]);
      }
      // Float struts and spreader bars.
      strut([sgn * 0.5, -0.3, 1.9], [sgn * 1.35, -1.85, 2.1]);
      strut([sgn * 0.5, -0.3, 0.1], [sgn * 1.35, -1.85, 0.2]);
      strut([sgn * 0.42, -0.1, -1.3], [sgn * 1.35, -1.85, -0.9]);
    }
    quad([-1.35, -1.8, 2.1], [1.35, -1.8, 2.1], [1.35, -1.92, 2.1], [-1.35, -1.92, 2.1], WOOD);
    quad([-1.35, -1.8, -0.9], [1.35, -1.8, -0.9], [1.35, -1.92, -0.9], [-1.35, -1.92, -0.9], WOOD);

    // Twin floats with stepped hulls.
    for (const sgn of [-1, 1]) {
      const fx = sgn * 1.35;
      hullSectionAt(fx, [[3.4, 0.3, -2.35, -1.95], [2.2, 0.36, -2.5, -1.92],
                         [-0.6, 0.36, -2.42, -1.92], [-2.4, 0.24, -2.1, -1.9]], TEAL, TEAL_DARK);
    }

    // Cockpit: dark opening, coaming, windscreen, pilot and scarf.
    quad([-0.44, 1.04, -0.55], [0.44, 1.04, -0.55], [0.44, 1.04, 0.75], [-0.44, 1.04, 0.75], DARK);
    quad([-0.46, 1.06, 0.78], [0.46, 1.06, 0.78], [0.4, 1.52, 0.98], [-0.4, 1.52, 0.98],
         [190, 225, 235], 0.4);
    // Pilot: shoulders, helmeted head, goggles band.
    quad([-0.34, 1.02, -0.32], [0.34, 1.02, -0.32], [0.3, 1.42, -0.05], [-0.3, 1.42, -0.05],
         [96, 74, 52]);
    const head = P(0, 1.62, -0.12);
    painter.billboard(head[0], head[1], head[2], 0.52, [150, 108, 72], 1);
    const scarfWave = Math.sin(time * 9) * 0.14;
    quad([-0.1, 1.5, -0.3], [0.12, 1.52, -0.3],
         [0.3 + scarfWave, 1.38, -1.5], [0.05 + scarfWave, 1.3, -1.55], RED);
    // Canvas mail sack lashed behind the cockpit.
    quad([-0.4, 1.0, -1.55], [0.4, 1.0, -1.55], [0.36, 1.34, -0.85], [-0.36, 1.34, -0.85],
         [172, 150, 108]);
  }

  // Nav lights and the fin beacon; landing light glow in the upper wing.
  const blink = (time % 1.4) < 0.16;
  const light = (lx, ly, lz, color, size = 0.55) => {
    const p = P(lx, ly, lz);
    painter.billboard(p[0], p[1], p[2], size, color, 0.95);
  };
  light(-5.8, 2.02, 1.6, [255, 64, 52]);
  light(5.8, 2.02, 1.6, [64, 255, 120]);
  if (parts === 'full') {
    light(0, 0.66, -4.95, [255, 250, 235], 0.3);
    if (blink) light(0, 2.02, -4.55, [255, 60, 50], 0.7);
  }
  if (opts.landingLight) {
    light(-2.2, 2.0, 1.98, [255, 240, 200], 0.85);
    light(2.2, 2.0, 1.98, [255, 240, 200], 0.85);
  }

  function hullSectionAt(fx, stations, colorTop, colorSide) {
    for (let i = 0; i < stations.length - 1; i++) {
      const [z0, w0, b0, t0] = stations[i], [z1, w1, b1, t1] = stations[i + 1];
      quad([fx - w0, t0, z0], [fx + w0, t0, z0], [fx + w1, t1, z1], [fx - w1, t1, z1], colorTop);
      quad([fx - w0, b0, z0], [fx - w1, b1, z1], [fx + w1, b1, z1], [fx + w0, b0, z0], shade(colorSide, 0.8));
      quad([fx + w0, b0, z0], [fx + w1, b1, z1], [fx + w1, t1, z1], [fx + w0, t0, z0], colorSide);
      quad([fx - w1, b1, z1], [fx - w0, b0, z0], [fx - w0, t0, z0], [fx - w1, t1, z1], colorSide);
    }
    const [zf, wf, bf, tf] = stations[0];
    quad([fx - wf, bf, zf], [fx + wf, bf, zf], [fx + wf, tf, zf], [fx - wf, tf, zf], colorSide);
  }
}

export { clamp };
