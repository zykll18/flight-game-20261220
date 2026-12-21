// The mail plane's flight model: an arcade energy model where throttle, pitch
// and bank trade speed for height. Pure state stepping, no DOM, so it can be
// play-tested headlessly in Node.

import { clamp, DEG } from './rng.js';
import { heightAt, onRunway, RUNWAY } from './world.js';

export const PLANE = {
  stallClean: 27,        // m/s
  stallFlaps: 21,
  rotateSpeed: 31,
  maxSpeed: 96,
  tankLitres: 220,
};

export function newFlightState() {
  return {
    x: RUNWAY.cx - 300, y: RUNWAY.elev + 2.2, z: RUNWAY.cz,
    heading: RUNWAY.heading, pitch: 0, roll: 0,
    speed: 0, vspeed: 0, throttle: 0,
    gear: 1, gearTarget: 1, flaps: 0,
    fuel: PLANE.tankLitres, engineOn: true,
    onGround: true, crashed: false, crashReason: '',
    stalled: false, buffet: 0, loadFactor: 1,
    touchdown: null,        // { sink, grade } once, on the frame of contact
    airborneTime: 0, distanceFlown: 0,
  };
}

export function stallSpeed(s) {
  return s.flaps > 0 ? PLANE.stallFlaps + (2 - s.flaps) * 2 : PLANE.stallClean;
}

