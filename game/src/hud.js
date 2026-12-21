// Instruments: the HUD tapes and pitch ladder in chase view, and in cockpit
// view a panel of six lit gauges under a windscreen frame. Also the minimap,
// the next-lantern marker and the warning annunciators.

import { clamp, DEG } from './rng.js';
import { instruments, stallSpeed } from './flight.js';
import { heightAt, RUNWAY, WORLD_HALF } from './world.js';
import { formatTime } from './missions.js';

const INK = 'rgba(240,248,250,0.96)';
const INK_DIM = 'rgba(210,228,235,0.75)';
const AMBER = '#ffc46b';
const PANEL_BG = 'rgba(16,26,34,0.55)';

function panel(ctx, x, y, w, h, r = 8) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL_BG;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,215,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size = 15, color = INK, align = 'center', weight = 600) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// ---- Tapes -------------------------------------------------------------------

function speedTape(ctx, x, cy, knots, stallKt) {
  const H = 300, w = 74;
  panel(ctx, x, cy - H / 2, w, H);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, cy - H / 2, w, H); ctx.clip();
  const pxPerKt = 3.1;
  const lo = Math.max(0, Math.floor((knots - H / 2 / pxPerKt) / 10) * 10);
  for (let v = lo; v < knots + H / 2 / pxPerKt + 10; v += 10) {
    const y = cy + (knots - v) * pxPerKt;
    ctx.strokeStyle = INK_DIM; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + w - 16, y); ctx.lineTo(x + w - 4, y); ctx.stroke();
    if (v % 20 === 0) text(ctx, String(v), x + w - 38, y, 14, INK_DIM);
  }
  // Stall band in red below the stall speed.
  const stallY = cy + (knots - stallKt) * pxPerKt;
  ctx.fillStyle = 'rgba(230,70,55,0.75)';
  ctx.fillRect(x + w - 10, Math.max(stallY, cy - H / 2), 6, cy + H / 2 - Math.max(stallY, cy - H / 2));
  ctx.restore();
  panel(ctx, x - 4, cy - 17, w + 8, 34, 5);
  text(ctx, String(Math.round(knots)), x + w / 2, cy + 1, 21, '#fff', 'center', 700);
  text(ctx, 'KT', x + w / 2, cy - H / 2 - 13, 12, INK_DIM);
}

function altitudeTape(ctx, x, cy, feet, vsiFpm) {
  const H = 300, w = 84;
  panel(ctx, x, cy - H / 2, w, H);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, cy - H / 2, w, H); ctx.clip();
  const pxPerFt = 0.32;
  const lo = Math.max(0, Math.floor((feet - H / 2 / pxPerFt) / 100) * 100);
  for (let v = lo; v < feet + H / 2 / pxPerFt + 100; v += 100) {
    const y = cy + (feet - v) * pxPerFt;
    ctx.strokeStyle = INK_DIM; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + 18, y); ctx.stroke();
    if (v % 200 === 0) text(ctx, String(v), x + 46, y, 14, INK_DIM);
  }
  ctx.restore();
  panel(ctx, x - 4, cy - 17, w + 8, 34, 5);
  text(ctx, String(Math.round(feet)), x + w / 2, cy + 1, 21, '#fff', 'center', 700);
  text(ctx, 'FT', x + w / 2, cy - H / 2 - 13, 12, INK_DIM);
  // Vertical speed needle beside the tape.
  const vx = x + w + 16;
  panel(ctx, vx - 7, cy - 90, 14, 180, 6);
  const vy = cy - clamp(vsiFpm / 2000, -1, 1) * 82;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(vx - 6, vy); ctx.lineTo(vx + 6, vy - 5); ctx.lineTo(vx + 6, vy + 5);
  ctx.closePath(); ctx.fill();
  text(ctx, 'VS', vx, cy - 104, 11, INK_DIM);
}

