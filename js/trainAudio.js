// Звуки поезда поверх общего синтезатора: стук колёс, дизель, ветер, гудок, тормоза, крушение, рация.
import { Sfx } from './audio.js';
import { rand } from './util.js';

export class TrainSfx extends Sfx {
  startTrain() {
    if (!this.ok || this.loops.train) return;
    const ctx = this.ctx, t = this.t();
    const out = ctx.createGain(); out.gain.value = 0; out.gain.linearRampToValueAtTime(1, t + 2); out.connect(this.master);
    const engine = ctx.createGain(); engine.gain.value = 0.11;
    const nodes = [];
    const lp = this.filt('lowpass', 190);
    const oscs = [];
    for (const f of [41, 82.5, 123]) { const o = this.osc('sawtooth', f); o.connect(lp); o.start(t); nodes.push(o); oscs.push(o); }
    lp.connect(engine).connect(out);
    const rumble = ctx.createGain(); rumble.gain.value = 0.22;
    const bn = this.noise(true); const rl = this.filt('lowpass', 260);
    bn.connect(rl).connect(rumble).connect(out); bn.start(t); nodes.push(bn);
    const wind = ctx.createGain(); wind.gain.value = 0.04;
    const wn = this.noise(); const wb = this.filt('bandpass', 750, 0.6);
    const lfo = this.osc('sine', 0.13); const lg = ctx.createGain(); lg.gain.value = 300;
    lfo.connect(lg).connect(wb.frequency); lfo.start(t); nodes.push(lfo);
    wn.connect(wb).connect(wind).connect(out); wn.start(t); nodes.push(wn);
    this.loops.train = { out, engine, rumble, wind, oscs, nodes };
  }
  trainMix({ engine = 0.11, rumble = 0.22, wind = 0.04, speed = 1 } = {}) {
    const L = this.loops.train; if (!L) return;
    const t = this.t();
    L.engine.gain.setTargetAtTime(engine, t, 0.3);
    L.rumble.gain.setTargetAtTime(rumble * Math.min(1.6, speed), t, 0.3);
    L.wind.gain.setTargetAtTime(wind * speed, t, 0.3);
    L.oscs.forEach((o, i) => o.frequency.setTargetAtTime([41, 82.5, 123][i] * (0.85 + 0.15 * speed), t, 0.4));
  }
  stopTrain(fast = false) {
    const L = this.loops.train; if (!L) return;
    const t = this.t();
    L.out.gain.cancelScheduledValues(t); L.out.gain.setValueAtTime(L.out.gain.value, t); L.out.gain.linearRampToValueAtTime(0, t + (fast ? 0.15 : 3));
    L.nodes.forEach((n) => n.stop(t + (fast ? 0.2 : 3.1)));
    delete this.loops.train;
  }

  clack(g = 0.35) {
    if (!this.ok) return;
    const ctx = this.ctx, t0 = this.t(), out = this.out(g);
    [0, 0.11].forEach((dt, k) => {
      const t = t0 + dt;
      const n = this.noise(); const lp = this.filt('lowpass', 650);
      const ng = ctx.createGain(); this.env(ng.gain, t, 0.002, k ? 0.6 : 0.9, 0.08);
      n.connect(lp).connect(ng).connect(out); n.start(t, Math.random()); n.stop(t + 0.15);
      const o = this.osc('sine', 75); o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
      const og = ctx.createGain(); this.env(og.gain, t, 0.002, 0.8, 0.12);
      o.connect(og).connect(out); o.start(t); o.stop(t + 0.18);
    });
  }