// input: { elevator, aileron, throttle (0..1 set) or throttleDelta, brake }
// env:   { windX, windZ, gust }  metres per second
// Returns an event string or null: 'liftoff' | 'touchdown' | 'crash'
export function stepFlight(s, input, env, dt, time) {
  if (s.crashed) return null;
  s.touchdown = null;
  let event = null;

  if (input.throttle !== undefined) s.throttle = clamp(input.throttle, 0, 1);
  if (input.throttleDelta) s.throttle = clamp(s.throttle + input.throttleDelta * dt, 0, 1);
  if (s.fuel <= 0) { s.fuel = 0; s.engineOn = false; }
  const throttle = s.engineOn ? s.throttle : 0;
  s.fuel = Math.max(0, s.fuel - (1.5 + throttle * 16) / 60 * dt);

  // Gear transit takes a couple of seconds.
  const gearRate = dt / 2.2;
  s.gear += clamp(s.gearTarget - s.gear, -gearRate, gearRate);

  const groundY = Math.max(heightAt(s.x, s.z), 0);
  const agl = s.y - groundY;
  const vStall = stallSpeed(s);

  // --- Attitude -------------------------------------------------------------
  const authority = clamp(s.speed / 34, 0.12, 1);
  if (s.onGround) {
    // Nose stays down until rotation speed, then the elevator bites.
    const canRotate = s.speed > PLANE.rotateSpeed - 6;
    const targetPitch = canRotate ? clamp(input.elevator, -0.2, 1) * 13 * DEG : 0;
    s.pitch += clamp(targetPitch - s.pitch, -0.9 * dt, 0.9 * dt);
    s.roll += clamp(-s.roll, -1.4 * dt, 1.4 * dt);
    // Ground steering with aileron keys, fading as speed builds.
    s.heading += input.aileron * clamp(14 / Math.max(s.speed, 6), 0, 0.55) * dt;
  } else {
    const pitchRate = input.elevator * 0.62 * authority;
    s.pitch = clamp(s.pitch + pitchRate * dt, -52 * DEG, 42 * DEG);
    // Mild pitch stability toward the trimmed attitude for this speed.
    const trim = clamp((46 - s.speed) * 0.0016, -0.05, 0.09);
    s.pitch += (trim - s.pitch) * 0.22 * dt * (input.elevator === 0 ? 1 : 0.25);

    const rollRate = input.aileron * 1.55 * authority;
    s.roll = clamp(s.roll + rollRate * dt, -72 * DEG, 72 * DEG);
    if (input.aileron === 0) s.roll += -s.roll * 0.55 * dt; // dihedral

    // Coordinated turn from bank.
    const turnRate = 9.81 * Math.tan(s.roll) / Math.max(s.speed, 17);
    s.heading += clamp(turnRate, -0.85, 0.85) * dt;
  }
  s.loadFactor = s.onGround ? 1 : clamp(1 / Math.max(Math.cos(s.roll), 0.34), 1, 2.9);

  // --- Stall ------------------------------------------------------------------
  s.stalled = !s.onGround && s.speed < vStall;
  s.buffet = s.stalled ? clamp((vStall - s.speed) / 9, 0.15, 1)
                       : (!s.onGround && s.speed < vStall * 1.14 ? 0.35 : 0);
  if (s.stalled) {
    s.pitch -= 0.85 * dt;                       // nose drops
    s.roll += Math.sin(time * 7.3) * 0.35 * dt; // wing rock
  }

  // --- Speed: thrust, drag, gravity along the flight path ---------------------
  const thrust = throttle * 4.6 * clamp(1 - s.speed / 118, 0.12, 1);
  let dragK = 0.00045 * (1 + 0.38 * s.gear + 0.3 * s.flaps);
  dragK *= 1 + 0.55 * (s.loadFactor * s.loadFactor - 1);   // induced drag in turns
  if (s.stalled) dragK *= 2.1;
  const drag = dragK * s.speed * s.speed;
  const pathAngle = s.onGround ? 0 : s.pitch;
  let accel = thrust - drag - 9.81 * Math.sin(pathAngle);
  if (s.onGround) {
    accel -= 0.55;                                        // rolling friction
    if (input.brake) accel -= 3.4;
    if (throttle < 0.04 && s.speed > 0) accel -= 0.8;     // idle creep brake
  }
  s.speed = clamp(s.speed + accel * dt, 0, PLANE.maxSpeed + 25);

  // --- Vertical motion ---------------------------------------------------------
  if (s.onGround) {
    s.vspeed = 0;
    s.y = groundY + 2.2;
    if (s.speed > PLANE.rotateSpeed && s.pitch > 5 * DEG) {
      s.onGround = false;
      s.vspeed = Math.max(s.vspeed, s.speed * Math.sin(s.pitch) * 0.6);
      event = 'liftoff';
    }
  } else {
    const liftFactor = clamp(Math.pow(s.speed / (vStall * 1.32), 2) * Math.cos(s.roll), 0, 1.12);
    let vy = s.speed * Math.sin(s.pitch) * liftFactor;
    if (s.speed < vStall * 1.2) vy -= (vStall * 1.2 - s.speed) * 0.42; // mushing sink
    if (agl < 9 && vy < 0) vy *= 0.72;                                  // ground cushion
    s.vspeed += (vy - s.vspeed) * clamp(dt * 3.2, 0, 1);
    s.y += s.vspeed * dt;
    s.airborneTime += dt;
  }

  // --- Horizontal motion, wind and gusts ---------------------------------------
  const gust = env.gust * Math.sin(time * 0.9 + Math.sin(time * 0.37) * 2.1);
  const wx = env.windX + gust * 0.6, wz = env.windZ + gust * 0.35;
  const vx = Math.sin(s.heading) * s.speed + (s.onGround ? 0 : wx);
  const vz = Math.cos(s.heading) * s.speed + (s.onGround ? 0 : wz);
  s.x += vx * dt;
  s.z += vz * dt;
  s.distanceFlown += s.speed * dt;
  if (!s.onGround && env.gust > 0.5) {
    s.roll += Math.sin(time * 2.6) * env.gust * 0.012 * dt * 60 * 0.016;
    s.y += Math.sin(time * 3.4 + 1.7) * env.gust * 0.55 * dt;
  }

  // --- Ground contact ------------------------------------------------------------
  const newGroundY = Math.max(heightAt(s.x, s.z), 0);
  if (!s.onGround && s.vspeed <= 0.01 && s.y <= newGroundY + 2.2) {
    const sink = -s.vspeed;
    const overWater = heightAt(s.x, s.z) < 0.4;
    const onStrip = onRunway(s.x, s.z, 6);
    const bankDeg = Math.abs(s.roll) / DEG;
    s.y = newGroundY + 2.2;
    if (overWater) {
      s.crashed = true;
      s.crashReason = sink > 3.6 ? 'You hit the sea hard and the floats tore away.'
                                 : 'You ditched in the harbour. The mail is wet, but you are afloat.';
      event = 'crash';
    } else if (s.gear < 0.85) {
      s.crashed = true;
      s.crashReason = 'Gear up! The belly took the landing and the prop dug in.';
      event = 'crash';
    } else if (sink > 6.2) {
      s.crashed = true;
      s.crashReason = `You arrived at ${sink.toFixed(1)} m/s of sink. The undercarriage folded.`;
      event = 'crash';
    } else if (bankDeg > 26) {
      s.crashed = true;
      s.crashReason = 'A wingtip caught the ground and cartwheeled the mail plane.';
      event = 'crash';
    } else if (!onStrip && sink > 3.4) {
      s.crashed = true;
      s.crashReason = 'Rough ground, hard arrival — a float strut snapped.';
      event = 'crash';
    } else {
      s.onGround = true;
      s.pitch = Math.min(s.pitch, 2 * DEG);
      const grade = sink < 0.9 ? 'Greaser' : sink < 1.9 ? 'Smooth' : sink < 3.2 ? 'Firm' : 'Heavy';
      s.touchdown = { sink, grade, onStrip };
      event = 'touchdown';
    }
    s.vspeed = 0;
  }

  // Rolling off the strip onto rough ground at speed is unkind.
  if (s.onGround && s.speed > 26 && !onRunway(s.x, s.z, 26) && heightAt(s.x, s.z) > 0.4) {
    s.speed -= 6.5 * dt;
    s.buffet = Math.max(s.buffet, 0.5);
  }

  return event;
}

// Indicated values for the instruments.
export function instruments(s) {
  return {
    knots: s.speed * 1.94384,
    feet: Math.max(0, s.y) * 3.28084,
    headingDeg: ((s.heading / DEG) % 360 + 360) % 360,
    vsiFpm: s.vspeed * 196.85,
    rpm: s.engineOn ? 620 + s.throttle * 1780 : 0,
  };
}
