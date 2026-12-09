// Процедурные текстуры (canvas) и материалы поезда и зимнего окружения.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

const R = mulberry32(90210);
const rr = (a, b) => a + R() * (b - a);
const ri = (a, b) => Math.floor(rr(a, b + 1));

export const M = {};
export const T = {};

const UIF = '"Rubik", "Segoe UI", Arial, sans-serif';

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function toTex(c, sx = 1, sy = sx, wrap = true) {
  const t = new THREE.CanvasTexture(c);
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / sx, 1 / sy); }
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function specks(x, w, h, n, a = 0.07) {
  for (let i = 0; i < n; i++) {
    x.fillStyle = R() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`;
    const s = 1 + R() * 2;
    x.fillRect(R() * w, R() * h, s, s);
  }
}
function stains(x, w, h, n, rgb, aMax = 0.25, rMin = 20, rMax = 90) {
  for (let i = 0; i < n; i++) {
    const cx = R() * w, cy = R() * h, r = rr(rMin, rMax);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},${rr(aMax * 0.4, aMax)})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
}

function texWoodPanel() {
  const [c, x] = cv(256, 256);
  const n = 4, w = 256 / n;
  for (let i = 0; i < n; i++) {
    const v = rr(-12, 12);
    x.fillStyle = `rgb(${120 + v},${78 + v * 0.8},${46 + v * 0.6})`;
    x.fillRect(i * w, 0, w, 256);
    x.strokeStyle = 'rgba(50,28,12,0.28)';
    for (let g = 0; g < 7; g++) {
      x.beginPath();
      const x0 = i * w + R() * w;
      x.moveTo(x0, 0);
      for (let py = 0; py <= 256; py += 8) x.lineTo(x0 + Math.sin(py * 0.025 + g) * 2.5, py);
      x.stroke();
    }
    x.fillStyle = 'rgba(30,15,5,0.7)'; x.fillRect(i * w, 0, 2, 256);
  }
  specks(x, 256, 256, 900, 0.04);
  return toTex(c, 1.2);
}
function texFabric() {
  const [c, x] = cv(128, 128);
  x.fillStyle = '#2b3e6b'; x.fillRect(0, 0, 128, 128);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    x.fillStyle = (i + j) % 2 ? 'rgba(200,170,90,0.25)' : 'rgba(120,30,30,0.25)';
    x.fillRect(i * 16 + 5, j * 16 + 5, 6, 6);
  }
  for (let i = 0; i < 128; i += 2) { x.fillStyle = 'rgba(0,0,0,0.06)'; x.fillRect(i, 0, 1, 128); x.fillRect(0, i, 128, 1); }
  stains(x, 128, 128, 3, '20,20,10', 0.25, 6, 20);
  return toTex(c, 0.6);
}
function texRubber() {
  const [c, x] = cv(128, 128);
  x.fillStyle = '#34363a'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 16; i++) { x.fillStyle = 'rgba(255,255,255,0.05)'; x.fillRect(0, i * 8, 128, 3); x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, i * 8 + 3, 128, 1); }
  specks(x, 128, 128, 600, 0.08);
  stains(x, 128, 128, 4, '20,15,10', 0.3, 8, 30);
  return toTex(c, 1);
}
function texCeiling() {
  const [c, x] = cv(128, 128);
  x.fillStyle = '#cfcab9'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 0, 128, 2); x.fillRect(0, 0, 2, 128);
  for (let i = 0; i < 10; i++) { x.fillStyle = 'rgba(0,0,0,0.3)'; x.beginPath(); x.arc(R() * 128, R() * 128, 1.2, 0, 7); x.fill(); }
  specks(x, 128, 128, 400, 0.04);
  return toTex(c, 1.2);
}
function texMetal(base = '#6a6f74', rivets = true) {
  const [c, x] = cv(256, 256);
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i++) { x.fillStyle = `rgba(255,255,255,${rr(0, 0.04)})`; x.fillRect(0, i, 256, 1); }
  x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 2;
  x.strokeRect(1, 1, 254, 126); x.strokeRect(1, 129, 254, 126);
  if (rivets) {
    x.fillStyle = 'rgba(30,30,30,0.6)';
    for (let i = 0; i < 16; i++) { x.beginPath(); x.arc(8 + i * 16, 8, 2, 0, 7); x.arc(8 + i * 16, 136, 2, 0, 7); x.fill(); }
  }
  stains(x, 256, 256, 6, '60,40,20', 0.25, 10, 40);
  specks(x, 256, 256, 1500, 0.05);
  return toTex(c, 1.5);
}
function texPlywood() {
  const [c, x] = cv(256, 256);
  x.fillStyle = '#b08d5c'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(90,60,25,0.25)';
  for (let g = 0; g < 30; g++) {
    x.beginPath();
    const y0 = R() * 256;
    x.moveTo(0, y0);
    for (let px = 0; px <= 256; px += 10) x.lineTo(px, y0 + Math.sin(px * 0.02 + g) * 4);
    x.stroke();
  }
  specks(x, 256, 256, 900, 0.05);
  return toTex(c, 1);
}
function texSnow() {
  const [c, x] = cv(256, 256);
  x.fillStyle = '#dfe6f0'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    const cx = R() * 256, cy = R() * 256, r = rr(15, 60);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(170,185,210,${rr(0.1, 0.25)})`);
    g.addColorStop(1, 'rgba(170,185,210,0)');
    x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(255,255,255,${rr(0.3, 0.9)})`; x.fillRect(R() * 256, R() * 256, 1, 1); }
  return toTex(c, 8);
}
function texBallast() {
  const [c, x] = cv(256, 256);
  x.fillStyle = '#7d7f84'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = ri(80, 150);
    x.fillStyle = `rgb(${v},${v},${v + 4})`;
    x.beginPath(); x.ellipse(R() * 256, R() * 256, rr(1.5, 4), rr(1.5, 3.5), R() * 3, 0, 7); x.fill();
  }
  for (let i = 0; i < 25; i++) {
    const cx = R() * 256, cy = R() * 256, r = rr(10, 35);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(235,240,248,0.85)'); g.addColorStop(1, 'rgba(235,240,248,0)');
    x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  return toTex(c, 2);
}
function texRock() {
  const [c, x] = cv(256, 256);
  x.fillStyle = '#5b5f66'; x.fillRect(0, 0, 256, 256);
  specks(x, 256, 256, 5000, 0.12);
  x.strokeStyle = 'rgba(20,20,25,0.5)';
  for (let i = 0; i < 18; i++) { let px = R() * 256, py = R() * 256; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += rr(-20, 20); py += rr(-10, 20); x.lineTo(px, py); } x.stroke(); }
  // снег на верхушках
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(235,240,250,0.95)'); g.addColorStop(0.35, 'rgba(235,240,250,0.35)'); g.addColorStop(0.6, 'rgba(235,240,250,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return toTex(c, 6);
}
function texIce() {
  const [c, x] = cv(256, 256);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#e6f6ff'); g.addColorStop(0.5, '#9fd3f0'); g.addColorStop(1, '#5a9cc8');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(255,255,255,0.6)'; x.lineWidth = 1.5;
  for (let i = 0; i < 26; i++) { let px = R() * 256, py = R() * 256; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += rr(-25, 25); py += rr(-25, 25); x.lineTo(px, py); } x.stroke(); }
  x.strokeStyle = 'rgba(30,80,120,0.35)';
  for (let i = 0; i < 14; i++) { let px = R() * 256, py = R() * 256; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += rr(-20, 20); py += rr(-20, 20); x.lineTo(px, py); } x.stroke(); }
  return toTex(c, 8);
}
function texSky() {
  const [c, x] = cv(16, 512);
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#02040c');
  g.addColorStop(0.35, '#08122a');
  g.addColorStop(0.47, '#1d2c4c');
  g.addColorStop(0.5, '#33456a');
  g.addColorStop(0.53, '#1a2133');
  g.addColorStop(1, '#0a0d14');
  x.fillStyle = g; x.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function texAurora() {
  const [c, x] = cv(256, 128);
  for (let i = 0; i < 256; i++) {
    const a = 0.5 + 0.5 * Math.sin(i * 0.05) * Math.sin(i * 0.013 + 1);
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(120,60,200,0)');
    g.addColorStop(0.35, `rgba(90,255,170,${0.55 * a})`);
    g.addColorStop(1, 'rgba(40,200,140,0)');
    x.fillStyle = g;
    x.fillRect(i, 0, 1, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
function texMoon() {
  const [c, x] = cv(128, 128);
  const g = x.createRadialGradient(64, 64, 10, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,252,235,1)'); g.addColorStop(0.42, 'rgba(250,245,225,1)'); g.addColorStop(0.5, 'rgba(200,215,255,0.35)'); g.addColorStop(1, 'rgba(160,180,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(180,175,160,0.35)';
  for (const [px, py, r] of [[54, 52, 8], [74, 70, 6], [60, 78, 4]]) { x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function texFlake() {
  const [c, x] = cv(32, 32);
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

// Табличка с текстом (на дверях, щитках)
export function signTexture(text, opts = {}) {
  const w = opts.w || 512, h = opts.h || 128;
  const [c, x] = cv(w, h);
  x.fillStyle = opts.bg || '#1f3b2a'; x.fillRect(0, 0, w, h);
  x.strokeStyle = opts.border || '#d8cfa8'; x.lineWidth = 6; x.strokeRect(5, 5, w - 10, h - 10);
  x.fillStyle = opts.color || '#efe6c6';
  x.font = `bold ${opts.size || 56}px ${UIF}`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const lines = String(text).split('\n');
  lines.forEach((ln, i) => x.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (opts.size || 56) * 1.1));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function texWine() {
  const [c, x] = cv(256, 256);
  x.fillStyle = '#4a1a1e'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) {
    x.fillStyle = 'rgba(20,4,6,0.45)'; x.fillRect(i * 64 + 6, 10, 52, 236);
    x.strokeStyle = 'rgba(200,160,80,0.55)'; x.lineWidth = 2; x.strokeRect(i * 64 + 10, 16, 44, 224);
  }
  x.fillStyle = 'rgba(200,160,80,0.5)'; x.fillRect(0, 0, 256, 4);
  specks(x, 256, 256, 900, 0.05);
  return toTex(c, 1.4);
}
function texCarpet() {
  const [c, x] = cv(128, 256);
  x.fillStyle = '#6a1416'; x.fillRect(0, 0, 128, 256);
  x.fillStyle = '#c99a4a'; x.fillRect(8, 0, 6, 256); x.fillRect(114, 0, 6, 256);
  for (let j = 0; j < 8; j++) { x.fillStyle = 'rgba(200,150,70,0.35)'; x.beginPath(); x.moveTo(64, j * 32 + 4); x.lineTo(84, j * 32 + 16); x.lineTo(64, j * 32 + 28); x.lineTo(44, j * 32 + 16); x.fill(); }
  specks(x, 128, 256, 600, 0.08);
  return toTex(c, 0.75, 1.5);
}

// Щиток рубильников: 10 пронумерованных рубильников (перерисовывается)
export function breakerTexture() {
  const [c, x] = cv(512, 348);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const draw = (down = -1, burnt = []) => {
    x.fillStyle = '#3a3e43'; x.fillRect(0, 0, 512, 348);
    x.strokeStyle = '#15171a'; x.lineWidth = 8; x.strokeRect(4, 4, 504, 340);
    for (let i = 0; i < 10; i++) {
      const col = i % 5, row = Math.floor(i / 5);
      const cx = 56 + col * 100, cy = 92 + row * 160;
      x.fillStyle = '#1b1d20'; x.fillRect(cx - 30, cy - 62, 60, 124);
      const isDown = i === down, isBurnt = burnt.includes(i);
      x.fillStyle = isBurnt ? '#5a1a14' : '#2a2d31'; x.fillRect(cx - 18, cy - 50, 36, 100);
      x.fillStyle = isDown ? '#3fbf5a' : isBurnt ? '#c8352a' : '#d8d2c0';
      x.fillRect(cx - 14, isDown ? cy + 6 : cy - 46, 28, 40);
      x.fillStyle = '#f2ead0'; x.font = `bold 34px ${UIF}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(i + 1), cx, cy + 78 - (row ? 0 : 0) - 8);
    }
    t.needsUpdate = true;
  };
  draw();
  return { tex: t, draw };
}