function headingTape(ctx, cx, y, headingDeg) {
  const W = 430, h = 40;
  panel(ctx, cx - W / 2, y, W, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - W / 2, y, W, h); ctx.clip();
  const pxPerDeg = 3.4;
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
    const rel = ((deg - headingDeg + 540) % 360) - 180;
    const tx = cx + rel * pxPerDeg;
    if (tx < cx - W / 2 - 20 || tx > cx + W / 2 + 20) continue;
    ctx.strokeStyle = INK_DIM; ctx.lineWidth = 1.3;
    const tall = deg % 15 === 0;
    ctx.beginPath(); ctx.moveTo(tx, y + h); ctx.lineTo(tx, y + h - (tall ? 13 : 8)); ctx.stroke();
    if (cardinals[deg]) text(ctx, cardinals[deg], tx, y + 13, 15, deg === 0 ? AMBER : INK, 'center', 700);
    else if (deg % 30 === 0) text(ctx, String(deg / 10), tx, y + 13, 13, INK_DIM);
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + h + 2); ctx.lineTo(cx + 7, y + h + 2); ctx.lineTo(cx, y + h - 7);
  ctx.closePath(); ctx.fill();
  panel(ctx, cx - 34, y - 34, 68, 30, 5);
  text(ctx, `${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`, cx, y - 18, 18, '#fff', 'center', 700);
}

// Pitch ladder + bank arc + flight-path marker, centred on the view.
function attitudeHud(ctx, cx, cy, s) {
  const pxPerDeg = 7.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-s.roll);
  ctx.strokeStyle = 'rgba(240,248,250,0.85)';
  ctx.fillStyle = 'rgba(240,248,250,0.9)';
  ctx.lineWidth = 1.6;
  for (let deg = -30; deg <= 30; deg += 10) {
    if (deg === 0) continue;
    const y = (s.pitch / DEG - deg) * pxPerDeg;
    if (Math.abs(y) > 190) continue;
    const half = deg % 20 === 0 ? 74 : 46;
    ctx.beginPath();
    ctx.moveTo(-half, y); ctx.lineTo(-half * 0.45, y);
    if (deg < 0) { ctx.lineTo(-half * 0.45, y - 7); }
    ctx.moveTo(half * 0.45, y); ctx.lineTo(half, y);
    if (deg < 0) { ctx.moveTo(half * 0.45, y); ctx.lineTo(half * 0.45, y - 7); }
    ctx.stroke();
    text(ctx, String(Math.abs(deg)), -half - 20, y, 12, INK_DIM);
    text(ctx, String(Math.abs(deg)), half + 20, y, 12, INK_DIM);
  }
  // Horizon line.
  const hy = (s.pitch / DEG) * pxPerDeg;
  if (Math.abs(hy) < 210) {
    ctx.strokeStyle = 'rgba(255,196,107,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-150, hy); ctx.lineTo(-52, hy);
    ctx.moveTo(52, hy); ctx.lineTo(150, hy);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 46, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 14, cy + 9);
  ctx.moveTo(cx + 46, cy); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 14, cy + 9);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
  const bankR = 196;
  ctx.strokeStyle = 'rgba(240,248,250,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, bankR, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); ctx.stroke();
  for (const a of [-60, -45, -30, -15, 0, 15, 30, 45, 60]) {
    const ang = -Math.PI / 2 + a * DEG;
    const r0 = bankR - (a % 30 === 0 ? 12 : 7);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * bankR, cy + Math.sin(ang) * bankR);
    ctx.stroke();
  }
  const pa = -Math.PI / 2 + clamp(s.roll, -1.2, 1.2);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(pa) * (bankR - 16), cy + Math.sin(pa) * (bankR - 16));
  ctx.lineTo(cx + Math.cos(pa - 0.045) * bankR, cy + Math.sin(pa - 0.045) * bankR);
  ctx.lineTo(cx + Math.cos(pa + 0.045) * bankR, cy + Math.sin(pa + 0.045) * bankR);
  ctx.closePath(); ctx.fill();
}

// ---- Minimap -------------------------------------------------------------------

