// Keyboard and mouse controls. Keys are tracked as held state; one-shot
// actions (camera, gear, pause) fire through a callback queue. Mouse drag
// steers like a stick, wheel works the throttle.

export class Controls {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.onAction = onAction;
    this.mouseStick = { x: 0, y: 0, active: false };
    this.throttleWheel = 0;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      const actions = {
        c: 'camera', g: 'gear', f: 'flaps', l: 'light', m: 'mute',
        p: 'pause', escape: 'pause', r: 'restart', enter: 'confirm',
        '1': 'mission1', '2': 'mission2', '3': 'mission3',
      };
      if (actions[k]) onAction(actions[k]);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    let dragging = false, startX = 0, startY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true; startX = e.clientX; startY = e.clientY;
      this.mouseStick.active = true;
      onAction('pointer');
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.mouseStick.x = Math.max(-1, Math.min(1, (e.clientX - startX) / 150));
      this.mouseStick.y = Math.max(-1, Math.min(1, (e.clientY - startY) / 150));
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
      this.mouseStick = { x: 0, y: 0, active: false };
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.throttleWheel += e.deltaY < 0 ? 0.06 : -0.06;
    }, { passive: false });
  }

  // Current stick and throttle demand for the flight model.
  read(dt) {
    const k = this.keys;
    let elevator = 0, aileron = 0;
    if (k.has('arrowup') || k.has('w')) elevator -= 1;    // push: nose down
    if (k.has('arrowdown') || k.has('s')) elevator += 1;  // pull: nose up
    if (k.has('arrowleft') || k.has('a')) aileron -= 1;
    if (k.has('arrowright') || k.has('d')) aileron += 1;
    if (this.mouseStick.active) {
      aileron = this.mouseStick.x;
      elevator = this.mouseStick.y;
    }
    let throttleDelta = 0;
    if (k.has('shift')) throttleDelta += 0.55;
    if (k.has('control')) throttleDelta -= 0.55;
    if (this.throttleWheel !== 0) {
      throttleDelta += this.throttleWheel / Math.max(dt, 0.001);
      this.throttleWheel = 0;
    }
    return {
      elevator, aileron, throttleDelta,
      brake: k.has('b') || k.has(' '),
    };
  }
}
