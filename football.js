// Futebol com Mora fictícia: jogos SIMULADOS (times inventados) e JOGOS REAIS (agenda e placar vindos
// da API football-data.org). As odds são calculadas por um modelo de Poisson; nada aqui usa dinheiro real.
const db = require('./db');
const G = require('./games');

const MIN = 60000;
const LEAD = +process.env.SIM_LEAD_MS || 2 * MIN;     // da criação do lote até o apito inicial
const EVERY = +process.env.SIM_EVERY_MS || 7 * MIN;   // intervalo entre lotes de jogos simulados
const DUR = +process.env.SIM_DUR_MS || 150000;        // duração "ao vivo" de um jogo simulado (90 min comprimidos)
const MARGIN = 0.92;                                   // margem da casa nas odds
const BASE = 'https://api.football-data.org/v4';

db.exec(`
CREATE TABLE IF NOT EXISTS fmatches (
  id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT NOT NULL, ext TEXT, league TEXT NOT NULL,
  home TEXT NOT NULL, away TEXT NOT NULL, hf TEXT NOT NULL DEFAULT '⚽', af TEXT NOT NULL DEFAULT '⚽',
  ko INTEGER NOT NULL, dur INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'sched',
  sh INTEGER, sa INTEGER, events TEXT NOT NULL DEFAULT '[]', xh REAL NOT NULL, xa REAL NOT NULL,
  UNIQUE (src, ext));
CREATE INDEX IF NOT EXISTS fm_ko ON fmatches(ko);
CREATE TABLE IF NOT EXISTS fbets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stake INTEGER NOT NULL, odds REAL NOT NULL, sels TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  payout INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS fb_open ON fbets(status);
`);

// ---------- times inventados, por "região" ----------
const REG = [
  ['Campeonato Brasileiro Fictício', '🇧🇷', [['Estrela do Cerrado', 1.3], ['Tigres do Sertão', 1.1], ['Atlético Candango', 1.0], ['Unidos da Serra', .9], ['Ferroviário Paulista', .8], ['Sporting Amazônia', 1.2]]],
  ['Primera Ficticia', '🇦🇷', [['Racing del Plata', 1.2], ['Deportivo Pampa', 1.0], ['Unión Patagonia', .9], ['Club Atlético Andino', 1.1], ['Sportivo Rosarino', .8], ['Estrella Porteña', 1.3]]],
  ['Liga Ibérica Fictícia', '🇪🇸', [['Real Sierra Nevada', 1.4], ['Deportivo Costa Sol', 1.1], ['Atlético Mesetas', 1.0], ['Unión Levante Norte', .9], ['Racing de Albacora', .8], ['Sporting Guadalquivir', 1.2]]],
  ['Serie Fittizia', '🇮🇹', [['Juventus Aurora', 1.3], ['Lupi di Roma Nova', 1.1], ['Torino Alpina', 1.0], ['Napoli Azzurra', 1.2], ['Sampdoria Ligure', .8], ['Fiorenza Rossa', .9]]],
  ['Premier League Imaginária', '🇬🇧', [['Northbridge United', 1.4], ['Royal Harbour FC', 1.2], ['Westfield Rovers', 1.0], ['Ironvale Athletic', .9], ['Kingsmoor Town', .8], ['Redcliffe City', 1.1]]],
  ['Bundesliga der Fantasie', '🇩🇪', [['FC Schwarzwald', 1.3], ['Rheinland Adler', 1.1], ['Borussia Nordlicht', 1.2], ['SV Elbtal', .9], ['Hansa Ostsee', .8], ['Bayern Alpenland', 1.4]]],
  ['J-League Fictícia', '🇯🇵', [['Sakura Tokyo FC', 1.2], ['Osaka Taiyo', 1.0], ['Kyoto Samurai', 1.1], ['Nagoya Kaze', .9], ['Hokkaido Yuki', .8], ['Kobe Umi', 1.0]]],
  ['Liga MX Imaginaria', '🇲🇽', [['Águilas del Valle', 1.2], ['Toros de Monterrey Nuevo', 1.1], ['Club Jaguar Maya', 1.0], ['Chivas del Pacífico', .9], ['Tigres Aztecas', 1.3], ['Cruz Dorada', .8]]],
];