let minimapCache = null;
function minimapBase() {
  if (minimapCache) return minimapCache;
  const N = 168;
  const c = document.createElement('canvas');
  c.width = N; c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = -WORLD_HALF + (i / (N - 1)) * WORLD_HALF * 2;
      const z = WORLD_HALF - (j / (N - 1)) * WORLD_HALF * 2;
      const h = heightAt(x, z);
      let r, gg, b;
      if (h < 0) { const t = clamp(-h / 30, 0, 1); r = 26 + 30 * (1 - t); gg = 74 + 60 * (1 - t); b = 112 + 40 * (1 - t); }
      else if (h < 3) { r = 222; gg = 200; b = 152; }
      else if (h > 220) { r = 235; gg = 238; b = 240; }
      else { const t = clamp(h / 220, 0, 1); r = 84 + 60 * t; gg = 140 - 30 * t; b = 72 + 40 * t; }
      const o = (j * N + i) * 4;
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  minimapCache = c;
  return c;
}

function drawMinimap(ctx, x, y, size, s, rings, nextIndex) {
  panel(ctx, x - 6, y - 6, size + 12, size + 12, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 6); ctx.clip();
  ctx.drawImage(minimapBase(), x, y, size, size);
  const toMap = (wx, wz) => [
    x + ((wx + WORLD_HALF) / (WORLD_HALF * 2)) * size,
    y + ((WORLD_HALF - wz) / (WORLD_HALF * 2)) * size,
  ];
  // Runway tick.
  const [rx, ry] = toMap(RUNWAY.cx, RUNWAY.cz);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(rx - 7, ry); ctx.lineTo(rx + 7, ry); ctx.stroke();
  // Rings: gold for next, teal for later, hollow for done.
  rings.forEach((ring, idx) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.beginPath(); ctx.arc(mx, my, idx === nextIndex ? 5.5 : 4, 0, Math.PI * 2);
    if (idx < nextIndex) { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.4; ctx.stroke(); }
    else { ctx.fillStyle = idx === nextIndex ? AMBER : '#5fd8d0'; ctx.fill();
           ctx.strokeStyle = 'rgba(10,20,28,0.8)'; ctx.lineWidth = 1.2; ctx.stroke(); }
  });
  // Plane arrow.
  const [px, py] = toMap(s.x, s.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(10,20,28,0.85)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y - 16, 12, INK_DIM, 'center', 700);
}

// ---- Cockpit panel ---------------------------------------------------------------

function gauge(ctx, cx, cy, r, label, draw) {
  // Bezel and warm backlight.
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.25);
  glow.addColorStop(0, 'rgba(255,196,110,0.20)');
  glow.addColorStop(1, 'rgba(255,196,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#151a20';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3d4652'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.clip();
  draw(cx, cy, r - 6);
  ctx.restore();
  text(ctx, label, cx, cy + r * 0.58, 11, 'rgba(255,214,150,0.9)', 'center', 700);
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
}

function needle(ctx, cx, cy, r, angle, color = '#f4ecd8', width = 3) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.sin(angle) * r * 0.18, cy + Math.cos(angle) * r * 0.18);
  ctx.lineTo(cx + Math.sin(angle) * r * 0.82, cy - Math.cos(angle) * r * 0.82);
  ctx.stroke();
}

function ticks(ctx, cx, cy, r, count, from, to, majorEvery = 5) {
  ctx.strokeStyle = 'rgba(238,240,235,0.9)';
  for (let i = 0; i <= count; i++) {
    const a = from + (to - from) * (i / count);
    const major = i % majorEvery === 0;
    ctx.lineWidth = major ? 2.2 : 1.1;
    const r0 = r * (major ? 0.78 : 0.86);
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
    ctx.lineTo(cx + Math.sin(a) * r * 0.94, cy - Math.cos(a) * r * 0.94);
    ctx.stroke();
  }
}

