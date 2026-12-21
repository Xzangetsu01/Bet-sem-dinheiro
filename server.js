const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const db = require('./db');
const G = require('./games');
const football = require('./football');

const PROD = process.env.NODE_ENV === 'production';
const SECRET = process.env.JWT_SECRET || db.meta('secret');
const HOUR = 3600000;

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: '10kb' }), cookieParser());
app.use('/api', rateLimit({ windowMs: 60000, limit: 600, standardHeaders: true, legacyHeaders: false }));
const authLimit = rateLimit({ windowMs: 15 * 60000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Tente mais tarde.' } });

// ---------- helpers ----------
const bad = (m, s = 400) => { const e = new Error(m); e.status = s; throw e; };
const H = (fn) => (req, res) => {
  try { res.json(fn(req)); }
  catch (e) { if (e.status) res.status(e.status).json({ error: e.message }); else { console.error(e); res.status(500).json({ error: 'Erro interno.' }); } }
};
const tr = (fn) => db.transaction(fn)();
const U = db.prepare('SELECT * FROM users WHERE id=?');

// ---- bônus diário, missões e nível (dia = horário de Brasília) ----
const DAILY = [100, 150, 200, 250, 300, 400, 600];
const dayStr = (ms) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
const today = () => dayStr(Date.now()), yday = () => dayStr(Date.now() - 86400000);
const dayStart = (d) => Date.parse(d + 'T03:00:00Z');
const lvOf = (w) => Math.floor(Math.sqrt(w / 150)) + 1;
const EVT = {};
const dailyInfo = (u) => {
  const t = today(), y = yday(), can = u.last_daily !== t;
  const streak = (u.last_daily === t || u.last_daily === y) ? u.streak : 0;
  const next = can ? (u.last_daily === y ? u.streak + 1 : 1) : u.streak, idx = (next - 1) % 7;
  return { can, streak, done: can ? idx : idx + 1, reward: DAILY[idx] };
};

const me = (uid) => {
  const u = U.get(uid);
  return {
    name: u.name, bal: u.bal, wag: u.wag, best: u.best, pity: u.pity, lastTop: u.last_top,
    played: Object.keys(JSON.parse(u.played)), pool: Number(db.meta('pool')), daily: dailyInfo(u),
  };
};
const J = (uid, o = {}) => { const e = EVT[uid]; delete EVT[uid]; return { ...o, me: me(uid), ...(e ? { evt: e } : {}) }; };

function debit(uid, b) {
  if (!db.prepare('UPDATE users SET bal=bal-? WHERE id=? AND bal>=?').run(b, uid, b).changes) bad('Mora insuficiente.');
}
function fin(uid, game, bet, pay) {
  const u = U.get(uid), pl = JSON.parse(u.played);
  pl[game] = 1;
  db.prepare('UPDATE users SET bal=bal+?, wag=wag+?, best=?, played=? WHERE id=?')
    .run(pay, bet, Math.max(u.best, pay - bet), JSON.stringify(pl), uid);
  db.prepare('INSERT INTO tx(uid,game,bet,payout,ts) VALUES(?,?,?,?,?)').run(uid, game, bet, pay, Date.now());
  const before = lvOf(u.wag), after = lvOf(u.wag + bet);   // bônus ao subir de nível
  if (after > before) { const bonus = 50 * after; db.prepare('UPDATE users SET bal=bal+? WHERE id=?').run(bonus, uid); EVT[uid] = { lv: after, bonus }; }
}
const getBet = (r) => {
  const b = r.body.bet;
  if (!Number.isSafeInteger(b) || b < 1 || b > 1e9) bad('Aposta inválida.');
  return b;
};
const getR = (uid, g) => { const r = db.prepare('SELECT state FROM rounds WHERE uid=? AND game=?').get(uid, g); return r && JSON.parse(r.state); };
const setR = (uid, g, s) => db.prepare('INSERT OR REPLACE INTO rounds(uid,game,state) VALUES(?,?,?)').run(uid, g, JSON.stringify(s));
const delR = (uid, g) => db.prepare('DELETE FROM rounds WHERE uid=? AND game=?').run(uid, g);

// ---------- rodadas em andamento ----------
const minesView = (s) => ({ bet: s.bet, n: s.n, rev: s.rev, m: s.m });
const bjView = (s, over) => ({ bet: s.bet, p: s.p, d: over ? s.d : [s.d[0], 0], over: !!over });

function crashSync(uid) {
  const s = getR(uid, 'crash');
  if (s && !s.done && G.crashAt((Date.now() - s.start) / 1000) >= s.cp) {
    fin(uid, 'Crash', s.bet, 0); s.done = true; setR(uid, 'crash', s);
  }
  return getR(uid, 'crash');
}
function active(uid) {
  const o = {};
  const m = getR(uid, 'mines'); if (m) o.mines = minesView(m);
  const b = getR(uid, 'bj'); if (b) o.bj = bjView(b, false);
  const s = getR(uid, 'scratch'); if (s) o.scratch = { bet: s.bet, cells: s.cells };
  const h = getR(uid, 'hilo'); if (h) o.hilo = hlView(h);
  const w = getR(uid, 'tower'); if (w) o.tower = twView(w);
  const c = crashSync(uid);
  if (c) {
    if (c.done) { o.crash = { done: true, cp: c.cp, bet: c.bet }; delR(uid, 'crash'); }
    else o.crash = { bet: c.bet, el: (Date.now() - c.start) / 1000 };
  }
  return o;
}

// ---------- autenticação ----------
const setCookie = (res, id) => res.cookie('t', jwt.sign({ id }, SECRET, { expiresIn: '30d' }),
  { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 30 * 24 * HOUR });

app.post('/api/register', authLimit, (req, res) => {
  const { user, pass, ack } = req.body || {};
  if (typeof user !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(user)) return res.status(400).json({ error: 'Usuário: 3 a 20 letras, números ou _.' });
  if (typeof pass !== 'string' || pass.length < 6 || pass.length > 72) return res.status(400).json({ error: 'Senha: 6 a 72 caracteres.' });
  if (ack !== true) return res.status(400).json({ error: 'Confirme que tem 18+ anos e que entende que é só Mora fictícia.' });
  try {
    const id = db.prepare('INSERT INTO users(name,hash,created) VALUES(?,?,?)').run(user, bcrypt.hashSync(pass, 10), Date.now()).lastInsertRowid;
    setCookie(res, Number(id));
    res.json(J(Number(id), { active: {} }));
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'Esse nome já está em uso.' });
    console.error(e); res.status(500).json({ error: 'Erro interno.' });
  }
});
app.post('/api/login', authLimit, (req, res) => {
  const { user, pass } = req.body || {};
  const u = typeof user === 'string' ? db.prepare('SELECT * FROM users WHERE name=?').get(user) : null;
  if (!u || typeof pass !== 'string' || !bcrypt.compareSync(pass, u.hash)) return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
  setCookie(res, u.id);
  res.json(J(u.id, { active: active(u.id) }));
});
app.post('/api/logout', (req, res) => { res.clearCookie('t'); res.json({ ok: true }); });