// ---------- modelo de Poisson ----------
const FACT = [1]; for (let i = 1; i <= 12; i++) FACT[i] = FACT[i - 1] * i;
const pois = (l, k) => Math.exp(-l) * l ** k / FACT[k];
function markets(xh, xa) {
  let H = 0, D = 0, A = 0, O = 0, Y = 0, T = 0;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const p = pois(xh, i) * pois(xa, j); T += p;
    if (i > j) H += p; else if (i === j) D += p; else A += p;
    if (i + j > 2) O += p;
    if (i > 0 && j > 0) Y += p;
  }
  const o = (p) => Math.max(1.05, Math.round(MARGIN / (p / T) * 100) / 100);
  return { '1X2': { H: o(H), D: o(D), A: o(A) }, OU25: { O: o(O), U: o(T - O) }, BTTS: { Y: o(Y), N: o(T - Y) } };
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const poissonSample = (l) => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= G.rnd(); } while (p > L); return k - 1; };

// ---------- jogos simulados ----------
function createBatch(ko) {
  const regs = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => G.rnd() - .5).slice(0, 3);
  const ins = db.prepare(`INSERT INTO fmatches(src,ext,league,home,away,hf,af,ko,dur,xh,xa,events) VALUES('sim',?,?,?,?,?,?,?,?,?,?,?)`);
  for (const ri of regs) {
    const [league, flag, teams] = REG[ri], t = teams.slice().sort(() => G.rnd() - .5);
    for (let k = 0; k < 2; k++) {
      const [h, sh] = t[k * 2], [a, sa] = t[k * 2 + 1];
      const xh = clamp(1.35 * Math.pow(sh / sa, .55) * 1.08, .35, 3.2), xa = clamp(1.35 * Math.pow(sa / sh, .55) * .93, .35, 3.2);
      const ev = [];
      for (let g = poissonSample(xh); g > 0; g--) ev.push({ m: 1 + G.ri(90), t: 'H' });
      for (let g = poissonSample(xa); g > 0; g--) ev.push({ m: 1 + G.ri(90), t: 'A' });
      ev.sort((x, y) => x.m - y.m);
      ins.run(`${ko}-${ri}-${k}-${G.ri(1e6)}`, league, h, a, flag, flag, ko, DUR, xh, xa, JSON.stringify(ev));
    }
  }
}
const count = (ev, t) => ev.filter((e) => e.t === t).length;

// ---------- jogos reais (football-data.org) ----------
let fetchJson = async (url, token) => {
  const r = await fetch(url, { headers: { 'X-Auth-Token': token } });
  if (!r.ok) throw new Error('football-data HTTP ' + r.status);
  return r.json();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STR = {}; // cache de força dos times por competição
async function strengths(code, token) {
  const c = STR[code];
  if (c && Date.now() - c.ts < 24 * 3600000) return c;
  const out = { ts: Date.now(), avg: 1.3, t: {} };
  STR[code] = out; // evita repetir em caso de falha
  try {
    const j = await fetchJson(`${BASE}/competitions/${code}/standings`, token);
    const rows = (j.standings || []).filter((s) => !s.type || s.type === 'TOTAL').flatMap((s) => s.table || []);
    const gp = rows.reduce((a, r) => a + r.playedGames, 0), gf = rows.reduce((a, r) => a + r.goalsFor, 0);
    if (gp > 0) out.avg = clamp(gf / gp, .8, 2.2);
    for (const r of rows) {
      if (!r.playedGames) continue;
      const w = r.playedGames / (r.playedGames + 5); // encolhe para 1 quando há poucos jogos
      out.t[r.team.id] = { att: 1 + w * ((r.goalsFor / r.playedGames) / out.avg - 1), def: 1 + w * ((r.goalsAgainst / r.playedGames) / out.avg - 1) };
    }
  } catch (e) { /* sem tabela: usa força neutra */ }
  await sleep(process.env.STD_DELAY !== undefined ? +process.env.STD_DELAY : 1200); // respeita o limite de requisições
  return out;
}
const mapStatus = (s) => ['IN_PLAY', 'PAUSED', 'LIVE', 'EXTRA_TIME', 'PENALTY_SHOOTOUT'].includes(s) ? 'live'
  : ['FINISHED', 'AWARDED'].includes(s) ? 'done' : ['POSTPONED', 'CANCELLED', 'SUSPENDED'].includes(s) ? 'void' : 'sched';

async function syncReal(now = Date.now()) {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) return 0;
  const comps = (process.env.FOOTBALL_COMPETITIONS || 'PL,PD,SA,BL1,FL1,BSA,CL').split(',').map((s) => s.trim()).filter(Boolean);
  const d = (ms) => new Date(ms).toISOString().slice(0, 10);
  const j = await fetchJson(`${BASE}/matches?dateFrom=${d(now - 86400000)}&dateTo=${d(now + 3 * 86400000)}&competitions=${comps.join(',')}`, token);
  let n = 0;
  const find = db.prepare("SELECT id,status,ko FROM fmatches WHERE src='real' AND ext=?");
  for (const m of j.matches || []) {
    const ext = String(m.id), st = mapStatus(m.status), ko = Date.parse(m.utcDate);
    if (!ko || !m.homeTeam || !m.awayTeam || !m.homeTeam.name) continue;
    const ft = (m.score && m.score.fullTime) || {}, sh = Number.isInteger(ft.home) ? ft.home : null, sa = Number.isInteger(ft.away) ? ft.away : null;
    const row = find.get(ext);
    if (!row) {
      const s = await strengths(m.competition.code, token), th = s.t[m.homeTeam.id] || { att: 1, def: 1 }, ta = s.t[m.awayTeam.id] || { att: 1, def: 1 };
      const xh = clamp(s.avg * 1.1 * th.att * ta.def, .35, 3.4), xa = clamp(s.avg * .92 * ta.att * th.def, .3, 3.2);
      db.prepare(`INSERT INTO fmatches(src,ext,league,home,away,ko,status,sh,sa,xh,xa) VALUES('real',?,?,?,?,?,?,?,?,?,?)`)
        .run(ext, m.competition.name, m.homeTeam.shortName || m.homeTeam.name, m.awayTeam.shortName || m.awayTeam.name, ko, st, sh, sa, xh, xa);
    } else if (row.status !== 'done') {
      db.prepare('UPDATE fmatches SET status=?, sh=?, sa=?, ko=? WHERE id=?').run(st, sh, sa, row.status === 'sched' || st === 'sched' ? ko : row.ko, row.id);
    }
    n++;
  }
  return n;
}

