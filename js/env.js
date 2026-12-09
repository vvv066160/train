// Зимнее окружение: небо, луна, сияние, горы, лес, столбы, путь, снег и ледяная глыба впереди.
// Поезд стоит на месте, а окружение «едет» назад (+z).
import * as THREE from 'three';
import { M, T } from './materials.js';
import { boxGeo } from './builder.js';
import { mulberry32 } from './util.js';

const GROUND_Y = -1.5;
const CHUNK = 200, NCHUNK = 6, AHEAD = 900; // лес: куски по 200 м от −900 до +300

export class Env {
  constructor(scene) {
    this.scene = scene;
    this.R = mulberry32(777);
    this.traveled = 0;
    this.t = 0;
  }
  rr(a, b) { return a + this.R() * (b - a); }

  build(noseZ) {
    this.noseZ = noseZ;
    // небо, звёзды, луна, сияние и дальние горы едут вместе с камерой (бесконечно далеко)
    const S = new THREE.Group();
    this.scene.add(S);
    this.skyGroup = S;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), M.sky);
    sky.renderOrder = -10;
    S.add(sky);
    this.sky = sky;
    // звёзды
    const sp = [];
    for (let i = 0; i < 1500; i++) {
      const th = this.rr(0, Math.PI * 2), ph = this.rr(0.05, 1.45);
      const r = 2200;
      sp.push(Math.cos(th) * Math.cos(ph) * r, Math.sin(ph) * r, Math.sin(th) * Math.cos(ph) * r);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9, depthWrite: false }));
    S.add(stars);
    // луна
    const moon = new THREE.Sprite(M.moon);
    moon.position.set(-700, 620, -1500);
    moon.scale.set(220, 220, 1);
    S.add(moon);
    // северное сияние
    this.auroras = [];
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.PlaneGeometry(1800, 420, 40, 1);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k);
        pos.setZ(k, Math.sin(x * 0.004 + i) * 160);
      }
      geo.computeVertexNormals();
      const mat = M.aurora.clone();
      mat.map = T.aurora.clone();
      mat.map.wrapS = THREE.RepeatWrapping;
      mat.map.needsUpdate = true;
      mat.opacity = 0.55 - i * 0.12;
      const a = new THREE.Mesh(geo, mat);
      a.position.set(this.rr(-300, 300), 520 + i * 70, -1500 - i * 200);
      a.rotation.x = 0.35;
      a.rotation.y = this.rr(-0.3, 0.3);
      S.add(a);
      this.auroras.push(a);
    }
    // дальние горы (без тумана), ущелье впереди
    const mg = new THREE.Group();
    for (let i = 0; i < 46; i++) {
      const ang = (i / 46) * Math.PI * 2;
      const front = Math.cos(ang) > 0.9; // прямо по курсу оставляем проход
      const dist = this.rr(1500, 2000);
      const h = this.rr(220, 520) * (front ? 1.25 : 1);
      const r = this.rr(260, 420);
      const off = front ? (i % 2 ? 1 : -1) * this.rr(260, 420) : 0;
      const x = Math.sin(ang) * dist + off, z = -Math.cos(ang) * dist;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6 + (i % 3), 1), M.mountainFar);
      cone.position.set(x, GROUND_Y + h / 2 - 20, z);
      cone.rotation.y = this.rr(0, 3);
      mg.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.32, h * 0.32, 6 + (i % 3), 1), M.mountainSnow);
      cap.position.set(x, GROUND_Y + h - 20 - h * 0.16 + 2, z);
      cap.rotation.y = cone.rotation.y;
      mg.add(cap);
    }
    S.add(mg);
    const W = this.scene;
    // земля (следует за камерой с шагом плитки текстуры)
    T.snow.repeat.set(6000 / 8, 6000 / 8);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), M.snow);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND_Y;
    W.add(ground);
    this.ground = ground;
    this.groundTex = T.snow;
    return this.buildNear(W);
  }

  buildNear(S) {
    // насыпь и рельсы
    const bedTex = T.ballast;
    const bed = new THREE.Mesh(boxGeo(3.4, 0.16, 1400), M.ballast);
    bed.position.set(0, GROUND_Y + 0.08, -400);
    S.add(bed);
    this.bedTex = bedTex;
    for (const rx of [-0.76, 0.76]) {
      const rail = new THREE.Mesh(boxGeo(0.08, 0.14, 1400), M.rail);
      rail.position.set(rx, -1.27, -400);
      S.add(rail);
    }
    // шпалы — одна InstancedMesh, сдвигается на остаток от шага
    const SLEEP = 0.65, NS = Math.floor(1300 / SLEEP);
    const sl = new THREE.InstancedMesh(boxGeo(2.4, 0.1, 0.24), M.sleeper, NS);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < NS; i++) { m4.makeTranslation(0, -1.37, 250 - i * SLEEP); sl.setMatrixAt(i, m4); }
    sl.frustumCulled = false;
    this.sleepers = new THREE.Group(); this.sleepers.add(sl); S.add(this.sleepers);
    this.SLEEP = SLEEP;
    // телеграфные столбы с проводами
    const POLE = 40, NP = Math.ceil(1300 / POLE);
    const poles = new THREE.Group();
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 8, 6); poleGeo.translate(0, 4, 0);
    const barGeo = boxGeo(1.6, 0.12, 0.12); barGeo.translate(0, 7.4, 0);
    const pI = new THREE.InstancedMesh(poleGeo, M.pole, NP), bI = new THREE.InstancedMesh(barGeo, M.pole, NP);
    for (let i = 0; i < NP; i++) {
      m4.makeTranslation(5.2, GROUND_Y, 250 - i * POLE);
      pI.setMatrixAt(i, m4); bI.setMatrixAt(i, m4);
    }
    pI.frustumCulled = bI.frustumCulled = false;
    poles.add(pI, bI);
    const wirePts = [];
    for (let i = 0; i < NP - 1; i++) {
      for (const wx of [4.55, 5.85]) {
        const z0 = 250 - i * POLE, z1 = z0 - POLE;
        for (let k = 0; k < 8; k++) {
          const t0 = k / 8, t1 = (k + 1) / 8;
          const sag = (t) => GROUND_Y + 7.5 - Math.sin(t * Math.PI) * 0.7;
          wirePts.push(wx, sag(t0), z0 + (z1 - z0) * t0, wx, sag(t1), z0 + (z1 - z0) * t1);
        }
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    const wires = new THREE.LineSegments(wg, M.wire);
    wires.frustumCulled = false;
    poles.add(wires);
    S.add(poles);
    this.poles = poles; this.POLE = POLE;
    // лес и камни кусками
    this.chunks = [];
    for (let c = 0; c < NCHUNK; c++) {
      const g = this.makeChunk(c);
      g.position.z = 300 - CHUNK - c * CHUNK;
      S.add(g);
      this.chunks.push(g);
    }
    // падающий снег
    const NF = 1600;
    const fp = new Float32Array(NF * 3);
    for (let i = 0; i < NF; i++) { fp[i * 3] = this.rr(-35, 35); fp[i * 3 + 1] = this.rr(-1.5, 22); fp[i * 3 + 2] = this.rr(-70, 60); }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.flakes = new THREE.Points(fg, new THREE.PointsMaterial({ map: T.flake, size: 0.14, transparent: true, depthWrite: false, opacity: 0.9, color: 0xeef4ff }));
    this.flakes.frustumCulled = false;
    // внутри вагонов снега нет: снежинки в габарите поезда отбрасываются
    this.flakes.material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        { vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
          if (abs(wp.x) < 1.58 && wp.y > -0.5 && wp.y < 2.9 && wp.z > -31.2 && wp.z < 45.7) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`);
    };
    S.add(this.flakes);
    // препятствие
    this.obstacle = this.makeObstacle();
    S.add(this.obstacle);
    return this;
  }

  makeChunk(c) {
    const R = mulberry32(1000 + c * 17);
    const rr = (a, b) => a + R() * (b - a);
    const g = new THREE.Group();
    const trees = [];
    // кластеры леса
    const clusters = 5;
    for (let k = 0; k < clusters; k++) {
      const side = R() < 0.5 ? -1 : 1;
      const cx = side * rr(14, 140), cz = rr(-CHUNK, 0);
      const n = Math.floor(rr(8, 20));
      for (let i = 0; i < n; i++) {
        const x = cx + rr(-18, 18), z = cz + rr(-25, 25);
        if (Math.abs(x) < 7) continue;
        trees.push([x, Math.max(-CHUNK + 1, Math.min(-1, z)), rr(0.7, 1.5)]);
      }
    }
    for (let i = 0; i < 14; i++) {
      const side = R() < 0.5 ? -1 : 1;
      trees.push([side * rr(8, 60), rr(-CHUNK, 0), rr(0.6, 1.2)]);
    }
    const n = trees.length;
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 2, 5); trunkGeo.translate(0, 1, 0);
    const tiers = [[2.6, 3.6, 1.6], [2.0, 3.0, 3.4], [1.3, 2.4, 5.0]];
    const trunk = new THREE.InstancedMesh(trunkGeo, M.bark, n);
    const tierMeshes = tiers.map(([r, h, y]) => { const ge = new THREE.ConeGeometry(r, h, 7); ge.translate(0, y, 0); return new THREE.InstancedMesh(ge, M.pine, n); });
    const capGeo = new THREE.ConeGeometry(0.75, 1.3, 7); capGeo.translate(0, 6.0, 0);
    const caps = new THREE.InstancedMesh(capGeo, M.pineSnow, n);
    const snowRingGeo = new THREE.ConeGeometry(2.4, 0.5, 7, 1, true); snowRingGeo.translate(0, 2.0, 0);
    const rings = new THREE.InstancedMesh(snowRingGeo, M.pineSnow, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    trees.forEach(([x, z, sc], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rr(0, 6));
      s.set(sc, sc * rr(0.9, 1.25), sc);
      p.set(x, GROUND_Y, z);
      m4.compose(p, q, s);
      trunk.setMatrixAt(i, m4);
      tierMeshes.forEach((t) => t.setMatrixAt(i, m4));
      caps.setMatrixAt(i, m4);
      rings.setMatrixAt(i, m4);
    });
    g.add(trunk, ...tierMeshes, caps, rings);
    // валуны и сугробы
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    const nr = 18;
    const rocks = new THREE.InstancedMesh(rockGeo, M.rock, nr);
    for (let i = 0; i < nr; i++) {
      const side = R() < 0.5 ? -1 : 1;
      const sc = rr(0.6, 3.2);
      p.set(side * rr(6, 90), GROUND_Y + sc * 0.3, rr(-CHUNK, 0));
      q.setFromEuler(new THREE.Euler(rr(0, 3), rr(0, 3), rr(0, 3)));
      s.set(sc * rr(0.8, 1.5), sc * rr(0.5, 0.9), sc * rr(0.8, 1.4));
      m4.compose(p, q, s);
      rocks.setMatrixAt(i, m4);
    }
    g.add(rocks);
    const driftGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const nd = 24;
    const drifts = new THREE.InstancedMesh(driftGeo, M.pineSnow, nd);
    for (let i = 0; i < nd; i++) {
      const side = R() < 0.5 ? -1 : 1;
      p.set(side * rr(3.2, 40), GROUND_Y - 0.05, rr(-CHUNK, 0));
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rr(0, 6));
      s.set(rr(1.5, 6), rr(0.3, 0.9), rr(2, 9));
      m4.compose(p, q, s);
      drifts.setMatrixAt(i, m4);
    }
    g.add(drifts);
    // будка обходчика или семафор — изредка
    if (c % 2 === 0) {
      const hut = new THREE.Group();
      const hx = (c % 4 === 0 ? -1 : 1) * rr(9, 14), hz = rr(-CHUNK + 20, -20);
      const body = new THREE.Mesh(boxGeo(3, 2.4, 3.6), M.woodPanel); body.position.set(0, 1.2, 0); hut.add(body);
      const roofG = new THREE.ConeGeometry(2.9, 1.4, 4); roofG.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(roofG, M.pineSnow); roof.position.set(0, 3.1, 0); roof.scale.set(1, 1, 1.25); hut.add(roof);
      const win = new THREE.Mesh(boxGeo(0.8, 0.6, 0.05), M.windowLit); win.position.set(hx > 0 ? -1.51 : 1.51, 1.4, 0); win.rotation.y = Math.PI / 2; hut.add(win);
      hut.position.set(hx, GROUND_Y, hz);
      g.add(hut);
    } else {
      const sig = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 6), M.dark); pole.position.y = 2.5; sig.add(pole);
      const head = new THREE.Mesh(boxGeo(0.4, 0.9, 0.25), M.black); head.position.set(0, 4.8, 0); sig.add(head);
      const red = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), M.redLed); red.position.set(0, 5.05, 0.13); sig.add(red);
      sig.position.set(-2.6, GROUND_Y, rr(-CHUNK + 10, -10));
      g.add(sig);
    }
    g.traverse((o) => { o.frustumCulled = false; });
    return g;
  }

  // Ледяная глыба поперёк пути в ущелье
  makeObstacle() {
    const R = mulberry32(4242);
    const rr = (a, b) => a + R() * (b - a);
    const g = new THREE.Group();
    const lumpy = (r, det) => {
      const ge = new THREE.IcosahedronGeometry(r, det);
      const pos = ge.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        v.multiplyScalar(1 + (Math.sin(v.x * 1.7) + Math.cos(v.y * 2.1 + v.z)) * 0.07 + rr(-0.06, 0.06));
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      ge.computeVertexNormals();
      return ge;
    };
    const pieces = [[0, 5, 0, 9, [1.4, 1.0, 0.8]], [-9, 3.5, 2, 6, [1, 1, 1]], [9, 4, -1, 7, [1, 1.1, 0.9]], [3, 10, -2, 5, [1, 1, 1]], [-4, 9, 1, 4.5, [1, 1, 1]]];
    for (const [x, y, z, r, sc] of pieces) {
      const m = new THREE.Mesh(lumpy(r, 1), M.ice);
      m.position.set(x, GROUND_Y + y, z);
      m.scale.set(...sc);
      m.rotation.set(rr(0, 3), rr(0, 3), rr(0, 3));
      g.add(m);
    }
    // осколки и снег
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(rr(0.4, 1.4), 0), M.iceShard);
      m.position.set((i % 2 ? 1 : -1) * rr(3.5, 16), GROUND_Y + rr(0, 1), rr(2, 22));
      m.rotation.set(rr(0, 3), rr(0, 3), rr(0, 3));
      g.add(m);
    }
    // скалы ущелья по бокам (заснеженные)
    const cliffMat = new THREE.MeshLambertMaterial({ map: T.rock, color: 0xc4d0e4 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(lumpy(rr(14, 22), 1), cliffMat);
        m.position.set(side * rr(30, 52), GROUND_Y + rr(4, 14), rr(-70, 60));
        m.scale.set(1, rr(1.2, 1.9), 1.3);
        g.add(m);
      }
    }
    // ёлки у ущелья (для кадра в интро)
    for (let i = 0; i < 16; i++) {
      const tr = new THREE.Group();
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.5, 7), M.pine); c1.position.y = 3; tr.add(c1);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.2, 7), M.pineSnow); c2.position.y = 5.2; tr.add(c2);
      const side = i % 2 ? 1 : -1;
      tr.position.set(side * rr(10, 30), GROUND_Y, rr(20, 160));
      g.add(tr);
    }
    // подсветка льда
    const glow = new THREE.PointLight(0x9fdcff, 90, 140, 1.5);
    glow.position.set(0, GROUND_Y + 9, 22);
    g.add(glow);
    this.iceLight = glow;
    // свой кусок пути у глыбы (для кадра в интро, пока основной путь далеко)
    const tr = new THREE.Group();
    const bed = new THREE.Mesh(boxGeo(3.4, 0.16, 300), M.ballast); bed.position.set(0, GROUND_Y + 0.08, 150); tr.add(bed);
    for (const rx of [-0.76, 0.76]) { const rail = new THREE.Mesh(boxGeo(0.08, 0.14, 300), M.rail); rail.position.set(rx, -1.27, 150); tr.add(rail); }
    const NS = 460, sl = new THREE.InstancedMesh(boxGeo(2.4, 0.1, 0.24), M.sleeper, NS), m4 = new THREE.Matrix4();
    for (let i = 0; i < NS; i++) { m4.makeTranslation(0, -1.37, 1 + i * 0.65); sl.setMatrixAt(i, m4); }
    tr.add(sl);
    g.add(tr);
    this.obsTrack = tr;
    return g;
  }

  // distance — расстояние от носа поезда до глыбы, speed — м/с
  update(dt, speed, distance, cam) {
    this.t += dt;
    if (cam) {
      this.skyGroup.position.copy(cam.position);
      this.ground.position.x = Math.round(cam.position.x / 8) * 8;
      this.ground.position.z = Math.round(cam.position.z / 8) * 8;
    }
    const d = speed * dt;
    this.traveled += d;
    this.sleepers.position.z = this.traveled % this.SLEEP;
    this.poles.position.z = this.traveled % this.POLE;
    this.bedTex.offset.y -= d / 2;
    this.groundTex.offset.y -= d / 8;
    for (const c of this.chunks) {
      c.position.z += d;
      if (c.position.z > 300) c.position.z -= NCHUNK * CHUNK;
    }
    // снег: падает и уносится назад
    const fp = this.flakes.geometry.attributes.position;
    const a = fp.array;
    for (let i = 0; i < a.length; i += 3) {
      a[i + 1] -= dt * (1.2 + (i % 7) * 0.12);
      a[i + 2] += d + dt * 2;
      a[i] += Math.sin(this.t * 0.7 + i) * dt * 0.4;
      if (a[i + 1] < -1.5) a[i + 1] += 23.5;
      if (a[i + 2] > 60) a[i + 2] -= 130;
    }
    fp.needsUpdate = true;
    // сияние
    for (const [i, au] of this.auroras.entries()) au.material.map.offset.x = (this.t * (0.004 + i * 0.002)) % 1;
    // глыба впереди
    this.obstacle.position.z = this.noseZ - Math.max(0, distance) - 6;
    this.obsTrack.visible = distance > 1250;
  }
}

export { GROUND_Y, AHEAD };