const A = express.Router();
A.use((req, res, next) => {
  try { const p = jwt.verify(req.cookies.t, SECRET); if (!U.get(p.id)) throw 0; req.uid = p.id; next(); }
  catch (e) { res.status(401).json({ error: 'Faça login.' }); }
});
app.use('/api', A);

A.get('/me', H((r) => J(r.uid, { active: active(r.uid) })));
A.get('/history', H((r) => ({ rows: db.prepare('SELECT game,bet,payout,ts FROM tx WHERE uid=? ORDER BY id DESC LIMIT 30').all(r.uid) })));
A.get('/leaderboard', H(() => ({
  bal: db.prepare('SELECT name,bal AS v FROM users ORDER BY bal DESC LIMIT 10').all(),
  best: db.prepare('SELECT name,best AS v FROM users ORDER BY best DESC LIMIT 10').all(),
})));

// ---------- recarga grátis (30 a 400 Mora por hora) ----------
A.post('/topup', H((r) => tr(() => {
  const q = r.body.amount, u = U.get(r.uid);
  if (!Number.isInteger(q) || q < 30 || q > 400) bad('Escolha de 30 a 400 Mora.');
  const left = u.last_top + HOUR - Date.now();
  if (left > 0) bad(`Volte em ${Math.ceil(left / 60000)} min.`);
  const pool = Number(db.meta('pool'));
  if (pool < q) bad('O cofre global acabou!');
  db.prepare('UPDATE users SET bal=bal+?, last_top=? WHERE id=?').run(q, Date.now(), r.uid);
  db.prepare('UPDATE meta SET v=? WHERE k=?').run(String(pool - q), 'pool');
  return J(r.uid, { amount: q });
})));

