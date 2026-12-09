// Хелперы построения геометрии: коробки с UV в метрах, статический батчинг
// (склейка всей неподвижной геометрии по материалам — мало draw call'ов, важно для телефонов).
import * as THREE from 'three';
import { addCollider } from './physics.js';

export function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
    }
  }
  return g;
}

function mergeGeos(list) {
  let vCount = 0, iCount = 0;
  for (const g of list) {
    vCount += g.attributes.position.count;
    iCount += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const c = p.count;
    pos.set(p.array, vo * 3);
    nor.set(n.array, vo * 3);
    if (u) uv.set(u.array, vo * 2);
    if (g.index) {
      const a = g.index.array;
      for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo;
      io += a.length;
    } else {
      for (let i = 0; i < c; i++) idx[io + i] = vo + i;
      io += c;
    }
    vo += c;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.setIndex(new THREE.BufferAttribute(idx, 1));
  m.computeBoundingSphere();
  m.computeBoundingBox();
  return m;
}

// Склеивает дочерние меши группы по материалам (меньше draw call'ов у дверей, ящиков, створок).
export function mergeChildren(group) {
  const byMat = new Map();
  for (const ch of group.children.slice()) {
    if (!ch.isMesh || ch.children.length) continue;
    if (!byMat.has(ch.material)) byMat.set(ch.material, []);
    byMat.get(ch.material).push(ch);
  }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      m.updateMatrix();
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrix);
      return g;
    });
    const merged = new THREE.Mesh(mergeGeos(geos), mat);
    list.forEach((m) => group.remove(m));
    geos.forEach((g) => g.dispose());
    group.add(merged);
  }
  return group;
}

export class Batch {
  constructor() { this.map = new Map(); this.count = 0; }
  add(geo, mat, matrix) {
    const g = geo.index ? geo.clone() : geo.clone();
    g.applyMatrix4(matrix);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
    this.count++;
  }
  flush(scene) {
    const meshes = [];
    for (const [mat, list] of this.map) {
      const mesh = new THREE.Mesh(mergeGeos(list), mat);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      meshes.push(mesh);
      list.forEach((g) => g.dispose());
    }
    this.map.clear();
    return meshes;
  }
}

// Локальная система координат предмета мебели: позиция + поворот на 90°·rot.
// Перед предмета в локальных координатах смотрит в +z.
export class Piece {
  constructor(world, x, y, z, rot = 0) {
    this.W = world;
    this.x = x; this.y = y; this.z = z;
    this.rot = ((rot % 4) + 4) % 4;
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.group.rotation.y = this.rot * Math.PI / 2;
    this.group.updateMatrixWorld(true);
    this.dynamic = false;
  }
  toWorld(lx, lz) {
    const r = this.rot;
    let wx, wz;
    if (r === 0) { wx = lx; wz = lz; }
    else if (r === 1) { wx = lz; wz = -lx; }
    else if (r === 2) { wx = -lx; wz = -lz; }
    else { wx = -lz; wz = lx; }
    return [this.x + wx, this.z + wz];
  }
  wpos(lx, ly, lz) {
    const [x, z] = this.toWorld(lx, lz);
    return new THREE.Vector3(x, this.y + ly, z);
  }
  yawFront() { return this.rot * Math.PI / 2; } // направление «вперёд» предмета (угол поворота)
  // Статическая коробка: центр (lx, lz), низ на ly, размеры w (x), h, d (z)
  box(mat, lx, ly, lz, w, h, d, opt = {}) {
    const geo = boxGeo(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(lx, ly + h / 2, lz);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    if (opt.col) this.col(lx, ly, lz, w, h, d, opt.sight);
    if (opt.parent) { opt.parent.add(mesh); this.dynamic = true; return mesh; }
    this.bake(mesh);
    return mesh;
  }
  mesh(geo, mat, lx, ly, lz, opt = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(lx, ly, lz);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    if (opt.s) mesh.scale.set(...opt.s);
    if (opt.parent) { opt.parent.add(mesh); this.dynamic = true; return mesh; }
    if (opt.dyn) { this.group.add(mesh); this.dynamic = true; return mesh; }
    this.bake(mesh);
    return mesh;
  }
  bake(mesh) {
    mesh.updateMatrix();
    const m = new THREE.Matrix4().multiplyMatrices(this.group.matrixWorld, mesh.matrix);
    this.W.batch.add(mesh.geometry, mesh.material, m);
    mesh.geometry.dispose();
  }
  col(lx, ly, lz, w, h, d, sight = false) {
    const [cx, cz] = this.toWorld(lx, lz);
    const [ww, dd] = this.rot & 1 ? [d, w] : [w, d];
    return addCollider(cx - ww / 2, this.y + ly, cz - dd / 2, cx + ww / 2, this.y + ly + h, cz + dd / 2, { sight });
  }
  // Подвижная часть (ящик, дверца) — группа в локальных координатах
  sub(lx, ly, lz) {
    const g = new THREE.Group();
    g.position.set(lx, ly, lz);
    this.group.add(g);
    this.dynamic = true;
    (this.subs || (this.subs = [])).push(g);
    return g;
  }
  finish() {
    if (this.subs) this.subs.forEach(mergeChildren);
    if (this.dynamic) this.W.scene.add(this.group);
    return this;
  }
}
