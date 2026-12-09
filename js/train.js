// Поезд из 5 вагонов: 5 — спальный (старт), 4 — ресторан, 3 — пассажирский, 2 — служебный, 1 — локомотив.
// Поезд стоит на месте (вперёд = −z), мир вокруг едет назад.
import * as THREE from 'three';
import { Batch, boxGeo, mergeChildren } from './builder.js';
import { M, signTexture, makeScreen, breakerTexture } from './materials.js';
import { addCollider, addFlat } from './physics.js';
import { WIRES, BREAKERS } from './data.js';

export const CEIL = 2.45;
const IN = 1.38, OUT = 1.5, WALLC = 1.44, BOT = -0.35;
export const Z = {
  car5: [31, 45], gapD: [29.5, 31], car4: [15.5, 29.5], gapC: [14, 15.5],
  car3: [0, 14], gapA: [-1.5, 0], car2: [-15.5, -1.5], gapB: [-17, -15.5], loco: [-29, -17], cabWall: -24,
};
export const START = { x: 0.9, z: 44.35, yaw: 0 };

export class Train {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.batch = new Batch();
    this.inter = [];
    this.lamps = [];
    this.doors = {};
    this.spots = [];
  }

  // коробка по углам: статическая (в батч) или подвижная (opt.parent)
  box(mat, x0, y0, z0, x1, y1, z1, opt = {}) {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    const geo = boxGeo(w, h, d);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    if (opt.col) addCollider(x0, y0, z0, x1, y1, z1, { sight: !!opt.sight });
    if (opt.parent) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(cx, cy, cz);
      opt.parent.add(m);
      return m;
    }
    const mtx = new THREE.Matrix4().makeTranslation(cx, cy, cz);
    if (opt.rx || opt.ry || opt.rz) mtx.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(opt.rx || 0, opt.ry || 0, opt.rz || 0)));
    this.batch.add(geo, mat, mtx);
    return null;
  }
  cyl(mat, rt, rb, h, x, y, z, opt = {}) {
    const g = new THREE.CylinderGeometry(rt, rb, h, opt.seg || 12);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    if (opt.rx) m.rotation.x = opt.rx;
    if (opt.rz) m.rotation.z = opt.rz;
    m.updateMatrix();
    if (opt.parent) { opt.parent.add(m); return m; }
    this.batch.add(g, mat, m.matrix);
    return null;
  }
  plane(mat, w, h, x, y, z, ry = 0, parent = null) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    (parent || this.group).add(m);
    return m;
  }
  sign(text, w, h, x, y, z, ry = 0, opts = {}) {
    return this.plane(new THREE.MeshBasicMaterial({ map: signTexture(text, opts) }), w, h, x, y, z, ry);
  }
  lamp(x, y, z, color = 0xffd9a0, power = 1, flicker = false) { this.lamps.push({ x, y, z, color, power, flicker }); }
  addInter(o) { this.inter.push(o); return o; }
  spot(car, label, pos, r = 0.3, range = 2.0) {
    const s = { car, label, pos, content: null, searched: false };
    this.spots.push(s);
    this.addInter({ kind: 'spot', ref: s, pos, r, range });
    return s;
  }

  build() {
    this.shells();
    this.car5();
    this.car4();
    this.car3();
    this.car2();
    this.loco();
    this.exterior();
    this.batch.flush(this.group);
    return this;
  }

  // ---------------- корпуса ----------------
  sideWall(s, z0, z1, windows, matIn, matOut, top = CEIL) {
    const xi0 = s * IN, xi1 = s * WALLC, xo1 = s * OUT;
    const ws = windows.slice().sort((a, b) => a.c - b.c);
    let cur = z0;
    const seg = (a, b, y0, y1) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      this.box(matIn, Math.min(xi0, xi1), Math.max(0, y0), a, Math.max(xi0, xi1), Math.min(top, y1), b);
      this.box(matOut, Math.min(xi1, xo1), y0 === 0 ? BOT : y0, a, Math.max(xi1, xo1), y1 === top ? top + 0.05 : y1, b);
    };
    for (const w of ws) {
      const a = w.c - w.w / 2, b = w.c + w.w / 2;
      seg(cur, a, 0, top);
      seg(a, b, 0, w.sill);
      seg(a, b, w.top, top);
      const g = new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.top - w.sill), M.glass);
      g.position.set(s * WALLC, (w.sill + w.top) / 2, w.c);
      g.rotation.y = Math.PI / 2;
      this.group.add(g);
      this.box(M.chrome, Math.min(xi0, xo1), w.sill - 0.03, a, Math.max(xi0, xo1), w.sill, b);
      cur = b;
    }
    seg(cur, z1, 0, top);
    addCollider(Math.min(s * IN, s * OUT), 0, z0, Math.max(s * IN, s * OUT), top, z1, { sight: true });
  }
  endWall(z, facing, matIn, matOut, door = true) {
    const t = 0.12, zi = z + facing * t / 2;
    const zA = Math.min(z, zi), zB = Math.max(z, zi);
    const parts = door ? [[-OUT, -0.45], [0.45, OUT]] : [[-OUT, OUT]];
    for (const [a, b] of parts) {
      this.box(matIn, a, 0, zA, b, CEIL, zB);
      addCollider(a, 0, z - 0.06, b, CEIL, z + 0.06, { sight: true });
    }
    if (door) this.box(matIn, -0.45, 2.0, zA, 0.45, CEIL, zB);
    const zo0 = Math.min(z, z - facing * 0.06), zo1 = Math.max(z, z - facing * 0.06);
    for (const [a, b] of parts) this.box(matOut, a, BOT, zo0, b, CEIL + 0.05, zo1);
    if (door) this.box(matOut, -0.45, 2.0, zo0, 0.45, CEIL + 0.05, zo1);
  }
  floorCeil(z0, z1, floorMat, ceilMat) {
    this.box(floorMat, -OUT, -0.12, z0, OUT, 0, z1);
    this.box(M.under, -OUT + 0.05, BOT, z0, OUT - 0.05, -0.12, z1);
    this.box(ceilMat, -IN, CEIL - 0.02, z0, IN, CEIL, z1);
    addFlat(-IN, z0, IN, z1, 0);
  }
  roof(z0, z1, mat) {
    this.box(mat, -OUT, CEIL, z0, OUT, CEIL + 0.18, z1);
    this.box(mat, -1.2, CEIL + 0.18, z0 + 0.1, 1.2, CEIL + 0.32, z1 - 0.1);
  }
  gangway(z0, z1) {
    this.box(M.metalDark, -0.62, -0.06, z0, 0.62, 0, z1);
    addFlat(-0.62, z0 - 0.1, 0.62, z1 + 0.1, 0);
    for (const s of [-1, 1]) {
      this.box(M.black, s * 0.62, 0, z0, s * 0.72, 2.25, z1, { col: true, sight: true });
      for (let i = 0; i < 5; i++) this.box(M.dark, s * 0.6, 0, z0 + (i + 0.5) * (z1 - z0) / 5 - 0.03, s * 0.74, 2.25, z0 + (i + 0.5) * (z1 - z0) / 5 + 0.03);
    }
    this.box(M.black, -0.72, 2.25, z0, 0.72, 2.35, z1);
    this.box(M.under, -0.25, -0.8, z0, 0.25, -0.5, z1);
  }

  shells() {
    const W = (c, w = 1.15, sill = 0.82, top = 1.72) => ({ c, w, sill, top });
    // вагон 5 — спальный: окна купе слева, коридора справа
    const [f5, r5] = Z.car5;
    this.floorCeil(f5, r5, M.rubber, M.ceiling);
    const winL5 = [], winR5 = [];
    for (let k = 0; k < 6; k++) winL5.push(W(32.6 + 1.86 * k + 0.93, 1.0, 0.85, 1.7));
    for (const c of [34.2, 37.0, 39.8, 42.6]) winR5.push(W(c, 1.0, 0.85, 1.7));
    this.sideWall(-1, f5, r5, winL5, M.woodPanel, M.paintGreen);
    this.sideWall(1, f5, r5, winR5, M.woodPanel, M.paintGreen);
    this.endWall(f5, 1, M.woodPanel, M.metalDark, true);
    this.endWall(r5, -1, M.woodPanel, M.paintGreen, false);
    this.roof(f5, r5, M.roof);
    // вагон 4 — ресторан
    const [f4, r4] = Z.car4;
    this.floorCeil(f4, r4, M.rubber, M.ceiling);
    const win4 = [17.0, 19.3, 21.6, 23.9, 27.8].map((c) => W(c, 1.2, 0.85, 1.75));
    for (const s of [-1, 1]) this.sideWall(s, f4, r4, win4, M.wine, M.paintGreen);
    this.endWall(f4, 1, M.wine, M.metalDark, true);
    this.endWall(r4, -1, M.wine, M.metalDark, true);
    this.roof(f4, r4, M.roof);
    // вагон 3 — пассажирский
    const [f3, r3] = Z.car3;
    this.floorCeil(f3, r3, M.rubber, M.ceiling);
    const win3 = [];
    for (let k = 0; k < 7; k++) win3.push(W(1.6 + k * 1.75));
    for (const s of [-1, 1]) this.sideWall(s, f3, r3, win3, M.woodPanel, M.paintGreen);
    this.endWall(f3, 1, M.woodPanel, M.metalDark, true);
    this.endWall(r3, -1, M.woodPanel, M.metalDark, true);
    this.roof(f3, r3, M.roof);
    // вагон 2 — служебный
    const [f2, r2] = Z.car2;
    this.floorCeil(f2, r2, M.rubber, M.metal);
    const win2 = [-4.2, -8.5, -12.8].map((c) => W(c, 0.9, 1.25, 1.8));
    for (const s of [-1, 1]) this.sideWall(s, f2, r2, win2, M.metal, M.paintGreen);
    this.endWall(f2, 1, M.metal, M.metalDark, true);
    this.endWall(r2, -1, M.metal, M.metalDark, true);
    this.roof(f2, r2, M.roof);
    // локомотив
    const [fl, rl] = Z.loco;
    this.floorCeil(fl, rl, M.rubber, M.cab);
    const winL = [W(-20.5, 0.7, 1.3, 1.8), W(-27.4, 1.6, 0.95, 1.95)];
    this.sideWall(1, fl, rl, winL, M.cab, M.paintRed);
    this.sideWallWithDoor(-1, fl, rl, winL, M.cab, M.paintRed, { z0: -26.6, z1: -25.6 });
    this.endWall(rl, -1, M.cab, M.metalDark, true);
    this.roof(fl, rl, M.paintRed);
    for (const g of ['gapA', 'gapB', 'gapC', 'gapD']) this.gangway(...Z[g]);
  }

  sideWallWithDoor(s, z0, z1, windows, matIn, matOut, door) {
    this.sideWall(s, z0, door.z0, windows.filter((w) => w.c < door.z0), matIn, matOut);
    this.sideWall(s, door.z1, z1, windows.filter((w) => w.c > door.z1), matIn, matOut);
    this.box(matIn, s * IN, 2.0, door.z0, s * OUT, CEIL, door.z1);
    const dg = new THREE.Group();
    dg.position.set(s * OUT, 0, door.z0);
    dg.rotation.y = s * 1.9;
    this.box(M.paintRed, 0, 0, 0, 0.05, 2.0, 1.0, { parent: dg });
    this.group.add(dg);
    this.box(M.chrome, s * 1.4, 0.95, door.z0, s * 1.46, 1.0, door.z1);
    addCollider(Math.min(s * 1.3, s * OUT), 0, door.z0, Math.max(s * 1.3, s * OUT), CEIL, door.z1, { sight: false });
  }

  // раздвижная дверь в торце вагона (едет вправо, +x)
  slidingDoor(id, z, facing) {
    const g = new THREE.Group();
    g.position.set(0, 0, z + facing * 0.09);
    this.box(M.metalDark, -0.45, 0, -0.025, 0.45, 2.0, 0.025, { parent: g });
    this.box(M.glassDark, -0.25, 1.2, -0.03, 0.25, 1.75, 0.03, { parent: g });
    this.box(M.chrome, 0.32, 0.9, -0.05, 0.36, 1.2, 0.05, { parent: g });
    mergeChildren(g);
    this.group.add(g);
    const col = addCollider(-0.45, 0, z - 0.08, 0.45, 2.0, z + 0.08, { sight: true });
    const d = { id, group: g, col, open: false, t: 0, locked: true, z };
    this.doors[id] = d;
    this.addInter({ kind: 'door', id, pos: new THREE.Vector3(0, 1.1, z + facing * 0.12), r: 0.45, range: 2.2 });
    return d;
  }

  // ---------------- вагон 5: спальный ----------------
  car5() {
    const [f5, r5] = Z.car5;
    const P0 = 32.6, L = 1.86, N = 6, PEND = P0 + L * N; // 43.76
    // перегородки купе и стенка коридора с проёмами
    for (let k = 0; k <= N; k++) {
      const p = P0 + L * k;
      this.box(M.woodPanel, -IN, 0, p - 0.03, 0.55, CEIL, p + 0.03, { col: true, sight: true });
    }
    for (let k = 0; k < N; k++) {
      const a = P0 + L * k, b = a + L, c = (a + b) / 2;
      this.box(M.woodPanel, 0.47, 0, a, 0.55, CEIL, c - 0.36);
      this.box(M.woodPanel, 0.47, 0, c + 0.36, 0.55, CEIL, b);
      this.box(M.woodPanel, 0.47, 2.0, c - 0.36, 0.55, CEIL, c + 0.36);
      addCollider(0.47, 0, a, 0.55, CEIL, c - 0.36, { sight: true });
      addCollider(0.47, 0, c + 0.36, 0.55, CEIL, b, { sight: true });
      // внутрь купе не войти — смотрим и обыскиваем из проёма
      addCollider(-IN, 0, a + 0.03, 0.44, CEIL, b - 0.03, { sight: false });
      // номер купе
      this.sign(String(k + 1), 0.16, 0.12, 0.56, 2.12, c, Math.PI / 2, { size: 80, bg: '#2a2016' });
      if (k === 0) {
        // купе проводника: стол, стул, полка
        this.box(M.plywood, -IN, 0.72, a + 0.25, -0.5, 0.76, b - 0.25);
        this.box(M.metalDark, -1.0, 0, a + 0.4, -0.9, 0.72, a + 0.5);
        this.box(M.plywood, -IN, 1.6, a + 0.1, -0.9, 1.63, b - 0.1);
        this.box(M.paper, -1.2, 0.765, a + 0.6, -0.9, 0.77, a + 0.95, { ry: 0.2 });
        this.box(M.lamp, -1.3, 0.77, b - 0.6, -1.15, 0.95, b - 0.45);
        continue;
      }
      // полки: нижние и верхние у обеих перегородок, столик у окна
      for (const [z0, z1] of [[a + 0.03, a + 0.66], [b - 0.66, b - 0.03]]) {
        this.box(M.woodPanel, -IN, 0, z0, 0.4, 0.4, z1);
        this.box(M.fabric, -IN, 0.4, z0, 0.4, 0.5, z1);
        this.box(M.woodPanel, -IN, 1.48, z0, 0.2, 1.55, z1);
        this.box(M.mattress, -IN, 1.55, z0, 0.2, 1.62, z1);
      }
      this.box(M.sheet, -1.3, 0.5, a + 0.1, -0.85, 0.6, a + 0.55);
      this.box(M.plywood, -IN, 0.72, c - 0.28, -0.95, 0.76, c + 0.28);
      this.box(M.chrome, -1.15, 0, c - 0.02, -1.11, 0.72, c + 0.02);
      this.box(M.dark, -IN, 1.95, a + 0.05, 0.45, 2.0, b - 0.05);
    }
    // ковровая дорожка в коридоре
    this.box(M.carpet, 0.6, 0.002, P0, 1.34, 0.008, PEND);
    // титан с кипятком в переднем тамбуре
    this.cyl(M.chrome, 0.22, 0.22, 0.9, -1.08, 1.05, 31.75);
    this.cyl(M.dark, 0.23, 0.23, 0.08, -1.08, 0.58, 31.75);
    this.box(M.metalDark, -1.35, 0, 31.4, -0.8, 0.58, 32.1, { col: true });
    this.box(M.chrome, -0.88, 0.85, 31.72, -0.82, 0.88, 31.78);
    // лампы
    for (const z of [34.5, 38.5, 42.5]) this.box(M.lamp, 0.8, CEIL - 0.05, z - 0.3, 1.15, CEIL - 0.02, z + 0.3);
    this.lamp(0.95, CEIL - 0.15, 35.5, 0xffd9a0, 0.9, false);
    this.lamp(0.95, CEIL - 0.15, 41.5, 0xffd9a0, 0.85, true);
    this.lamp(0, CEIL - 0.15, 31.8, 0xffd9a0, 0.6, false);
    this.box(M.lamp, -0.25, CEIL - 0.05, 31.5, 0.25, CEIL - 0.02, 32.1);
    // таблички
    this.sign('ВАГОН 5 · СПАЛЬНЫЙ', 1.1, 0.2, 0, 2.2, r5 - 0.08, Math.PI, { size: 48 });
    this.sign('→ ВАГОН 4', 0.8, 0.2, 0, 2.18, f5 + 0.08, 0, { size: 58 });
    // тайники
    const c = (k) => P0 + L * k + L / 2;
    this.spot(5, 'Ящик стола проводника', new THREE.Vector3(-0.85, 0.74, c(0)), 0.35, 2.6);
    this.spot(5, 'Подушка на нижней полке', new THREE.Vector3(-0.6, 0.55, P0 + L + 0.33), 0.35, 2.6);
    this.spot(5, 'Под нижней полкой', new THREE.Vector3(-0.2, 0.25, P0 + 2 * L + L - 0.35), 0.35, 2.6);
    this.spot(5, 'Сумка на верхней полке', new THREE.Vector3(-0.4, 1.75, P0 + 3 * L + 0.35), 0.35, 2.6);
    this.spot(5, 'Столик у окна', new THREE.Vector3(-1.15, 0.8, c(4)), 0.35, 2.8);
    this.spot(5, 'Одеяло на верхней полке', new THREE.Vector3(-0.3, 1.72, P0 + 5 * L + L - 0.35), 0.35, 2.6);
    this.spot(5, 'Титан с кипятком', new THREE.Vector3(-1.05, 1.15, 31.95), 0.3);
    this.spot(5, 'Коврик в коридоре', new THREE.Vector3(0.95, 0.05, 38.0), 0.4);
    // дверь в вагон 4 с кодовым навесным замком
    const d54 = this.slidingDoor('d54', f5, 1);
    // проушина на створке: уезжает вместе с дверью, когда замок снят
    this.box(M.chrome, 0.2, 1.1, 0.025, 0.36, 1.135, 0.05, { parent: d54.group });
    const pl = new THREE.Group();
    const body = new THREE.Mesh(boxGeo(0.12, 0.13, 0.05), M.lock); pl.add(body);
    const sh = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.01, 6, 12, Math.PI), M.chrome); sh.position.y = 0.07; pl.add(sh);
    for (let i = 0; i < 6; i++) { const d = new THREE.Mesh(boxGeo(0.014, 0.03, 0.01), M.black); d.position.set(-0.04 + i * 0.016, -0.015, 0.028); pl.add(d); }
    pl.position.set(0.28, 1.05, f5 + 0.16);
    this.group.add(pl);
    this.padlock = pl;
    this.padlockHome = pl.position.clone();
    this.addInter({ kind: 'padlock', pos: new THREE.Vector3(0.28, 1.05, f5 + 0.18), r: 0.2, range: 2.0 });
  }

  // ---------------- вагон 4: ресторан ----------------
  car4() {
    const [f4, r4] = Z.car4;
    // столики у окон с креслами
    for (const zc of [17.0, 19.3, 21.6, 23.9]) {
      for (const s of [-1, 1]) {
        const x0 = Math.min(s * 0.64, s * IN), x1 = Math.max(s * 0.64, s * IN);
        this.box(M.cloth, x0, 0.72, zc - 0.42, x1, 0.76, zc + 0.42);
        this.box(M.cloth, x0, 0.5, zc - 0.43, x0 + 0.02, 0.76, zc + 0.43);
        this.box(M.chrome, (x0 + x1) / 2 - 0.03, 0, zc - 0.03, (x0 + x1) / 2 + 0.03, 0.72, zc + 0.03);
        for (const dz of [-0.72, 0.72]) {
          this.box(M.sofa, x0 + 0.05, 0.25, zc + dz - 0.22, x1, 0.45, zc + dz + 0.22);
          this.box(M.sofa, x0 + 0.05, 0.45, zc + dz + Math.sign(dz) * 0.2 - 0.05, x1, 1.05, zc + dz + Math.sign(dz) * 0.2 + 0.05);
        }
        addCollider(x0, 0, zc - 1.0, x1, 1.05, zc + 1.0, { sight: false });
        // посуда
        this.cyl(M.white, 0.09, 0.07, 0.02, (x0 + x1) / 2 - s * 0.1, 0.77, zc - 0.18);
        this.cyl(M.white, 0.09, 0.07, 0.02, (x0 + x1) / 2 - s * 0.1, 0.77, zc + 0.18);
        this.cyl(M.glass, 0.03, 0.025, 0.1, (x0 + x1) / 2 + s * 0.15, 0.81, zc);
      }
      this.box(M.lamp, -0.2, CEIL - 0.05, zc - 0.2, 0.2, CEIL - 0.02, zc + 0.2);
    }
    // барная стойка с проходом посередине
    for (const [a, b] of [[-IN, -0.45], [0.45, IN]]) {
      this.box(M.woodDark, a, 0, 25.6, b, 1.05, 26.0, { col: true });
      this.box(M.cloth, a, 1.05, 25.55, b, 1.09, 26.05);
    }
    this.box(M.metalDark, -1.05, 1.09, 25.65, -0.7, 1.3, 25.95); // касса
    this.box(M.greenLed, -0.98, 1.24, 25.64, -0.77, 1.28, 25.65);
    for (let i = 0; i < 6; i++) this.cyl(i % 2 ? M.glassBrown : M.glass, 0.04, 0.04, 0.26, 0.6 + i * 0.12, 1.22, 25.8);
    // кухня
    this.box(M.metal, -IN, 0, 26.2, -0.85, 0.9, 29.35, { col: true });
    this.box(M.dark, -IN, 0.9, 26.2, -0.85, 0.92, 29.35);
    for (const bz of [27.2, 27.8]) this.cyl(M.black, 0.11, 0.11, 0.02, -1.1, 0.93, bz);
    this.cyl(M.metal, 0.14, 0.13, 0.18, -1.1, 1.02, 27.5); // кастрюля
    this.box(M.white, 0.75, 0, 28.55, IN, 1.85, 29.4, { col: true, sight: true }); // холодильник
    this.box(M.chrome, 0.73, 0.8, 28.6, 0.76, 1.4, 28.64);
    this.box(M.metal, 0.85, 0, 26.2, IN, 0.9, 28.5, { col: true });
    this.box(M.plywood, 0.95, 1.4, 26.3, IN, 2.0, 28.4); // шкафчик
    this.box(M.chrome, 0.93, 1.6, 27.2, 0.95, 1.8, 27.24);
    this.lamp(0, CEIL - 0.15, 18.5, 0xffc890, 0.9, false);
    this.lamp(0, CEIL - 0.15, 23.0, 0xffc890, 0.85, false);
    this.lamp(0, CEIL - 0.15, 27.6, 0xfff0d0, 0.8, true);
    this.box(M.lampCold, -0.2, CEIL - 0.05, 27.2, 0.2, CEIL - 0.02, 28.0);
    // таблички
    this.sign('ВАГОН 4 · РЕСТОРАН', 1.1, 0.2, 0, 2.2, r4 - 0.08, Math.PI, { size: 50, bg: '#4a1c22' });
    this.sign('→ ВАГОН 3', 0.8, 0.2, 0, 2.18, f4 + 0.08, 0, { size: 58 });
    // тайники
    this.spot(4, 'Меню на столике', new THREE.Vector3(-1.0, 0.8, 17.0));
    this.spot(4, 'Под скатертью', new THREE.Vector3(1.0, 0.78, 21.6));
    this.spot(4, 'Салфетница', new THREE.Vector3(-1.0, 0.82, 23.9));
    this.spot(4, 'Касса на стойке', new THREE.Vector3(-0.88, 1.2, 25.8), 0.25);
    this.spot(4, 'Холодильник', new THREE.Vector3(0.78, 1.1, 28.9), 0.35);
    this.spot(4, 'Шкафчик с посудой', new THREE.Vector3(0.97, 1.7, 27.3), 0.3);
    this.spot(4, 'Кастрюля на плите', new THREE.Vector3(-1.1, 1.05, 27.5), 0.25);
    // дверь в вагон 3 и щиток рубильников
    this.slidingDoor('d43', f4, 1);
    this.breaker = breakerTexture();
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), new THREE.MeshBasicMaterial({ map: this.breaker.tex }));
    bp.position.set(-0.9, 1.25, f4 + 0.075);
    this.group.add(bp);
    this.box(M.metalDark, -1.23, 1.02, f4 + 0.06, -0.57, 1.48, f4 + 0.07);
    this.sign('ЩИТОК РУБИЛЬНИКОВ', 0.66, 0.1, -0.9, 1.56, f4 + 0.08, 0, { bg: '#2a2d31', size: 38 });
    this.addInter({ kind: 'breaker', pos: new THREE.Vector3(-0.9, 1.25, f4 + 0.12), r: 0.32, range: 2.0 });
  }

  // ---------------- вагон 3: пассажирский ----------------
  car3() {
    for (let k = 0; k < 7; k++) {
      const zc = 1.6 + k * 1.75;
      for (const s of [-1, 1]) {
        const xa = s * 0.46, xb = s * IN;
        const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
        for (const dir of [-1, 1]) {
          const zs = zc + dir * 0.55;
          this.box(M.fabric, x0, 0.25, zs - 0.27, x1, 0.47, zs + 0.27);
          this.box(M.metalDark, x0 + 0.05, 0, zs - 0.22, x1 - 0.05, 0.25, zs + 0.22);
          this.box(M.fabric, x0, 0.47, zc + dir * 0.82 - 0.06, x1, 1.18, zc + dir * 0.82 + 0.06);
        }
        const tx0 = Math.min(s * 0.95, s * IN), tx1 = Math.max(s * 0.95, s * IN);
        this.box(M.woodPanel, tx0, 0.7, zc - 0.22, tx1, 0.74, zc + 0.22);
        this.box(M.chrome, (tx0 + tx1) / 2 - 0.02, 0.25, zc - 0.02, (tx0 + tx1) / 2 + 0.02, 0.7, zc + 0.02);
        addCollider(x0, 0, zc - 0.88, x1, 1.18, zc + 0.88, { sight: false });
        this.box(M.chrome, Math.min(s * 1.0, s * IN), 1.98, zc - 0.85, Math.max(s * 1.0, s * IN), 2.0, zc + 0.85);
      }
      this.box(M.lamp, -0.25, CEIL - 0.05, zc - 0.3, 0.25, CEIL - 0.02, zc + 0.3);
    }
    this.box(M.paintRed, -1.3, 2.0, 3.0, -1.0, 2.25, 3.7);
    this.box(M.coat, 1.0, 2.0, 8.2, 1.35, 2.3, 9.0);
    this.box(M.sack, -1.3, 2.0, 10.0, -1.05, 2.22, 10.5);
    this.box(M.paper, 1.0, 0.745, 5.0, 1.25, 0.75, 5.3, { ry: 0.3 });
    this.cyl(M.white, 0.04, 0.035, 0.1, -1.1, 0.79, 8.7);
    this.lamp(0, CEIL - 0.15, 4.0, 0xffd9a0, 1, false);
    this.lamp(0, CEIL - 0.15, 10.5, 0xffd9a0, 0.95, true);
    this.sign('ВАГОН 3', 0.9, 0.22, 0, 2.2, 13.92, Math.PI, { size: 60 });
    this.sign('→ ВАГОН 2', 0.8, 0.2, 0, 2.18, 0.08, 0, { size: 58 });
    // стоп-кран (отключён)
    this.box(M.paintRed, 1.32, 1.5, 0.35, 1.38, 1.56, 0.65);
    this.box(M.paintRed, 1.33, 1.25, 0.47, 1.38, 1.55, 0.53);
    this.sign('СТОП-КРАН', 0.36, 0.09, 1.375, 1.68, 0.5, -Math.PI / 2, { bg: '#8a1c16', size: 52 });
    this.addInter({ kind: 'stopcock', pos: new THREE.Vector3(1.33, 1.45, 0.5), r: 0.2, range: 2.0 });
    this.slidingDoor('d32', 0, 1);
    this.wirePanel(-0.9, 1.22, 0.07);
    this.cyl(M.paintRed, 0.08, 0.08, 0.5, 1.2, 0.25, 13.7);
    this.box(M.metalDark, -1.3, 0, 13.4, -1.0, 0.6, 13.85, { col: true });
    // тайники
    this.spot(3, 'Чемодан на багажной полке', new THREE.Vector3(-1.15, 2.12, 3.35));
    this.spot(3, 'Газета на столике', new THREE.Vector3(1.12, 0.76, 5.15));
    this.spot(3, 'Куртка на полке', new THREE.Vector3(1.17, 2.15, 8.6));
    this.spot(3, 'Сумка на полке', new THREE.Vector3(-1.17, 2.1, 10.25));
    this.spot(3, 'Под сиденьем', new THREE.Vector3(0.6, 0.3, 12.65), 0.3);
    this.spot(3, 'Мусорный бак', new THREE.Vector3(-1.15, 0.62, 13.62), 0.25);
  }

  wirePanel(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const n = WIRES.length, step = 0.058, top = (n - 1) * step / 2;
    this.box(M.metal, -0.3, -top - 0.08, 0, 0.3, top + 0.08, 0.1, { parent: g });
    this.box(M.black, -0.26, -top - 0.05, 0.1, 0.26, top + 0.05, 0.11, { parent: g });
    this.box(M.metal, -0.3, -top - 0.08, 0.1, -0.28, top + 0.08, 0.55, { parent: g });
    this.group.add(g);
    this.wireMeshes = {};
    WIRES.forEach((w, i) => {
      const yy = top - i * step;
      const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(w.color), emissive: new THREE.Color(w.color).multiplyScalar(0.15) });
      const left = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 6), mat);
      left.rotation.z = Math.PI / 2; left.position.set(-0.1, yy, 0.12);
      const right = left.clone(); right.position.x = 0.1;
      g.add(left, right);
      for (const tx of [-0.22, 0.22]) { const t = new THREE.Mesh(boxGeo(0.028, 0.028, 0.03), M.brass); t.position.set(tx, yy, 0.12); g.add(t); }
      this.wireMeshes[w.id] = { left, right };
    });
    this.sign('ЩИТОК ДВЕРИ', 0.5, 0.1, x, y + top + 0.16, z + 0.02, 0, { bg: '#2a2d31', size: 54 });
    this.addInter({ kind: 'wires', pos: new THREE.Vector3(x, y, z + 0.12), r: 0.34, range: 2.0 });
  }
  cutWire(id) {
    const w = this.wireMeshes[id];
    if (!w) return;
    w.left.scale.y = 0.6; w.left.position.x = -0.14; w.left.rotation.z = Math.PI / 2 + 0.5;
    w.right.scale.y = 0.6; w.right.position.x = 0.14; w.right.rotation.z = Math.PI / 2 - 0.5;
  }

  // ---------------- вагон 2: служебный ----------------
  car2() {
    const [zf, zr] = Z.car2;
    for (const [a, b] of [[-3.0, -5.6], [-6.0, -8.6]]) {
      for (const sz of [a, b]) this.box(M.chrome, -1.38, 0, sz - 0.03, -1.33, 2.1, sz + 0.03);
      for (const sy of [0.15, 0.85, 1.55]) this.box(M.metal, -1.38, sy, b, -0.88, sy + 0.04, a);
      this.box(M.chrome, -0.92, 0, a - 0.03, -0.88, 2.1, a + 0.03);
      this.box(M.chrome, -0.92, 0, b - 0.03, -0.88, 2.1, b + 0.03);
      addCollider(-1.38, 0, b, -0.88, 2.1, a, { sight: false });
    }
    const parcel = (x0, y0, z0, w, h, d, mat = M.plywood) => this.box(mat, x0, y0, z0, x0 + w, y0 + h, z0 + d);
    parcel(-1.3, 0.19, -3.6, 0.38, 0.3, 0.45); parcel(-1.32, 0.19, -4.6, 0.4, 0.42, 0.5, M.sack);
    parcel(-1.3, 0.89, -4.3, 0.36, 0.28, 0.6); parcel(-1.3, 1.59, -3.4, 0.36, 0.35, 0.5);
    parcel(-1.3, 0.19, -7.9, 0.38, 0.5, 0.6); parcel(-1.31, 1.59, -7.6, 0.38, 0.3, 0.7, M.sack);
    this.box(M.sack, 0.65, 0, -4.4, 1.36, 0.55, -2.4, { col: true });
    this.box(M.sack, 0.75, 0.55, -4.0, 1.3, 0.85, -2.8);
    this.box(M.plywood, 0.7, 0, -7.2, 1.36, 0.7, -5.4, { col: true });
    this.box(M.plywood, 0.8, 0.7, -6.9, 1.3, 1.2, -5.7);
    this.box(M.plywood, 0.95, 0.42, -10.2, 1.38, 0.47, -8.6);
    this.box(M.chrome, 1.0, 0, -10.1, 1.34, 0.42, -10.05); this.box(M.chrome, 1.0, 0, -8.75, 1.34, 0.42, -8.7);
    addCollider(0.95, 0, -10.2, 1.38, 0.47, -8.6, { sight: false });
    this.box(M.plywood, 0.62, 0.74, -14.3, 1.38, 0.78, -12.5);
    this.box(M.metalDark, 0.66, 0, -14.25, 0.72, 0.74, -14.19); this.box(M.metalDark, 0.66, 0, -12.61, 0.72, 0.74, -12.55);
    addCollider(0.62, 0, -14.3, 1.38, 0.78, -12.5, { sight: false });
    this.cyl(M.metalDark, 0.08, 0.1, 0.03, 1.15, 0.795, -14.05);
    this.cyl(M.metalDark, 0.012, 0.012, 0.35, 1.15, 0.97, -14.05);
    this.box(M.lamp, 1.08, 1.12, -14.1, 1.22, 1.16, -13.95);
    this.box(M.paper, 0.8, 0.785, -13.6, 1.1, 0.79, -13.2, { ry: 0.25 });
    this.box(M.metalDark, 0.2, 0.42, -13.7, 0.6, 0.46, -13.3, { col: true });
    this.box(M.metalDark, 0.2, 0.46, -13.32, 0.6, 0.9, -13.28);
    this.box(M.chrome, -1.38, 1.85, -12.4, -1.2, 1.88, -11.6);
    this.box(M.coat, -1.36, 0.75, -12.35, -1.08, 1.85, -11.65, { col: true });
    this.box(M.paintRed, -1.3, 0, -10.9, -0.92, 0.28, -10.2, { col: true });
    this.box(M.black, -1.15, 0.28, -10.62, -1.07, 0.32, -10.48);
    for (const z of [-4.5, -8.5, -12.5]) this.box(M.lampCold, -0.2, CEIL - 0.05, z - 0.35, 0.2, CEIL - 0.02, z + 0.35);
    this.lamp(0, CEIL - 0.15, -5.5, 0xd8ecff, 0.8, false);
    this.lamp(0, CEIL - 0.15, -12.0, 0xd8ecff, 0.75, true);
    // тайники (здесь — предметы)
    this.spot(2, 'Обыскать куртку', new THREE.Vector3(-1.2, 1.3, -12.0));
    this.spot(2, 'Осмотреть стол', new THREE.Vector3(1.0, 0.85, -13.4));
    this.spot(2, 'Обыскать мешок с почтой', new THREE.Vector3(1.0, 0.7, -3.4), 0.4);
    this.spot(2, 'Открыть коробку на полке', new THREE.Vector3(-1.1, 1.05, -4.0));
    this.spot(2, 'Открыть ящик с инструментами', new THREE.Vector3(-1.1, 0.35, -10.55));
    this.spot(2, 'Осмотреть скамейку', new THREE.Vector3(1.15, 0.5, -9.4), 0.4);
    this.spot(2, 'Открыть ящик с посылкой', new THREE.Vector3(1.0, 0.75, -6.3), 0.35);
    this.spot(2, 'Посылка на нижней полке', new THREE.Vector3(-1.1, 0.45, -7.6), 0.3);
    this.sign('ВАГОН 2 · СЛУЖЕБНЫЙ', 1.1, 0.2, 0, 2.2, zr - 0.08, Math.PI, { size: 50 });
    this.sign('КАБИНА МАШИНИСТА', 1.0, 0.2, 0, 2.2, zf + 0.08, 0, { bg: '#5a1c16', size: 50 });
    this.slidingDoor('d21', zf, 1);
    this.lockPanel(-0.8, 1.2, zf + 0.07);
  }

  lockPanel(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.box(M.metalDark, -0.2, -0.32, 0, 0.2, 0.32, 0.06, { parent: g });
    this.cyl(M.brass, 0.03, 0.03, 0.02, 0, 0.22, 0.07, { parent: g, rx: Math.PI / 2 });
    this.box(M.black, -0.004, 0.2, 0.07, 0.004, 0.24, 0.08, { parent: g });
    this.box(M.black, -0.12, 0.02, 0.06, 0.12, 0.12, 0.07, { parent: g });
    this.cardLed = new THREE.Mesh(boxGeo(0.03, 0.03, 0.02), M.redLed);
    this.cardLed.position.set(0.15, 0.07, 0.07); g.add(this.cardLed);
    this.box(M.brass, -0.05, -0.1, 0.06, 0.05, -0.06, 0.07, { parent: g });
    this.box(M.black, -0.03, -0.085, 0.07, 0.03, -0.075, 0.075, { parent: g });
    this.box(M.paintRed, -0.14, -0.28, 0.06, 0.14, -0.16, 0.09, { parent: g });
    this.group.add(g);
    this.sign('ЗАМОК ДВЕРИ', 0.4, 0.08, x, y + 0.4, z + 0.02, 0, { bg: '#2a2d31', size: 54 });
    this.addInter({ kind: 'lock', pos: new THREE.Vector3(x, y, z + 0.08), r: 0.3, range: 2.0 });
  }

  // ---------------- локомотив ----------------
  loco() {
    const [zf, zr] = Z.loco, zc = Z.cabWall;
    for (const s of [-1, 1]) {
      const x0 = Math.min(s * 0.55, s * IN), x1 = Math.max(s * 0.55, s * IN);
      this.box(M.metal, x0, 0, zc + 0.4, x1, 2.2, zr - 0.4, { col: true, sight: true });
      for (let z = zc + 0.8; z < zr - 0.6; z += 0.7) this.box(M.black, s < 0 ? x1 : x0 - 0.01, 0.4, z - 0.25, s < 0 ? x1 + 0.01 : x0, 1.8, z + 0.25);
      this.box(M.amberLed, s < 0 ? x1 : x0 - 0.012, 1.95, -20.5, s < 0 ? x1 + 0.012 : x0, 2.0, -20.4);
    }
    this.cyl(M.chrome, 0.06, 0.06, 6.5, -0.3, 2.3, (zc + zr) / 2, { rx: Math.PI / 2 });
    this.cyl(M.paintRed, 0.05, 0.05, 6.5, 0.3, 2.32, (zc + zr) / 2, { rx: Math.PI / 2 });
    this.lamp(0, 2.2, -20.5, 0xff9a60, 0.7, true);
    this.endWall(zc, -1, M.cab, M.cab, true);
    this.sign('КАБИНА', 0.6, 0.15, 0, 2.2, zc + 0.08, 0, { bg: '#5a1c16', size: 56 });
    this.box(M.cab, -OUT, 0, zf - 0.06, OUT, 1.05, zf + 0.06, { col: true, sight: true });
    this.box(M.cab, -OUT, 2.15, zf - 0.06, OUT, CEIL, zf + 0.06);
    this.box(M.cab, -OUT, 1.05, zf - 0.06, -1.3, 2.15, zf + 0.06);
    this.box(M.cab, 1.3, 1.05, zf - 0.06, OUT, 2.15, zf + 0.06);
    this.box(M.cab, -0.04, 1.05, zf - 0.06, 0.04, 2.15, zf + 0.06);
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), M.glass);
    ws.position.set(0, 1.6, zf); this.group.add(ws);
    addCollider(-OUT, 1.05, zf - 0.06, OUT, 2.15, zf + 0.06, { sight: false });
    this.box(M.metalDark, -IN, 0, zf + 0.1, IN, 0.95, zf + 1.0, { col: true });
    this.box(M.cab, -IN, 0.95, zf + 0.1, IN, 1.0, zf + 0.75, { rx: -0.25 });
    this.screen = makeScreen();
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshBasicMaterial({ map: this.screen.tex }));
    scr.position.set(-0.35, 1.18, zf + 0.42); scr.rotation.x = -0.6; this.group.add(scr);
    const gauge = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), M.white);
    gauge.position.set(0.25, 1.15, zf + 0.42); gauge.rotation.x = -0.6; this.group.add(gauge);
    this.needle = new THREE.Mesh(boxGeo(0.01, 0.11, 0.005), M.paintRed);
    this.needle.geometry.translate(0, 0.05, 0);
    const ng = new THREE.Group(); ng.position.set(0.25, 1.15, zf + 0.43); ng.rotation.x = -0.6; ng.add(this.needle); this.group.add(ng);
    this.cyl(M.chrome, 0.015, 0.015, 0.3, 0.75, 1.15, zf + 0.6, { rx: 0.4 });
    this.cyl(M.black, 0.04, 0.04, 0.06, 0.75, 1.29, zf + 0.66);
    this.box(M.paintRed, 1.0, 0.95, zf + 0.5, 1.12, 1.3, zf + 0.62);
    this.box(M.metalDark, 0.95, 1.3, zf + 0.42, 1.3, 1.55, zf + 0.5, { rx: -0.3 });
    this.brakeLed = new THREE.Mesh(boxGeo(0.03, 0.03, 0.01), M.redLed);
    this.brakeLed.position.set(1.25, 1.5, zf + 0.5); this.group.add(this.brakeLed);
    this.sign('ЭКСТРЕННЫЙ ТОРМОЗ', 0.42, 0.07, 1.12, 1.62, zf + 0.52, 0, { bg: '#8a1c16', size: 46 });
    this.addInter({ kind: 'brake', pos: new THREE.Vector3(1.12, 1.35, zf + 0.6), r: 0.28, range: 2.2 });
    this.box(M.black, -1.25, 1.0, zf + 0.45, -0.95, 1.18, zf + 0.7);
    this.radioLed = new THREE.Mesh(boxGeo(0.025, 0.025, 0.01), M.redLed);
    this.radioLed.position.set(-1.0, 1.14, zf + 0.71); this.group.add(this.radioLed);
    this.addInter({ kind: 'radio', pos: new THREE.Vector3(-1.1, 1.1, zf + 0.6), r: 0.2, range: 2.0 });
    for (const sx of [-0.7, 0.7]) {
      this.box(M.fabric, sx - 0.25, 0.3, -27.3, sx + 0.25, 0.5, -26.8);
      this.box(M.fabric, sx - 0.25, 0.5, -26.82, sx + 0.25, 1.15, -26.7);
      this.cyl(M.chrome, 0.04, 0.04, 0.3, sx, 0.15, -27.05);
      addCollider(sx - 0.25, 0, -27.3, sx + 0.25, 1.15, -26.7, { sight: false });
    }
    this.lamp(0, CEIL - 0.1, -26.0, 0xfff0d0, 0.6, false);
    this.box(M.lamp, -0.15, CEIL - 0.04, -26.2, 0.15, CEIL - 0.02, -25.8);
  }

  // ---------------- снаружи ----------------
  exterior() {
    const cars = [[...Z.car5, M.paintGreen], [...Z.car4, M.paintGreen], [...Z.car3, M.paintGreen], [...Z.car2, M.paintGreen], [...Z.loco, M.paintRed]];
    for (const [z0, z1, paint] of cars) {
      for (const s of [-1, 1]) this.box(paint === M.paintRed ? M.paintWhite : M.stripe, Math.min(s * OUT, s * (OUT + 0.01)), 0.3, z0 + 0.1, Math.max(s * OUT, s * (OUT + 0.01)), 0.45, z1 - 0.1);
      for (const bz of [z0 + 2.3, z1 - 2.3]) {
        this.box(M.under, -1.15, -0.95, bz - 1.3, 1.15, -0.55, bz + 1.3);
        for (const wx of [-0.78, 0.78]) for (const wz of [-0.85, 0.85]) this.cyl(M.wheel, 0.42, 0.42, 0.12, wx, -0.78, bz + wz, { rz: Math.PI / 2, seg: 16 });
      }
    }
    // надпись «РЕСТОРАН» на борту
    for (const s of [-1, 1]) this.sign('РЕСТОРАН', 2.2, 0.32, s * (OUT + 0.02), 2.15, 22.5, s * Math.PI / 2, { bg: '#1f4a35', border: '#d9b23a', color: '#f2e6b8', size: 60 });
    const zf = Z.loco[0];
    this.box(M.paintRed, -OUT, BOT, zf - 1.3, OUT, 0.55, zf);
    this.box(M.paintRed, -OUT, 0.55, zf - 0.7, OUT, 1.05, zf);
    this.box(M.paintWhite, -OUT - 0.01, 0.3, zf - 1.31, OUT + 0.01, 0.45, zf);
    this.box(M.under, -1.2, -0.9, zf - 1.6, 1.2, -0.4, zf - 1.2);
    for (const hx of [-0.9, 0.9]) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), M.headlight);
      h.position.set(hx, 0.2, zf - 1.311); h.rotation.y = Math.PI; this.group.add(h);
    }
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), M.headlight);
    top.position.set(0, 2.3, zf - 0.07); top.rotation.y = Math.PI; this.group.add(top);
    this.sign('ЛЭ-3', 0.5, 0.18, 0, 0.75, zf - 0.71, Math.PI, { bg: '#9d1f1a', color: '#f2ead0', border: '#f2ead0', size: 70 });
    this.cyl(M.dark, 0.12, 0.14, 0.5, 0.5, CEIL + 0.5, -21);
    this.cyl(M.dark, 0.12, 0.14, 0.5, -0.5, CEIL + 0.5, -21);
    for (const tx of [-1.0, 1.0]) { const t = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12), M.redLed); t.position.set(tx, 0.2, Z.car5[1] + 0.07); this.group.add(t); }
    this.noseZ = zf - 1.6;
  }
}