// ---------- MINAS ----------
const cashMines = (uid, s) => {
  const pay = Math.floor(s.bet * s.m);
  fin(uid, 'Minas', s.bet, pay); delR(uid, 'mines');
  return J(uid, { over: true, bomb: s.bomb, rev: s.rev, bet: s.bet, payout: pay });
};
A.post('/mines/start', H((r) => tr(() => {
  const b = getBet(r), n = r.body.n;
  if (!Number.isInteger(n) || n < 1 || n > 20) bad('Quantidade de slimes inválida.');
  if (getR(r.uid, 'mines')) bad('Você já tem uma rodada em andamento.');
  debit(r.uid, b);
  const s = { bet: b, n, bomb: G.pickSet(n, 25), rev: [], m: 1 };
  setR(r.uid, 'mines', s);
  return J(r.uid, { round: minesView(s) });
})));
A.post('/mines/pick', H((r) => tr(() => {
  const s = getR(r.uid, 'mines'), i = r.body.i;
  if (!s) bad('Nenhuma rodada ativa.');
  if (!Number.isInteger(i) || i < 0 || i > 24 || s.rev.includes(i)) bad('Casa inválida.');
  if (s.bomb.includes(i)) {
    fin(r.uid, 'Minas', s.bet, 0); delR(r.uid, 'mines');
    return J(r.uid, { over: true, hit: i, bomb: s.bomb, rev: s.rev, bet: s.bet, payout: 0 });
  }
  s.m = G.minesStep(s.m, s.rev.length, s.n); s.rev.push(i);
  if (s.rev.length === 25 - s.n) return cashMines(r.uid, s);
  setR(r.uid, 'mines', s);
  return J(r.uid, { round: minesView(s) });
})));
A.post('/mines/cash', H((r) => tr(() => {
  const s = getR(r.uid, 'mines');
  if (!s) bad('Nenhuma rodada ativa.');
  if (!s.rev.length) bad('Abra ao menos uma casa antes de sacar.');
  return cashMines(r.uid, s);
})));

// ---------- GACHA ----------
A.post('/gacha/pull', H((r) => tr(() => {
  const n = r.body.n;
  if (n !== 1 && n !== 10) bad('Giros inválidos.');
  const cost = 160 * n;
  debit(r.uid, cost);
  let pity = U.get(r.uid).pity, total = 0;
  const pulls = [];
  for (let i = 0; i < n; i++) {
    const p = G.gachaPull(pity); pity = p.pity; total += 160 * p.mult;
    pulls.push(p.r === 3 ? { r: 3 } : { r: p.r, name: p.name });
  }
  db.prepare('UPDATE users SET pity=? WHERE id=?').run(pity, r.uid);
  fin(r.uid, 'Giro', cost, total);
  return J(r.uid, { pulls, bet: cost, payout: total });
})));

// ---------- ROLETA ----------
A.post('/wheel/spin', H((r) => tr(() => {
  const b = getBet(r), pick = r.body.pick;
  if (!Number.isInteger(pick) || pick < 0 || pick > 3) bad('Elemento inválido.');
  debit(r.uid, b);
  const res = G.wheelSpin(), pay = res === pick ? Math.floor(b * G.WHEEL_MULT) : 0;
  fin(r.uid, 'Roleta', b, pay);
  return J(r.uid, { res, bet: b, payout: pay });
})));

