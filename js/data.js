// Шифры, книга, реплики диспетчера.
// Схема (как в «Обратной матрице»): буквы → числа по алфавиту, записываются в матрицу ПО СТРОКАМ,
//   ШИФР = СЛОВО · K   =>   СЛОВО = ШИФР · K⁻¹

export const RU = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'; // А=1 … Я=33 (с Ё)
export const EN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ_';      // A=1 … Z=26, _=27

export const K2 = [[2, 1], [1, 1]];
export const K3 = [[1, 0, 2], [0, 1, 1], [1, 1, 0]];
export const K2INV = [[1, -1], [-1, 2]];
export const K3INV_ADJ = [[1, -2, 2], [-1, 2, 1], [1, 1, -1]]; // K3⁻¹ = ⅓ · это

export const PUZZLES = {
  wire: {
    word: 'ЖЕЛТЫЙ', alpha: 'ru', key: 'K2',
    cipher: [[22, 14], [46, 33], [69, 40]],
    title: 'Шифр 1 · Дверь в вагон 2',
    what: 'Какой провод перерезать в щитке у двери',
  },
  card: {
    word: 'KEY_CARD', alpha: 'en', key: 'K2',
    cipher: [[27, 16], [77, 52], [7, 4], [40, 22]],
    title: 'Шифр 2 · Дверь в кабину',
    what: 'Чем открыть дверь в кабину машиниста',
  },
  stop: {
    word: 'EMERGENCY', alpha: 'en', key: 'K3',
    cipher: [[10, 18, 23], [23, 12, 43], [39, 28, 31]],
    title: 'Шифр 3 · Пульт машиниста',
    what: 'Код экстренной остановки поезда',
  },
};

export const WIRES = [
  { id: 'red', name: 'красный', color: '#d0312d' },
  { id: 'blue', name: 'синий', color: '#2f64d6' },
  { id: 'green', name: 'зелёный', color: '#2f9a45' },
  { id: 'yellow', name: 'жёлтый', color: '#f2c81e' },
  { id: 'white', name: 'белый', color: '#e8e8e2' },
  { id: 'black', name: 'чёрный', color: '#1b1b1b' },
];
export const RIGHT_WIRE = 'yellow';

export const ITEMS = {
  key: { name: 'Ключ', desc: 'Обычный железный ключ.' },
  card: { name: 'Ключ-карта', desc: 'Пластиковая карта с чипом. «Служебный доступ».' },
  token: { name: 'Жетон', desc: 'Латунный жетон с дыркой.' },
  ticket: { name: 'Билет', desc: 'Проездной билет, пробитый компостером.' },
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
  [292, 'Пять минут, умник. Потом — лёд. Бум!'],
  [240, 'Четыре минуты. Книжку-то хоть открыл?'],
  [180, 'Три минуты. Шпионы до тебя тоже думали, что умные.'],
  [120, 'Две минуты! Глыбу уже видно из кабины.'],
  [60, 'Минута. Можешь начинать молиться.'],
  [30, 'Тридцать секунд!'],
  [10, 'Десять секунд, лох!'],
];
export const RADIO = {
  wrongWire: ['Ха! Не тот провод! Поезд только разогнался.', 'Искры — красиво. Минус тридцать секунд!'],
  wrongItem: ['Этим дверь не открыть, гений.', 'Не то! Тик-так, тик-так.'],
  wrongCode: ['Неверный код! Минус тридцать секунд.', 'Мимо! Лёд всё ближе.'],
  door1: ['Хм. Повезло. Дальше будет сложнее.'],
  door2: ['Стой! Не входи в кабину!..'],
  win: ['Что?! Как ты… Нет!'],
};
