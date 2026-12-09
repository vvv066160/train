// Шифры, записки, предметы, реплики диспетчера.
// Схема: буквы → числа по алфавиту, записываются в матрицу ПО СТРОКАМ,
//   ШИФР = СЛОВО · K   =>   СЛОВО = ШИФР · K⁻¹
// Шифр в 2 столбца расшифровывается ключом K₂⁻¹ (2×2), в 3 столбца — K₃⁻¹ (3×3).

export const RU = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'; // А=1 … Я=33 (с Ё)
export const EN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ_';      // A=1 … Z=26, _=27

export const K2 = [[2, 1], [1, 1]];
export const K3 = [[1, 0, 2], [0, 1, 1], [1, 1, 0]];
export const K2INV = [[1, -1], [-1, 2]];
export const K3INV_ADJ = [[1, -2, 2], [-1, 2, 1], [1, 1, -1]]; // K3⁻¹ = ⅓ · это

// Порядок — от хвоста поезда к кабине
export const PUZZLES = {
  padlock: {
    word: 'МЕТЕЛЬ', alpha: 'ru', key: 'K3',
    cipher: [[34, 26, 34], [36, 43, 25]],
    title: 'Дверь в вагон 4', what: 'Кодовое слово навесного замка',
    goal: 'Дверь в вагон 4 — кодовый замок',
  },
  breaker: {
    word: 'СЕМЬ', alpha: 'ru', key: 'K2', answer: 7,
    cipher: [[44, 25], [58, 44]],
    title: 'Дверь в вагон 3', what: 'Какой рубильник опустить (номер — словом)',
    goal: 'Дверь в вагон 3 — щиток рубильников',
  },
  wire: {
    word: 'ЖЕЛТЫЙ', alpha: 'ru', key: 'K2',
    cipher: [[22, 14], [46, 33], [69, 40]],
    title: 'Дверь в вагон 2', what: 'Какой провод перерезать',
    goal: 'Дверь в вагон 2 — щиток проводов',
  },
  card: {
    word: 'KEY_CARD', alpha: 'en', key: 'K2',
    cipher: [[27, 16], [77, 52], [7, 4], [40, 22]],
    title: 'Дверь в кабину', what: 'Чем открыть дверь в кабину',
    goal: 'Дверь в кабину — замок с предметами',
  },
  stop: {
    word: 'EMERGENCY', alpha: 'en', key: 'K3',
    cipher: [[10, 18, 23], [23, 12, 43], [39, 28, 31]],
    title: 'Пульт машиниста', what: 'Код экстренного тормоза',
    goal: 'Остановить поезд — пульт в кабине',
  },
};
export const PUZZLE_ORDER = ['padlock', 'breaker', 'wire', 'card', 'stop'];

export const KEY_NOTES = {
  K2: { label: 'K₂⁻¹', size: '2×2', for: 'шифров в 2 столбца', matrix: K2INV, factor: null },
  K3: { label: 'K₃⁻¹', size: '3×3', for: 'шифров в 3 столбца', matrix: K3INV_ADJ, factor: '⅓' },
};

// В каких вагонах может лежать каждая записка (5 — хвост, 3 — пассажирский)
export const NOTE_CARS = {
  padlock: [5], K3: [5],
  breaker: [5, 4], K2: [5, 4],
  wire: [4, 3], card: [4, 3], stop: [5, 4, 3],
};

export const WIRES = [
  { id: 'red', name: 'красный', color: '#d0312d' },
  { id: 'blue', name: 'синий', color: '#2f64d6' },
  { id: 'green', name: 'зелёный', color: '#2f9a45' },
  { id: 'yellow', name: 'жёлтый', color: '#f2c81e' },
  { id: 'white', name: 'белый', color: '#e8e8e2' },
  { id: 'black', name: 'чёрный', color: '#1b1b1b' },
  { id: 'orange', name: 'оранжевый', color: '#f07d1a' },
  { id: 'purple', name: 'фиолетовый', color: '#8a3fc4' },
  { id: 'brown', name: 'коричневый', color: '#7a4a24' },
  { id: 'grey', name: 'серый', color: '#8c8f94' },
];
export const RIGHT_WIRE = 'yellow';
export const BREAKERS = 10;

export const ITEMS = {
  key: { name: 'Ключ', icon: '🗝', desc: 'Обычный железный ключ.' },
  card: { name: 'Ключ-карта', icon: '💳', desc: 'Пластиковая карта с чипом.' },
  token: { name: 'Жетон', icon: '🔘', desc: 'Латунный жетон с дыркой.' },
  ticket: { name: 'Билет', icon: '🎫', desc: 'Проездной билет, пробитый компостером.' },
  coin: { name: 'Монета', icon: '🪙', desc: 'Старая монета, 5 рублей.' },
  clip: { name: 'Скрепка', icon: '📎', desc: 'Канцелярская скрепка — можно поковырять в замке.' },
};
export const RIGHT_ITEM = 'card';

export const ALPHA_OF = { ru: RU, en: EN };

export function encode(word, K, alpha) {
  const n = K.length;
  const nums = [...word].map((ch) => alpha.indexOf(ch) + 1);
  const rows = [];
  for (let i = 0; i < nums.length; i += n) rows.push(nums.slice(i, i + n));
  return rows.map((r) => K[0].map((_, j) => r.reduce((s, v, k) => s + v * K[k][j], 0)));
}

export function selfCheck() {
  const keys = { K2, K3 };
  let ok = true;
  for (const [id, p] of Object.entries(PUZZLES)) {
    const enc = encode(p.word, keys[p.key], ALPHA_OF[p.alpha]);
    if (JSON.stringify(enc) !== JSON.stringify(p.cipher)) { console.error('Шифр не сходится:', id, enc); ok = false; }
    if (p.cipher[0].length !== keys[p.key].length) { console.error('Ключ не подходит по размеру:', id); ok = false; }
  }
  return ok;
}

export function matrixHTML(m, factor = null, cls = '') {
  const cols = m[0].length;
  const cells = m.flat().map((v) => `<span>${String(v).replace('-', '−')}</span>`).join('');
  const f = factor ? `<span class="mx-factor">${factor}&nbsp;·</span>` : '';
  return `<span class="mx ${cls}">${f}<span class="mx-body" style="--cols:${cols}">${cells}</span></span>`;
}

// Реплики диспетчера по рации: [секунд осталось, текст]
export const RADIO_TIMED = [
  [232, 'Четыре минуты, умник. Потом — лёд. Бум!'],
  [180, 'Три минуты. Шпионы до тебя тоже думали, что умные.'],
  [120, 'Две минуты! Глыбу уже видно из кабины.'],
  [60, 'Минута. Можешь начинать молиться.'],
  [30, 'Тридцать секунд!'],
  [10, 'Десять секунд, лох!'],
];
export const RADIO = {
  wrongCode: ['Неверный код! Минус тридцать секунд.', 'Мимо! Лёд всё ближе.'],
  wrongBreaker: ['Ха! Не тот рубильник! Поезд только разогнался.', 'Искры — красиво. Минус тридцать секунд!'],
  wrongWire: ['Не тот провод! Тик-так.', 'Перебором решил? Не выйдет!'],
  wrongItem: ['Этим дверь не открыть, гений.', 'Не то! Тик-так, тик-так.'],
  open: ['Хм. Повезло. Дальше будет сложнее.', 'Думаешь, самый умный?', 'Ещё один вагон… ничего, не успеешь.'],
  door21: ['Стой! Не входи в кабину!..'],
  win: ['Что?! Как ты… Нет!'],
};