  horn(len = 1.6, g = 0.45) {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(g);
    const lp = this.filt('lowpass', 1600);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.5, t + 0.08);
    env.gain.setValueAtTime(0.5, t + len); env.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.45);
    lp.connect(env).connect(out);
    for (const f of [165, 330, 392]) { const o = this.osc('sawtooth', f); o.connect(lp); o.start(t); o.stop(t + len + 0.5); }
  }

  brakes(seconds = 4.5) {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(0.5);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.7, t + 0.3);
    env.gain.setValueAtTime(0.7, t + seconds * 0.7); env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    env.connect(out);
    const n = this.noise(); const bp = this.filt('bandpass', 3200, 10);
    const wob = this.osc('sine', 7); const wg = ctx.createGain(); wg.gain.value = 500;
    wob.connect(wg).connect(bp.frequency);
    n.connect(bp).connect(env); n.start(t); wob.start(t); n.stop(t + seconds + 0.1); wob.stop(t + seconds + 0.1);
    const o = this.osc('sine', 2850); const vib = this.osc('sine', 11); const vg = ctx.createGain(); vg.gain.value = 60;
    vib.connect(vg).connect(o.frequency);
    const og = ctx.createGain(); og.gain.value = 0.12;
    o.connect(og).connect(env); o.start(t); vib.start(t); o.stop(t + seconds + 0.1); vib.stop(t + seconds + 0.1);
  }

  crash() {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(1.3);
    const n = this.noise(true); const lp = this.filt('lowpass', 900);
    const ng = ctx.createGain(); this.env(ng.gain, t, 0.01, 1, 2.2);
    n.connect(lp).connect(ng).connect(out); n.start(t); n.stop(t + 2.4);
    const o = this.osc('sine', 55); o.frequency.exponentialRampToValueAtTime(22, t + 1.5);
    const og = ctx.createGain(); this.env(og.gain, t, 0.005, 1, 1.5);
    o.connect(og).connect(out); o.start(t); o.stop(t + 1.6);
    const hn = this.noise(); const hp = this.filt('highpass', 2500);
    const hg = ctx.createGain(); this.env(hg.gain, t, 0.002, 0.6, 0.9);
    hn.connect(hp).connect(hg).connect(out); hn.start(t); hn.stop(t + 1);
    this.glass(0.9); this.clank(0.8);
    setTimeout(() => this.clank(0.6), 260);
    setTimeout(() => this.thud(0.8), 500);
  }

  zap() {
    if (!this.ok) return;
    const ctx = this.ctx, t0 = this.t(), out = this.out(0.55);
    for (let i = 0; i < 7; i++) {
      const t = t0 + i * rand(0.03, 0.08);
      const n = this.noise(); const hp = this.filt('highpass', 1800);
      const g = ctx.createGain(); this.env(g.gain, t, 0.001, rand(0.4, 0.9), 0.04);
      n.connect(hp).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + 0.06);
    }
    const o = this.osc('sawtooth', 110); const og = ctx.createGain(); this.env(og.gain, t0, 0.01, 0.3, 0.5);
    o.connect(og).connect(out); o.start(t0); o.stop(t0 + 0.55);
  }

  snip() {
    if (!this.ok) return;
    this.click(0.6);
    const ctx = this.ctx, t = this.t(), out = this.out(0.25);
    const o = this.osc('triangle', 2400); const g = ctx.createGain(); this.env(g.gain, t, 0.001, 0.5, 0.15);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
  }

  doorSlide() {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(0.4);
    const n = this.noise(); const bp = this.filt('bandpass', 1900, 1.2);
    const g = ctx.createGain(); this.env(g.gain, t, 0.02, 0.7, 0.5);
    n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 0.6);
    const n2 = this.noise(true); const lp = this.filt('lowpass', 420);
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.0001, t + 0.05); g2.gain.exponentialRampToValueAtTime(0.7, t + 0.2); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    n2.connect(lp).connect(g2).connect(out); n2.start(t); n2.stop(t + 0.85);
    setTimeout(() => this.thud(0.3), 700);
  }

  cardOk() {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(0.3);
    [1250, 1660].forEach((f, i) => { const o = this.osc('square', f); const g = ctx.createGain(); this.env(g.gain, t + i * 0.12, 0.003, 0.35, 0.1); o.connect(g).connect(out); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.14); });
  }

  // Голос по рации: формантный синтез + «телефонный» фильтр + треск
  radio(seconds = 1.5, g = 0.55) {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t();
    const out = this.out(g);
    const hp = this.filt('highpass', 450), lp = this.filt('lowpass', 2800);
    const ws = ctx.createWaveShaper(); ws.curve = this.dist;
    hp.connect(lp).connect(ws).connect(out);
    // треск в начале и конце
    for (const ct of [0, seconds + 0.05]) {
      const n = this.noise(); const bp = this.filt('bandpass', 2600, 1.5);
      const ng = ctx.createGain(); this.env(ng.gain, t + ct, 0.005, 0.35, 0.12);
      n.connect(bp).connect(ng).connect(out); n.start(t + ct); n.stop(t + ct + 0.15);
    }
    const o = this.osc('sawtooth', 118);
    const vib = this.osc('sine', 6); const vg = ctx.createGain(); vg.gain.value = 5; vib.connect(vg).connect(o.frequency);
    const f1 = this.filt('bandpass', 700, 5), f2 = this.filt('bandpass', 1300, 6);
    const am = ctx.createGain(); am.gain.value = 0;
    const syl = Math.max(2, Math.round(seconds * 4.5));
    for (let i = 0; i < syl; i++) {
      const tt = t + 0.08 + (i / syl) * seconds;
      am.gain.setValueAtTime(0.0001, tt);
      am.gain.exponentialRampToValueAtTime(rand(0.4, 0.9), tt + 0.04);
      am.gain.exponentialRampToValueAtTime(0.04, tt + (seconds / syl) * 0.85);
      f1.frequency.setValueAtTime(rand(450, 950), tt);
      f2.frequency.setValueAtTime(rand(1000, 1900), tt);
      o.frequency.setValueAtTime(rand(105, 140), tt);
    }
    am.gain.exponentialRampToValueAtTime(0.0001, t + seconds + 0.15);
    o.connect(f1); o.connect(f2); f1.connect(am); f2.connect(am); am.connect(hp);
    o.start(t); vib.start(t); o.stop(t + seconds + 0.2); vib.stop(t + seconds + 0.2);
    const hiss = this.noise(); const hb = this.filt('bandpass', 3000, 0.8);
    const hg = ctx.createGain(); hg.gain.setValueAtTime(0.05, t); hg.gain.setValueAtTime(0.05, t + seconds); hg.gain.linearRampToValueAtTime(0, t + seconds + 0.2);
    hiss.connect(hb).connect(hg).connect(out); hiss.start(t); hiss.stop(t + seconds + 0.25);
  }

  laugh(g = 0.5) {
    if (!this.ok) return;
    const ctx = this.ctx, t0 = this.t(), out = this.out(g);
    const hp = this.filt('highpass', 450), lp = this.filt('lowpass', 2800);
    hp.connect(lp).connect(out);
    for (let i = 0; i < 4; i++) {
      const t = t0 + i * 0.2;
      const o = this.osc('sawtooth', 170 - i * 12);
      const bp = this.filt('bandpass', 800, 4);
      const og = ctx.createGain(); this.env(og.gain, t, 0.02, 0.8, 0.13);
      o.connect(bp).connect(og).connect(hp); o.start(t); o.stop(t + 0.18);
      const n = this.noise(); const nb = this.filt('bandpass', 1500, 1);
      const ng = ctx.createGain(); this.env(ng.gain, t, 0.01, 0.25, 0.1);
      n.connect(nb).connect(ng).connect(hp); n.start(t); n.stop(t + 0.14);
    }
  }

  rev() {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(0.5);
    const o = this.osc('sawtooth', 45); o.frequency.exponentialRampToValueAtTime(95, t + 0.8); o.frequency.exponentialRampToValueAtTime(60, t + 2.2);
    const lp = this.filt('lowpass', 400);
    const g = ctx.createGain(); this.env(g.gain, t, 0.15, 0.8, 2.0);
    o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + 2.3);
  }

  relief() {
    if (!this.ok) return;
    const ctx = this.ctx, t = this.t(), out = this.out(0.25);
    [261.6, 329.6, 392, 523.3].forEach((f, i) => {
      const o = this.osc('triangle', f); const g = ctx.createGain(); this.env(g.gain, t + i * 0.12, 0.05, 0.5, 2.2);
      o.connect(g).connect(out); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 2.4);
    });
  }
}
