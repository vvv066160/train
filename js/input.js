// Ввод: клавиатура/мышь (pointer lock) и сенсорное управление (джойстик + обзор + кнопки).
// Клавиши читаются по e.code — работает на любой раскладке (в т.ч. русской).
import { isTouchDevice } from './util.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.hits = new Set();
    this.mdx = 0; this.mdy = 0;
    this.tdx = 0; this.tdy = 0;
    this.locked = false;
    this.touchMode = isTouchDevice();
    this.joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.lookId = null; this.lookLast = null;
    this.runHeld = false;
    this.keyHandler = null; // перехват клавиш оверлеем (замок, доска)
    this.sens = 1;
    this.onLockChange = null;
    this.onModeChange = null;
    // первое касание экрана включает сенсорное управление
    window.addEventListener('touchstart', () => {
      if (!this.touchMode) { this.touchMode = true; this.onModeChange && this.onModeChange(); }
    }, { passive: true, capture: true });

    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => { this.down.clear(); this.runHeld = false; });
    document.addEventListener('mousemove', (e) => {
      if (this.locked) { this.mdx += e.movementX || 0; this.mdy += e.movementY || 0; }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.hits.add('interact');
      if (e.button === 2) this.hits.add('throw');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.setupTouch();
  }

  key(e, isDown) {
    if (isDown && this.keyHandler && this.keyHandler(e)) { e.preventDefault(); return; }
    const c = e.code;
    if (c === 'Tab' || c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
    if (isDown) {
      if (!this.down.has(c)) {
        if (c === 'KeyE') this.hits.add('interact');
        if (c === 'KeyC' || c === 'ControlLeft' || c === 'ControlRight') this.hits.add('crouch');
        if (c === 'KeyF') this.hits.add('flash');
        if (c === 'Tab' || c === 'KeyJ') this.hits.add('book');
        if (c === 'KeyG' || c === 'KeyQ') this.hits.add('throw');
        if (c === 'KeyP') this.hits.add('pause');
      }
      this.down.add(c);
    } else {
      this.down.delete(c);
    }
  }

  hit(name) {
    if (this.hits.has(name)) { this.hits.delete(name); return true; }
    return false;
  }
  clearHits() { this.hits.clear(); }

  moveVec() {
    let x = 0, y = 0;
    const d = this.down;
    if (d.has('KeyW') || d.has('ArrowUp')) y += 1;
    if (d.has('KeyS') || d.has('ArrowDown')) y -= 1;
    if (d.has('KeyD') || d.has('ArrowRight')) x += 1;
    if (d.has('KeyA') || d.has('ArrowLeft')) x -= 1;
    x += this.joy.x; y += this.joy.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  running() { return this.down.has('ShiftLeft') || this.down.has('ShiftRight') || this.runHeld; }

  takeLook() {
    const s = 0.0022 * this.sens;
    const ts = 0.0052 * this.sens;
    const r = { x: this.mdx * s + this.tdx * ts, y: this.mdy * s + this.tdy * ts };
    this.mdx = this.mdy = this.tdx = this.tdy = 0;
    return r;
  }

  requestLock() {
    if (this.touchMode) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* игнор */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  // ---------------- сенсорное управление ----------------
  setupTouch() {
    const zone = document.getElementById('touch');
    if (!zone) return;
    const joyBase = document.getElementById('joy-base');
    const joyKnob = document.getElementById('joy-knob');
    const R = 56;
    const isBtn = (t) => t && t.closest && t.closest('[data-act]');

    zone.addEventListener('touchstart', (e) => {
      this.touchMode = true;
      for (const t of e.changedTouches) {
        const btn = isBtn(t.target);
        if (btn) { this.pressBtn(btn, true); continue; }
        if (t.clientX < window.innerWidth * 0.42) {
          if (this.joy.id === null) {
            this.joy.id = t.identifier; this.joy.ox = t.clientX; this.joy.oy = t.clientY;
            joyBase.style.display = 'block';
            joyBase.style.left = t.clientX + 'px'; joyBase.style.top = t.clientY + 'px';
            joyKnob.style.transform = 'translate(-50%,-50%)';
          }
        } else if (this.lookId === null) {
          this.lookId = t.identifier; this.lookLast = { x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });

    zone.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
          const l = Math.hypot(dx, dy);
          if (l > R) { dx = dx / l * R; dy = dy / l * R; }
          this.joy.x = dx / R; this.joy.y = -dy / R;
          joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        } else if (t.identifier === this.lookId) {
          this.tdx += t.clientX - this.lookLast.x;
          this.tdy += t.clientY - this.lookLast.y;
          this.lookLast = { x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });

    const end = (e) => {
      for (const t of e.changedTouches) {
        const btn = isBtn(t.target);
        if (btn) this.pressBtn(btn, false);
        if (t.identifier === this.joy.id) {
          this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
          joyBase.style.display = 'none';
        }
        if (t.identifier === this.lookId) this.lookId = null;
      }
    };
    zone.addEventListener('touchend', end);
    zone.addEventListener('touchcancel', end);
  }

  pressBtn(btn, isDown) {
    const act = btn.dataset.act;
    if (act === 'run') { this.runHeld = isDown; btn.classList.toggle('on', isDown); return; }
    if (isDown) {
      this.hits.add(act);
      btn.classList.add('press');
      setTimeout(() => btn.classList.remove('press'), 140);
    }
  }
}
