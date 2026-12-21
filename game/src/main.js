// Lantern Run — dawn mail over the archipelago. Fly the float biplane through
// every glowing lantern ring, then bring her home to the strip at Port Lantern.
// This module wires the world, flight model, renderer, HUD and sound together
// and runs the screens: title, flying, paused, debrief and the crash report.

import { clamp, lerp, DEG, angleDelta } from './rng.js';
import { RUNWAY, heightAt } from './world.js';
import { newFlightState, stepFlight } from './flight.js';
import { Painter, makeCamera, toCamera } from './render3d.js';
import { PALETTES, drawWorld, drawRings, sunDirection } from './scenery.js';
import { drawBiplane } from './biplane.js';
import { drawHud, drawCockpit } from './hud.js';
import { MISSIONS, ringCrossed, scoreRun, formatTime } from './missions.js';
import { Controls } from './input.js';
import { SoundBank } from './audio.js';

const W = 1280, H = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const painter = new Painter(ctx, W, H, 800);
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');            // deterministic screenshot poses
const frozen = !!shot;

const game = {
  screen: 'title',
  missionIndex: 0,
  mission: MISSIONS[0],
  palette: PALETTES.dawn,
  state: newFlightState(),
  camera: 'chase',
  landingLight: true,
  ringsHit: 0,
  elapsed: 0,
  time: 0,
  message: '', messageUntil: 0,
  landingGrade: null,
  score: null,
  camHeading: RUNWAY.heading, camPitch: 0, camRoll: 0,
  orbitAngle: -1.9,
  stallBeepAt: 0,
  best: JSON.parse(localStorage.getItem('lantern-run-best') || '{}'),
};

function say(msg, seconds = 2.6) {
  game.message = msg;
  game.messageUntil = game.time + seconds;
}

function startMission(index) {
  game.missionIndex = index;
  game.mission = MISSIONS[index];
  game.palette = PALETTES[game.mission.palette];
  game.state = newFlightState();
  game.state.fuel = game.mission.fuel;
  game.ringsHit = 0;
  game.elapsed = 0;
  game.landingGrade = null;
  game.score = null;
  game.camera = 'chase';
  game.camHeading = RUNWAY.heading;
  game.screen = 'flying';
  say(`${game.mission.name} — throttle up (Shift), rotate at 60 kt`, 4.2);
}

function toTitle() {
  game.screen = 'title';
  game.mission = MISSIONS[game.missionIndex];
  game.palette = PALETTES[game.mission.palette];
  game.state = newFlightState();
  game.state.x = RUNWAY.cx - 120;
  game.state.z = RUNWAY.cz;           // parked on the strip, nose to the sunrise
  game.state.y = RUNWAY.elev + 2.2;
  game.state.heading = RUNWAY.heading;
  game.state.throttle = 0.12;
}

const controls = new Controls(canvas, (action) => {
  sound.ensure();
  if (frozen) return;
  const s = game.state;
  switch (action) {
    case 'camera':
      if (game.screen === 'flying') {
        game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
        sound.click();
      }
      break;
    case 'gear':
      if (game.screen === 'flying' && !s.onGround) {
        s.gearTarget = s.gearTarget > 0.5 ? 0 : 1;
        say(s.gearTarget ? 'Gear coming down' : 'Gear coming up', 1.6);
        sound.click();
      }
      break;
    case 'flaps':
      if (game.screen === 'flying') {
        s.flaps = (s.flaps + 1) % 3;
        say(s.flaps ? `Flaps ${s.flaps}` : 'Flaps up', 1.4);
        sound.click();
      }
      break;
    case 'light':
      game.landingLight = !game.landingLight;
      sound.click();
      break;
    case 'mute':
      sound.setMuted(!sound.muted);
      say(sound.muted ? 'Sound off' : 'Sound on', 1.2);
      break;
    case 'pause':
      if (game.screen === 'flying') game.screen = 'paused';
      else if (game.screen === 'paused') game.screen = 'flying';
      break;
    case 'restart':
      if (game.screen !== 'title') startMission(game.missionIndex);
      break;
    case 'mission1': case 'mission2': case 'mission3':
      if (game.screen === 'title') startMission(Number(action.slice(-1)) - 1);
      break;
    case 'confirm':
      if (game.screen === 'title') startMission(game.missionIndex);
      else if (game.screen === 'complete' || game.screen === 'crashed') toTitle();
      break;
    case 'pointer':
      handleClick();
      break;
  }
});

