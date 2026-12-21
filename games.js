// Regras dos jogos. TUDO é sorteado aqui, no servidor, com RNG criptográfico.
const crypto = require('crypto');

const rnd = () => crypto.randomInt(0, 2 ** 40) / 2 ** 40; // [0,1)
const ri = (n) => crypto.randomInt(0, n); // inteiro [0,n)

// Personagens do gacha (nome, estrelas)
const CH = [
  ['Zhongli', 5], ['Furina', 5], ['Neuvillette', 5], ['Navia', 5], ['Nahida', 5],
  ['Raiden Shogun', 5], ['Arlecchino', 5], ['Yae Miko', 5], ['Tartaglia', 5],
  ['Aloy', 4], ['Sayu', 4], ['Chongyun', 4], ['Yun Jin', 4], ['Wanderer', 4],
];

// Sorteia n posições distintas entre 0 e size-1
function pickSet(n, size) {
  const s = new Set();
  while (s.size < n) s.add(ri(size));
  return [...s];
}

// ---- Minas: multiplicador a cada acerto (margem da casa de 3%)
const minesStep = (m, opened, bombs) => m * 0.97 * (25 - opened) / (25 - bombs - opened);

// ---- Gacha: 5★ paga 8x, 4★ paga 2x, 3★ nada. Pity no giro 40.
function gachaPull(pity) {
  pity += 1;
  const r = rnd();
  const st = pity >= 40 || r < 0.05 ? 5 : r < 0.30 ? 4 : 3;
  if (st === 5) pity = 0;
  if (st === 3) return { pity, r: 3, mult: 0 };
  const pool = CH.filter((c) => c[1] === st);
  return { pity, r: st, name: pool[ri(pool.length)][0], mult: st === 5 ? 8 : 2 };
}

// ---- Roleta Elemental
const wheelSpin = () => ri(4);
const WHEEL_MULT = 3.8;

// ---- Crash: m(t) = e^(0.1 t). Ponto de queda com margem da casa de 4%.
const CRASH_RATE = 0.1;
const crashAt = (t) => Math.exp(CRASH_RATE * t);
const crashPoint = () => Math.max(1, Math.min(100, 0.96 / (1 - rnd())));

// ---- Slots (6 personagens)
function slotsSpin() {
  const fin = [ri(6), ri(6), ri(6)];
  const u = new Set(fin).size;
  return { fin, mult: u === 1 ? 10 : u === 2 ? 1.5 : 0 };
}

// ---- Blackjack (baralho infinito)
const card = () => 1 + ri(13);
function hand(h) {
  let s = 0, a = 0;
  for (const c of h) { s += c === 1 ? 11 : Math.min(c, 10); if (c === 1) a++; }
  while (s > 21 && a) { s -= 10; a--; }
  return s;
}
function bjSettle(s) {
  const p = hand(s.p);
  if (p <= 21) while (hand(s.d) < 17) s.d.push(card());
  const d = hand(s.d), nat = s.p.length === 2 && p === 21;
  if (p > 21) return { res: 'bust', payout: 0 };
  if (d > 21 || p > d) return nat ? { res: 'bj', payout: Math.floor(s.bet * 2.5) } : { res: 'win', payout: s.bet * 2 };
  if (p === d) return { res: 'push', payout: s.bet };
  return { res: 'lose', payout: 0 };
}

// ---- Dados (1..100), margem de 3%
function diceChance(t, dir) { return dir === 'u' ? t - 1 : 100 - t; }
function dice(t, dir) {
  const roll = 1 + ri(100);
  const win = dir === 'u' ? roll < t : roll > t;
  return { roll, win, mult: win ? 97 / diceChance(t, dir) : 0 };
}

// ---- Plinko (8 fileiras, 9 casas)
const PLINKO = [9, 2.5, 1.4, 0.7, 0.3, 0.7, 1.4, 2.5, 9];
function plinko() {
  const path = Array.from({ length: 8 }, () => ri(2));
  const k = path.reduce((a, b) => a + b, 0);
  return { path, k, mult: PLINKO[k] };
}

// ---- Raspadinha: 18% de chance de 3 iguais
const SCRATCH = [2, 2, 2, 5, 5, 20];
function scratch() {
  const cnt = Array(6).fill(0), cells = [];
  let win = -1;
  if (rnd() < 0.18) {
    const x = rnd();
    win = x < 0.6 ? ri(3) : x < 0.9 ? 3 + ri(2) : 5;
    cnt[win] = 3;
    for (let i = 0; i < 3; i++) cells.push(win);
  }
  while (cells.length < 9) { const s = ri(6); if (cnt[s] < 2) { cnt[s]++; cells.push(s); } }
  for (let i = cells.length - 1; i > 0; i--) { const j = ri(i + 1); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  return { cells, mult: win < 0 ? 0 : SCRATCH[win] };
}

module.exports = {
  rnd, ri, pickSet, minesStep, gachaPull, wheelSpin, WHEEL_MULT, crashAt, crashPoint,
  slotsSpin, card, hand, bjSettle, diceChance, dice, plinko, scratch,
};
