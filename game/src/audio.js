// Sound, all synthesised: a puttering radial engine, wind over the wires,
// the chime of a lantern lit, and the thump of a touchdown. Starts on the
// first user gesture; M mutes.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, amplitude-chopped by the prop.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineSub = ctx.createOscillator();
    this.engineSub.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineSub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineSub.start();

    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer; windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  // Called every frame with the flight state.
  update(s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = s.engineOn ? 620 + s.throttle * 1780 : 0;
    const firing = rpm / 60 * 2.5;               // five cylinders, four-stroke
    this.engineOsc.frequency.setTargetAtTime(Math.max(firing, 1), t, 0.08);
    this.engineSub.frequency.setTargetAtTime(Math.max(firing / 2, 1), t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + s.throttle * 700, t, 0.1);
    this.engineGain.gain.setTargetAtTime(s.engineOn ? 0.05 + s.throttle * 0.11 : 0, t, 0.12);
    const wind = Math.min(0.16, Math.pow(s.speed / 70, 2) * 0.16) * (s.onGround ? 0.4 : 1);
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(450 + s.speed * 14, t, 0.15);
  }

  blip(freq, dur = 0.16, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  ringChime() { this.blip(880, 0.22); this.blip(1318, 0.3, 'sine', 0.14, 0.09); }
  warning() { this.blip(196, 0.14, 'square', 0.05); }
  click() { this.blip(660, 0.05, 'triangle', 0.08); }

  thump(strength = 0.5) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 160;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 0.3);
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.34, 'triangle', 0.15, i * 0.13));
  }
}
