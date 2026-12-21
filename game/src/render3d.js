// A small software 3D renderer on canvas: world polygons are transformed into
// camera space, clipped against the near plane, painter-sorted far to near and
// flat-shaded with distance fog. No library, no WebGL — just arithmetic.

import { clamp, lerp } from './rng.js';

export function makeCamera(x, y, z, heading, pitch, roll) {
  // Forward, right and up basis from heading (0 = north), pitch and roll.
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
  const right = [
    right0[0] * cr + up0[0] * sr,
    right0[1] * cr + up0[1] * sr,
    right0[2] * cr + up0[2] * sr,
  ];
  const up = [
    up0[0] * cr - right0[0] * sr,
    up0[1] * cr - right0[1] * sr,
    up0[2] * cr - right0[2] * sr,
  ];
  return { x, y, z, fwd, right, up, heading, pitch, roll };
}

// Transform a world point into camera space: [right, up, depth].
export function toCamera(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  return [
    dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2],
    dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2],
    dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2],
  ];
}

export class Painter {
  constructor(ctx, width, height, focal) {
    this.ctx = ctx;
    this.w = width; this.h = height;
    this.focal = focal;             // pixels; ~ height for a 53° vertical fov
    this.polys = [];
    this.fogColor = [240, 205, 170];
    this.fogNear = 900;
    this.fogFar = 5200;
  }

  begin(cam, fogColor, fogNear, fogFar) {
    this.cam = cam;
    this.polys.length = 0;
    if (fogColor) this.fogColor = fogColor;
    if (fogNear) this.fogNear = fogNear;
    if (fogFar) this.fogFar = fogFar;
  }

  // Queue a world-space polygon. pts: [[x,y,z],...], color: [r,g,b],
  // opts: { alpha, fog (0..1 strength), glow (drawn after sort, additive-ish) }
  poly(pts, color, opts = {}) {
    const camPts = new Array(pts.length);
    let depthSum = 0;
    for (let i = 0; i < pts.length; i++) {
      camPts[i] = toCamera(this.cam, pts[i][0], pts[i][1], pts[i][2]);
      depthSum += camPts[i][2];
    }
    const depth = depthSum / pts.length;
    if (depth < -60) return;
    this.polys.push({ pts: camPts, color, depth, alpha: opts.alpha ?? 1, fog: opts.fog ?? 1, glow: !!opts.glow });
  }

  // A camera-facing octagon (clouds, glows, lights) centred at a world point.
  billboard(x, y, z, size, color, alpha = 1) {
    const c = toCamera(this.cam, x, y, z);
    if (c[2] < 4) return;
    const s = size / 2;
    const pts = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      pts.push([c[0] + Math.cos(a) * s, c[1] + Math.sin(a) * s, c[2]]);
    }
    this.polys.push({ pts, color, depth: c[2], alpha, fog: 0.6, glow: false });
  }

  project(p) {
    const d = Math.max(p[2], 0.1);
    return [
      this.w / 2 + (p[0] / d) * this.focal,
      this.h / 2 - (p[1] / d) * this.focal,
    ];
  }

  // Project a world point for HUD markers; returns null when behind.
  projectWorld(x, y, z) {
    const c = toCamera(this.cam, x, y, z);
    if (c[2] < 1) return null;
    const [sx, sy] = this.project(c);
    return { x: sx, y: sy, depth: c[2] };
  }

  flush() {
    const { ctx } = this;
    this.polys.sort((a, b) => b.depth - a.depth);
    const near = 1.6;
    for (const p of this.polys) {
      // Sutherland–Hodgman clip against depth >= near.
      let pts = p.pts;
      let clipped = null;
      for (let i = 0; i < pts.length; i++) {
        const cur = pts[i], nxt = pts[(i + 1) % pts.length];
        const curIn = cur[2] >= near, nxtIn = nxt[2] >= near;
        if (curIn) (clipped ??= []).push(cur);
        if (curIn !== nxtIn) {
          const t = (near - cur[2]) / (nxt[2] - cur[2]);
          (clipped ??= []).push([
            cur[0] + (nxt[0] - cur[0]) * t,
            cur[1] + (nxt[1] - cur[1]) * t,
            near,
          ]);
        }
      }
      pts = clipped;
      if (!pts || pts.length < 3) continue;

      let [r, g, b] = p.color;
      if (p.fog > 0) {
        const f = clamp((p.depth - this.fogNear) / (this.fogFar - this.fogNear), 0, 1) * p.fog;
        if (f > 0) {
          r = lerp(r, this.fogColor[0], f);
          g = lerp(g, this.fogColor[1], f);
          b = lerp(b, this.fogColor[2], f);
        }
      }
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [sx, sy] = this.project(pts[i]);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.polys.length = 0;
  }
}

// Shade a base colour by a light factor, clamped.
export function shade(color, f) {
  return [
    clamp(color[0] * f, 0, 255),
    clamp(color[1] * f, 0, 255),
    clamp(color[2] * f, 0, 255),
  ];
}

export function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