// ---------- CRASH ----------
A.post('/crash/start', H((r) => tr(() => {
  const b = getBet(r), c = crashSync(r.uid);
  if (c && !c.done) bad('Você já tem um voo em andamento.');
  debit(r.uid, b);
  setR(r.uid, 'crash', { bet: b, cp: G.crashPoint(), start: Date.now() });
  return J(r.uid, { crash: { bet: b, el: 0 } });
})));
A.get('/crash/status', H((r) => tr(() => ({ crash: active(r.uid).crash || null }))));
A.post('/crash/cash', H((r) => tr(() => {
  const s = crashSync(r.uid);
  if (!s) bad('Nenhum voo ativo.');
  if (s.done) { delR(r.uid, 'crash'); return J(r.uid, { crashed: true, cp: s.cp, bet: s.bet, payout: 0 }); }
  const m = G.crashAt((Date.now() - s.start) / 1000), pay = Math.floor(s.bet * m);
  fin(r.uid, 'Crash', s.bet, pay); delR(r.uid, 'crash');
  return J(r.uid, { m, bet: s.bet, payout: pay });
})));

// ---------- SLOTS ----------
A.post('/slots/spin', H((r) => tr(() => {
  const b = getBet(r);
  debit(r.uid, b);
  const s = G.slotsSpin(), pay = Math.floor(b * s.mult);
  fin(r.uid, 'Slots', b, pay);
  return J(r.uid, { fin: s.fin, bet: b, payout: pay });
})));

// ---------- BLACKJACK ----------
const bjEnd = (uid, s) => {
  const o = G.bjSettle(s);
  fin(uid, 'Blackjack', s.bet, o.payout); delR(uid, 'bj');
  return J(uid, { ...bjView(s, true), res: o.res, payout: o.payout });
};
A.post('/bj/deal', H((r) => tr(() => {
  const b = getBet(r);
  if (getR(r.uid, 'bj')) bad('Você já tem uma mão em andamento.');
  debit(r.uid, b);
  const s = { bet: b, p: [G.card(), G.card()], d: [G.card(), G.card()] };
  if (G.hand(s.p) === 21) return bjEnd(r.uid, s);
  setR(r.uid, 'bj', s);
  return J(r.uid, { round: bjView(s, false) });
})));
A.post('/bj/hit', H((r) => tr(() => {
  const s = getR(r.uid, 'bj');
  if (!s) bad('Nenhuma mão ativa.');
  s.p.push(G.card());
  if (G.hand(s.p) >= 21) return bjEnd(r.uid, s);
  setR(r.uid, 'bj', s);
  return J(r.uid, { round: bjView(s, false) });
})));
A.post('/bj/stand', H((r) => tr(() => {
  const s = getR(r.uid, 'bj');
  if (!s) bad('Nenhuma mão ativa.');
  return bjEnd(r.uid, s);
})));

// ---------- DADOS ----------
A.post('/dice/roll', H((r) => tr(() => {
  const b = getBet(r), t = r.body.t, dir = r.body.dir;
  if (!Number.isInteger(t) || t < 5 || t > 95 || (dir !== 'u' && dir !== 'o')) bad('Alvo inválido.');
  debit(r.uid, b);
  const d = G.dice(t, dir), pay = d.win ? Math.floor(b * d.mult) : 0;
  fin(r.uid, 'Dados', b, pay);
  return J(r.uid, { roll: d.roll, win: d.win, bet: b, payout: pay });
})));

// ---------- PLINKO ----------
A.post('/plinko/drop', H((r) => tr(() => {
  const b = getBet(r);
  debit(r.uid, b);
  const p = G.plinko(), pay = Math.floor(b * p.mult);
  fin(r.uid, 'Plinko', b, pay);
  return J(r.uid, { path: p.path, k: p.k, mult: p.mult, bet: b, payout: pay });
})));

// ---------- RASPADINHA ----------
A.post('/scratch/buy', H((r) => tr(() => {
  const b = getBet(r);
  if (getR(r.uid, 'scratch')) bad('Termine a raspadinha atual primeiro.');
  debit(r.uid, b);
  const s = G.scratch();
  setR(r.uid, 'scratch', { bet: b, cells: s.cells, mult: s.mult });
  return J(r.uid, { card: { bet: b, cells: s.cells } });
})));
A.post('/scratch/finish', H((r) => tr(() => {
  const s = getR(r.uid, 'scratch');
  if (!s) bad('Nenhuma raspadinha ativa.');
  const pay = s.bet * s.mult;
  fin(r.uid, 'Raspadinha', s.bet, pay); delR(r.uid, 'scratch');
  return J(r.uid, { bet: s.bet, payout: pay, mult: s.mult });
})));