// Экран пульта: расстояние до препятствия и скорость (перерисовывается)
export function makeScreen() {
  const [c, x] = cv(512, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const draw = (distM, speedKmh, warn) => {
    x.fillStyle = '#04110a'; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = '#1e5a36'; x.lineWidth = 4; x.strokeRect(6, 6, 500, 244);
    x.fillStyle = warn ? '#ff5a4a' : '#5dff9a';
    x.font = `bold 30px ${UIF}`;
    x.fillText('ДО ПРЕПЯТСТВИЯ', 26, 56);
    x.font = `bold 84px ${UIF}`;
    x.fillText(distM >= 1000 ? (distM / 1000).toFixed(2) + ' км' : Math.max(0, Math.round(distM)) + ' м', 26, 148);
    x.font = `bold 34px ${UIF}`;
    x.fillStyle = '#5dff9a';
    x.fillText(`${Math.round(speedKmh)} км/ч`, 26, 216);
    x.font = `bold 24px ${UIF}`;
    x.fillStyle = warn ? '#ff5a4a' : '#ffcc44';
    x.fillText(speedKmh < 1 ? 'ТОРМОЗ: ВКЛЮЧЁН' : 'ТОРМОЗ: БЛОКИРОВАН', 236, 214);
    t.needsUpdate = true;
  };
  draw(3600, 54, false);
  return { tex: t, draw };
}

const lam = (o) => new THREE.MeshLambertMaterial(o);

export function initMaterials() {
  T.woodPanel = texWoodPanel();
  T.fabric = texFabric();
  T.rubber = texRubber();
  T.ceiling = texCeiling();
  T.metal = texMetal();
  T.metalDark = texMetal('#3e4348');
  T.cab = texMetal('#56606a', false);
  T.plywood = texPlywood();
  T.snow = texSnow();
  T.ballast = texBallast();
  T.rock = texRock();
  T.ice = texIce();
  T.sky = texSky();
  T.aurora = texAurora();
  T.moon = texMoon();
  T.flake = texFlake();

  T.wine = texWine();
  T.carpet = texCarpet();
  M.wine = lam({ map: T.wine });
  M.carpet = lam({ map: T.carpet });
  M.cloth = lam({ color: 0xe9e4d6 });
  M.woodDark = lam({ map: T.woodPanel, color: 0x7a5236 });
  M.sofa = lam({ color: 0x7a1f26 });
  M.sheet = lam({ color: 0xd6d2c4 });
  M.mattress = lam({ color: 0x7d8aa2 });
  M.lock = lam({ color: 0x8c8a80, emissive: 0x111111 });
  M.glassBrown = new THREE.MeshLambertMaterial({ color: 0x5a3a18, transparent: true, opacity: 0.85 });
  M.woodPanel = lam({ map: T.woodPanel });
  M.fabric = lam({ map: T.fabric });
  M.rubber = lam({ map: T.rubber });
  M.ceiling = lam({ map: T.ceiling });
  M.metal = lam({ map: T.metal });
  M.metalDark = lam({ map: T.metalDark });
  M.cab = lam({ map: T.cab });
  M.plywood = lam({ map: T.plywood });
  M.snow = lam({ map: T.snow });
  M.ballast = lam({ map: T.ballast });
  M.rock = lam({ map: T.rock });
  M.ice = new THREE.MeshLambertMaterial({ map: T.ice, emissive: 0x3a86b8, emissiveMap: T.ice, emissiveIntensity: 0.75 });
  M.iceShard = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, emissive: 0x1c4a6a, transparent: true, opacity: 0.85 });
  M.paintGreen = lam({ color: 0x1f4a35 });
  M.paintRed = lam({ color: 0x9d1f1a });
  M.paintWhite = lam({ color: 0xdedbd0 });
  M.stripe = lam({ color: 0xd9b23a });
  M.roof = lam({ color: 0x3b3f44 });
  M.under = lam({ color: 0x1b1c1e });
  M.wheel = lam({ color: 0x2a2b2d });
  M.chrome = lam({ color: 0xa8adb2 });
  M.dark = lam({ color: 0x232426 });
  M.black = lam({ color: 0x0c0c0d });
  M.white = lam({ color: 0xe6e3da });
  M.rail = lam({ color: 0x8e9296 });
  M.sleeper = lam({ color: 0x3a2a1e });
  M.pine = lam({ color: 0x1b3b2c });
  M.pineSnow = lam({ color: 0xdfe8f2 });
  M.bark = lam({ color: 0x3b2a1f });
  M.pole = lam({ color: 0x4a3a2c });
  M.wire = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
  M.glass = new THREE.MeshLambertMaterial({ color: 0x9fb8cc, transparent: true, opacity: 0.16, depthWrite: false });
  M.glassDark = new THREE.MeshLambertMaterial({ color: 0x0e1720, transparent: true, opacity: 0.55 });
  M.lamp = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
  M.lampCold = new THREE.MeshBasicMaterial({ color: 0xd8f0ff });
  M.windowLit = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  M.headlight = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  M.redLed = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  M.greenLed = new THREE.MeshBasicMaterial({ color: 0x33ff66 });
  M.amberLed = new THREE.MeshBasicMaterial({ color: 0xffb020 });
  M.brass = lam({ color: 0xc09a45, emissive: 0x1a1200 });
  M.card = lam({ color: 0x2a6fd0, emissive: 0x08162a });
  M.paper = lam({ color: 0xe8e0c8, emissive: 0x1a1812 });
  M.coat = lam({ color: 0x2b2f3a });
  M.sack = lam({ color: 0x8a7a55 });
  M.uniform = lam({ color: 0x1d2b4a });
  M.skin = lam({ color: 0xd8b39a });
  M.hair = lam({ color: 0x2a1e16 });
  M.cap = lam({ color: 0x141c30 });
  M.sky = new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, fog: false, depthWrite: false });
  M.aurora = new THREE.MeshBasicMaterial({ map: T.aurora, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  M.moon = new THREE.SpriteMaterial({ map: T.moon, fog: false, depthWrite: false });
  M.mountainFar = new THREE.MeshBasicMaterial({ color: 0x1a2438, fog: false });
  M.mountainSnow = new THREE.MeshBasicMaterial({ color: 0x8796b4, fog: false });
}