export function drawCockpit(ctx, W, H, s, time) {
  const inst = instruments(s);
  const panelY = H - 252;
  // Windscreen pillars and glareshield.
  ctx.fillStyle = '#232a31';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(120, 0); ctx.lineTo(196, panelY + 30); ctx.lineTo(0, panelY + 90);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W - 120, 0); ctx.lineTo(W - 196, panelY + 30); ctx.lineTo(W, panelY + 90);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 34);
  // Panel body with a wooden top rail.
  const grad = ctx.createLinearGradient(0, panelY, 0, H);
  grad.addColorStop(0, '#2c333c'); grad.addColorStop(1, '#171c22');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(120, H); ctx.lineTo(196, panelY + 26);
  ctx.quadraticCurveTo(W / 2, panelY - 26, W - 196, panelY + 26);
  ctx.lineTo(W - 120, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6e4f30'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(196, panelY + 26);
  ctx.quadraticCurveTo(W / 2, panelY - 26, W - 196, panelY + 26);
  ctx.stroke();

  const cy = panelY + 108, r = 62;
  const xs = [W / 2 - 345, W / 2 - 207, W / 2 - 69, W / 2 + 69, W / 2 + 207, W / 2 + 345];

  gauge(ctx, xs[0], cy, r, 'KNOTS', (cx, cyy, rr) => {
    ticks(ctx, cx, cyy, rr, 24, -2.35, 2.35, 4);
    for (let v = 0; v <= 240; v += 40) {
      const a = -2.35 + (v / 240) * 4.7;
      text(ctx, String(v), cx + Math.sin(a) * rr * 0.62, cyy - Math.cos(a) * rr * 0.62, 13, INK);
    }
    needle(ctx, cx, cyy, rr, -2.35 + clamp(inst.knots / 240, 0, 1) * 4.7);
  });

  gauge(ctx, xs[1], cy, r, '', (cx, cyy, rr) => {
    // Artificial horizon.
    ctx.save();
    ctx.translate(cx, cyy);
    ctx.rotate(-s.roll);
    const pitchPx = clamp(s.pitch / DEG, -40, 40) * 1.7;
    ctx.fillStyle = '#4a86b8'; ctx.fillRect(-rr * 1.4, -rr * 1.4 + pitchPx, rr * 2.8, rr * 1.4);
    ctx.fillStyle = '#8a6a44'; ctx.fillRect(-rr * 1.4, pitchPx, rr * 2.8, rr * 1.4);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-rr, pitchPx); ctx.lineTo(rr, pitchPx); ctx.stroke();
    for (const d of [-20, -10, 10, 20]) {
      const y = pitchPx - d * 1.7;
      ctx.beginPath(); ctx.moveTo(-rr * 0.36, y); ctx.lineTo(rr * 0.36, y); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - rr * 0.62, cyy); ctx.lineTo(cx - rr * 0.2, cyy); ctx.lineTo(cx - rr * 0.2, cyy + 8);
    ctx.moveTo(cx + rr * 0.62, cyy); ctx.lineTo(cx + rr * 0.2, cyy); ctx.lineTo(cx + rr * 0.2, cyy + 8);
    ctx.stroke();
  });

  gauge(ctx, xs[2], cy, r, 'FEET', (cx, cyy, rr) => {
    ticks(ctx, cx, cyy, rr, 50, 0, Math.PI * 2, 5);
    for (let v = 0; v < 10; v++) {
      const a = (v / 10) * Math.PI * 2;
      text(ctx, String(v), cx + Math.sin(a) * rr * 0.64, cyy - Math.cos(a) * rr * 0.64, 14, INK);
    }
    needle(ctx, cx, cyy, rr, ((inst.feet % 1000) / 1000) * Math.PI * 2);
    needle(ctx, cx, cyy, rr * 0.55, ((inst.feet % 10000) / 10000) * Math.PI * 2, AMBER, 4.4);
  });

  gauge(ctx, xs[3], cy, r, 'HEADING', (cx, cyy, rr) => {
    ctx.save();
    ctx.translate(cx, cyy);
    ctx.rotate(-s.heading);
    ticks(ctx, 0, 0, rr, 36, 0, Math.PI * 2, 3);
    const cards = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
    cards.forEach((label, i) => {
      const a = (i / 12) * Math.PI * 2;
      text(ctx, label, Math.sin(a) * rr * 0.62, -Math.cos(a) * rr * 0.62, 13,
           label === 'N' ? AMBER : INK, 'center', 700);
    });
    ctx.restore();
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cyy - rr + 2); ctx.lineTo(cx + 6, cyy - rr + 2); ctx.lineTo(cx, cyy - rr + 13);
    ctx.closePath(); ctx.fill();
    // Little plane symbol.
    ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx, cyy - 15); ctx.lineTo(cx, cyy + 13);
    ctx.moveTo(cx - 17, cyy + 1); ctx.lineTo(cx + 17, cyy + 1);
    ctx.moveTo(cx - 8, cyy + 13); ctx.lineTo(cx + 8, cyy + 13);
    ctx.stroke();
  });

  gauge(ctx, xs[4], cy, r, 'VERT SPEED', (cx, cyy, rr) => {
    // Zero at nine o'clock; climb sweeps clockwise over the top.
    ticks(ctx, cx, cyy, rr, 20, -Math.PI / 2 - Math.PI, -Math.PI / 2 + Math.PI, 5);
    text(ctx, 'UP', cx, cyy - rr * 0.55, 11, INK_DIM);
    text(ctx, 'DN', cx, cyy + rr * 0.55, 11, INK_DIM);
    text(ctx, '0', cx - rr * 0.62, cyy, 12, INK);
    needle(ctx, cx, cyy, rr, -Math.PI / 2 + clamp(inst.vsiFpm / 2000, -1, 1) * Math.PI);
  });

  gauge(ctx, xs[5], cy, r, 'RPM ×100', (cx, cyy, rr) => {
    ticks(ctx, cx, cyy, rr, 25, -2.35, 2.35, 5);
    for (let v = 0; v <= 25; v += 5) {
      const a = -2.35 + (v / 25) * 4.7;
      text(ctx, String(v), cx + Math.sin(a) * rr * 0.62, cyy - Math.cos(a) * rr * 0.62, 13, INK);
    }
    needle(ctx, cx, cyy, rr, -2.35 + clamp(inst.rpm / 2500, 0, 1) * 4.7);
  });

  // Annunciator lamps and fuel gauge under the six-pack.
  const lampY = panelY + 202;
  const lamp = (x, label, on, color) => {
    ctx.fillStyle = on ? color : 'rgba(70,80,88,0.8)';
    ctx.beginPath(); ctx.roundRect(x - 44, lampY - 13, 88, 26, 5); ctx.fill();
    text(ctx, label, x, lampY + 1, 12, on ? '#1a1206' : 'rgba(200,210,215,0.65)', 'center', 800);
  };
  lamp(W / 2 - 276, 'STALL', s.stalled && (time % 0.7) < 0.45, '#ff5040');
  lamp(W / 2 - 138, 'GEAR', s.gear > 0.9, '#69d97a');
  lamp(W / 2, s.flaps ? `FLAPS ${s.flaps}` : 'FLAPS', s.flaps > 0, '#ffc46b');
  lamp(W / 2 + 138, 'FUEL LOW', s.fuel < 32 && (time % 1) < 0.6, '#ffb340');
  lamp(W / 2 + 276, 'ENGINE', !s.engineOn, '#ff5040');

  // Yoke, turning with the ailerons.
  ctx.save();
  ctx.translate(W / 2, H - 18);
  ctx.rotate(clamp(s.roll * 0.7, -0.8, 0.8));
  ctx.strokeStyle = '#20262d'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 26, 74, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.strokeStyle = '#39434e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 26, 74, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = '#2a323b';
  ctx.beginPath(); ctx.roundRect(-30, 8, 60, 34, 9); ctx.fill();
  text(ctx, 'LANTERN', 0, 26, 11, AMBER, 'center', 800);
  ctx.restore();
}