// ---------- visão para o cliente ----------
function minuteOf(m, now) { return clamp(Math.floor((now - m.ko) / m.dur * 90), 0, 90); }
function view(m, now) {
  const o = { id: m.id, src: m.src, league: m.league, home: m.home, away: m.away, hf: m.hf, af: m.af, ko: m.ko, status: m.status, sh: null, sa: null, min: null, ev: [] };
  if (m.src === 'sim') {
    const ev = JSON.parse(m.events);
    if (m.status === 'live') { const mn = minuteOf(m, now); o.min = mn; o.ev = ev.filter((e) => e.m <= mn); o.sh = count(o.ev, 'H'); o.sa = count(o.ev, 'A'); }
    else if (m.status === 'done') { o.ev = ev; o.sh = m.sh; o.sa = m.sa; }
  } else if (m.status === 'live' || m.status === 'done') { o.sh = m.sh; o.sa = m.sa; }
  if (m.status === 'sched' && m.ko > now) o.odds = markets(m.xh, m.xa);
  return o;
}

// ---------- tick: cria lotes, muda status, liquida apostas ----------
function tick(now = Date.now()) {
  db.transaction(() => {
    let last = db.prepare("SELECT MAX(ko) m FROM fmatches WHERE src='sim'").get().m || 0;
    const fut = () => db.prepare("SELECT COUNT(DISTINCT ko) n FROM fmatches WHERE src='sim' AND ko>?").get(now).n;
    for (let n = fut(); n < 2; n++) { const ko = last ? Math.max(last + EVERY, now + LEAD) : now + LEAD; createBatch(ko); last = ko; }
    db.prepare("UPDATE fmatches SET status='live' WHERE src='sim' AND status='sched' AND ko<=?").run(now);
    for (const m of db.prepare("SELECT id,events FROM fmatches WHERE src='sim' AND status!='done' AND ko+dur<=?").all(now)) {
      const ev = JSON.parse(m.events);
      db.prepare("UPDATE fmatches SET status='done', sh=?, sa=? WHERE id=?").run(count(ev, 'H'), count(ev, 'A'), m.id);
    }
    // jogos reais: se o horário passou e a API ainda diz "agendado", só fecha as apostas (status continua até a API atualizar)
  })();
  settleBets();
}