// ---------- BÔNUS DIÁRIO ----------
A.post('/daily/claim', H((r) => tr(() => {
  const u = U.get(r.uid);
  if (!dailyInfo(u).can) bad('Você já resgatou o bônus de hoje.');
  const next = u.last_daily === yday() ? u.streak + 1 : 1, rw = DAILY[(next - 1) % 7], pool = Number(db.meta('pool'));
  if (pool < rw) bad('O cofre global acabou!');
  db.prepare('UPDATE users SET bal=bal+?, streak=?, last_daily=? WHERE id=?').run(rw, next, today(), r.uid);
  db.prepare('UPDATE meta SET v=? WHERE k=?').run(String(pool - rw), 'pool');
  return J(r.uid, { reward: rw, streak: next });
})));

// ---------- MISSÕES DO DIA ----------
const MIS = [
  { k: 'plays', t: 'Jogue 10 rodadas', goal: 10, rw: 150 },
  { k: 'games', t: 'Jogue 3 jogos diferentes', goal: 3, rw: 200 },
  { k: 'profit', t: 'Tenha 500 Mora de lucro no dia', goal: 500, rw: 300 },
  { k: 'big', t: 'Ganhe uma jogada de 5× ou mais', goal: 1, rw: 250 },
];
function misProg(uid) {
  const x = db.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT game) g, COALESCE(SUM(payout-bet),0) p,
    COALESCE(SUM(CASE WHEN payout>0 AND payout>=bet*5 THEN 1 ELSE 0 END),0) b FROM tx WHERE uid=? AND ts>=?`).get(uid, dayStart(today()));
  return { plays: x.n, games: x.g, profit: Math.max(0, x.p), big: x.b };
}
A.get('/missions', H((r) => {
  const p = misProg(r.uid), done = new Set(db.prepare('SELECT k FROM claims WHERE uid=? AND day=?').all(r.uid, today()).map((x) => x.k));
  return { list: MIS.map((m) => ({ ...m, p: p[m.k], claimed: done.has(m.k) })) };
}));
A.post('/missions/claim', H((r) => tr(() => {
  const m = MIS.find((x) => x.k === r.body.k);
  if (!m) bad('Missão inválida.');
  if (misProg(r.uid)[m.k] < m.goal) bad('Missão ainda não concluída.');
  if (!db.prepare('INSERT OR IGNORE INTO claims(uid,day,k) VALUES(?,?,?)').run(r.uid, today(), m.k).changes) bad('Missão já resgatada.');
  db.prepare('UPDATE users SET bal=bal+? WHERE id=?').run(m.rw, r.uid);
  return J(r.uid, { reward: m.rw });
})));

// ---------- HI-LO (Carta do Destino) ----------
const hlView = (s) => ({ bet: s.bet, c: s.c, m: s.m, n: s.n });
A.post('/hilo/start', H((r) => tr(() => {
  const b = getBet(r);
  if (getR(r.uid, 'hilo')) bad('Você já tem uma rodada em andamento.');
  debit(r.uid, b);
  const s = { bet: b, c: G.card(), m: 1, n: 0 };
  setR(r.uid, 'hilo', s);
  return J(r.uid, { round: hlView(s) });
})));
A.post('/hilo/guess', H((r) => tr(() => {
  const s = getR(r.uid, 'hilo'), dir = r.body.dir;
  if (!s) bad('Nenhuma rodada ativa.');
  if (dir !== 'h' && dir !== 'l') bad('Escolha inválida.');
  const p = dir === 'h' ? (13 - s.c) / 13 : (s.c - 1) / 13;
  if (p === 0) bad('Impossível nessa carta. Escolha a outra opção.');
  const nx = G.card(), win = dir === 'h' ? nx > s.c : nx < s.c;
  if (!win) { fin(r.uid, 'Hi-Lo', s.bet, 0); delR(r.uid, 'hilo'); return J(r.uid, { over: true, prev: s.c, next: nx, bet: s.bet, payout: 0 }); }
  s.m *= 0.97 / p; s.c = nx; s.n++;
  setR(r.uid, 'hilo', s);
  return J(r.uid, { round: hlView(s), next: nx });
})));
A.post('/hilo/cash', H((r) => tr(() => {
  const s = getR(r.uid, 'hilo');
  if (!s) bad('Nenhuma rodada ativa.');
  if (!s.n) bad('Acerte ao menos uma carta antes de sacar.');
  const pay = Math.floor(s.bet * s.m);
  fin(r.uid, 'Hi-Lo', s.bet, pay); delR(r.uid, 'hilo');
  return J(r.uid, { over: true, cashed: true, bet: s.bet, payout: pay });
})));

// ---------- TORRE DO ABISMO ----------
const TOWER = { easy: [3, 1], mid: [2, 1], hard: [3, 2] }, TL = 8;
const twView = (s) => ({ bet: s.bet, diff: s.diff, lvl: s.lvl, picks: s.picks, m: s.m });
const twCash = (uid, s) => {
  const pay = Math.floor(s.bet * s.m);
  fin(uid, 'Torre', s.bet, pay); delR(uid, 'tower');
  return J(uid, { over: true, cashed: true, bombs: s.bombs, picks: s.picks, diff: s.diff, bet: s.bet, payout: pay });
};
A.post('/tower/start', H((r) => tr(() => {
  const b = getBet(r), d = TOWER[r.body.diff];
  if (!d) bad('Dificuldade inválida.');
  if (getR(r.uid, 'tower')) bad('Você já tem uma subida em andamento.');
  debit(r.uid, b);
  const s = { bet: b, diff: r.body.diff, bombs: Array.from({ length: TL }, () => G.pickSet(d[1], d[0])), lvl: 0, picks: [], m: 1 };
  setR(r.uid, 'tower', s);
  return J(r.uid, { round: twView(s) });
})));
A.post('/tower/pick', H((r) => tr(() => {
  const s = getR(r.uid, 'tower'), i = r.body.i;
  if (!s) bad('Nenhuma subida ativa.');
  const [w, nb] = TOWER[s.diff];
  if (!Number.isInteger(i) || i < 0 || i >= w) bad('Casa inválida.');
  if (s.bombs[s.lvl].includes(i)) {
    fin(r.uid, 'Torre', s.bet, 0); delR(r.uid, 'tower');
    return J(r.uid, { over: true, hit: i, lvlHit: s.lvl, bombs: s.bombs, picks: s.picks, diff: s.diff, bet: s.bet, payout: 0 });
  }
  s.m *= 0.97 * w / (w - nb); s.picks.push(i); s.lvl++;
  if (s.lvl === TL) return twCash(r.uid, s);
  setR(r.uid, 'tower', s);
  return J(r.uid, { round: twView(s) });
})));
A.post('/tower/cash', H((r) => tr(() => {
  const s = getR(r.uid, 'tower');
  if (!s) bad('Nenhuma subida ativa.');
  if (!s.lvl) bad('Suba ao menos um andar antes de sacar.');
  return twCash(r.uid, s);
})));

// ---------- MOEDA DO DESTINO ----------
A.post('/coin/flip', H((r) => tr(() => {
  const b = getBet(r), pick = r.body.pick;
  if (pick !== 0 && pick !== 1) bad('Escolha inválida.');
  debit(r.uid, b);
  const res = G.ri(2), pay = res === pick ? Math.floor(b * 1.94) : 0;
  fin(r.uid, 'Moeda', b, pay);
  return J(r.uid, { res, bet: b, payout: pay });
})));

football.mount(A, { H, tr, bad, debit, fin, J, getBet, me });

A.use((req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

const port = process.env.PORT || 3000;
if (require.main === module) app.listen(port, () => { console.log(`Teyvat Cassino rodando em http://localhost:${port}`); football.start(); });
app.football = football;
module.exports = app;
