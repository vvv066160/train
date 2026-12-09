// Ледяной экспресс: состояние игры, интро, таймер, взаимодействия, концовки.
import * as THREE from 'three';
import { initMaterials, M } from './materials.js';
import { Train, Z, START } from './train.js';
import { Env } from './env.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { TrainSfx } from './trainAudio.js';
import { UI } from './ui.js';
import { PUZZLES, PUZZLE_ORDER, KEY_NOTES, NOTE_CARS, WIRES, RIGHT_WIRE, ITEMS, RIGHT_ITEM, RADIO, RADIO_TIMED, selfCheck } from './data.js';
import { buildDispatcher } from './people.js';
import { rayBlocked } from './physics.js';
import { clamp, rand, pick, shuffle, isTouchDevice, fmtTime, angleDiff } from './util.js';

const TOTAL = 240;   // секунд до удара (4 минуты)
const SPEED = 15;    // м/с (54 км/ч)
const PENALTY = 30;  // секунд за ошибку
const JOINT = 25;    // стык рельсов, м
const SKEY = 'iceExpress.settings.v1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PANELS = ['ov-wires', 'ov-lock', 'ov-code', 'ov-breaker'];
const NOTE_IDS = ['padlock', 'K3', 'breaker', 'K2', 'wire', 'card', 'stop'];
const DOORS = {
  d54: { label: 'Заперто · навесной кодовый замок', msg: 'Дверь в вагон 4 закрыта на навесной кодовый замок: слово из 6 русских букв.' },
  d43: { label: 'Заперто · щиток рубильников слева', msg: 'Дверь в вагон 3 заперта. Слева щиток с десятью рубильниками — отпирает только один.' },
  d32: { label: 'Заперто · щиток с проводами слева', msg: 'Дверь в вагон 2 заперта. Слева щиток с проводами — перерезать нужно правильный.' },
  d21: { label: 'Заперто · замок слева от двери', msg: 'Дверь в кабину заперта. Слева комбинированный замок.' },
};

function loadSettings() {
  const def = { volume: 0.8, sens: 1, quality: 'auto' };
  try { return { ...def, ...(JSON.parse(localStorage.getItem(SKEY)) || {}) }; } catch (e) { return def; }
}

class Game {
  constructor() {
    this.mode = 'loading';
    this.settings = loadSettings();
    this.gs = null;
    this.last = performance.now();
    this.t = 0;
    this.pick = null;
    this.tmp = new THREE.Vector3();
    this.shake = 0;
  }

