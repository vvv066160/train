// Интерфейс: HUD с таймером, книга шифров, щиток проводов, замок с предметами, кодовая панель, экраны.
import { PUZZLES, WIRES, ITEMS, RU, EN, K2INV, K3INV_ADJ, matrixHTML } from './data.js';
import { fmtTime } from './util.js';

const $ = (id) => document.getElementById(id);
export const ITEM_ICON = { key: '🗝', card: '💳', token: '🪙', ticket: '🎫' };

export class UI {
  constructor(game) {
    this.G = game;
    this.tab = 'rules';
    this.subT = null;
    this.bind();
  }

  bind() {
    const G = this.G;
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => {
      const ov = b.closest('.ov');
      if (ov.id === 'ov-book') G.closeBook();
      else this.hide(ov.id);
    }));
    document.querySelectorAll('[data-book]').forEach((b) => b.addEventListener('click', () => G.openBook(true)));
    $('btn-play').onclick = () => G.startGame();
    $('btn-help').onclick = () => this.show('ov-help');
    $('btn-settings').onclick = () => this.openSettings();
    $('btn-resume').onclick = () => G.resume();
    $('btn-pause-book').onclick = () => { this.hide('ov-pause'); G.openBook(); };
    $('btn-pause-help').onclick = () => this.show('ov-help');
    $('btn-pause-settings').onclick = () => this.openSettings();
    $('btn-restart').onclick = () => G.startGame(true);
    $('btn-tomenu').onclick = () => G.toMenu();
    $('btn-skip').onclick = () => G.skipIntro();
    $('btn-again').onclick = () => G.startGame(true);
    $('btn-end-menu').onclick = () => G.toMenu();
    $('btn-click-resume').onclick = () => G.resume();
    $('wires-cancel').onclick = () => G.closePanel();
    $('lock-cancel').onclick = () => G.closePanel();
    $('code-cancel').onclick = () => G.closePanel();
    document.querySelectorAll('.book-tabs [data-tab]').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.tab; this.renderBook(); }));
    const vol = $('set-volume'), sens = $('set-sens'), q = $('set-quality');
    vol.oninput = () => G.applySettings({ volume: +vol.value });
    sens.oninput = () => G.applySettings({ sens: +sens.value });
    q.onchange = () => G.applySettings({ quality: q.value });
  }

  show(id) {
    if (id !== 'ov-resume') $('ov-resume').classList.add('hidden');
    $(id).classList.remove('hidden');
  }
  hide(id) { $(id).classList.add('hidden'); }
  isOpen(id) { return !$(id).classList.contains('hidden'); }
  openSettings() {
    const s = this.G.settings;
    $('set-volume').value = s.volume; $('set-sens').value = s.sens; $('set-quality').value = s.quality;
    this.show('ov-settings');
  }
  loading(p, text) {
    $('load-bar').style.width = Math.round(p * 100) + '%';
    if (text) $('load-text').textContent = text;
  }

  // ---------------- HUD ----------------
  hud(on) {
    $('hud').classList.toggle('hidden', !on);
    $('touch').classList.toggle('hidden', !on || !this.G.input.touchMode);
    document.body.classList.toggle('touch', this.G.input.touchMode);
  }
  timer(sec, distM) {
    const el = $('timer');
    el.textContent = fmtTime(Math.ceil(sec));
    el.classList.toggle('warn', sec <= 120 && sec > 60);
    el.classList.toggle('crit', sec <= 60);
    $('dist').textContent = distM >= 1000 ? (distM / 1000).toFixed(2) + ' км' : Math.max(0, Math.round(distM)) + ' м';
    const bt = $('book-timer');
    bt.textContent = fmtTime(Math.ceil(sec));
    bt.classList.toggle('crit', sec <= 60);
  }
  penalty() {
    const p = $('penalty');
    p.textContent = '−0:30';
    p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
  }
  goals(state) {
    const items = [
      ['Дверь в вагон 2 — щиток с проводами', state.door1],
      ['Дверь в кабину — замок у двери', state.door2],
      ['Остановить поезд — пульт в кабине', state.stopped],
    ];
    let cur = false;
    $('goals').innerHTML = items.map(([t, done]) => {
      const c = !done && !cur ? (cur = true, 'cur') : '';
      return `<li class="${done ? 'done' : c}">${t}</li>`;
    }).join('');
  }
  setPrompt(text) {
    const el = $('prompt'), btn = $('tb-act');
    if (!text) { el.textContent = ''; $('cross').classList.remove('on'); btn.classList.remove('ready'); btn.innerHTML = '<span>Действие</span>'; return; }
    el.innerHTML = this.G.input.touchMode ? text : `<kbd>E</kbd>${text}`;
    $('cross').classList.add('on');
    btn.classList.add('ready');
    btn.innerHTML = `<span>${text.length > 22 ? text.slice(0, 20) + '…' : text}</span>`;
  }
  msg(text, kind = '', dur = 3.2) {
    const box = $('msg');
    const d = document.createElement('div');
    d.className = 'msg ' + kind;
    d.innerHTML = text;
    box.appendChild(d);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => d.classList.add('out'), dur * 1000);
    setTimeout(() => d.remove(), dur * 1000 + 700);
  }
  radio(text, dur = 3.5, who = '📻 Диспетчер') {
    $('radio-sub').innerHTML = `<b>${who}:</b> ${text}`;
    clearTimeout(this.subT);
    this.subT = setTimeout(() => { $('radio-sub').innerHTML = ''; }, dur * 1000);
  }
  inv(items) {
    $('inv').innerHTML = items.map((k) => `<div class="inv-item" title="${ITEMS[k].name}">${ITEM_ICON[k]}<small>${ITEMS[k].name.toLowerCase()}</small></div>`).join('');
  }
  red(v) { $('redpulse').style.opacity = v.toFixed(2); }
  frost(v) { $('frost').style.opacity = v.toFixed(2); }
  flash() { const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
  fade(on) { $('fade').classList.toggle('on', on); }
  bars(on) { $('bars').classList.toggle('on', on); }
  introText(title, sub) {
    if (title !== undefined) { $('intro-title').textContent = title; $('intro-title').classList.toggle('on', !!title); }
    if (sub !== undefined) $('intro-sub').innerHTML = sub;
  }

  // ---------------- книга ----------------
  openBook() { this.renderBook(); this.show('ov-book'); }
  renderBook() {
    const S = this.G.gs;
    document.querySelectorAll('.book-tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    let h = '';
    const t = this.tab;
    if (t === 'rules') {
      h = `<h4>Как прочитать любой код поезда</h4>
        <p>Все коды зашифрованы, чтобы их не разгадали шпионы. Каждое слово переведено в числа по алфавиту (вкладка «Алфавиты»), числа записаны в матрицу <b>по строкам</b> и умножены на ключ:</p>
        <div class="rule">ШИФР = СЛОВО · K &nbsp;&nbsp;⇒&nbsp;&nbsp; <b>СЛОВО = ШИФР · K⁻¹</b></div>
        <p>Умножай <b>справа</b>: каждую строку шифра на матрицу K⁻¹. Получишь номера букв — читай слово по строкам.</p>
        <p>Шифр в <b>2 столбца</b> — ключ K₂⁻¹. Шифр в <b>3 столбца</b> — ключ K₃⁻¹ (там дроби ⅓ — в конце выйдут целые числа).</p>
        <p>У каждого шифра указано, по какому алфавиту читать. Все три шифра — на вкладке «Шифры»: их можно решать одновременно, разделив работу.</p>
        <p class="small-note">Ошибка у двери или пульта разгоняет поезд: минус 30 секунд.</p>`;
    } else if (t === 'ciphers') {
      h = '<h4>Шифры поезда</h4>' + Object.entries(PUZZLES).map(([id, p]) => {
        const solved = S.solved[id];
        const alpha = p.alpha === 'ru' ? 'русский алфавит (А=1 … Я=33)' : 'английский алфавит (A=1 … Z=26, _=27)';
        return `<div class="cipher-card ${solved ? 'solved' : ''}">
          <div class="ct">${p.title}</div>${matrixHTML(p.cipher)}
          <div class="cw">${p.what}</div>
          <div class="ca">${alpha} · ключ ${p.key === 'K2' ? 'K₂⁻¹' : 'K₃⁻¹'}</div>
          ${solved ? `<div class="sv">✓ ${p.word}</div>` : ''}
        </div>`;
      }).join('');
    } else if (t === 'keys') {
      h = `<h4>Обратные ключи</h4>
        <div class="keys-grid"><span><span class="kl">K₂⁻¹ =</span>${matrixHTML(K2INV)}</span><span><span class="kl">K₃⁻¹ =</span>${matrixHTML(K3INV_ADJ, '⅓')}</span></div>
        <p>Пример для шифра в 2 столбца: строка (a b) · K₂⁻¹ = (a − b, −a + 2b).</p>`;
    } else if (t === 'abc') {
      const grid = (al, from) => `<div class="abc">${[...al].map((c, i) => `<span>${c} <small>= ${i + from}</small></span>`).join('')}</div>`;
      h = `<div class="abc-title">Русский алфавит</div>${grid(RU, 1)}<div class="abc-title">Английский алфавит (и знак _)</div>${grid(EN, 1)}`;
    } else if (t === 'draft') {
      h = `<textarea id="draft" placeholder="Черновик: считай здесь. Например: 22 − 14 = 8 → …">${esc(S.draft || '')}</textarea>`;
    }
    $('book-page').innerHTML = h;
    const dr = $('draft');
    if (dr) {
      dr.addEventListener('input', () => { S.draft = dr.value; });
      dr.addEventListener('keydown', (e) => { if (e.code !== 'Escape' && e.code !== 'Tab') e.stopPropagation(); });
      dr.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }
  }

  // ---------------- щиток проводов ----------------
  openWires(cut, onCut) {
    $('wires').innerHTML = WIRES.map((w) => `<button class="wire ${cut.includes(w.id) ? 'cut' : ''}" data-w="${w.id}"><i style="background:${w.color}"></i><span>${w.name}</span></button>`).join('');
    $('wires').querySelectorAll('.wire').forEach((b) => b.addEventListener('click', () => onCut(b.dataset.w, b)));
    this.show('ov-wires');
  }
  shake(id) { const el = $(id).firstElementChild; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  // ---------------- замок с предметами ----------------
  openLock(items, onUse) {
    const box = $('lock-items');
    box.innerHTML = items.length
      ? items.map((k) => `<button class="item-btn" data-k="${k}"><b>${ITEM_ICON[k]}</b>${ITEMS[k].name}</button>`).join('')
      : '<div class="empty">Тебе нечего приложить к замку. Обыщи служебный вагон.</div>';
    box.querySelectorAll('.item-btn').forEach((b) => b.addEventListener('click', () => onUse(b.dataset.k)));
    this.show('ov-lock');
  }

  // ---------------- кодовая панель ----------------
  openCode(len, onSubmit) {
    this.code = { len, val: '', onSubmit, busy: false };
    const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
    $('code-kbd').innerHTML = rows.map((r, i) => `<div class="row">${[...r].map((c) => `<button class="key" data-k="${c}">${c}</button>`).join('')}${i === 2 ? '<button class="key wide" data-k="DEL">⌫</button><button class="key wide ok" data-k="OK">ОК</button>' : ''}</div>`).join('');
    $('code-kbd').querySelectorAll('.key').forEach((b) => b.addEventListener('click', () => this.codeKey(b.dataset.k)));
    $('code-hint').textContent = 'Введи код латиницей';
    $('ov-code').firstElementChild.classList.remove('shake', 'ok');
    this.renderCode();
    this.show('ov-code');
  }
  codeKey(k) {
    const c = this.code; if (!c || c.busy) return;
    this.G.sfx.click(0.25);
    if (k === 'DEL') c.val = c.val.slice(0, -1);
    else if (k === 'OK') { if (c.val.length === c.len) c.onSubmit(c.val); else $('code-hint').textContent = `Нужно ${c.len} букв`; }
    else if (c.val.length < c.len) c.val += k;
    this.renderCode();
  }
  renderCode() {
    const c = this.code;
    $('code-slots').innerHTML = Array.from({ length: c.len }, (_, i) => `<div class="slot ${i === c.val.length ? 'cur' : ''}">${c.val[i] || ''}</div>`).join('');
  }
  codeResult(ok) {
    const box = $('ov-code').firstElementChild;
    box.classList.remove('shake'); void box.offsetWidth;
    if (ok) { box.classList.add('ok'); this.code.busy = true; $('code-hint').textContent = 'Код принят!'; }
    else { box.classList.add('shake'); $('code-hint').textContent = 'Неверный код! Минус 30 секунд.'; this.code.val = ''; this.renderCode(); }
  }
  codeKeyEvent(e) {
    if (!this.code) return false;
    if (e.code === 'Escape') { this.G.closePanel(); return true; }
    if (e.code === 'Tab') { this.G.openBook(true); return true; }
    if (e.code === 'Backspace') { this.codeKey('DEL'); return true; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { this.codeKey('OK'); return true; }
    const m = /^Key([A-Z])$/.exec(e.code);
    if (m) { this.codeKey(m[1]); return true; }
    return true;
  }

  // ---------------- концовки ----------------
  end(win, stats, stopDist = 0) {
    const p = $('ov-end').firstElementChild;
    p.classList.toggle('lose', !win);
    $('end-title').textContent = win ? 'ПОЕЗД ОСТАНОВЛЕН' : 'КРУШЕНИЕ';
    const where = stopDist < 40 ? 'в нескольких метрах от ледяной глыбы' : stopDist < 1000 ? `в ${Math.round(stopDist)} метрах от ледяной глыбы` : `за ${(stopDist / 1000).toFixed(1).replace('.', ',')} км до ледяной глыбы`;
    $('end-text').textContent = win
      ? `Колёса визжат, состав вздрагивает и замирает ${where}. Тишина. Только рация шипит — диспетчер больше не смеётся.`
      : 'Поезд на полном ходу влетел в ледяную глыбу. Шифры остались нерешёнными. Попробуй ещё раз — книга никуда не денется.';
    $('end-stats').innerHTML = stats.map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join('');
    this.show('ov-end');
  }
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