let lastClick = null;
canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  lastClick = {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H,
  };
});

function handleClick() {
  if (!lastClick) return;
  const { x, y } = lastClick;
  if (game.screen === 'title') {
    for (let i = 0; i < 3; i++) {
      const card = missionCardRect(i);
      if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) {
        startMission(i);
        return;
      }
    }
  } else if (game.screen === 'complete' || game.screen === 'crashed') {
    toTitle();
  }
}

function missionCardRect(i) {
  return { x: 150 + i * 340, y: 470, w: 300, h: 196 };
}

// ---- Sky -----------------------------------------------------------------------

function drawSky(pal, cam) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  grad.addColorStop(0, rgb(pal.skyTop));
  grad.addColorStop(0.52, rgb(pal.skyMid));
  grad.addColorStop(0.78, rgb(pal.skyHorizon));
  grad.addColorStop(1, rgb(pal.fog));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Fading stars away from the sun.
  const starAlpha = pal === PALETTES.morning ? 0 : 0.55;
  if (starAlpha > 0) {
    ctx.fillStyle = `rgba(255,250,240,${starAlpha})`;
    for (let i = 0; i < 130; i++) {
      const sx = ((i * 7919) % 1280), sy = ((i * 104729) % 340);
      const tw = 0.5 + 0.5 * Math.sin(game.time * 2 + i);
      ctx.globalAlpha = starAlpha * tw * (1 - sy / 380);
      ctx.fillRect(sx, sy, 1.8, 1.8);
    }
    ctx.globalAlpha = 1;
  }

  // Sun disc and glow, projected from its direction.
  const sun = sunDirection(pal);
  const c = toCamera(cam, cam.x + sun[0] * 8000, cam.y + sun[1] * 8000, cam.z + sun[2] * 8000);
  if (c[2] > 10) {
    const sx = W / 2 + (c[0] / c[2]) * painter.focal;
    const sy = H / 2 - (c[1] / c[2]) * painter.focal;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 330);
    glow.addColorStop(0, `rgba(${pal.sun[0]},${pal.sun[1]},${pal.sun[2]},0.85)`);
    glow.addColorStop(0.25, `rgba(${pal.sun[0]},${pal.sun[1]},${pal.sun[2]},0.32)`);
    glow.addColorStop(1, `rgba(${pal.sun[0]},${pal.sun[1]},${pal.sun[2]},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 330, sy - 330, 660, 660);
    ctx.fillStyle = `rgb(${pal.sun[0]},${pal.sun[1]},${pal.sun[2]})`;
    ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  }
}

// ---- Cameras ---------------------------------------------------------------------

function chaseCamera(dt) {
  const s = game.state;
  // The camera trails the heading with a little lag, so turns feel flown.
  const dh = angleDelta(game.camHeading, s.heading);
  game.camHeading += dh * clamp(dt * 3.4, 0, 1);
  game.camPitch += (s.pitch * 0.55 - game.camPitch) * clamp(dt * 3, 0, 1);
  game.camRoll += (s.roll * 0.42 - game.camRoll) * clamp(dt * 3, 0, 1);
  const back = 17.5, up = 4.4;
  const shake = s.buffet * 0.14;
  const shX = Math.sin(game.time * 47) * shake, shY = Math.cos(game.time * 53) * shake;
  const cx = s.x - Math.sin(game.camHeading) * back + shX;
  const cz = s.z - Math.cos(game.camHeading) * back;
  const cy = Math.max(s.y + up + shY, heightAt(cx, cz) + 2.4);
  return makeCamera(cx, cy, cz, game.camHeading, game.camPitch - 0.085, game.camRoll);
}

function cockpitCamera() {
  const s = game.state;
  const B = { // pilot head, a touch above and behind the panel
    x: s.x + Math.sin(s.heading) * -0.1,
    y: s.y + 1.66,
    z: s.z + Math.cos(s.heading) * -0.1,
  };
  const shake = s.buffet * 0.05;
  return makeCamera(B.x, B.y + Math.sin(game.time * 49) * shake, B.z,
                    s.heading, s.pitch - 0.02, s.roll);
}

function orbitCamera() {
  const s = game.state;
  if (!frozen) game.orbitAngle += 0.00055;
  const r = 28;
  const cx = s.x + Math.sin(game.orbitAngle) * r;
  const cz = s.z + Math.cos(game.orbitAngle) * r;
  const cy = s.y + 8 + Math.sin(game.time * 0.24) * 1.2;
  const heading = Math.atan2(s.x - cx, s.z - cz);
  return makeCamera(cx, cy, cz, heading, -0.2, 0);
}

// ---- Simulation step ---------------------------------------------------------------

function update(dt) {
  const s = game.state;
  if (game.screen !== 'flying') return;
  const input = controls.read(dt);
  const prev = { x: s.x, y: s.y, z: s.z };
  const env = { windX: game.mission.wind.x, windZ: game.mission.wind.z, gust: game.mission.wind.gust };
  const steps = 2;
  let event = null;
  for (let i = 0; i < steps; i++) {
    event = stepFlight(s, input, env, dt / steps, game.time) || event;
  }
  if (!s.onGround || s.speed > 4) game.elapsed += dt;

  // Lantern rings.
  const ring = game.mission.rings[game.ringsHit];
  if (ring && !s.onGround && ringCrossed(ring, prev, s)) {
    game.ringsHit++;
    sound.ringChime();
    if (game.ringsHit >= game.mission.rings.length) {
      say('All lanterns lit — bring her home to Port Lantern', 4);
    } else {
      say(`Lantern lit ${game.ringsHit}/${game.mission.rings.length}`, 2.2);
    }
  }

  if (event === 'liftoff') say('Airborne. Gear up with G when ready', 2.6);
  if (event === 'touchdown' && s.touchdown) {
    game.landingGrade = s.touchdown.grade;
    sound.thump(clamp(s.touchdown.sink / 5, 0.15, 1));
    say(`${s.touchdown.grade} touchdown${s.touchdown.onStrip ? '' : ' — off the strip!'}`, 3);
  }
  if (s.stalled && game.time - game.stallBeepAt > 0.9) {
    game.stallBeepAt = game.time;
    sound.warning();
  }
  if (event === 'crash' || s.crashed) {
    game.screen = 'crashed';
    sound.thump(1);
    return;
  }
  // Mission complete: every lantern lit, back on the strip, rolled to a stop.
  if (game.ringsHit >= game.mission.rings.length && s.onGround && s.speed < 2.5 &&
      game.elapsed > 20) {
    game.score = scoreRun(game.mission, {
      ringsHit: game.ringsHit, time: game.elapsed,
      fuelLeft: s.fuel, landingGrade: game.landingGrade,
    });
    const prevBest = game.best[game.mission.id] || 0;
    if (game.score.total > prevBest) {
      game.best[game.mission.id] = game.score.total;
      localStorage.setItem('lantern-run-best', JSON.stringify(game.best));
    }
    game.screen = 'complete';
    sound.fanfare();
  }
  sound.update(s);
}

// ---- Rendering -----------------------------------------------------------------------

function targetMarker(cam) {
  const ring = game.mission.rings[game.ringsHit];
  if (!ring) return null;
  const s = game.state;
  const dist = Math.hypot(ring.x - s.x, ring.y - s.y, ring.z - s.z);
  const c = toCamera(cam, ring.x, ring.y, ring.z);
  if (c[2] < 1) {
    // Behind: pin the marker to the edge on the correct side.
    return { x: c[0] >= 0 ? W - 70 : 70, y: H / 2, dist };
  }
  return {
    x: W / 2 + (c[0] / c[2]) * painter.focal,
    y: H / 2 - (c[1] / c[2]) * painter.focal,
    dist,
  };
}

function render(dt) {
  const s = game.state;
  const pal = game.palette;
  let cam;
  if (game.screen === 'title') cam = orbitCamera();
  else if (game.camera === 'cockpit') cam = cockpitCamera();
  else cam = chaseCamera(frozen ? 1 : dt);

  drawSky(pal, cam);
  painter.begin(cam, pal.fog, pal.fogNear, pal.fogFar);
  drawWorld(painter, cam, pal, game.time);
  if (game.screen !== 'title') {
    drawRings(painter, game.mission.rings, game.ringsHit, pal, game.time);
  }
  const parts = game.screen === 'title' ? 'full'
    : game.camera === 'cockpit' ? 'cockpit' : 'full';
  drawBiplane(painter, s, pal, game.time, { parts, landingLight: game.landingLight });
  painter.flush();

  if (game.screen === 'flying' || game.screen === 'paused') {
    if (game.camera === 'cockpit') drawCockpit(ctx, W, H, s, game.time);
    drawHud(ctx, W, H, s, {
      mission: game.mission, rings: game.mission.rings, ringsHit: game.ringsHit,
      elapsed: game.elapsed, camera: game.camera, landingLight: game.landingLight,
      target: targetMarker(cam), message: game.message,
      messageUntil: game.messageUntil, time: game.time,
    });
  }
  if (game.screen === 'title') drawTitle();
  if (game.screen === 'paused') drawPaused();
  if (game.screen === 'complete') drawDebrief(true);
  if (game.screen === 'crashed') drawDebrief(false);
}

// ---- Screens ---------------------------------------------------------------------------

function bigText(str, x, y, size, color, align = 'center', font = 'Georgia, serif') {
  ctx.font = `700 ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(8,12,20,0.65)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}

