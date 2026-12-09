// Поезд: 3 вагона (вагон 3 — пассажирский, вагон 2 — служебный, вагон 1 — локомотив с кабиной).
// Поезд стоит на месте (вперёд = −z), а мир вокруг едет назад.
import * as THREE from 'three';
import { Batch, boxGeo, mergeChildren } from './builder.js';
import { M, signTexture, makeScreen } from './materials.js';
import { addCollider, addFlat } from './physics.js';
import { WIRES } from './data.js';

export const CEIL = 2.45;
const IN = 1.38, OUT = 1.5, WALLC = 1.44, BOT = -0.35;
export const Z = {
  car3: [0, 14], gapA: [-1.5, 0], car2: [-15.5, -1.5], gapB: [-17, -15.5], loco: [-29, -17], cabWall: -24,
};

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
      m.position.set(cx - (opt.ox || 0), cy - (opt.oy || 0), cz - (opt.oz || 0));
      opt.parent.add(m);
      return m;
    }
    const mtx = new THREE.Matrix4().makeTranslation(cx, cy, cz);
    if (opt.rx || opt.ry || opt.rz) {
      const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(opt.rx || 0, opt.ry || 0, opt.rz || 0));
      mtx.multiply(r);
    }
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
    const tex = signTexture(text, opts);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    return this.plane(mat, w, h, x, y, z, ry);
  }
  lamp(x, y, z, color = 0xffd9a0, power = 1, flicker = false) {
    this.lamps.push({ x, y, z, color, power, flicker });
  }
  addInter(o) { this.inter.push(o); return o; }

  build() {
    this.shells();
    this.car3();
    this.car2();
    this.loco();
    this.exterior();
    this.batch.flush(this.group);
    return this;
  }

  // ---------------- корпуса ----------------
  sideWall(s, z0, z1, windows, matIn, matOut, top = CEIL) {
    // s = −1 (левая), +1 (правая); окна: {c, w, sill, top}
    const xi0 = s * IN, xi1 = s * WALLC, xo1 = s * OUT;
    const ws = windows.slice().sort((a, b) => a.c - b.c);
    let cur = z0;
    const seg = (a, b, y0, y1, outer = true) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      this.box(matIn, Math.min(xi0, xi1), Math.max(0, y0), a, Math.max(xi0, xi1), Math.min(top, y1), b);
      if (outer) this.box(matOut, Math.min(xi1, xo1), Math.max(BOT, y0 === 0 ? BOT : y0), a, Math.max(xi1, xo1), y1 === top ? top + 0.05 : y1, b);
    };
    for (const w of ws) {
      const a = w.c - w.w / 2, b = w.c + w.w / 2;
      seg(cur, a, 0, top);
      seg(a, b, 0, w.sill);
      seg(a, b, w.top, top);
      // стекло и рамка
      const g = new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.top - w.sill), M.glass);
      g.position.set(s * WALLC, (w.sill + w.top) / 2, w.c);
      g.rotation.y = Math.PI / 2;
      this.group.add(g);
      this.box(M.chrome, Math.min(xi0, xo1) + (s < 0 ? 0 : 0), w.sill - 0.03, a, Math.max(xi0, xo1), w.sill, b);
      cur = b;
    }
    seg(cur, z1, 0, top);
    addCollider(Math.min(s * IN, s * OUT), 0, z0, Math.max(s * IN, s * OUT), top, z1, { sight: true });
  }
  endWall(z, facing, matIn, matOut, door = true) {
    // facing: +1 — внутренняя сторона смотрит в +z
    const t = 0.12, zi = z + facing * t / 2;
    const zA = Math.min(z, zi), zB = Math.max(z, zi);
    const zo = z - facing * 0.0;
    const parts = door ? [[-OUT, -0.45], [0.45, OUT]] : [[-OUT, OUT]];
    for (const [a, b] of parts) {
      this.box(matIn, a, 0, zA, b, CEIL, zB);
      addCollider(a, 0, Math.min(z - 0.06, z + 0.06), b, CEIL, Math.max(z - 0.06, z + 0.06), { sight: true });
    }
    if (door) this.box(matIn, -0.45, 2.0, zA, 0.45, CEIL, zB);
    // наружная сторона (к переходу)
    const zo0 = Math.min(z, z - facing * 0.06), zo1 = Math.max(z, z - facing * 0.06);
    for (const [a, b] of parts) this.box(matOut, a, BOT, zo0, b, CEIL + 0.05, zo1);
    if (door) this.box(matOut, -0.45, 2.0, zo0, 0.45, CEIL + 0.05, zo1);
    void zo;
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
    // сцепка
    this.box(M.under, -0.25, -0.8, z0, 0.25, -0.5, z1);
  }

  shells() {
    const [f3, r3] = Z.car3, [f2, r2] = Z.car2, [fl, rl] = Z.loco;
    // вагон 3 — пассажирский
    this.floorCeil(f3, r3, M.rubber, M.ceiling);
    const win3 = [];
    for (let k = 0; k < 7; k++) win3.push({ c: 1.6 + k * 1.75, w: 1.15, sill: 0.82, top: 1.72 });
    for (const s of [-1, 1]) this.sideWall(s, f3, r3, win3, M.woodPanel, M.paintGreen);
    this.endWall(f3, 1, M.woodPanel, M.metalDark, true);
    this.endWall(r3, -1, M.woodPanel, M.paintGreen, false);
    this.roof(f3, r3, M.roof);
    // вагон 2 — служебный
    this.floorCeil(f2, r2, M.rubber, M.metal);
    const win2 = [{ c: -4.2, w: 0.9, sill: 1.25, top: 1.8 }, { c: -8.5, w: 0.9, sill: 1.25, top: 1.8 }, { c: -12.8, w: 0.9, sill: 1.25, top: 1.8 }];
    for (const s of [-1, 1]) this.sideWall(s, f2, r2, win2, M.metal, M.paintGreen);
    this.endWall(f2, 1, M.metal, M.metalDark, true);
    this.endWall(r2, -1, M.metal, M.metalDark, true);
    this.roof(f2, r2, M.roof);
    // локомотив
    this.floorCeil(fl, rl, M.rubber, M.cab);
    const winL = [{ c: -20.5, w: 0.7, sill: 1.3, top: 1.8 }, { c: -27.4, w: 1.6, sill: 0.95, top: 1.95 }];
    this.sideWall(1, fl, rl, winL, M.cab, M.paintRed);
    // левая стена: открытая дверь, через которую выпрыгнул диспетчер
    this.sideWallWithDoor(-1, fl, rl, winL, M.cab, M.paintRed, { z0: -26.6, z1: -25.6 });
    this.endWall(rl, -1, M.cab, M.metalDark, true);
    this.roof(fl, rl, M.paintRed);
    // переходы
    this.gangway(...Z.gapA);
    this.gangway(...Z.gapB);
  }

  sideWallWithDoor(s, z0, z1, windows, matIn, matOut, door) {
    // как sideWall, но с дверным проёмом (дверь распахнута наружу)
    this.sideWall(s, z0, door.z0, windows.filter((w) => w.c < door.z0), matIn, matOut);
    this.sideWall(s, door.z1, z1, windows.filter((w) => w.c > door.z1), matIn, matOut);
    this.box(matIn, s * IN, 2.0, door.z0, s * OUT, CEIL, door.z1);
    // распахнутая дверь снаружи
    const dg = new THREE.Group();
    dg.position.set(s * OUT, 0, door.z0);
    dg.rotation.y = s * 1.9;
    this.box(M.paintRed, 0, 0, 0, 0.05, 2.0, 1.0, { parent: dg, ox: 0, oz: 0 });
    this.group.add(dg);
    // защитная перекладина, чтобы не выпасть
    this.box(M.chrome, s * 1.4, 0.95, door.z0, s * 1.46, 1.0, door.z1);
    addCollider(Math.min(s * 1.3, s * OUT), 0, door.z0, Math.max(s * 1.3, s * OUT), CEIL, door.z1, { sight: false });
    this.cabDoorOpening = { x: s * OUT, z: (door.z0 + door.z1) / 2 };
  }

  // раздвижная дверь в торце вагона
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
    return d;
  }

  // ---------------- вагон 3 ----------------
  car3() {
    // купе-отсеки: скамьи друг напротив друга, столики у окна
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
        // столик
        const tx0 = Math.min(s * 0.95, s * IN), tx1 = Math.max(s * 0.95, s * IN);
        this.box(M.woodPanel, tx0, 0.7, zc - 0.22, tx1, 0.74, zc + 0.22);
        this.box(M.chrome, (tx0 + tx1) / 2 - 0.02, 0.25, zc - 0.02, (tx0 + tx1) / 2 + 0.02, 0.7, zc + 0.02);
        addCollider(x0, 0, zc - 0.88, x1, 1.18, zc + 0.88, { sight: false });
        // багажная полка
        this.box(M.chrome, Math.min(s * 1.0, s * IN), 1.98, zc - 0.85, Math.max(s * 1.0, s * IN), 2.0, zc + 0.85);
      }
      // лампы на потолке
      this.box(M.lamp, -0.25, CEIL - 0.05, zc - 0.3, 0.25, CEIL - 0.02, zc + 0.3);
    }
    // чемоданы и мелочи
    this.box(M.paintRed, -1.3, 2.0, 3.0, -1.0, 2.25, 3.7);
    this.box(M.coat, 1.0, 2.0, 8.2, 1.35, 2.3, 9.0);
    this.box(M.sack, -1.3, 2.0, 10.0, -1.05, 2.22, 10.5);
    this.box(M.paper, 1.0, 0.745, 5.0, 1.25, 0.75, 5.3, { ry: 0.3 });
    this.cyl(M.white, 0.04, 0.035, 0.1, -1.1, 0.79, 8.7);
    this.lamp(0, CEIL - 0.15, 4.0, 0xffd9a0, 1, false);
    this.lamp(0, CEIL - 0.15, 10.5, 0xffd9a0, 0.95, true);
    // таблички
    this.sign('ВАГОН 3', 0.9, 0.22, 0, 2.2, 13.92, Math.PI, { size: 60 });
    this.sign('→ ВАГОН 2', 0.8, 0.2, 0, 2.18, 0.08, 0, { size: 58 });
    // стоп-кран на боковой стене у двери (отключён диспетчером)
    this.box(M.paintRed, 1.32, 1.5, 0.35, 1.38, 1.56, 0.65);
    this.box(M.paintRed, 1.33, 1.25, 0.47, 1.38, 1.55, 0.53);
    this.sign('СТОП-КРАН', 0.36, 0.09, 1.375, 1.68, 0.5, -Math.PI / 2, { bg: '#8a1c16', size: 52 });
    this.addInter({ kind: 'stopcock', pos: new THREE.Vector3(1.33, 1.45, 0.5), r: 0.2, range: 2.0 });
    // запертая дверь и щиток с проводами
    this.slidingDoor('door1', 0, 1);
    this.addInter({ kind: 'door', id: 'door1', pos: new THREE.Vector3(0, 1.1, 0.12), r: 0.45, range: 2.2 });
    this.wirePanel(-0.9, 1.2, 0.07);
    // огнетушитель и урна у задней стены
    this.cyl(M.paintRed, 0.08, 0.08, 0.5, 1.2, 0.25, 13.7);
    this.box(M.metalDark, -1.3, 0, 13.4, -1.0, 0.6, 13.85, { col: true });
  }

  wirePanel(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.box(M.metal, -0.28, -0.3, 0, 0.28, 0.3, 0.1, { parent: g });
    this.box(M.black, -0.24, -0.26, 0.1, 0.24, 0.26, 0.11, { parent: g });
    // распахнутая крышка
    this.box(M.metal, -0.28, -0.3, 0.1, -0.26, 0.3, 0.55, { parent: g });
    this.group.add(g);
    this.wireMeshes = {};
    WIRES.forEach((w, i) => {
      const yy = 0.2 - i * 0.08;
      const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(w.color), emissive: new THREE.Color(w.color).multiplyScalar(0.15) });
      const left = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), mat);
      left.rotation.z = Math.PI / 2; left.position.set(-0.1, yy, 0.12);
      const right = left.clone(); right.position.x = 0.1;
      g.add(left); g.add(right);
      for (const tx of [-0.21, 0.21]) { const t = new THREE.Mesh(boxGeo(0.03, 0.03, 0.03), M.brass); t.position.set(tx, yy, 0.12); g.add(t); }
      this.wireMeshes[w.id] = { left, right };
    });
    this.sign('ЩИТОК ДВЕРИ', 0.5, 0.1, x, y + 0.38, z + 0.02, 0, { bg: '#2a2d31', size: 54 });
    this.addInter({ kind: 'wires', pos: new THREE.Vector3(x, y, z + 0.12), r: 0.32, range: 2.0 });
  }
  cutWire(id) {
    const w = this.wireMeshes[id];
    if (!w) return;
    w.left.scale.y = 0.6; w.left.position.x = -0.14; w.left.rotation.z = Math.PI / 2 + 0.5;
    w.right.scale.y = 0.6; w.right.position.x = 0.14; w.right.rotation.z = Math.PI / 2 - 0.5;
  }

  // ---------------- вагон 2 ----------------
  car2() {
    const [zf, zr] = Z.car2;
    // стеллажи слева
    for (const [a, b] of [[-3.0, -5.6], [-6.0, -8.6]]) {
      for (const sz of [a, b]) this.box(M.chrome, -1.38, 0, sz - 0.03, -1.33, 2.1, sz + 0.03);
      for (const sy of [0.15, 0.85, 1.55]) this.box(M.metal, -1.38, sy, b, -0.88, sy + 0.04, a);
      this.box(M.chrome, -0.92, 0, a - 0.03, -0.88, 2.1, a + 0.03);
      this.box(M.chrome, -0.92, 0, b - 0.03, -0.88, 2.1, b + 0.03);
      addCollider(-1.38, 0, b, -0.88, 2.1, a, { sight: false });
    }
    // коробки и посылки на стеллажах
    const parcel = (x0, y0, z0, w, h, d, mat = M.plywood) => this.box(mat, x0, y0, z0, x0 + w, y0 + h, z0 + d);
    parcel(-1.3, 0.19, -3.6, 0.38, 0.3, 0.45); parcel(-1.32, 0.19, -4.6, 0.4, 0.42, 0.5, M.sack);
    parcel(-1.3, 0.89, -4.3, 0.36, 0.28, 0.6); parcel(-1.3, 1.59, -3.4, 0.36, 0.35, 0.5);
    parcel(-1.3, 0.19, -7.9, 0.38, 0.5, 0.6); parcel(-1.31, 1.59, -7.6, 0.38, 0.3, 0.7, M.sack);
    // мешки с почтой и ящики справа
    this.box(M.sack, 0.65, 0, -4.4, 1.36, 0.55, -2.4, { col: true });
    this.box(M.sack, 0.75, 0.55, -4.0, 1.3, 0.85, -2.8);
    this.box(M.plywood, 0.7, 0, -7.2, 1.36, 0.7, -5.4, { col: true });
    this.box(M.plywood, 0.8, 0.7, -6.9, 1.3, 1.2, -5.7);
    // скамья
    this.box(M.plywood, 0.95, 0.42, -10.2, 1.38, 0.47, -8.6);
    this.box(M.chrome, 1.0, 0, -10.1, 1.34, 0.42, -10.05); this.box(M.chrome, 1.0, 0, -8.75, 1.34, 0.42, -8.7);
    addCollider(0.95, 0, -10.2, 1.38, 0.47, -8.6, { sight: false });
    // стол проводника с лампой
    this.box(M.plywood, 0.62, 0.74, -14.3, 1.38, 0.78, -12.5);
    this.box(M.metalDark, 0.66, 0, -14.25, 0.72, 0.74, -14.19); this.box(M.metalDark, 0.66, 0, -12.61, 0.72, 0.74, -12.55);
    addCollider(0.62, 0, -14.3, 1.38, 0.78, -12.5, { sight: false });
    this.cyl(M.metalDark, 0.08, 0.1, 0.03, 1.15, 0.795, -14.05);
    this.cyl(M.metalDark, 0.012, 0.012, 0.35, 1.15, 0.97, -14.05);
    this.box(M.lamp, 1.08, 1.12, -14.1, 1.22, 1.16, -13.95);
    this.box(M.paper, 0.8, 0.785, -13.6, 1.1, 0.79, -13.2, { ry: 0.25 });
    // стул
    this.box(M.metalDark, 0.2, 0.42, -13.7, 0.6, 0.46, -13.3, { col: true });
    this.box(M.metalDark, 0.2, 0.46, -13.32, 0.6, 0.9, -13.28);
    // вешалка с курткой
    this.box(M.chrome, -1.38, 1.85, -12.4, -1.2, 1.88, -11.6);
    this.box(M.coat, -1.36, 0.75, -12.35, -1.08, 1.85, -11.65, { col: true });
    // ящик с инструментами
    this.box(M.paintRed, -1.3, 0, -10.9, -0.92, 0.28, -10.2, { col: true });
    this.box(M.black, -1.15, 0.28, -10.62, -1.07, 0.32, -10.48);
    // лампы
    for (const z of [-4.5, -8.5, -12.5]) this.box(M.lampCold, -0.2, CEIL - 0.05, z - 0.35, 0.2, CEIL - 0.02, z + 0.35);
    this.lamp(0, CEIL - 0.15, -5.5, 0xd8ecff, 0.8, false);
    this.lamp(0, CEIL - 0.15, -12.0, 0xd8ecff, 0.75, true);
    // тайники (что где лежит — решает игра)
    const spot = (id, label, pos, r = 0.3) => {
      const s = { id, label, pos, item: null, searched: false };
      this.spots.push(s);
      this.addInter({ kind: 'spot', ref: s, pos, r, range: 2.0 });
    };
    spot('coat', 'Обыскать куртку', new THREE.Vector3(-1.2, 1.3, -12.0));
    spot('desk', 'Осмотреть стол', new THREE.Vector3(1.0, 0.85, -13.4));
    spot('sack', 'Обыскать мешок с почтой', new THREE.Vector3(1.0, 0.7, -3.4), 0.4);
    spot('shelf', 'Открыть коробку на полке', new THREE.Vector3(-1.1, 1.05, -4.0));
    spot('toolbox', 'Открыть ящик с инструментами', new THREE.Vector3(-1.1, 0.35, -10.55));
    spot('bench', 'Осмотреть скамейку', new THREE.Vector3(1.15, 0.5, -9.4), 0.4);
    // таблички, дверь в кабину и комбинированный замок
    this.sign('ВАГОН 2 · СЛУЖЕБНЫЙ', 1.1, 0.2, 0, 2.2, zr - 0.08, Math.PI, { size: 50 });
    this.sign('КАБИНА МАШИНИСТА', 1.0, 0.2, 0, 2.2, zf + 0.08, 0, { bg: '#5a1c16', size: 50 });
    this.slidingDoor('door2', zf, 1);
    this.addInter({ kind: 'door', id: 'door2', pos: new THREE.Vector3(0, 1.1, zf + 0.12), r: 0.45, range: 2.2 });
    this.lockPanel(-0.8, 1.2, zf + 0.07);
  }

  lockPanel(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.box(M.metalDark, -0.2, -0.32, 0, 0.2, 0.32, 0.06, { parent: g });
    this.cyl(M.brass, 0.03, 0.03, 0.02, 0, 0.22, 0.07, { parent: g, rx: Math.PI / 2 }); // скважина
    this.box(M.black, -0.004, 0.2, 0.07, 0.004, 0.24, 0.08, { parent: g });
    this.box(M.black, -0.12, 0.02, 0.06, 0.12, 0.12, 0.07, { parent: g }); // считыватель карт
    this.cardLed = new THREE.Mesh(boxGeo(0.03, 0.03, 0.02), M.redLed);
    this.cardLed.position.set(0.15, 0.07, 0.07); g.add(this.cardLed);
    this.box(M.brass, -0.05, -0.1, 0.06, 0.05, -0.06, 0.07, { parent: g }); // прорезь жетона
    this.box(M.black, -0.03, -0.085, 0.07, 0.03, -0.075, 0.075, { parent: g });
    this.box(M.paintRed, -0.14, -0.28, 0.06, 0.14, -0.16, 0.09, { parent: g }); // компостер
    this.group.add(g);
    this.sign('ЗАМОК ДВЕРИ', 0.4, 0.08, x, y + 0.4, z + 0.02, 0, { bg: '#2a2d31', size: 54 });
    this.addInter({ kind: 'lock', pos: new THREE.Vector3(x, y, z + 0.08), r: 0.3, range: 2.0 });
  }

  // ---------------- локомотив ----------------
  loco() {
    const [zf, zr] = Z.loco, zc = Z.cabWall;
    // машинное отделение: шкафы с решётками по бокам
    for (const s of [-1, 1]) {
      const x0 = Math.min(s * 0.55, s * IN), x1 = Math.max(s * 0.55, s * IN);
      this.box(M.metal, x0, 0, zc + 0.4, x1, 2.2, zr - 0.4, { col: true, sight: true });
      for (let z = zc + 0.8; z < zr - 0.6; z += 0.7) this.box(M.black, s < 0 ? x1 : x0 - 0.01, 0.4, z - 0.25, s < 0 ? x1 + 0.01 : x0, 1.8, z + 0.25);
      this.box(M.amberLed, s < 0 ? x1 : x0 - 0.012, 1.95, -20.5, s < 0 ? x1 + 0.012 : x0, 2.0, -20.4);
    }
    this.cyl(M.chrome, 0.06, 0.06, 6.5, -0.3, 2.3, (zc + zr) / 2, { rx: Math.PI / 2 });
    this.cyl(M.paintRed, 0.05, 0.05, 6.5, 0.3, 2.32, (zc + zr) / 2, { rx: Math.PI / 2 });
    this.lamp(0, 2.2, -20.5, 0xff9a60, 0.7, true);
    // перегородка кабины с проёмом
    this.endWall(zc, -1, M.cab, M.cab, true);
    this.sign('КАБИНА', 0.6, 0.15, 0, 2.2, zc + 0.08, 0, { bg: '#5a1c16', size: 56 });
    // лобовое стекло
    this.box(M.cab, -OUT, 0, zf - 0.06, OUT, 1.05, zf + 0.06, { col: true, sight: true });
    this.box(M.cab, -OUT, 2.15, zf - 0.06, OUT, CEIL, zf + 0.06);
    this.box(M.cab, -OUT, 1.05, zf - 0.06, -1.3, 2.15, zf + 0.06);
    this.box(M.cab, 1.3, 1.05, zf - 0.06, OUT, 2.15, zf + 0.06);
    this.box(M.cab, -0.04, 1.05, zf - 0.06, 0.04, 2.15, zf + 0.06);
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), M.glass);
    ws.position.set(0, 1.6, zf); this.group.add(ws);
    addCollider(-OUT, 1.05, zf - 0.06, OUT, 2.15, zf + 0.06, { sight: false });
    // пульт управления
    this.box(M.metalDark, -IN, 0, zf + 0.1, IN, 0.95, zf + 1.0, { col: true });
    this.box(M.cab, -IN, 0.95, zf + 0.1, IN, 1.0, zf + 0.75, { rx: -0.25 });
    this.screen = makeScreen();
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshBasicMaterial({ map: this.screen.tex }));
    scr.position.set(-0.35, 1.18, zf + 0.42); scr.rotation.x = -0.6; this.group.add(scr);
    // спидометр
    const gauge = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), M.white);
    gauge.position.set(0.25, 1.15, zf + 0.42); gauge.rotation.x = -0.6; this.group.add(gauge);
    this.needle = new THREE.Mesh(boxGeo(0.01, 0.11, 0.005), M.paintRed);
    this.needle.geometry.translate(0, 0.05, 0);
    const ng = new THREE.Group(); ng.position.set(0.25, 1.15, zf + 0.43); ng.rotation.x = -0.6; ng.add(this.needle); this.group.add(ng);
    // рычаги
    this.cyl(M.chrome, 0.015, 0.015, 0.3, 0.75, 1.15, zf + 0.6, { rx: 0.4 });
    this.cyl(M.black, 0.04, 0.04, 0.06, 0.75, 1.29, zf + 0.66);
    // стоп-рычаг с кодовой панелью
    this.box(M.paintRed, 1.0, 0.95, zf + 0.5, 1.12, 1.3, zf + 0.62);
    this.box(M.metalDark, 0.95, 1.3, zf + 0.42, 1.3, 1.55, zf + 0.5, { rx: -0.3 });
    this.brakeLed = new THREE.Mesh(boxGeo(0.03, 0.03, 0.01), M.redLed);
    this.brakeLed.position.set(1.25, 1.5, zf + 0.5); this.group.add(this.brakeLed);
    this.sign('ЭКСТРЕННЫЙ ТОРМОЗ', 0.42, 0.07, 1.12, 1.62, zf + 0.52, 0, { bg: '#8a1c16', size: 46 });
    this.addInter({ kind: 'brake', pos: new THREE.Vector3(1.12, 1.35, zf + 0.6), r: 0.28, range: 2.2 });
    // рация
    this.box(M.black, -1.25, 1.0, zf + 0.45, -0.95, 1.18, zf + 0.7);
    this.radioLed = new THREE.Mesh(boxGeo(0.025, 0.025, 0.01), M.redLed);
    this.radioLed.position.set(-1.0, 1.14, zf + 0.71); this.group.add(this.radioLed);
    this.addInter({ kind: 'radio', pos: new THREE.Vector3(-1.1, 1.1, zf + 0.6), r: 0.2, range: 2.0 });
    // кресла
    for (const sx of [-0.7, 0.7]) {
      this.box(M.fabric, sx - 0.25, 0.3, -27.3, sx + 0.25, 0.5, -26.8);
      this.box(M.fabric, sx - 0.25, 0.5, -26.82, sx + 0.25, 1.15, -26.7);
      this.cyl(M.chrome, 0.04, 0.04, 0.3, sx, 0.15, -27.05);
      addCollider(sx - 0.25, 0, -27.3, sx + 0.25, 1.15, -26.7, { sight: false });
    }
    this.lamp(0, CEIL - 0.1, -26.0, 0xfff0d0, 0.6, false);
    this.box(M.lamp, -0.15, CEIL - 0.04, -26.2, 0.15, CEIL - 0.02, -25.8);
    this.cabPos = { x: 0, y: 1.6, z: -27.4 };
  }

  // ---------------- снаружи ----------------
  exterior() {
    const cars = [[...Z.car3, M.paintGreen], [...Z.car2, M.paintGreen], [...Z.loco, M.paintRed]];
    for (const [z0, z1, paint] of cars) {
      // жёлтая полоса
      for (const s of [-1, 1]) this.box(paint === M.paintRed ? M.paintWhite : M.stripe, Math.min(s * OUT, s * (OUT + 0.01)), 0.3, z0 + 0.1, Math.max(s * OUT, s * (OUT + 0.01)), 0.45, z1 - 0.1);
      // тележки
      for (const bz of [z0 + 2.3, z1 - 2.3]) {
        this.box(M.under, -1.15, -0.95, bz - 1.3, 1.15, -0.55, bz + 1.3);
        for (const wx of [-0.78, 0.78]) for (const wz of [-0.85, 0.85]) this.cyl(M.wheel, 0.42, 0.42, 0.12, wx, -0.78, bz + wz, { rz: Math.PI / 2, seg: 16 });
      }
    }
    // нос локомотива
    const zf = Z.loco[0];
    this.box(M.paintRed, -OUT, BOT, zf - 1.3, OUT, 0.55, zf);
    this.box(M.paintRed, -OUT, 0.55, zf - 0.7, OUT, 1.05, zf, { rx: 0 });
    this.box(M.paintWhite, -OUT - 0.01, 0.3, zf - 1.31, OUT + 0.01, 0.45, zf);
    this.box(M.under, -1.2, -0.9, zf - 1.6, 1.2, -0.4, zf - 1.2); // путеочиститель
    for (const hx of [-0.9, 0.9]) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), M.headlight);
      h.position.set(hx, 0.2, zf - 1.311); h.rotation.y = Math.PI; this.group.add(h);
    }
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), M.headlight);
    top.position.set(0, 2.3, zf - 0.07); top.rotation.y = Math.PI; this.group.add(top);
    this.sign('ЛЭ-3', 0.5, 0.18, 0, 0.75, zf - 0.71, Math.PI, { bg: '#9d1f1a', color: '#f2ead0', border: '#f2ead0', size: 70 });
    // выхлопные трубы
    this.cyl(M.dark, 0.12, 0.14, 0.5, 0.5, CEIL + 0.5, -21);
    this.cyl(M.dark, 0.12, 0.14, 0.5, -0.5, CEIL + 0.5, -21);
    // задний торец 3-го вагона: красные огни
    for (const tx of [-1.0, 1.0]) { const t = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12), M.redLed); t.position.set(tx, 0.2, Z.car3[1] + 0.07); this.group.add(t); }
    this.noseZ = zf - 1.6;
  }
}
