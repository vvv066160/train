// Весь звук синтезируется Web Audio API — никаких аудиофайлов.
import { clamp, rand } from './util.js';

function distCurve(k) {
  const n = 2048, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = ((3 + k) * x * 20 * Math.PI / 180) / (Math.PI + k * Math.abs(x));
  }
  return c;
}

export class Sfx {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.L = { x: 0, y: 0, z: 0, yaw: 0 };
    this.loops = {};
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.duck = ctx.createGain();
    this.duck.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 5;
    this.master.connect(this.duck); this.duck.connect(comp); comp.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const bbuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = bbuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.brownBuf = bbuf;
    this.dist = distCurve(400);
  }

  get ok() { return !!this.ctx && this.ctx.state !== 'closed'; }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  setDuck(v) { if (this.duck) this.duck.gain.setTargetAtTime(v, this.ctx.currentTime, 0.15); }
  t() { return this.ctx.currentTime; }

  // выход: gain → (фильтр «за стеной») → панорама → мастер
  out(g = 1, pan = 0, muffle = false) {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = g;
    let node = gain;
    if (muffle) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 650;
      node.connect(f); node = f;
    }
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
      node.connect(p); node = p;
    }
    node.connect(this.master);
    return gain;
  }
  noise(brown = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this.brownBuf : this.noiseBuf;
    s.loop = true;
    return s;
  }
  osc(type, f) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; }
  filt(type, f, q = 1) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  env(param, t, a, peak, d) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    param.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  // позиционирование относительно слушателя
  spatial(x, y, z, ref = 1) {
    const L = this.L;
    const dx = x - L.x, dz = z - L.z, dy = y - L.y;
    const floors = Math.round(Math.abs(dy) / 3.2);
    const d = Math.hypot(dx, dz, dy * 0.4);
    let g = ref / (1 + (d * d) / 18);
    if (floors) g *= Math.pow(0.32, floors);
    const rx = Math.cos(L.yaw), rz = -Math.sin(L.yaw);
    const pan = d > 0.05 ? clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8 : 0;
    return { g, pan, muffle: floors > 0, d };
  }

  // ---------------- шаги, скрип, удары ----------------
  step(g, pan = 0, heavy = false, muffle = false) {
    if (!this.ok || g < 0.004) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const n = this.noise(); const f = this.filt('lowpass', heavy ? 420 : 900);
    const ge = ctx.createGain(); this.env(ge.gain, t, 0.004, 0.9, heavy ? 0.17 : 0.09);
    n.connect(f).connect(ge).connect(out); n.start(t, Math.random() * 1.5); n.stop(t + 0.3);
    const o = this.osc('sine', heavy ? 80 : 120);
    o.frequency.exponentialRampToValueAtTime(heavy ? 36 : 60, t + 0.13);
    const og = ctx.createGain(); this.env(og.gain, t, 0.003, heavy ? 0.9 : 0.3, 0.15);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.25);
  }

  creak(g = 0.5, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const dur = rand(0.55, 0.9);
    for (const det of [0, 7]) {
      const o = this.osc('sawtooth', rand(140, 210) + det);
      const curve = new Float32Array(16);
      for (let i = 0; i < 16; i++) curve[i] = rand(120, 260) + det;
      o.frequency.setValueCurveAtTime(curve, t, dur);
      const bp = this.filt('bandpass', rand(700, 1300), 7);
      const ge = ctx.createGain();
      ge.gain.setValueAtTime(0.0001, t);
      ge.gain.exponentialRampToValueAtTime(0.5, t + 0.06);
      ge.gain.setValueAtTime(0.45, t + dur * 0.7);
      ge.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(bp).connect(ge).connect(out);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }

  glass(g = 1, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const n = this.noise(); const hp = this.filt('highpass', 2200);
    const ge = ctx.createGain(); this.env(ge.gain, t, 0.002, 0.8, 0.3);
    n.connect(hp).connect(ge).connect(out); n.start(t); n.stop(t + 0.4);
    for (let i = 0; i < 11; i++) {
      const tt = t + rand(0, 0.28);
      const o = this.osc(Math.random() < 0.5 ? 'sine' : 'triangle', rand(2300, 7500));
      const og = ctx.createGain(); this.env(og.gain, tt, 0.001, rand(0.08, 0.25), rand(0.05, 0.3));
      o.connect(og).connect(out); o.start(tt); o.stop(tt + 0.4);
    }
    this.thud(g * 0.4, pan, muffle);
  }

  clank(g = 1, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t0 = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const base = rand(260, 420);
    [0, 0.17, 0.31, 0.42].forEach((dt, k) => {
      const t = t0 + dt, amp = 0.5 / (k + 1);
      [1, 2.76, 5.4, 8.93].forEach((m, j) => {
        const o = this.osc('sine', base * m * rand(0.98, 1.02));
        const og = ctx.createGain(); this.env(og.gain, t, 0.001, amp / (j + 1), rand(0.25, 0.7));
        o.connect(og).connect(out); o.start(t); o.stop(t + 0.9);
      });
      const n = this.noise(); const bp = this.filt('bandpass', 3000, 1.5);
      const ng = ctx.createGain(); this.env(ng.gain, t, 0.001, amp * 0.6, 0.04);
      n.connect(bp).connect(ng).connect(out); n.start(t); n.stop(t + 0.1);
    });
  }

  thud(g = 0.6, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const o = this.osc('sine', 90); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const og = ctx.createGain(); this.env(og.gain, t, 0.003, 1, 0.3);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.4);
    const n = this.noise(true); const lp = this.filt('lowpass', 500);
    const ng = ctx.createGain(); this.env(ng.gain, t, 0.003, 0.8, 0.2);
    n.connect(lp).connect(ng).connect(out); n.start(t); n.stop(t + 0.3);
  }

  // ---------------- интерфейс ----------------
  click(g = 0.4) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g);
    const n = this.noise(); const bp = this.filt('bandpass', 3200, 3);
    const ng = ctx.createGain(); this.env(ng.gain, t, 0.001, 0.8, 0.03);
    n.connect(bp).connect(ng).connect(out); n.start(t); n.stop(t + 0.06);
  }
  unlock() {
    if (!this.ok) return;
    this.click(0.6);
    setTimeout(() => this.click(0.7), 120);
    const t = this.t() + 0.2, ctx = this.ctx, out = this.out(0.35);
    [880, 1320].forEach((f, i) => {
      const o = this.osc('triangle', f); const g = ctx.createGain();
      this.env(g.gain, t + i * 0.09, 0.005, 0.5, 0.4);
      o.connect(g).connect(out); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.5);
    });
    this.clank(0.25);
  }
  buzz() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.55);
    for (const f of [118, 125]) {
      const o = this.osc('square', f); const lp = this.filt('lowpass', 2200);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.setValueAtTime(0.35, t + 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + 0.75);
    }
    for (let i = 0; i < 4; i++) {
      const tt = t + 0.75 + i * 0.22;
      const o = this.osc('square', i % 2 ? 660 : 880); const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, tt); g.gain.setValueAtTime(0.0001, tt + 0.14);
      o.connect(g).connect(out); o.start(tt); o.stop(tt + 0.16);
    }
  }
  pickup() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.25);
    [523, 659, 784].forEach((f, i) => {
      const o = this.osc('sine', f); const g = ctx.createGain();
      this.env(g.gain, t + i * 0.06, 0.005, 0.6, 0.25);
      o.connect(g).connect(out); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.35);
    });
  }
  paper() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.3);
    for (let i = 0; i < 5; i++) {
      const tt = t + i * rand(0.04, 0.09);
      const n = this.noise(); const bp = this.filt('bandpass', rand(3000, 6000), 1.2);
      const g = ctx.createGain(); this.env(g.gain, tt, 0.005, rand(0.3, 0.7), rand(0.04, 0.1));
      n.connect(bp).connect(g).connect(out); n.start(tt, Math.random()); n.stop(tt + 0.2);
    }
  }
  ok2() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.3);
    [660, 990].forEach((f, i) => {
      const o = this.osc('sine', f); const g = ctx.createGain();
      this.env(g.gain, t + i * 0.1, 0.005, 0.6, 0.35);
      o.connect(g).connect(out); o.start(t + i * 0.1); o.stop(t + i * 0.1 + 0.5);
    });
  }
  tick(urgent = false) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(urgent ? 0.4 : 0.22);
    const o = this.osc('square', urgent ? 1600 : 1100); const g = ctx.createGain();
    this.env(g.gain, t, 0.001, 0.6, 0.03);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.06);
  }
  chalk() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.18);
    const o = this.osc('sine', 2700); const lfo = this.osc('sine', 23); const lg = ctx.createGain(); lg.gain.value = 300;
    lfo.connect(lg).connect(o.frequency);
    const g = ctx.createGain(); this.env(g.gain, t, 0.02, 0.6, 0.35);
    o.connect(g).connect(out); o.start(t); lfo.start(t); o.stop(t + 0.45); lfo.stop(t + 0.45);
  }

  heartbeat(g = 0.5) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g);
    [[0, 58, 1], [0.17, 50, 0.7]].forEach(([dt, f, a]) => {
      const o = this.osc('sine', f); const og = ctx.createGain();
      this.env(og.gain, t + dt, 0.01, a, 0.16);
      o.connect(og).connect(out); o.start(t + dt); o.stop(t + dt + 0.25);
    });
  }

  gasp() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.35);
    const n = this.noise(); const bp = this.filt('bandpass', 1300, 1.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 0.5);
  }

  // ---------------- Учитель ----------------
  voice(seconds = 1.2, g = 0.5, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const o = this.osc('sawtooth', 92);
    const vib = this.osc('sine', 5.5); const vg = ctx.createGain(); vg.gain.value = 4;
    vib.connect(vg).connect(o.frequency);
    const f1 = this.filt('bandpass', 650, 5), f2 = this.filt('bandpass', 1150, 6);
    const am = ctx.createGain(); am.gain.value = 0;
    const syll = Math.max(2, Math.round(seconds * 4));
    for (let i = 0; i < syll; i++) {
      const tt = t + (i / syll) * seconds;
      am.gain.setValueAtTime(0.0001, tt);
      am.gain.exponentialRampToValueAtTime(rand(0.5, 1), tt + 0.05);
      am.gain.exponentialRampToValueAtTime(0.05, tt + seconds / syll * 0.9);
      f1.frequency.setValueAtTime(rand(450, 900), tt);
      f2.frequency.setValueAtTime(rand(1000, 1700), tt);
    }
    am.gain.exponentialRampToValueAtTime(0.0001, t + seconds + 0.1);
    o.connect(f1); o.connect(f2); f1.connect(am); f2.connect(am); am.connect(out);
    o.start(t); vib.start(t); o.stop(t + seconds + 0.2); vib.stop(t + seconds + 0.2);
  }

  hum(g = 0.4, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t0 = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const notes = [329.6, 293.7, 261.6, 246.9, 220, 246.9, 261.6, 220];
    notes.forEach((f, i) => {
      const t = t0 + i * 0.5;
      const o = this.osc('triangle', f / 2);
      const vib = this.osc('sine', 5); const vg = ctx.createGain(); vg.gain.value = 3;
      vib.connect(vg).connect(o.frequency);
      const bp = this.filt('bandpass', 700, 3);
      const ge = ctx.createGain(); this.env(ge.gain, t, 0.08, 0.6, 0.45);
      o.connect(bp).connect(ge).connect(out);
      o.start(t); vib.start(t); o.stop(t + 0.6); vib.stop(t + 0.6);
    });
  }

  scream() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(1.4);
    const ws = ctx.createWaveShaper(); ws.curve = this.dist; ws.oversample = '2x';
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.03);
    g.gain.setValueAtTime(0.9, t + 1.0);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    ws.connect(g).connect(out);
    for (const f of [310, 465, 640, 905]) {
      const o = this.osc('sawtooth', f * 0.7);
      o.frequency.exponentialRampToValueAtTime(f * 1.3, t + 0.3);
      o.frequency.exponentialRampToValueAtTime(f * 0.9, t + 1.5);
      const vib = this.osc('sine', rand(22, 32)); const vg = ctx.createGain(); vg.gain.value = f * 0.07;
      vib.connect(vg).connect(o.frequency);
      const og = ctx.createGain(); og.gain.value = 0.22;
      o.connect(og).connect(ws);
      o.start(t); vib.start(t); o.stop(t + 1.7); vib.stop(t + 1.7);
    }
    const n = this.noise(); const hp = this.filt('highpass', 900);
    const ng = ctx.createGain(); this.env(ng.gain, t, 0.01, 0.5, 1.2);
    n.connect(hp).connect(ng).connect(out); n.start(t); n.stop(t + 1.4);
    const b = this.osc('sine', 70); b.frequency.exponentialRampToValueAtTime(28, t + 0.9);
    const bg = ctx.createGain(); this.env(bg.gain, t, 0.01, 1.0, 0.9);
    b.connect(bg).connect(out); b.start(t); b.stop(t + 1.0);
  }

  stunHit() {
    if (!this.ok) return;
    this.thud(1);
    const t = this.t(), ctx = this.ctx, out = this.out(0.6);
    const o = this.osc('sawtooth', 130); o.frequency.exponentialRampToValueAtTime(55, t + 1.0);
    const bp = this.filt('bandpass', 600, 2);
    const g = ctx.createGain(); this.env(g.gain, t, 0.05, 0.8, 1.0);
    o.connect(bp).connect(g).connect(out); o.start(t); o.stop(t + 1.2);
  }

  // ---------------- гараж, машина ----------------
  motor(seconds = 4, g = 0.6, pan = 0, muffle = false) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(g, pan, muffle);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.8, t + 0.2);
    env.gain.setValueAtTime(0.8, t + seconds - 0.2); env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    env.connect(out);
    for (const f of [55, 110.5]) {
      const o = this.osc('sawtooth', f); const lp = this.filt('lowpass', 420);
      o.connect(lp).connect(env); o.start(t); o.stop(t + seconds);
    }
    const n = this.noise(); const bp = this.filt('bandpass', 1500, 2);
    const am = ctx.createGain(); am.gain.value = 0.3;
    const lfo = this.osc('square', 14); const lg = ctx.createGain(); lg.gain.value = 0.25;
    lfo.connect(lg).connect(am.gain);
    n.connect(bp).connect(am).connect(env); n.start(t); lfo.start(t); n.stop(t + seconds); lfo.stop(t + seconds);
    setTimeout(() => this.clank(0.5 * g, pan, muffle), seconds * 1000);
  }
  pour() {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.45);
    const n = this.noise(); const bp = this.filt('bandpass', 520, 2.5);
    const g = ctx.createGain(); g.gain.value = 0;
    for (let i = 0; i < 18; i++) { const tt = t + i * 0.1; g.gain.setValueAtTime(rand(0.2, 0.9), tt); g.gain.linearRampToValueAtTime(rand(0.05, 0.3), tt + 0.08); }
    g.gain.linearRampToValueAtTime(0, t + 1.9);
    n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 2);
  }
  engine(success) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.8);
    // стартер
    const n = this.noise(); const bp = this.filt('bandpass', 300, 1.5);
    const am = ctx.createGain(); am.gain.value = 0;
    for (let i = 0; i < 12; i++) { const tt = t + i * 0.11; am.gain.setValueAtTime(0.9, tt); am.gain.linearRampToValueAtTime(0.1, tt + 0.08); }
    am.gain.linearRampToValueAtTime(0, t + 1.4);
    n.connect(bp).connect(am).connect(out); n.start(t); n.stop(t + 1.5);
    if (success) {
      const o = this.osc('sawtooth', 38); o.frequency.setValueAtTime(38, t + 1.3); o.frequency.exponentialRampToValueAtTime(70, t + 2.0); o.frequency.exponentialRampToValueAtTime(48, t + 3.0);
      const lp = this.filt('lowpass', 320);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + 1.25); g.gain.exponentialRampToValueAtTime(0.9, t + 1.5);
      const trem = this.osc('sine', 19); const tg = ctx.createGain(); tg.gain.value = 0.3;
      trem.connect(tg).connect(g.gain);
      o.connect(lp).connect(g).connect(out); o.start(t + 1.25); trem.start(t + 1.25);
      this.loops.engine = { o, trem, g };
    } else {
      [1.45, 1.75].forEach((dt) => setTimeout(() => this.thud(0.5), dt * 1000));
    }
  }
  engineRev() {
    const e = this.loops.engine; if (!e || !this.ok) return;
    const t = this.t();
    e.o.frequency.cancelScheduledValues(t);
    e.o.frequency.setValueAtTime(e.o.frequency.value, t);
    e.o.frequency.exponentialRampToValueAtTime(120, t + 1.5);
  }
  stopEngine() {
    const e = this.loops.engine; if (!e) return;
    const t = this.t();
    e.g.gain.cancelScheduledValues(t); e.g.gain.setValueAtTime(e.g.gain.value || 0.5, t); e.g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    e.o.stop(t + 1.6); e.trem.stop(t + 1.6);
    delete this.loops.engine;
  }

  // ---------------- фоновые петли ----------------
  startAmbience() {
    if (!this.ok || this.loops.amb) return;
    const t = this.t(), ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(1, t + 3);
    g.connect(this.master);
    const nodes = [];
    for (const [f, a, type] of [[43.65, 0.07, 'sine'], [44.1, 0.06, 'sine'], [87.3, 0.025, 'triangle'], [130.8, 0.012, 'sine']]) {
      const o = this.osc(type, f); const og = ctx.createGain(); og.gain.value = a;
      o.connect(og).connect(g); o.start(t); nodes.push(o);
    }
    const n = this.noise(true); const bp = this.filt('bandpass', 420, 0.8);
    const ng = ctx.createGain(); ng.gain.value = 0.05;
    const lfo = this.osc('sine', 0.07); const lg = ctx.createGain(); lg.gain.value = 200;
    lfo.connect(lg).connect(bp.frequency);
    const lfo2 = this.osc('sine', 0.11); const lg2 = ctx.createGain(); lg2.gain.value = 0.035;
    lfo2.connect(lg2).connect(ng.gain);
    n.connect(bp).connect(ng).connect(g); n.start(t); lfo.start(t); lfo2.start(t);
    nodes.push(n, lfo, lfo2);
    this.loops.amb = { g, nodes };
  }
  stopAmbience() {
    const a = this.loops.amb; if (!a) return;
    const t = this.t();
    a.g.gain.cancelScheduledValues(t); a.g.gain.setValueAtTime(a.g.gain.value, t); a.g.gain.linearRampToValueAtTime(0, t + 1);
    a.nodes.forEach((n) => n.stop(t + 1.1));
    delete this.loops.amb;
  }

  setChase(on) {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t();
    if (on && !this.loops.chase) {
      const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.75, t + 0.6);
      g.connect(this.master);
      const nodes = [];
      const pulse = ctx.createGain(); pulse.gain.value = 0.5;
      const plfo = this.osc('square', 2.6); const pg = ctx.createGain(); pg.gain.value = 0.45;
      plfo.connect(pg).connect(pulse.gain);
      for (const f of [55, 58.3]) { const o = this.osc('sawtooth', f); const lp = this.filt('lowpass', 380); o.connect(lp).connect(pulse); o.start(t); nodes.push(o); }
      pulse.connect(g);
      for (const f of [1244.5, 1318.5, 1396.9]) {
        const o = this.osc('sine', f); const og = ctx.createGain(); og.gain.value = 0.018;
        const v = this.osc('sine', rand(5, 8)); const vg = ctx.createGain(); vg.gain.value = 9;
        v.connect(vg).connect(o.frequency);
        o.connect(og).connect(g); o.start(t); v.start(t); nodes.push(o, v);
      }
      plfo.start(t); nodes.push(plfo);
      this.loops.chase = { g, nodes };
    } else if (!on && this.loops.chase) {
      const c = this.loops.chase;
      c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0, t + 2.5);
      c.nodes.forEach((n) => n.stop(t + 2.6));
      delete this.loops.chase;
    }
  }

  // ---------------- интро ----------------
  startRoad() {
    if (!this.ok || this.loops.road) return;
    const t = this.t(), ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.9, t + 2);
    g.connect(this.master);
    const n = this.noise(true); const lp = this.filt('lowpass', 220);
    n.connect(lp).connect(g); n.start(t);
    const o = this.osc('sawtooth', 36); const olp = this.filt('lowpass', 150); const og = ctx.createGain(); og.gain.value = 0.35;
    const w = this.osc('sine', 0.3); const wg = ctx.createGain(); wg.gain.value = 3;
    w.connect(wg).connect(o.frequency);
    o.connect(olp).connect(og).connect(g); o.start(t); w.start(t);
    this.loops.road = { g, nodes: [n, o, w] };
  }
  stopRoad() {
    const r = this.loops.road; if (!r) return;
    const t = this.t();
    r.g.gain.cancelScheduledValues(t); r.g.gain.setValueAtTime(r.g.gain.value, t); r.g.gain.linearRampToValueAtTime(0, t + 1.2);
    r.nodes.forEach((n) => n.stop(t + 1.3));
    delete this.loops.road;
  }
  trunk() { this.thud(1); this.clank(0.35); }
  whisper(seconds = 1.6) {
    if (!this.ok) return;
    const t = this.t(), ctx = this.ctx, out = this.out(0.5);
    const n = this.noise(); const bp = this.filt('bandpass', 2600, 2.2);
    const g = ctx.createGain(); g.gain.value = 0;
    const syl = 6;
    for (let i = 0; i < syl; i++) {
      const tt = t + (i / syl) * seconds;
      g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(rand(0.4, 0.8), tt + 0.06); g.gain.exponentialRampToValueAtTime(0.02, tt + seconds / syl * 0.9);
      bp.frequency.setValueAtTime(rand(1800, 3800), tt);
    }
    n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + seconds + 0.2);
  }
  distant() {
    // случайный далёкий звук дома: скрип, стук
    if (!this.ok) return;
    const r = Math.random();
    const pan = rand(-0.9, 0.9);
    if (r < 0.4) this.creak(0.12, pan, true);
    else if (r < 0.7) this.thud(0.18, pan, true);
    else this.step(0.08, pan, true, true);
  }
}