function uiText(str, x, y, size = 16, color = '#eef4f6', align = 'center', weight = 600) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function wrapText(str, x, y, maxWidth, lineHeight, size, color) {
  const words = str.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
    if (ctx.measureText(test).width > maxWidth && line) {
      uiText(line, x, ly, size, color);
      line = word; ly += lineHeight;
    } else line = test;
  }
  if (line) uiText(line, x, ly, size, color);
  return ly;
}

function drawTitle() {
  // Soft vignette so the type sits over the dawn.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(10,16,28,0.42)');
  grad.addColorStop(0.45, 'rgba(10,16,28,0.05)');
  grad.addColorStop(1, 'rgba(10,16,28,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  bigText('LANTERN RUN', W / 2, 108, 84, '#ffe9c4');
  uiText('D A W N   M A I L   O V E R   T H E   A R C H I P E L A G O', W / 2, 166, 17, '#ffd9a0', 'center', 700);
  uiText('Thread every glowing lantern ring, then land back at Port Lantern.', W / 2, 202, 18, '#eef4f6');

  MISSIONS.forEach((m, i) => {
    const card = missionCardRect(i);
    const selected = i === game.missionIndex;
    ctx.beginPath();
    ctx.roundRect(card.x, card.y, card.w, card.h, 14);
    ctx.fillStyle = selected ? 'rgba(24,44,58,0.88)' : 'rgba(16,28,40,0.78)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffc46b' : 'rgba(160,200,215,0.4)';
    ctx.lineWidth = selected ? 2.6 : 1.4;
    ctx.stroke();
    uiText(`${i + 1}`, card.x + 30, card.y + 34, 22, '#ffc46b', 'center', 800);
    uiText(m.name, card.x + card.w / 2 + 12, card.y + 34, 21, '#fff', 'center', 800);
    wrapText(m.blurb, card.x + card.w / 2, card.y + 74, card.w - 44, 21, 14.5, '#cfe0e8');
    uiText(`${m.rings.length} lanterns · par ${formatTime(m.parTime)} · fuel ${m.fuel} L`,
           card.x + card.w / 2, card.y + 140, 14, '#9fc4d4');
    const best = game.best[m.id];
    uiText(best ? `Best ${best.toLocaleString()}` : 'Not flown yet',
           card.x + card.w / 2, card.y + 166, 14, best ? '#ffc46b' : '#7e97a6');
  });

  uiText('Click a route or press 1–3 to fly', W / 2, 706, 17, '#ffe9c4', 'center', 700);
  uiText('Arrows / WASD stick · Shift/Ctrl throttle · G gear · F flaps · C camera · B brake · L light · P pause',
         W / 2, 740, 15, '#cfe0e8');
  uiText('Mouse drag steers, wheel works the throttle. Watch the stall, mind the fuel.',
         W / 2, 766, 14, '#9fc4d4');
}

function drawPaused() {
  ctx.fillStyle = 'rgba(8,14,22,0.55)';
  ctx.fillRect(0, 0, W, H);
  bigText('PAUSED', W / 2, 250, 54, '#ffe9c4');
  const lines = [
    'Arrows / WASD — stick (pull to climb)',
    'Shift / Ctrl or wheel — throttle',
    'G — gear · F — flaps · B — brake',
    'C — chase / cockpit camera · L — landing light',
    'M — sound · R — restart route · P — resume',
  ];
  lines.forEach((line, i) => uiText(line, W / 2, 330 + i * 34, 18, '#e6f0f4'));
  uiText('Press P to keep flying', W / 2, 540, 17, '#ffc46b', 'center', 700);
}

function drawDebrief(success) {
  ctx.fillStyle = 'rgba(8,14,22,0.48)';
  ctx.fillRect(0, 0, W, H);
  const cardW = 560, cardH = success ? 470 : 360;
  const x = W / 2 - cardW / 2, y = H / 2 - cardH / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, cardW, cardH, 16);
  ctx.fillStyle = 'rgba(18,30,42,0.92)';
  ctx.fill();
  ctx.strokeStyle = success ? '#ffc46b' : '#ff7a66';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (success) {
    bigText('MAIL DELIVERED', W / 2, y + 58, 42, '#ffe9c4');
    const stars = game.score?.stars ?? 0;
    for (let i = 0; i < 3; i++) {
      const sx = W / 2 + (i - 1) * 74, sy = y + 122;
      ctx.fillStyle = i < stars ? '#ffc46b' : 'rgba(200,215,222,0.28)';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
        const rr = k % 2 === 0 ? 27 : 11.5;
        const px = sx + Math.cos(a) * rr, py = sy + Math.sin(a) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    let ly = y + 190;
    for (const [label, pts] of game.score.lines) {
      uiText(label, x + 56, ly, 17, '#d8e6ec', 'left');
      uiText(pts.toLocaleString(), x + cardW - 56, ly, 17, '#ffe9c4', 'right', 700);
      ly += 36;
    }
    ctx.strokeStyle = 'rgba(160,200,215,0.4)';
    ctx.beginPath(); ctx.moveTo(x + 56, ly - 8); ctx.lineTo(x + cardW - 56, ly - 8); ctx.stroke();
    uiText('TOTAL', x + 56, ly + 20, 19, '#fff', 'left', 800);
    uiText(game.score.total.toLocaleString(), x + cardW - 56, ly + 20, 24, '#ffc46b', 'right', 800);
  } else {
    bigText('DOWN IN THE ARCHIPELAGO', W / 2, y + 62, 36, '#ffb09e');
    wrapText(game.state.crashReason, W / 2, y + 130, cardW - 110, 26, 18, '#e6f0f4');
    uiText(`Lanterns lit ${game.ringsHit}/${game.mission.rings.length} · flew ${formatTime(game.elapsed)}`,
           W / 2, y + 216, 17, '#cfe0e8');
  }
  uiText('Enter / click — back to the routes · R — fly it again', W / 2, y + cardH - 38, 15, '#9fc4d4');
}

// ---- Screenshot poses ---------------------------------------------------------------
// ?shot=title|cover|cockpit|approach poses the game deterministically so the
// entry screenshots are real renders of exactly these moments.

function poseForShot() {
  if (shot === 'title') {
    toTitle();
    game.orbitAngle = -1.9;
    game.time = 14;
    return;
  }
  startMission(0);
  game.screen = 'flying';
  const s = game.state;
  if (shot === 'cover') {
    Object.assign(s, {
      x: -140, y: 252, z: -330, heading: 50 * DEG, pitch: 2.5 * DEG, roll: -19 * DEG,
      speed: 53, throttle: 0.74, gear: 0, gearTarget: 0, flaps: 0, fuel: 168,
      onGround: false,
    });
    game.ringsHit = 1;
    game.elapsed = 96;
    game.camHeading = s.heading; game.camPitch = 0.02; game.camRoll = -0.14;
    game.camera = 'chase';
  } else if (shot === 'cockpit') {
    Object.assign(s, {
      x: -2420, y: 118, z: -700, heading: 90 * DEG, pitch: -2.5 * DEG, roll: 2 * DEG,
      speed: 35, throttle: 0.42, gear: 1, gearTarget: 1, flaps: 2, fuel: 74,
      onGround: false, vspeed: -2.4,
    });
    game.ringsHit = game.mission.rings.length;
    game.elapsed = 402;
    game.camera = 'cockpit';
  } else if (shot === 'approach') {
    Object.assign(s, {
      x: -2120, y: 86, z: -812, heading: 87 * DEG, pitch: -2 * DEG, roll: 7 * DEG,
      speed: 34, throttle: 0.4, gear: 1, gearTarget: 1, flaps: 2, fuel: 71,
      onGround: false, vspeed: -2.1,
    });
    game.ringsHit = game.mission.rings.length;
    game.elapsed = 418;
    game.camHeading = s.heading; game.camPitch = 0; game.camRoll = 0.05;
    game.camera = 'chase';
  }
  game.message = '';
  game.messageUntil = 0;
}

// ---- Boot and loop --------------------------------------------------------------------

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

if (shot) poseForShot();
else toTitle();

let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0.001, 1 / 30);
  lastTs = ts;
  game.time += frozen ? dt * 0.35 : dt;   // poses breathe slowly: beam, pulse, prop
  if (!frozen) update(dt);
  render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
