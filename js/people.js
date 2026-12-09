// Диспетчер (для интро): форма, фуражка, усы, рация в руке.
import * as THREE from 'three';
import { boxGeo } from './builder.js';
import { M } from './materials.js';

export function buildDispatcher() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legGeo = boxGeo(0.16, 0.9, 0.18); legGeo.translate(0, -0.45, 0);
  const mkLeg = (x) => {
    const g = new THREE.Group(); g.position.set(x, 0.9, 0);
    g.add(new THREE.Mesh(legGeo, M.uniform));
    const shoe = new THREE.Mesh(boxGeo(0.17, 0.08, 0.28), M.black); shoe.position.set(0, -0.86, 0.05); g.add(shoe);
    body.add(g); return g;
  };
  const legL = mkLeg(-0.11), legR = mkLeg(0.11);
  const torso = new THREE.Mesh(boxGeo(0.5, 0.68, 0.3), M.uniform); torso.position.y = 1.24; body.add(torso);
  const belt = new THREE.Mesh(boxGeo(0.52, 0.06, 0.31), M.black); belt.position.y = 0.95; body.add(belt);
  for (const by of [1.1, 1.25, 1.4]) { const b = new THREE.Mesh(boxGeo(0.03, 0.03, 0.01), M.brass); b.position.set(0, by, 0.155); body.add(b); }
  for (const ex of [-0.2, 0.2]) { const ep = new THREE.Mesh(boxGeo(0.12, 0.03, 0.18), M.brass); ep.position.set(ex, 1.58, 0); body.add(ep); }
  const armGeo = boxGeo(0.12, 0.72, 0.13); armGeo.translate(0, -0.36, 0);
  const handGeo = new THREE.SphereGeometry(0.06, 8, 6); handGeo.translate(0, -0.76, 0);
  const mkArm = (x) => {
    const g = new THREE.Group(); g.position.set(x, 1.55, 0);
    g.add(new THREE.Mesh(armGeo, M.uniform));
    g.add(new THREE.Mesh(handGeo, M.skin));
    body.add(g); return g;
  };
  const armL = mkArm(-0.32), armR = mkArm(0.32);
  const radio = new THREE.Mesh(boxGeo(0.07, 0.16, 0.04), M.black); radio.position.set(0, -0.8, 0.06); armR.add(radio);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.12, 4), M.black); ant.position.set(0.02, -0.66, 0.06); armR.add(ant);
  const head = new THREE.Group(); head.position.y = 1.74; body.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), M.skin); face.scale.set(0.95, 1.12, 1); head.add(face);
  const mous = new THREE.Mesh(boxGeo(0.12, 0.03, 0.03), M.hair); mous.position.set(0, -0.03, 0.12); head.add(mous);
  for (const ex of [-0.045, 0.045]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), M.black); e.position.set(ex, 0.03, 0.12); head.add(e); }
  const brow = new THREE.Mesh(boxGeo(0.14, 0.02, 0.02), M.hair); brow.position.set(0, 0.07, 0.12); brow.rotation.z = 0.05; head.add(brow);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.08, 14), M.cap); capTop.position.y = 0.14; head.add(capTop);
  const visor = new THREE.Mesh(boxGeo(0.2, 0.015, 0.1), M.black); visor.position.set(0, 0.1, 0.14); head.add(visor);
  const badge = new THREE.Mesh(boxGeo(0.04, 0.03, 0.01), M.brass); badge.position.set(0, 0.15, 0.155); head.add(badge);
  return { root, body, legL, legR, armL, armR, head };
}
