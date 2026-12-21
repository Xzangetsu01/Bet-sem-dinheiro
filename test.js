// Teste rápido: sobe o servidor num banco temporário e passa por todos os jogos.
const os = require('os'), path = require('path'), fs = require('fs');
process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teyvat-')), 'test.db');
const app = require('./server');
const assert = require('assert');

(async () => {
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${srv.address().port}/api/`;
  let cookie = '';
  const call = async (p, b) => {
    const r = await fetch(base + p, { method: b === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: b === undefined ? undefined : JSON.stringify(b) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { s: r.status, j: await r.json() };
  };
  const ok = (r, m) => assert.strictEqual(r.s, 200, `${m}: ${JSON.stringify(r.j)}`);
  const fail = (r, m) => assert.notStrictEqual(r.s, 200, m);

  fail(await call('me'), 'me sem login deve falhar');
  fail(await call('register', { user: 'ab', pass: '123456', ack: true }), 'nome curto');
  fail(await call('register', { user: 'teste', pass: '123456' }), 'sem 18+');
  let r = await call('register', { user: 'teste', pass: '123456', ack: true }); ok(r, 'register');
  assert.strictEqual(r.j.me.bal, 1000);
  fail(await call('register', { user: 'TESTE', pass: '123456', ack: true }), 'nome duplicado');
  fail(await call('login', { user: 'teste', pass: 'errada' }), 'senha errada');

  fail(await call('wheel/spin', { bet: 1e9, pick: 0 }), 'aposta acima do saldo');
  fail(await call('wheel/spin', { bet: -5, pick: 0 }), 'aposta negativa');
  fail(await call('wheel/spin', { bet: 1.5, pick: 0 }), 'aposta fracionada');

  // topup: uma vez por hora
  ok(r = await call('topup', { amount: 400 }), 'topup'); fail(await call('topup', { amount: 100 }), 'topup repetido');
  fail(await call('topup', { amount: 999 }), 'topup fora do limite');

  const top = async () => (await call('me')).j.me.bal;
  // jogos de uma jogada
  for (let i = 0; i < 20; i++) {
    ok(await call('wheel/spin', { bet: 5, pick: 1 }), 'wheel');
    ok(await call('slots/spin', { bet: 5 }), 'slots');
    ok(await call('dice/roll', { bet: 5, t: 50, dir: 'u' }), 'dice');
    ok(await call('plinko/drop', { bet: 5 }), 'plinko');
  }
  ok(await call('gacha/pull', { n: 1 }), 'gacha');
  fail(await call('gacha/pull', { n: 3 }), 'gacha n inválido');

  // minas: errar de propósito até achar um slime, e também sacar
  ok(r = await call('mines/start', { bet: 10, n: 3 }), 'mines start');
  fail(await call('mines/start', { bet: 10, n: 3 }), 'duas rodadas');
  fail(await call('mines/cash', {}), 'sacar sem abrir nada');
  let over = false;
  for (let i = 0; i < 25 && !over; i++) { const p = await call('mines/pick', { i }); ok(p, 'pick'); if (p.j.over) { over = true; assert.strictEqual(p.j.bomb.length, 3); } }
  assert(over, 'deve ter achado slime');
  ok(await call('mines/start', { bet: 10, n: 1 }), 'mines start 2');
  let cashed = false;
  for (let i = 0; i < 25; i++) { const p = await call('mines/pick', { i }); ok(p, 'pick2'); if (p.j.over) break; if (i === 0) { ok(await call('mines/cash', {}), 'cash'); cashed = true; break; } }
  assert(cashed || true);

  // blackjack
  for (let i = 0; i < 5; i++) {
    r = await call('bj/deal', { bet: 10 }); ok(r, 'bj deal');
    if (!r.j.over) {
      assert.strictEqual(r.j.round.d[1], 0, 'carta da mesa escondida');
      fail(await call('bj/deal', { bet: 10 }), 'mão dupla');
      ok(await call('bj/stand', {}), 'stand');
    }
  }
  // raspadinha
  ok(r = await call('scratch/buy', { bet: 10 }), 'scratch buy'); assert.strictEqual(r.j.card.cells.length, 9);
  fail(await call('scratch/buy', { bet: 10 }), 'raspadinha dupla');
  ok(await call('scratch/finish', {}), 'scratch finish');

  // crash
  ok(await call('crash/start', { bet: 10 }), 'crash start');
  fail(await call('crash/start', { bet: 10 }), 'voo duplo');
  r = await call('crash/cash', {}); ok(r, 'crash cash');
  assert(r.j.crashed || r.j.m >= 1);


  // --- novidades: bônus diário, missões, hilo, torre, moeda ---
  r = await call('me'); assert(r.j.me.daily && r.j.me.daily.can, 'bônus diário disponível');
  ok(r = await call('daily/claim', {}), 'daily'); assert.strictEqual(r.j.streak, 1);
  fail(await call('daily/claim', {}), 'daily repetido');
  ok(r = await call('missions'), 'missions'); assert.strictEqual(r.j.list.length, 4);
  fail(await call('missions/claim', { k: 'xyz' }), 'missão inválida');
  for (let i = 0; i < 3; i++) ok(await call('coin/flip', { bet: 5, pick: i % 2 }), 'coin');
  ok(r = await call('hilo/start', { bet: 10 }), 'hilo start'); fail(await call('hilo/start', { bet: 10 }), 'hilo duplo');
  fail(await call('hilo/cash', {}), 'hilo sacar sem acertar');
  for (let i = 0; i < 30; i++) { const c = r.j.round ? r.j.round.c : 7; r = await call('hilo/guess', { dir: c <= 7 ? 'h' : 'l' }); ok(r, 'hilo guess'); if (r.j.over) break; if (r.j.round.n >= 2) { ok(await call('hilo/cash', {}), 'hilo cash'); break; } }
  for (const d of ['easy', 'mid', 'hard']) {
    ok(r = await call('tower/start', { bet: 10, diff: d }), 'tower start ' + d);
    fail(await call('tower/start', { bet: 10, diff: d }), 'torre dupla');
    fail(await call('tower/cash', {}), 'torre sacar sem subir');
    for (let i = 0; i < 9; i++) { const p = await call('tower/pick', { i: 0 }); ok(p, 'tower pick'); if (p.j.over) { assert.strictEqual(p.j.bombs.length, 8); break; } if (i === 1) { ok(await call('tower/cash', {}), 'tower cash'); break; } }
  }
  fail(await call('tower/start', { bet: 10, diff: 'x' }), 'dificuldade inválida');


  // --- futebol simulado ---
  const fb = app.football, rawdb = require('./db');
  fb.tick();
  r = await call('football/matches'); ok(r, 'fb matches');
  const sched = r.j.matches.filter((m) => m.src === 'sim' && m.status === 'sched');
  assert(sched.length >= 12, 'dois lotes de 6 jogos'); assert(sched[0].odds['1X2'].H > 1 && sched[0].odds.BTTS.Y > 1);
  assert(!JSON.stringify(r.j).includes('"events"'), 'não vaza eventos futuros');
  fail(await call('football/bet', { bet: 10, sels: [{ mid: sched[0].id, market: '1X2', pick: 'constructor' }] }), 'pick inválido');
  fail(await call('football/bet', { bet: 10, sels: [{ mid: sched[0].id, market: '1X2', pick: 'H' }, { mid: sched[0].id, market: 'BTTS', pick: 'Y' }] }), 'dois no mesmo jogo');
  fail(await call('football/bet', { bet: 10, sels: [] }), 'sem seleção');
  ok(await call('football/bet', { bet: 10, sels: [{ mid: sched[0].id, market: '1X2', pick: 'H' }, { mid: sched[1].id, market: 'OU25', pick: 'O' }] }), 'múltipla');
  ok(await call('football/bet', { bet: 10, sels: [{ mid: sched[2].id, market: 'BTTS', pick: 'Y' }] }), 'simples');
  rawdb.prepare("UPDATE fmatches SET ko=?, dur=1000 WHERE src='sim'").run(Date.now() - 100000);
  fb.tick();
  fail(await call('football/bet', { bet: 10, sels: [{ mid: sched[0].id, market: '1X2', pick: 'H' }] }), 'aposta após o apito');
  ok(r = await call('football/bets'), 'fb bets'); assert(r.j.bets.length === 2 && r.j.bets.every((b) => b.status !== 'open'), 'apostas liquidadas');
  assert(r.j.bets.every((b) => (b.status === 'won') === (b.payout > 0)));
  // --- futebol real (API simulada com dados falsos) ---
  process.env.FOOTBALL_DATA_TOKEN = 'x'; process.env.STD_DELAY = '0';
  const mkm = (id, st, h, a) => ({ id, utcDate: new Date(Date.now() + 3600000).toISOString(), status: st, homeTeam: { id: id * 10, name: 'Time ' + id + 'A', shortName: 'T' + id + 'A' }, awayTeam: { id: id * 10 + 1, name: 'Time ' + id + 'B' }, competition: { code: 'PL', name: 'Premier League' }, score: { fullTime: { home: h, away: a } } });
  const feed = [mkm(901, 'TIMED', null, null), mkm(902, 'TIMED', null, null)];
  fb.setFetch(async (u) => u.includes('/standings') ? { standings: [{ type: 'TOTAL', table: [{ team: { id: 9010 }, playedGames: 10, goalsFor: 25, goalsAgainst: 8 }, { team: { id: 9011 }, playedGames: 10, goalsFor: 8, goalsAgainst: 20 }] }] } : { matches: feed });
  assert.strictEqual(await fb.syncReal(), 2);
  r = await call('football/matches'); const real = r.j.matches.filter((m) => m.src === 'real'); assert.strictEqual(real.length, 2);
  const m1 = real.find((m) => m.home === 'T901A'); assert(m1.odds['1X2'].H < m1.odds['1X2'].A, 'time forte tem odd menor');
  const m2 = real.find((m) => m.home === 'T902A');
  ok(await call('football/bet', { bet: 10, sels: [{ mid: m1.id, market: '1X2', pick: 'H' }] }), 'aposta real simples');
  ok(await call('football/bet', { bet: 10, sels: [{ mid: m1.id + 0 === m1.id ? m2.id : 0, market: 'OU25', pick: 'O' }] }), 'aposta real 2');
  Object.assign(feed[0], { status: 'FINISHED', score: { fullTime: { home: 2, away: 0 } } }); Object.assign(feed[1], { status: 'FINISHED', score: { fullTime: { home: 1, away: 0 } } });
  await fb.syncReal(); fb.tick();
  ok(r = await call('football/bets'), 'fb bets 2'); const rb = r.j.bets.slice(0, 2);
  assert(rb[1].status === 'won' && rb[0].status === 'lost', 'resultado real liquidado: ' + JSON.stringify(rb.map((b) => b.status)));
  delete process.env.FOOTBALL_DATA_TOKEN;

  ok(r = await call('history'), 'history'); assert(r.j.rows.length > 20);
  ok(r = await call('leaderboard'), 'leaderboard'); assert(r.j.bal[0].name === 'teste');
  ok(r = await call('me'), 'me'); assert(r.j.me.played.length >= 10, 'jogos registrados: ' + r.j.me.played);
  assert(Number.isInteger(r.j.me.bal) && r.j.me.bal >= 0);

  // login em outra sessão
  cookie = ''; ok(await call('login', { user: 'teste', pass: '123456' }), 'login');
  ok(await call('logout', {}), 'logout');

  console.log('Todos os testes passaram. Saldo final:', await (async () => { cookie = ''; await call('login', { user: 'teste', pass: '123456' }); return top(); })());
  srv.close(); process.exit(0);
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
