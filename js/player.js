// Игрок: ходьба, бег (выносливость), присед, покачивание камеры, укрытия.
import { moveAgent } from './physics.js';
import { clamp, angleDiff } from './util.js';


export const PLAYER = { walk: 2.9, run: 4.9, crouch: 1.45, r: 0.3 };

export class Player {
  constructor(camera) {
    this.cam = camera;
    this.x = 0; this.y = 0; this.z = 0;
    this.yaw = 0; this.pitch = 0;
    this.r = PLAYER.r;
    this.crouch = false;
    this.eyeH = 1.62;
    this.stamina = 1;
    this.exhausted = false;
    this.vx = 0; this.vz = 0;
    this.speed = 0;
    this.hidden = null;
    this.bobT = 0;
    this.stepDist = 0;
    this.sprinting = false;
    this.heavy = false;
    this.frozen = false;
    this.shake = 0;
    this.seat = null; // место в машине {eye, yaw}
  }


  place(x, y, z, yaw = this.yaw) {
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = 0;
    this.vx = this.vz = 0;
    this.hidden = null;
    this.crouch = false;
    this.eyeH = 1.62;
  }

  update(dt, input, ev) {
    const look = input.takeLook();
    if (!this.frozen) {
      this.yaw -= look.x;
      this.pitch = clamp(this.pitch - look.y, -1.45, 1.45);
    }
    if (this.hidden) {
      const d = angleDiff(this.hidden.yaw, this.yaw);
      if (Math.abs(d) > 0.85) this.yaw = this.hidden.yaw + Math.sign(d) * 0.85;
      this.pitch = clamp(this.pitch, -0.45, 0.35);
    }

    const mv = this.hidden || this.seat || this.frozen ? { x: 0, y: 0 } : input.moveVec();
    const moving = Math.hypot(mv.x, mv.y) > 0.05;
    const wantRun = input.running() && moving && mv.y > 0.1 && !this.crouch && !this.heavy;
    if (wantRun && !this.exhausted) {
      this.sprinting = true;
      this.stamina -= dt / 5.5;
      if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; this.sprinting = false; ev.exhausted && ev.exhausted(); }
    } else {
      this.sprinting = false;
      this.stamina = Math.min(1, this.stamina + dt / (moving ? 10 : 7));
      if (this.exhausted && this.stamina > 0.35) this.exhausted = false;
    }
    const sp = this.crouch ? PLAYER.crouch : this.sprinting ? PLAYER.run : PLAYER.walk * (this.heavy ? 0.85 : 1);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const tx = (mv.x * cos - mv.y * sin) * sp;
    const tz = (-mv.x * sin - mv.y * cos) * sp;
    const acc = 1 - Math.exp(-dt * 11);
    this.vx += (tx - this.vx) * acc;
    this.vz += (tz - this.vz) * acc;

    if (!this.hidden && !this.seat && !this.frozen) {
      const st = { x: this.x, y: this.y, z: this.z };
      moveAgent(st, this.vx * dt, this.vz * dt, this.r, this.crouch ? 1.15 : 1.75);
      const moved = Math.hypot(st.x - this.x, st.z - this.z);
      this.x = st.x; this.y = st.y; this.z = st.z;
      this.speed = dt > 0 ? moved / dt : 0;
      if (this.speed > 0.4) {
        this.bobT += dt * (this.sprinting ? 13 : this.crouch ? 6 : 9);
        this.stepDist += moved;
        const stride = this.sprinting ? 0.95 : this.crouch ? 0.6 : 0.75;
        if (this.stepDist > stride) { this.stepDist = 0; ev.step && ev.step(this.sprinting, this.crouch); }
      } else {
        this.bobT *= 0.9;
      }
    } else {
      this.speed = 0;
    }

    const targetEye = this.crouch ? 0.95 : 1.62;
    this.eyeH += (targetEye - this.eyeH) * (1 - Math.exp(-dt * 10));
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.applyCamera();
  }

  applyCamera() {
    const c = this.cam;
    const sh = this.shake;
    const jx = sh ? (Math.random() - 0.5) * sh * 0.06 : 0;
    const jy = sh ? (Math.random() - 0.5) * sh * 0.06 : 0;
    const fixed = this.hidden || this.seat;
    if (fixed) {
      c.position.set(fixed.eye.x + jx, fixed.eye.y + jy, fixed.eye.z);
    } else {
      const bob = this.speed > 0.4 ? Math.sin(this.bobT) * (this.sprinting ? 0.055 : 0.03) : 0;
      const sway = this.speed > 0.4 ? Math.cos(this.bobT * 0.5) * 0.02 : 0;
      c.position.set(this.x + jx + sway * Math.cos(this.yaw), this.y + this.eyeH + bob + jy, this.z - sway * Math.sin(this.yaw));
    }
    c.rotation.order = 'YXZ';
    c.rotation.y = this.yaw;
    c.rotation.x = this.pitch;
    c.rotation.z = sh ? (Math.random() - 0.5) * sh * 0.02 : 0;
  }

  // Повернуть взгляд к точке (плавно)
  lookAtPoint(x, y, z, k) {
    const dx = x - this.cam.position.x, dy = y - this.cam.position.y, dz = z - this.cam.position.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    this.yaw += angleDiff(this.yaw, yaw) * k;
    this.pitch += (pitch - this.pitch) * k;
  }
}