// ---------- apostas ----------
function evalSel(s, m) {
  const t = m.sh + m.sa;
  switch (s.market) {
    case '1X2': return s.pick === (m.sh > m.sa ? 'H' : m.sh === m.sa ? 'D' : 'A');
    case 'OU25': return s.pick === (t > 2 ? 'O' : 'U');
    default: return s.pick === (m.sh > 0 && m.sa > 0 ? 'Y' : 'N');
  }
}
let settleFn = null;
function settleBets() {
  if (!settleFn) return;
  db.transaction(() => {
    for (const b of db.prepare("SELECT * FROM fbets WHERE status='open'").all()) {
      const sels = JSON.parse(b.sels); let lost = false, pending = false, odds = 1, live = 0;
      for (const s of sels) {
        const m = db.prepare('SELECT * FROM fmatches WHERE id=?').get(s.mid);
        if (!m || m.status === 'void') { s.res = 'v'; continue; }
        if (m.status !== 'done' || m.sh == null) { pending = true; s.res = 'p'; continue; }
        s.res = evalSel(s, m) ? 'w' : 'l'; s.score = `${m.sh}-${m.sa}`;
        if (s.res === 'l') lost = true; else { odds *= s.odd; live++; }
      }
      if (!lost && pending) { db.prepare('UPDATE fbets SET sels=? WHERE id=?').run(JSON.stringify(sels), b.id); continue; }
      const allVoid = sels.every((s) => s.res === 'v');
      const pay = lost ? 0 : allVoid ? b.stake : Math.floor(b.stake * odds);
      settleFn(b.uid, b.stake, pay);
      db.prepare('UPDATE fbets SET status=?, payout=?, sels=? WHERE id=?').run(lost ? 'lost' : allVoid ? 'void' : 'won', pay, JSON.stringify(sels), b.id);
    }
  })();
}

function mount(A, c) {
  const { H, tr, bad, debit, fin, J, getBet } = c;
  settleFn = (uid, stake, pay) => fin(uid, 'Futebol', stake, pay);
  A.get('/football/matches', H(() => {
    const now = Date.now(), rows = db.prepare(
      `SELECT * FROM fmatches WHERE (src='sim' AND ko>? AND ko<?) OR (src='real' AND ko>? AND ko<? AND status!='void') ORDER BY ko LIMIT 80`,
    ).all(now - 20 * MIN, now + 2 * 3600000, now - 6 * 3600000, now + 3 * 86400000);
    return { now, real: !!process.env.FOOTBALL_DATA_TOKEN, matches: rows.map((m) => view(m, now)) };
  }));
  A.post('/football/bet', H((r) => tr(() => {
    const b = getBet(r), sels = r.body.sels, now = Date.now();
    if (!Array.isArray(sels) || sels.length < 1 || sels.length > 5) bad('Escolha de 1 a 5 seleções.');
    const seen = new Set(), snap = []; let odds = 1;
    for (const s of sels) {
      if (!s || !Number.isInteger(s.mid)) bad('Seleção inválida.');
      const m = db.prepare('SELECT * FROM fmatches WHERE id=?').get(s.mid);
      if (!m) bad('Jogo não encontrado.');
      if (seen.has(m.id)) bad('Use só uma seleção por jogo.');
      seen.add(m.id);
      if (m.status !== 'sched' || m.ko <= now) bad(`Apostas encerradas em ${m.home} x ${m.away}.`);
      const all = markets(m.xh, m.xa), own = Object.prototype.hasOwnProperty;
      if (typeof s.market !== 'string' || !own.call(all, s.market) || typeof s.pick !== 'string' || !own.call(all[s.market], s.pick)) bad('Mercado inválido.');
      const odd = all[s.market][s.pick];
      odds *= odd; snap.push({ mid: m.id, market: s.market, pick: s.pick, odd, h: m.home, a: m.away });
    }
    odds = Math.min(200, Math.round(odds * 100) / 100);
    debit(r.uid, b);
    db.prepare('INSERT INTO fbets(uid,stake,odds,sels,ts) VALUES(?,?,?,?,?)').run(r.uid, b, odds, JSON.stringify(snap), now);
    return J(r.uid, { odds });
  })));
  A.get('/football/bets', H((r) => {
    settleBets();
    return { bets: db.prepare('SELECT * FROM fbets WHERE uid=? ORDER BY id DESC LIMIT 30').all(r.uid).map((b) => ({ ...b, sels: JSON.parse(b.sels) })), me: c.me(r.uid) };
  }));
}

let timers = [];
function start() {
  tick();
  timers.push(setInterval(() => { try { tick(); } catch (e) { console.error('tick', e.message); } }, 5000));
  if (process.env.FOOTBALL_DATA_TOKEN) {
    const run = () => syncReal().catch((e) => console.error('sync jogos reais:', e.message));
    run(); timers.push(setInterval(run, +process.env.REAL_SYNC_MS || 5 * MIN));
  }
}
const stop = () => { timers.forEach(clearInterval); timers = []; };
module.exports = { mount, start, stop, tick, syncReal, markets, setFetch: (f) => { fetchJson = f; }, _STR: STR };
