// Seeded randomness and value noise: the archipelago is the same on every load,
// and the screenshot poses are deterministic.

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Bilinear value noise in [0,1), cell size 1 in lattice units.
export function valueNoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  const ux = smooth(fx), uz = smooth(fz);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// Fractal noise, roughly [0,1).
export function fbm(x, z, seed, octaves = 4) {
  let sum = 0, amp = 0.5, norm = 0, fx = x, fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(fx, fz, seed + i * 101);
    norm += amp;
    fx = fx * 2.03 + 17.3;
    fz = fz * 2.03 - 9.1;
    amp *= 0.5;
  }
  return sum / norm;
}

export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const DEG = Math.PI / 180;

// Shortest signed turn from angle a to b, in radians.
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