// ---- The whole HUD -----------------------------------------------------------------

export function drawHud(ctx, W, H, s, view) {
  const inst = instruments(s);
  const cy = H / 2 - 30;
  headingTape(ctx, W / 2, 52, inst.headingDeg);
  speedTape(ctx, 26, cy, inst.knots, stallSpeed(s) * 1.94384);
  altitudeTape(ctx, W - 140, cy, inst.feet, inst.vsiFpm);
  if (view.camera !== 'cockpit') attitudeHud(ctx, W / 2, cy, s);

  // Mission card, top left.
  panel(ctx, 22, 22, 252, 96, 10);
  text(ctx, view.mission.name.toUpperCase(), 40, 44, 15, AMBER, 'left', 800);
  text(ctx, `Lanterns  ${view.ringsHit} / ${view.rings.length}`, 40, 70, 16, INK, 'left');
  text(ctx, `Time  ${formatTime(view.elapsed)}`, 40, 94, 16, INK, 'left');
  // Lantern pips.
  view.rings.forEach((_, i) => {
    const px = 176 + i * 17;
    ctx.beginPath(); ctx.arc(px, 70, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = i < view.ringsHit ? AMBER : i === view.ringsHit ? '#5fd8d0' : 'rgba(200,220,228,0.3)';
    ctx.fill();
  });

  // Throttle and fuel, bottom left (the cockpit panel carries its own).
  if (view.camera !== 'cockpit') {
    const bx = 26, by = H - 118;
  panel(ctx, bx, by, 196, 96, 10);
  text(ctx, 'THROTTLE', bx + 16, by + 20, 12, INK_DIM, 'left', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(bx + 16, by + 32, 164, 12);
  ctx.fillStyle = AMBER;
  ctx.fillRect(bx + 16, by + 32, 164 * s.throttle, 12);
  text(ctx, 'FUEL', bx + 16, by + 62, 12, INK_DIM, 'left', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(bx + 16, by + 74, 164, 12);
  ctx.fillStyle = s.fuel < 32 ? '#ff5040' : '#69d97a';
  ctx.fillRect(bx + 16, by + 74, 164 * clamp(s.fuel / 220, 0, 1), 12);
  text(ctx, `${Math.round(s.fuel)} L`, bx + 180, by + 62, 12, INK, 'right');

  // Gear / flaps / light state, bottom centre-left.
  const gy = H - 40;
  const chip = (x, label, on, color = '#69d97a') => {
    panel(ctx, x, gy - 15, 92, 30, 6);
    text(ctx, label, x + 46, gy + 1, 13, on ? color : INK_DIM, 'center', 800);
  };
  chip(238, s.gear > 0.9 ? 'GEAR DN' : s.gear < 0.1 ? 'GEAR UP' : 'GEAR ···', s.gear > 0.9);
  chip(340, s.flaps ? `FLAPS ${s.flaps}` : 'FLAPS UP', s.flaps > 0, AMBER);
  chip(442, view.landingLight ? 'LIGHT ON' : 'LIGHT', view.landingLight, '#ffe9b0');
  }

  if (view.camera !== 'cockpit') drawMinimap(ctx, W - 196, H - 196, 168, s, view.rings, view.ringsHit);

  // Next-lantern marker, clamped to the screen edge when off-view.
  if (view.target) {
    const t = view.target;
    const mx = clamp(t.x, 70, W - 70), my = clamp(t.y, 120, H - 130);
    const pulse = 1 + Math.sin(view.time * 4) * 0.12;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2.6;
    const rr = 13 * pulse;
    ctx.strokeRect(-rr, -rr, rr * 2, rr * 2);
    ctx.restore();
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
    const dist = t.dist >= 1000 ? `${(t.dist / 1000).toFixed(1)} km` : `${Math.round(t.dist)} m`;
    text(ctx, dist, mx, my + 34, 14, AMBER, 'center', 700);
  } else if (view.ringsHit >= view.rings.length && !s.onGround) {
    text(ctx, 'ALL LANTERNS LIT — LAND AT PORT LANTERN', W / 2, 128, 19, AMBER, 'center', 800);
  }

  // Warnings.
  if (s.stalled && (view.time % 0.7) < 0.45) {
    text(ctx, '⚠ STALL', W / 2, cy - 150, 30, '#ff5040', 'center', 900);
  } else if (!s.onGround && s.y < 130 && s.gear < 0.9 && s.speed < 40) {
    text(ctx, '⚠ GEAR', W / 2, cy - 150, 26, '#ffb340', 'center', 900);
  }
  if (!s.engineOn && !s.onGround) {
    text(ctx, 'ENGINE OUT — GLIDE HOME', W / 2, cy - 112, 19, '#ffb340', 'center', 800);
  }

  // Transient message banner.
  if (view.message && view.time < view.messageUntil) {
    const fade = clamp((view.messageUntil - view.time) / 0.5, 0, 1);
    ctx.globalAlpha = fade;
    panel(ctx, W / 2 - 230, 108, 460, 44, 10);
    text(ctx, view.message, W / 2, 131, 19, '#fff', 'center', 700);
    ctx.globalAlpha = 1;
  }
}
