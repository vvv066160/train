// Простая физика: AABB-коллайдеры, поверхности пола (плоские и пандусы-лестницы),
// круг-против-прямоугольника, проверка отрезков (видимость/навигация).

export const colliders = [];
export const surfaces = [];
export const STEP = 0.55; // насколько можно «подняться» за шаг
export const CLIFF = 0.8; // перепад вниз, который считается обрывом

export function addCollider(minX, minY, minZ, maxX, maxY, maxZ, opts = {}) {
  const c = {
    minX: Math.min(minX, maxX), maxX: Math.max(minX, maxX),
    minY: Math.min(minY, maxY), maxY: Math.max(minY, maxY),
    minZ: Math.min(minZ, maxZ), maxZ: Math.max(minZ, maxZ),
    sight: opts.sight ?? false, // загораживает обзор
    door: opts.door || null,
    off: false,
  };
  colliders.push(c);
  return c;
}

export function addFlat(x1, z1, x2, z2, y) {
  surfaces.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), z1: Math.min(z1, z2), z2: Math.max(z1, z2), y, ramp: false });
}

// Пандус вдоль оси z: высота ya в точке za, yb в точке zb
export function addRamp(x1, x2, za, zb, ya, yb) {
  surfaces.push({ x1, x2, z1: Math.min(za, zb), z2: Math.max(za, zb), za, zb, ya, yb, ramp: true });
}

export function surfaceHeight(s, z) {
  if (!s.ramp) return s.y;
  let t = (z - s.za) / (s.zb - s.za);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return s.ya + (s.yb - s.ya) * t;
}

// Самая высокая поверхность под точкой, на которую можно встать с высоты refY
export function groundAt(x, z, refY) {
  let best = -Infinity;
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (x < s.x1 || x > s.x2 || z < s.z1 || z > s.z2) continue;
    const h = surfaceHeight(s, z);
    if (h <= refY + STEP && h > best) best = h;
  }
  return best;
}

// Выталкивает круг (pos.x, pos.z, r) из всех коллайдеров, пересекающих его по высоте [y0, y1]
export function pushOut(pos, r, y0, y1, extra = null) {
  let hit = false;
  const lists = extra ? [colliders, extra] : [colliders];
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.off) continue;
      if (y1 <= c.minY || y0 >= c.maxY) continue;
      if (pos.x + r <= c.minX || pos.x - r >= c.maxX || pos.z + r <= c.minZ || pos.z - r >= c.maxZ) continue;
      const cx = pos.x < c.minX ? c.minX : pos.x > c.maxX ? c.maxX : pos.x;
      const cz = pos.z < c.minZ ? c.minZ : pos.z > c.maxZ ? c.maxZ : pos.z;
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        const k = (r - d) / d;
        pos.x += dx * k;
        pos.z += dz * k;
      } else {
        const l = pos.x - c.minX, rt = c.maxX - pos.x, b = pos.z - c.minZ, f = c.maxZ - pos.z;
        const m = Math.min(l, rt, b, f);
        if (m === l) pos.x = c.minX - r;
        else if (m === rt) pos.x = c.maxX + r;
        else if (m === b) pos.z = c.minZ - r;
        else pos.z = c.maxZ + r;
      }
    }
  }
  return hit;
}

// Перемещение агента (игрок/Учитель) с коллизиями и проверкой пола.
// state: {x, y, z}; возвращает true, если сдвинулись.
export function moveAgent(state, dx, dz, r, height) {
  const tryMove = (mx, mz) => {
    const p = { x: state.x + mx, z: state.z + mz };
    pushOut(p, r, state.y + 0.05, state.y + height);
    pushOut(p, r, state.y + 0.05, state.y + height);
    const g = groundAt(p.x, p.z, state.y);
    if (g === -Infinity || g < state.y - CLIFF) return false;
    state.x = p.x; state.z = p.z; state.y = g;
    return true;
  };
  if (tryMove(dx, dz)) return true;
  if (Math.abs(dx) > 1e-6 && tryMove(dx, 0)) return true;
  if (Math.abs(dz) > 1e-6 && tryMove(0, dz)) return true;
  // стоим на месте, но всё равно выталкиваем (например, из закрывшейся двери)
  tryMove(0, 0);
  return false;
}

// Пересекает ли отрезок AB (в плоскости XZ) прямоугольник, раздутый на inflate
export function segHitsRect(ax, az, bx, bz, c, inflate = 0) {
  const minX = c.minX - inflate, maxX = c.maxX + inflate, minZ = c.minZ - inflate, maxZ = c.maxZ + inflate;
  const dx = bx - ax, dz = bz - az;
  let t0 = 0, t1 = 1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, ax - minX) && clip(dx, maxX - ax) && clip(-dz, az - minZ) && clip(dz, maxZ - az) && t0 <= t1;
}

// Свободен ли отрезок от коллайдеров в полосе высот [y0, y1]
export function segClear(ax, az, bx, bz, y0, y1, inflate = 0, opts = {}) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.off) continue;
    if (opts.sightOnly && !c.sight) continue;
    if (c.door) {
      if (opts.ignoreAllDoors) continue;
      if (opts.ignoreDoors && !c.door.locked) continue;
      // закрытую незапертую дверь Учитель откроет сам; распахнутая — препятствие (полотно торчит в комнату)
      if (opts.passClosedDoors && !c.door.locked && c.door.t < 0.5) continue;
    }
    if (y1 <= c.minY || y0 >= c.maxY) continue;
    if (segHitsRect(ax, az, bx, bz, c, inflate)) return false;
  }
  return true;
}

// Луч в 3D против AABB, возвращает расстояние или Infinity
export function rayBox(ox, oy, oz, dx, dy, dz, c) {
  let tmin = 0, tmax = Infinity;
  const axes = [[ox, dx, c.minX, c.maxX], [oy, dy, c.minY, c.maxY], [oz, dz, c.minZ, c.maxZ]];
  for (const [o, d, mn, mx] of axes) {
    if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return Infinity; continue; }
    let t1 = (mn - o) / d, t2 = (mx - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

// Есть ли преграда (стена/шкаф/закрытая дверь) на луче до расстояния dist
export function rayBlocked(ox, oy, oz, dx, dy, dz, dist) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.off || !c.sight) continue;
    const t = rayBox(ox, oy, oz, dx, dy, dz, c);
    if (t < dist - 0.05) return true;
  }
  return false;
}