  async boot() {
    this.canvas = document.getElementById('view');
    this.input = new Input(this.canvas);
    this.input.sens = this.settings.sens;
    this.input.onLockChange = (l) => this.onLockChange(l);
    this.input.onModeChange = () => { this.input.exitLock(); if (['play', 'book', 'panel', 'pause'].includes(this.mode)) this.ui.hud(true); document.body.classList.add('touch'); this.resize(); };
    this.canvas.addEventListener('click', () => { if (this.mode === 'play' && !this.input.locked) this.ensureLock(); });
    this.sfx = new TrainSfx();
    this.sfx.setVolume(this.settings.volume);
    this.ui = new UI(this);
    this.ui.loading(0.1, 'Загружаем шрифты…');
    try { await Promise.race([Promise.all(['40px Rubik', '40px "Russo One"', 'bold 30px Caveat'].map((f) => document.fonts.load(f))), wait(2500)]); } catch (e) { /* без шрифтов тоже работает */ }
    this.ui.loading(0.3, 'Красим вагоны…');
    await wait(20);
    initMaterials();
    if (!selfCheck()) console.warn('Самопроверка шифров не прошла');
    const hi = this.quality() === 'high';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: hi, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.applyPixelRatio();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b14);
    this.scene.fog = new THREE.FogExp2(0x0b1422, 0.0026);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 3200);
    this.scene.add(this.camera);
    this.scene.add(new THREE.HemisphereLight(0x51648c, 0x10141c, 0.7));
    this.scene.add(new THREE.AmbientLight(0x404a60, 0.35));
    const moon = new THREE.DirectionalLight(0xa9bce6, 0.9);
    moon.position.set(-0.5, 0.6, -0.8);
    this.scene.add(moon);
    this.ui.loading(0.5, 'Собираем состав…');
    await wait(20);
    this.train = new Train(this.scene).build();
    this.ui.loading(0.7, 'Насыпаем снег…');
    await wait(20);
    this.env = new Env(this.scene).build(this.train.noseZ);
    this.headlight = new THREE.SpotLight(0xfff2d0, 260, 160, 0.42, 0.5, 1.1);
    this.headlight.position.set(0, 0.6, this.train.noseZ - 0.2);
    this.headlight.target.position.set(0, -1.5, this.train.noseZ - 80);
    this.scene.add(this.headlight, this.headlight.target);
    this.makeLightPool();
    this.player = new Player(this.camera);
    this.disp = buildDispatcher();
    this.scene.add(this.disp.root);
    this.resetDispatcher();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play') this.openPause(); });
    this.resize();
    this.ui.loading(1, 'Готово');
    this.renderer.compile(this.scene, this.camera);
    await wait(60);
    this.ui.hide('ov-loading');
    this.toMenu();
    requestAnimationFrame((t) => this.loop(t));
    window.__game = this;
  }

  quality() {
    const q = this.settings.quality;
    return q === 'auto' ? (isTouchDevice() ? 'low' : 'high') : q;
  }
  applyPixelRatio() { this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality() === 'high' ? 1.6 : 1)); }
  applySettings(p) {
    Object.assign(this.settings, p);
    try { localStorage.setItem(SKEY, JSON.stringify(this.settings)); } catch (e) { /* пусто */ }
    if (p.volume !== undefined) this.sfx.setVolume(p.volume);
    if (p.sens !== undefined) this.input.sens = p.sens;
    if (p.quality !== undefined) this.applyPixelRatio();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 86 : 72;
    this.camera.updateProjectionMatrix();
    const portrait = this.input.touchMode && h > w && this.mode === 'play';
    document.getElementById('rotate-hint').classList.toggle('hidden', !portrait);
  }

  makeLightPool() {
    const n = this.quality() === 'high' ? 5 : 3;
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffd9a0, 0, 9, 1.6);
      this.scene.add(l);
      this.pool.push({ light: l, lamp: null, cur: 0 });
    }
    this.poolT = 0;
  }
  updateLights(dt, p) {
    this.poolT -= dt;
    if (this.poolT <= 0) {
      this.poolT = 0.3;
      const lamps = this.train.lamps.map((l) => ({ l, s: Math.hypot(l.x - p.x, l.z - p.z) })).sort((a, b) => a.s - b.s).slice(0, this.pool.length).map((o) => o.l);
      const free = lamps.filter((l) => !this.pool.some((q) => q.lamp === l));
      for (const q of this.pool) {
        if (!q.lamp || !lamps.includes(q.lamp)) {
          q.lamp = free.shift() || null; q.cur = 0;
          if (q.lamp) { q.light.position.set(q.lamp.x, q.lamp.y, q.lamp.z); q.light.color.setHex(q.lamp.color); }
        }
      }
    }
    for (const q of this.pool) {
      let target = 0;
      if (q.lamp) {
        target = 6 * q.lamp.power;
        if (q.lamp.flicker && Math.sin(this.t * 11 + q.lamp.z) * Math.sin(this.t * 6.1) > 0.85) target *= 0.2;
      }
      q.cur += (target - q.cur) * Math.min(1, dt * 4);
      q.light.intensity = q.cur;
    }
  }

  // ======================= МЕНЮ =======================
  toMenu() {
    this.mode = 'menu';
    for (const id of ['ov-pause', 'ov-end', 'ov-book', ...PANELS, 'ov-intro', 'ov-resume']) this.ui.hide(id);
    this.ui.hud(false); this.ui.bars(false); this.ui.fade(false); this.ui.red(0); this.ui.frost(0);
    this.input.exitLock();
    this.input.keyHandler = null;
    this.sfx.stopTrain(true);
    this.dist = 2600; this.distVis = 2600; this.vNow = SPEED;
    this.menuT = 0;
    this.ui.show('ov-menu');
  }

  newState() {
    const T = this.train;
    for (const s of T.spots) { s.content = null; s.searched = false; }
    const free = (car) => T.spots.filter((s) => s.car === car && !s.content);
    // листки с шифрами и записки с ключами — каждый раз в новых местах
    for (const id of NOTE_IDS) {
      for (const car of shuffle(NOTE_CARS[id].slice())) {
        const f = free(car);
        if (f.length) { pick(f).content = { note: id }; break; }
      }
    }
    // предметы для замка кабины — в служебном вагоне
    const spots2 = shuffle(free(2));
    shuffle(Object.keys(ITEMS)).forEach((k, i) => { if (spots2[i]) spots2[i].content = { item: k }; });
    return {
      left: TOTAL, mistakes: 0, stopped: false,
      solved: { padlock: false, breaker: false, wire: false, card: false, stop: false },
      notes: [], inv: [], cut: [], burnt: [], draft: '',
      radio: new Set(), startedAt: performance.now(),
    };
  }

  resetTrain() {
    const T = this.train;
    for (const d of Object.values(T.doors)) { d.open = false; d.t = 0; d.locked = true; d.group.position.x = 0; d.col.off = false; }
    for (const w of WIRES) {
      const m = T.wireMeshes[w.id];
      m.left.scale.y = 1; m.left.position.x = -0.1; m.left.rotation.z = Math.PI / 2;
      m.right.scale.y = 1; m.right.position.x = 0.1; m.right.rotation.z = Math.PI / 2;
    }
    T.breaker.draw(-1, []);
    T.padlock.position.copy(T.padlockHome);
    T.padlock.rotation.set(0, 0, 0);
    this.padDrop = null;
    T.cardLed.material = M.redLed;
    T.brakeLed.material = M.redLed;
  }
  resetDispatcher() {
    const d = this.disp;
    d.root.visible = true;
    d.root.position.set(-0.3, 0, -27.7);
    d.root.rotation.set(0, Math.PI, 0);
    d.body.rotation.set(0, 0, 0);
    d.armR.rotation.set(0, 0, 0); d.armL.rotation.set(0, 0, 0);
    d.head.rotation.set(0, 0, 0);
  }

  startGame(restart = false) {
    this.sfx.init();
    this.ui.hide('ov-menu'); this.ui.hide('ov-end'); this.ui.hide('ov-pause');
    this.gs = this.newState();
    this.resetTrain();
    this.resetDispatcher();
    // без интро (перезапуск) машиниста в кабине быть не должно
    this.disp.root.visible = !restart;
    this.dist = TOTAL * SPEED; this.distVis = this.dist; this.vNow = SPEED;
    this.jointAcc = 0;
    this.ui.inv([]);
    this.ui.goals(this.gs);
    this.sfx.startTrain();
    if (restart) this.beginPlay();
    else this.playIntro();
  }

  // ======================= ИНТРО =======================
  playIntro() {
    this.mode = 'intro';
    this.introT = 0;
    this.ui.show('ov-intro');
    this.ui.bars(true);
    this.ui.introText('', '');
    this.introFlags = {};
  }
  skipIntro() { if (this.mode === 'intro') this.endIntro(); }
  endIntro() {
    this.ui.hide('ov-intro');
    this.ui.bars(false);
    this.ui.introText('', '');
    this.disp.root.visible = false;
    this.ui.fade(true);
    setTimeout(() => { this.beginPlay(); this.ui.fade(false); }, 450);
    this.mode = 'introOut';
  }
  updateIntro(dt) {
    const t = (this.introT += dt);
    const F = this.introFlags, C = this.camera, D = this.disp;
    const look = (x, y, z) => C.lookAt(x, y, z);
    const once = (k, fn) => { if (!F[k]) { F[k] = true; fn(); } };
    if (t < 6) {
      // снаружи: поезд мчится по снегам
      const k = t / 6;
      C.position.set(7.5 - k * 1.5, 2.0 + Math.sin(t * 0.8) * 0.2, 54 - k * 66);
      look(0, 0.6, 24 - k * 38);
      once('title', () => this.ui.introText('ЛЕДЯНОЙ ЭКСПРЕСС', ''));
      once('horn', () => this.sfx.horn(1.8, 0.4));
      if (t > 4.8) once('t0', () => this.ui.introText('', ''));
    } else if (t < 10) {
      // впереди — ледяная глыба
      const oz = this.env.obstacle.position.z;
      const k = (t - 6) / 4;
      C.position.set(6 - k * 3.5, 3 + k * 2, oz + 60 - k * 28);
      look(0, 5, oz);
      once('s1', () => this.ui.introText('', `Впереди ущелье. Его перегородила ледяная глыба. До удара — ${(TOTAL * SPEED / 1000).toFixed(1).replace('.', ',')} км.`));
    } else if (t < 14.5) {
      // кабина: диспетчер
      C.position.set(0.95, 1.62, -25.0);
      look(-0.25, 1.55, -27.7);
      const k = clamp((t - 10.3) / 0.8, 0, 1);
      D.root.rotation.y = Math.PI - k * 2.6;
      D.armR.rotation.x = -k * 1.4;
      D.head.rotation.x = -0.1 * k;
      once('s2', () => this.ui.introText('', ''));
      if (t > 11.3) once('line', () => { this.ui.introText('', '<b>Диспетчер:</b> Вот ты и попался, лох!'); this.sfx.radio(1.6, 0.6); setTimeout(() => this.sfx.laugh(0.45), 1700); });
    } else if (t < 18.5) {
      // дёргает рычаг, открывает дверь и прыгает на ходу
      const k = (t - 14.5) / 4;
      C.position.set(0.9, 1.6, -25.2);
      look(-1.0, 1.2, -26.6);
      once('rev', () => { this.sfx.rev(); this.ui.introText('', 'Он заблокировал тормоза, разогнал состав и выпрыгнул на ходу.'); });
      D.armR.rotation.x = -1.4 + Math.min(1, k * 3) * 0.6;
      if (k < 0.45) {
        const kk = k / 0.45;
        D.root.position.set(-0.3 - kk * 0.95, 0, -27.7 + kk * 1.6);
        D.root.rotation.y = Math.PI / 2 + 0.3;
        D.legL.rotation.x = Math.sin(t * 9) * 0.5; D.legR.rotation.x = -Math.sin(t * 9) * 0.5;
      } else {
        const kk = (k - 0.45) / 0.55;
        D.root.position.set(-1.25 - kk * 3, Math.sin(Math.min(1, kk * 2) * Math.PI) * 0.4 - kk * kk * 2.2, -26.1 + kk * kk * 12);
        D.body.rotation.z = kk * 1.2;
      }
    } else if (t < 19.5) {
      once('end', () => this.endIntro());
    }
  }

  beginPlay() {
    this.mode = 'play';
    this.disp.root.visible = false;
    this.ui.hud(true);
    this.player.place(START.x, 0, START.z, START.yaw);
    this.player.pitch = -0.05;
    this.ensureLock();
    this.resize();
    this.ui.goals(this.gs);
    clearTimeout(this.tHello); clearTimeout(this.tHelloRadio);
    this.tHello = setTimeout(() => this.ui.msg(`Шифры и ключи спрятаны по вагонам — обыскивай полки, сумки, ящики. Найденное само записывается в книгу (${this.input.touchMode ? '«📖 Книга»' : '<b>Tab</b>'}).`, '', 7), 700);
    this.tHelloRadio = setTimeout(() => { if (this.timeRuns()) this.say(RADIO_TIMED[0][1], 3.5); }, 2500);
    this.gs.radio.add(RADIO_TIMED[0][0]);
  }

  // ======================= ПАУЗА/МЫШЬ =======================
  onLockChange(locked) {
    if (locked) { this.ui.hide('ov-resume'); return; }
    if (this.mode === 'play' && !this.input.touchMode) this.openPause();
  }
  ensureLock() {
    if (this.input.touchMode) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { if (this.mode === 'play') this.ui.show('ov-resume'); });
    } catch (e) { this.ui.show('ov-resume'); }
    setTimeout(() => { if (this.mode === 'play' && !this.input.locked && !this.input.touchMode) this.ui.show('ov-resume'); }, 600);
  }
  openPause() {
    if (this.mode !== 'play') return;
    this.mode = 'pause';
    this.ui.show('ov-pause');
  }
  resume() {
    this.ui.hide('ov-pause'); this.ui.hide('ov-resume');
    if (this.mode === 'pause' || this.mode === 'play') { this.mode = 'play'; this.ensureLock(); }
  }

  // ======================= ЦИКЛ =======================
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  timeRuns() { return ['play', 'book', 'panel', 'pause'].includes(this.mode); }

  update(dt) {
    const P = this.player;
    if (this.mode === 'menu') {
      this.menuT += dt;
      const a = this.menuT * 0.05;
      this.camera.position.set(Math.cos(a) * 12 + 3, 3.2 + Math.sin(this.menuT * 0.3) * 0.4, 8 + Math.sin(a) * 26);
      this.camera.lookAt(0, 0.8, 8);
      this.moveWorld(dt, SPEED, 2600);
      this.updateLights(dt, this.camera.position);
      this.input.takeLook(); this.input.clearHits();
      return;
    }
    if (this.mode === 'intro' || this.mode === 'introOut') {
      if (this.mode === 'intro') this.updateIntro(dt);
      this.moveWorld(dt, SPEED, this.distVis);
      this.updateLights(dt, this.camera.position);
      this.input.takeLook(); this.input.clearHits();
      return;
    }
    if (this.mode === 'ending' || this.mode === 'crash') {
      this.updateEnding(dt);
      this.updateLights(dt, P.cam.position);
      return;
    }
    if (this.mode === 'end') {
      this.moveWorld(dt, this.vNow, this.distVis);
      this.updateLights(dt, this.camera.position);
      this.input.takeLook(); this.input.clearHits();
      return;
    }
    // игра: время идёт в игре, в книге, у панелей и в меню
    const G = this.gs;
    if (this.timeRuns()) {
      if (!G.solved.stop) G.left = Math.max(0, G.left - dt);
      this.dist = G.left * SPEED;
      const gap = this.distVis - this.dist;
      const extra = clamp(gap * 0.5, 0, 40);
      this.vNow = SPEED + extra;
      this.distVis = Math.max(this.dist, this.distVis - this.vNow * dt);
      this.moveWorld(dt, this.vNow, this.distVis);
      this.ui.timer(G.left, this.distVis);
      this.timedRadio();
      this.updateCabScreen(dt);
      if (G.left <= 0 && !G.solved.stop) { this.crash(); return; }
    }
    if (this.mode === 'play') {
      this.handleInput();
      P.update(dt, this.input, { step: (run) => this.sfx.step(run ? 0.35 : 0.18, 0, false) });
    } else {
      this.input.takeLook();
      this.input.clearHits();
      P.applyCamera();
    }
    this.sway(dt);
    this.animateDoors(dt);
    this.animatePadlock(dt);
    this.updateLights(dt, P.cam.position);
    this.mixAudio();
    if (this.mode === 'play') this.updatePick();
    else this.ui.setPrompt(null);
    // тревога в последнюю минуту
    const crit = G.left < 60 ? (0.15 + 0.12 * Math.sin(this.t * 7)) : 0;
    this.ui.red(crit);
  }

  moveWorld(dt, speed, distVis) {
    this.env.update(dt, speed, distVis, this.camera);
    this.jointAcc = (this.jointAcc || 0) + speed * dt;
    if (this.jointAcc > JOINT) {
      this.jointAcc -= JOINT;
      const inside = this.mode !== 'menu' && this.mode !== 'intro';
      this.sfx.clack(inside ? 0.3 : 0.12);
      if (inside) this.bump = 1;
    }
  }

  // покачивание вагона и толчки на стыках
  sway(dt) {
    const c = this.camera, k = this.vNow / SPEED;
    this.bump = Math.max(0, (this.bump || 0) - dt * 6);
    c.position.y += Math.sin(this.t * 2.3) * 0.006 * k + this.bump * 0.012 * Math.sin(this.t * 60);
    c.position.x += Math.sin(this.t * 0.9) * 0.008 * k;
    c.rotation.z += Math.sin(this.t * 1.1) * 0.004 * k;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.5);
      c.position.x += (Math.random() - 0.5) * this.shake * 0.08;
      c.position.y += (Math.random() - 0.5) * this.shake * 0.08;
      c.rotation.z += (Math.random() - 0.5) * this.shake * 0.04;
    }
  }

  mixAudio() {
    const z = this.player.z;
    const k = this.vNow / SPEED;
    let mix;
    if (z > 15.5) mix = { engine: 0.03, rumble: 0.24, wind: 0.03 };      // вагоны 5 и 4
    else if (z > 0) mix = { engine: 0.05, rumble: 0.24, wind: 0.03 };    // вагон 3
    else if (z > -17) mix = { engine: 0.08, rumble: 0.24, wind: 0.04 };  // вагон 2
    else if (z > -24) mix = { engine: 0.3, rumble: 0.22, wind: 0.05 };   // машинное отделение
    else mix = { engine: 0.14, rumble: 0.2, wind: 0.16 };                // кабина
    // в переходах между вагонами — грохот и ветер
    if (['gapA', 'gapB', 'gapC', 'gapD'].some((g) => z > Z[g][0] && z < Z[g][1])) { mix.rumble = 0.3; mix.wind = 0.14; }
    this.sfx.trainMix({ ...mix, speed: k });
    this.ui.frost(z < -24 ? 0.35 : 0);
  }

  updateCabScreen(dt) {
    this.screenT = (this.screenT || 0) - dt;
    if (this.screenT > 0) return;
    this.screenT = 0.25;
    this.train.screen.draw(this.distVis, this.vNow * 3.6, this.gs.left < 60);
    this.train.needle.parent.rotation.z = 1.2 - clamp(this.vNow * 3.6 / 200, 0, 1) * 2.4;
  }

  timedRadio() {
    const G = this.gs;
    let line = null;
    for (const [sec, text] of RADIO_TIMED) {
      if (G.left <= sec && !G.radio.has(sec)) { G.radio.add(sec); line = text; }
    }
    if (line) this.say(line, 3.5);
  }
  say(text, dur = 3.5) {
    this.ui.radio(text, dur);
    this.sfx.radio(Math.min(2.4, 0.4 + text.length * 0.045), 0.45);
    this.train.radioLed.material = M.greenLed;
    clearTimeout(this.ledT);
    this.ledT = setTimeout(() => { this.train.radioLed.material = M.redLed; }, dur * 1000);
  }

  // ======================= ВВОД И ВЗАИМОДЕЙСТВИЯ =======================
  handleInput() {
    const I = this.input;
    if (I.hit('pause')) { this.input.exitLock(); this.openPause(); return; }
    if (I.hit('book')) { this.openBook(); return; }
    I.hit('crouch'); I.hit('flash'); I.hit('throw');
    if (I.hit('interact') && this.pick) this.use(this.pick);
  }

  updatePick() {
    const cam = this.camera;
    const dir = this.tmp.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const o = cam.position;
    let best = null, bs = Infinity;
    const lenient = this.input.touchMode ? 0.11 : 0.05;
    for (const it of this.train.inter) {
      if (it.kind === 'door' && this.train.doors[it.id].open) continue;
      if (it.kind === 'padlock' && this.gs.solved.padlock) continue;
      const p = it.pos;
      const vx = p.x - o.x, vy = p.y - o.y, vz = p.z - o.z;
      const d = Math.hypot(vx, vy, vz);
      if (d > it.range || d < 0.05) continue;
      const cos = (vx * dir.x + vy * dir.y + vz * dir.z) / d;
      if (cos < 0.5) continue;
      const ang = Math.acos(Math.min(1, cos));
      const allow = Math.atan(it.r / d) + lenient;
      if (ang > allow) continue;
      const score = ang / allow + d * 0.15;
      if (score >= bs) continue;
      const pull = Math.min(0.2, d * 0.3);
      if (rayBlocked(o.x, o.y, o.z, vx / d, vy / d, vz / d, d - pull)) continue;
      best = it; bs = score;
    }
    this.pick = best;
    this.ui.setPrompt(best ? this.label(best) : null);
  }

  label(it) {
    const G = this.gs;
    switch (it.kind) {
      case 'door': return DOORS[it.id].label;
      case 'padlock': return 'Навесной кодовый замок';
      case 'breaker': return G.solved.breaker ? 'Щиток (дверь уже открыта)' : 'Открыть щиток рубильников';
      case 'wires': return G.solved.wire ? 'Щиток (дверь уже открыта)' : 'Открыть щиток с проводами';
      case 'lock': return G.solved.card ? 'Замок (дверь открыта)' : 'Приложить предмет к замку';
      case 'brake': return G.stopped ? 'Тормоз' : 'Пульт экстренного тормоза';
      case 'spot': {
        const s = it.ref;
        if (s.searched && !s.content) return 'Здесь пусто';
        return s.car === 2 ? s.label : `Осмотреть: ${s.label.toLowerCase()}`;
      }
      case 'stopcock': return 'Дёрнуть стоп-кран';
      case 'radio': return 'Рация';
      default: return 'Осмотреть';
    }
  }

  use(it) {
    const G = this.gs;
    switch (it.kind) {
      case 'door':
        this.sfx.click(0.4);
        this.ui.msg(DOORS[it.id].msg);
        return;
      case 'padlock':
        if (G.solved.padlock) return;
        return this.openCode('padlock');
      case 'breaker':
        if (G.solved.breaker) { this.ui.msg('Дверь уже открыта.'); return; }
        return this.openBreakers();
      case 'wires':
        if (G.solved.wire) { this.ui.msg('Дверь уже открыта.'); return; }
        return this.openWires();
      case 'lock':
        if (G.solved.card) { this.ui.msg('Дверь уже открыта.'); return; }
        return this.openLockPanel();
      case 'brake':
        if (G.stopped || G.solved.stop) return;
        return this.openCode('stop');
      case 'spot': return this.search(it.ref);
      case 'stopcock':
        this.sfx.clank(0.4);
        this.ui.msg('Стоп-кран не работает: диспетчер перекрыл тормозную магистраль. Остановить поезд можно только из кабины.', 'bad', 5);
        return;
      case 'radio':
        this.say(pick(['Что, решил поболтать? Тик-так!', 'Я уже далеко, а ты — нет. Ха!', 'Книжка не поможет, лох.']), 3);
        setTimeout(() => this.sfx.laugh(0.4), 1600);
        return;
    }
  }

  search(s) {
    const G = this.gs;
    this.sfx.paper();
    if (s.searched && !s.content) { this.ui.msg('Здесь пусто.'); return; }
    s.searched = true;
    const c = s.content;
    s.content = null;
    if (c && c.note) {
      G.notes.push(c.note);
      this.sfx.pickup();
      const where = this.input.touchMode ? '«📖 Книга»' : '<b>Tab</b>';
      const text = KEY_NOTES[c.note]
        ? `Записка с ключом <b>${KEY_NOTES[c.note].label}</b> (${KEY_NOTES[c.note].size}) — переписана в книгу, ${where}.`
        : `Листок с шифром: <b>${PUZZLES[c.note].title.toLowerCase()}</b> — переписан в книгу, ${where}.`;
      this.ui.msg(text, 'good', 4.5);
      this.ui.goals(G);
      return;
    }
    if (c && c.item) {
      const k = c.item;
      G.inv.push(k);
      this.ui.inv(G.inv);
      this.sfx.pickup();
      this.ui.msg(`Найдено: <b>${ITEMS[k].name}</b>. ${ITEMS[k].desc}`, 'good', 3.5);
      return;
    }
    this.ui.msg(pick(['Ничего полезного.', 'Пусто — только пыль и крошки.', 'Ничего. Ищи дальше.']));
  }

  // ---------------- панели (время идёт!) ----------------
  enterPanel() {
    this.mode = 'panel';
    this.input.exitLock();
    this.ui.setPrompt(null);
  }
  closePanel() {
    for (const id of PANELS) this.ui.hide(id);
    this.input.keyHandler = null;
    if (this.mode === 'panel') { this.mode = 'play'; this.ensureLock(); }
  }
  panelKeys() {
    return (e) => {
      if (e.code === 'Escape') { this.closePanel(); return true; }
      if (e.code === 'Tab') { this.openBook(true); return true; }
      return false;
    };
  }
  // после решения: закрыть панель и дать диспетчеру позлиться
  afterSolve(lines, delay = 700) {
    setTimeout(() => {
      if (this.mode === 'panel') this.closePanel();
      if (this.timeRuns()) this.say(pick(lines), 3);
    }, delay);
  }

  // навесной замок (кириллица) и пульт тормоза (латиница)
  openCode(id) {
    const p = PUZZLES[id];
    const len = [...p.word].length;
    this.enterPanel();
    this.input.keyHandler = (e) => this.ui.codeKeyEvent(e);
    const title = id === 'padlock' ? `Навесной замок · дверь в вагон 4 · ${len} букв` : `Экстренный тормоз · код ${len} букв`;
    this.ui.openCode(len, (w) => this.submitCode(id, w), p.alpha, title);
  }
  submitCode(id, w) {
    const G = this.gs;
    if (G.solved[id]) return;
    if (w !== PUZZLES[id].word) {
      this.ui.codeResult(false);
      this.sfx.buzz();
      this.penalty('wrongCode');
      return;
    }
    this.ui.codeResult(true);
    this.sfx.unlock();
    G.solved[id] = true;
    this.ui.goals(G);
    if (id === 'stop') {
      this.train.brakeLed.material = M.greenLed;
      setTimeout(() => { if (this.timeRuns()) { this.closePanel(); this.win(); } }, 700);
      return;
    }
    // замок раскрывается и падает, дверь отъезжает
    this.padDrop = { t: 0 };
    this.ui.msg('Замок раскрылся — дверь в вагон 4 открыта!', 'good', 4);
    this.afterSolve(RADIO.open);
  }
  animatePadlock(dt) {
    const D = this.padDrop;
    if (!D || D.done) return;
    const pl = this.train.padlock, h = this.train.padlockHome;
    D.t += dt;
    const fallT = Math.sqrt((h.y - 0.05) / 4.9);
    const k = Math.min(1, D.t / fallT);
    pl.position.set(h.x + 0.06 * k, Math.max(0.05, h.y - 4.9 * D.t * D.t), h.z + 0.3 * k);
    pl.rotation.set(k * 1.45, 0, k * 0.7);
    if (D.t > 0.25 && !D.door) { D.door = true; this.openDoor('d54'); }
    if (D.t >= fallT) { D.done = true; this.sfx.clank(0.35); }
  }

  openBreakers() {
    this.enterPanel();
    this.input.keyHandler = this.panelKeys();
    this.ui.openBreakers(this.gs.burnt, (i, btn) => this.pullBreaker(i, btn));
  }
  pullBreaker(i, btn) {
    const G = this.gs;
    if (G.solved.breaker || G.burnt.includes(i)) return;
    this.sfx.clank(0.3);
    if (i === PUZZLES.breaker.answer - 1) {
      G.solved.breaker = true;
      btn.classList.add('down');
      this.train.breaker.draw(i, G.burnt);
      this.openDoor('d43');
      this.ui.msg(`Рубильник №${i + 1} — замок щёлкнул, дверь в вагон 3 открыта!`, 'good', 4);
      this.ui.goals(G);
      this.afterSolve(RADIO.open);
    } else {
      G.burnt.push(i);
      btn.classList.add('burnt');
      this.train.breaker.draw(-1, G.burnt);
      this.sfx.zap();
      this.ui.shake('ov-breaker');
      this.ui.msg(`Рубильник №${i + 1} — искры! Не тот.`, 'bad');
      this.penalty('wrongBreaker');
    }
  }

  openWires() {
    this.enterPanel();
    this.input.keyHandler = this.panelKeys();
    this.ui.openWires(this.gs.cut, (id, btn) => this.cutWire(id, btn));
  }
  cutWire(id, btn) {
    const G = this.gs;
    if (G.solved.wire || G.cut.includes(id)) return;
    G.cut.push(id);
    btn.classList.add('cut');
    this.train.cutWire(id);
    this.sfx.snip();
    if (id === RIGHT_WIRE) {
      G.solved.wire = true;
      this.openDoor('d32');
      this.ui.msg('Жёлтый! Замок щёлкнул — дверь в вагон 2 открыта.', 'good', 4);
      this.ui.goals(G);
      this.afterSolve(RADIO.open);
    } else {
      this.sfx.zap();
      this.ui.shake('ov-wires');
      this.penalty('wrongWire');
    }
  }

  openLockPanel() {
    this.enterPanel();
    this.input.keyHandler = this.panelKeys();
    this.ui.openLock(this.gs.inv, (k) => this.useItem(k));
  }
  useItem(k) {
    const G = this.gs;
    if (G.solved.card) return;
    if (k === RIGHT_ITEM) {
      G.solved.card = true;
      this.sfx.cardOk();
      this.train.cardLed.material = M.greenLed;
      this.openDoor('d21');
      this.ui.msg('Ключ-карта подошла — дверь в кабину открыта!', 'good', 4);
      this.ui.goals(G);
      this.afterSolve(RADIO.door21, 600);
    } else {
      this.sfx.buzz();
      this.ui.shake('ov-lock');
      this.ui.msg(`${ITEMS[k].name} не подходит.`, 'bad');
      this.penalty('wrongItem');
    }
  }

  penalty(kind) {
    const G = this.gs;
    G.left = Math.max(0, G.left - PENALTY);
    G.mistakes++;
    this.ui.penalty(PENALTY);
    this.sfx.rev();
    this.shake = Math.max(this.shake, 0.6);
    setTimeout(() => { if (!this.timeRuns()) return; this.say(pick(RADIO[kind]), 3); setTimeout(() => this.sfx.laugh(0.4), 1500); }, 500);
  }

  openDoor(id) {
    const d = this.train.doors[id];
    d.open = true; d.locked = false;
    this.sfx.doorSlide();
  }
  animateDoors(dt) {
    for (const d of Object.values(this.train.doors)) {
      const target = d.open ? 1 : 0;
      if (d.t !== target) {
        d.t = clamp(d.t + Math.sign(target - d.t) * dt * 1.6, 0, 1);
        const e = d.t * d.t * (3 - 2 * d.t);
        d.group.position.x = 0.9 * e;
        d.col.off = d.t > 0.6;
      }
    }
  }

  // ---------------- книга ----------------
  openBook(fromPanel = false) {
    if (!this.gs) return;
    this.bookFrom = fromPanel ? this.mode : 'play';
    if (fromPanel) for (const id of PANELS) if (this.ui.isOpen(id)) { this.bookPanel = id; this.ui.hide(id); }
    this.prevKeyHandler = this.input.keyHandler;
    this.mode = 'book';
    this.input.exitLock();
    this.ui.openBook();
    this.input.keyHandler = (e) => { if (e.code === 'Tab' || e.code === 'Escape' || e.code === 'KeyJ') { this.closeBook(); return true; } return false; };
  }
  closeBook() {
    this.ui.hide('ov-book');
    if (this.bookFrom === 'panel' && this.bookPanel) {
      this.mode = 'panel';
      this.ui.show(this.bookPanel);
      this.input.keyHandler = this.prevKeyHandler;
      this.bookPanel = null;
      return;
    }
    this.input.keyHandler = null;
    if (this.mode === 'book') { this.mode = 'play'; this.ensureLock(); }
  }

  // ======================= КОНЦОВКИ =======================
  win() {
    const G = this.gs;
    G.stopped = true;
    this.ui.goals(G);
    this.mode = 'ending';
    for (const id of ['ov-book', ...PANELS, 'ov-pause']) this.ui.hide(id);
    this.input.keyHandler = null;
    this.input.exitLock();
    this.ui.setPrompt(null);
    this.ending = { win: true, t: 0, v0: this.vNow, d0: this.distVis };
    // тормозной путь: останавливаемся в ~8 м от глыбы (или как получится, если совсем близко)
    const stopAt = Math.max(1.5, Math.min(8, this.distVis * 0.5));
    // экстренный тормоз: не дольше ~5 секунд, но обязательно до глыбы
    this.ending.decel = Math.max((this.vNow * this.vNow) / (2 * Math.max(1, this.distVis - stopAt)), this.vNow / 5);
    this.sfx.brakes(Math.max(2.5, this.vNow / this.ending.decel + 0.5));
    this.shake = 1;
    this.ui.timer(G.left, this.distVis);
  }
  crash() {
    this.mode = 'crash';
    this.input.exitLock();
    this.ui.setPrompt(null);
    for (const id of ['ov-book', ...PANELS, 'ov-pause']) this.ui.hide(id);
    this.input.keyHandler = null;
    this.ending = { win: false, t: 0 };
    this.distVis = 0; this.vNow = 0;
    this.sfx.crash();
    this.sfx.stopTrain(true);
    this.ui.flash();
    this.shake = 3;
  }
  updateEnding(dt) {
    const E = this.ending;
    E.t += dt;
    const P = this.player;
    this.input.takeLook(); this.input.clearHits();
    if (E.win) {
      if (this.vNow > 0) {
        this.vNow = Math.max(0, this.vNow - E.decel * dt);
        this.distVis = Math.max(0, this.distVis - this.vNow * dt);
      }
      this.env.update(dt, this.vNow, this.distVis, this.camera);
      P.applyCamera();
      this.sway(dt);
      this.updateCabScreen(dt);
      this.sfx.trainMix({ engine: 0.05, rumble: 0.24 * (this.vNow / SPEED), wind: 0.03, speed: this.vNow / SPEED });
      if (this.vNow <= 0 && !E.stoppedAt) {
        E.stoppedAt = E.t;
        this.shake = 0.8;
        this.sfx.stopTrain(false);
        this.sfx.relief();
      }
      if (E.stoppedAt && E.t - E.stoppedAt > 1.2 && !E.cut) {
        E.cut = true;
        this.ui.fade(true);
        setTimeout(() => { this.mode = 'end'; this.showOutsideShot(); this.ui.fade(false); this.finish(true); }, 800);
      }
    } else {
      this.env.update(dt, 0, 0, this.camera);
      P.applyCamera();
      this.sway(dt);
      if (E.t > 1.3 && !E.cut) {
        E.cut = true;
        this.ui.fade(true);
        setTimeout(() => { this.mode = 'end'; this.showOutsideShot(); this.ui.fade(false); this.finish(false); }, 900);
      }
    }
  }
  showOutsideShot() {
    // вид снаружи: нос поезда и (если близко) ледяная глыба
    const nz = this.train.noseZ;
    if (this.distVis < 80) {
      this.camera.position.set(9, 3.2, nz + 14);
      this.camera.lookAt(0, 0.5, nz - Math.min(this.distVis, 30) * 0.5);
    } else {
      this.camera.position.set(7, 2.4, nz - 12);
      this.camera.lookAt(0, 0.8, nz + 6);
    }
    this.vNow = 0;
  }
  finish(win) {
    const G = this.gs;
    this.ui.hud(false);
    this.ui.red(0); this.ui.frost(0);
    const solved = PUZZLE_ORDER.filter((id) => G.solved[id]).length;
    const notes = `${G.notes.length} из ${NOTE_IDS.length}`;
    const far = G.solved.card ? 'до кабины' : G.solved.wire ? 'до вагона 2' : G.solved.breaker ? 'до вагона 3' : G.solved.padlock ? 'до вагона 4' : 'остался в вагоне 5';
    const stats = win
      ? [['Осталось до удара', fmtTime(Math.ceil(G.left))], ['Остановились в', `${Math.max(1, Math.round(this.distVis))} м от глыбы`], ['Найдено записок', notes], ['Ошибок (−30 с)', String(G.mistakes)]]
      : [['Решено шифров', `${solved} из ${PUZZLE_ORDER.length}`], ['Найдено записок', notes], ['Ошибок (−30 с)', String(G.mistakes)], ['Добрался', far]];
    if (win) this.say(RADIO.win[0], 3.5);
    this.ui.end(win, stats, this.distVis);
  }
}

const game = new Game();
game.boot().catch((e) => {
  console.error(e);
  const t = document.getElementById('load-text');
  if (t) t.textContent = 'Ошибка запуска: ' + e.message;
});
