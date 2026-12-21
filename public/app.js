"use strict";
const $ = id => document.getElementById(id), f = n => Math.floor(n).toLocaleString("pt-BR");
const IMG = { ch: Array.from({ length: 14 }, (_, i) => "/img/ch" + i + ".webp"), mora: "/img/mora.webp", fate: "/img/fate.webp" };
const CHN = { "Zhongli": 0, "Furina": 1, "Wanderer": 2, "Neuvillette": 3, "Navia": 4, "Nahida": 5, "Raiden Shogun": 6, "Arlecchino": 7, "Yae Miko": 8, "Tartaglia": 9, "Aloy": 10, "Sayu": 11, "Chongyun": 12, "Yun Jin": 13 };
let ME = null, LATE = null, cur = "home", msg = "", muted = false;
try { muted = localStorage.getItem("mute") === "1"; } catch (e) {}
const TT = ["Novato", "Aventureiro", "Explorador", "Veterano", "Herói de Teyvat", "Archon"];
const LV = () => Math.floor(Math.sqrt(ME.wag / 150)) + 1;
const TABS = [["home", "Início"], ["mines", "Minas do Venti"], ["gacha", "Giro de Destino"], ["wheel", "Roleta Elemental"], ["crash", "Voo do Barbatos"], ["slots", "Slots dos Viajantes"], ["bj", "21 de Teyvat"], ["dice", "Dados Dendro"], ["pk", "Queda de Mora"], ["rc", "Raspadinha"], ["fb", "Futebol"], ["stats", "Perfil"], ["hilo", "Carta do Destino"], ["tower", "Torre do Abismo"], ["coin", "Moeda do Destino"], ["top", "Recarga grátis"]];
const TH = {
  home: { c: "#f2c14e", ic: "🏯", t: "Teyvat Cassino", s: "Escolha seu jogo e boa sorte, Viajante!", ch: 0 },
  mines: { c: "#3ddbb0", ic: "🌪️", sub: "Campo minado", t: "Minas do Venti", s: "Anemo · fuja dos slimes", ch: 2 },
  gacha: { c: "#b784ff", ic: "🎴", sub: "Gacha de personagens", t: "Giro de Destino", s: "Furina te espera no próximo giro", ch: 1 },
  wheel: { c: "#ff9f43", ic: "🎡", sub: "4 elementos", t: "Roleta Elemental", s: "Anemo, Geo, Electro ou Hydro", ch: 6 },
  crash: { c: "#5bb8ff", ic: "🪁", sub: "Crash", t: "Voo do Barbatos", s: "Saque antes da queda", ch: 11 },
  slots: { c: "#ff5d8f", ic: "🎰", sub: "Caça-níquel", t: "Slots dos Viajantes", s: "Três personagens iguais = jackpot", ch: 8 },
  bj: { c: "#e0a526", ic: "🃏", sub: "Blackjack", t: "21 de Teyvat", s: "Arlecchino distribui as cartas", ch: 7 },
  dice: { c: "#8bd44f", ic: "🎲", sub: "Dados acima/abaixo", t: "Dados Dendro", s: "Nahida lê o seu destino", ch: 5 },
  pk: { c: "#4dd0e1", ic: "🔮", sub: "Plinko", t: "Queda de Mora", s: "Neuvillette observa a queda", ch: 3 },
  rc: { c: "#ff7a59", ic: "🎟️", sub: "Raspadinha", t: "Raspadinha de Teyvat", s: "Ache 3 personagens iguais", ch: 9 },
  hilo: { c: "#ff8fab", ic: "🎴", sub: "Maior ou menor", t: "Carta do Destino", s: "Yun Jin vira a próxima carta", ch: 13 },
  tower: { c: "#d9a35f", ic: "🗼", sub: "Suba sem pisar em slime", t: "Torre do Abismo", s: "Navia protege cada andar", ch: 4 },
  coin: { c: "#9ee7ff", ic: "🪙", sub: "Cara ou coroa", t: "Moeda do Destino", s: "Chongyun congela a moeda no ar", ch: 12 },
  fb: { c: "#2ecc71", ic: "⚽", sub: "Simulados e jogos reais", t: "Futebol", s: "Palpites com Mora fictícia", ch: 9 },
  stats: { c: "#f2c14e", ic: "📊", sub: "Nível, ranking e conquistas", t: "Perfil", s: "Sua jornada em Teyvat", ch: null },
  top: { c: "#f2c14e", ic: "🎁", sub: "Mora a cada 1h", t: "Recarga grátis", s: "Presente do cofre fictício", ch: null },
};

/* ---------- rede ---------- */
async function api(p, b) {
  const o = { method: b === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json" } };
  if (b !== undefined) o.body = JSON.stringify(b);
  const r = await fetch("/api/" + p, o), j = await r.json().catch(() => ({}));
  if (j.evt) EVT = j.evt;
  if (!r.ok) {
    if (r.status === 401 && !/^(login|register)$/.test(p)) { ME = null; authUI(); }
    throw new Error(j.error || "Erro de conexão.");
  }
  return j;
}
const okk = j => { if (j.me) { ME = j.me; head(); } return j; };      // atualiza saldo já
const late = j => { LATE = j.me; return j; };                          // atualiza só depois da animação
async function T(fn) { try { await fn(); } catch (e) { msg = e.message; if (ME) draw(); } }
const bet = (id, d) => `<div class="row"><label>Aposta <input id="${id}" type="number" min="1" value="${d}"></label></div>`;
const sb = id => { const v = Math.floor(+$(id).value); return v >= 1 ? v : 0; };
const cls = () => msg.startsWith("+") ? "w" : msg ? "l" : "";

/* ---------- sons e efeitos (tudo sintetizado, sem arquivos) ---------- */
let AC = null, MG = null, vol = .6, musicOn = false, mt = null, EVT = null;
try { vol = +(localStorage.getItem("vol") || .6); } catch (e) {}
function ac() { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); MG = AC.createGain(); MG.gain.value = vol; MG.connect(AC.destination); } if (AC.state === "suspended") AC.resume(); return AC; }
function tone(fq, d = .15, type = "sine", g = .1, t0 = 0, sl = 0) {
  if (muted) return;
  try {
    const a = ac(), o = a.createOscillator(), v = a.createGain(), t = a.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(fq, t); if (sl) o.frequency.exponentialRampToValueAtTime(Math.max(30, fq + sl), t + d);
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(v); v.connect(MG); o.start(t); o.stop(t + d + .03);
  } catch (e) {}
}
const arp = (ns, d, type, g, gap) => ns.forEach((n, i) => tone(n, d, type, g, i * gap));
const SFX = {
  click: () => tone(540, .05, "square", .03), tick: () => tone(760, .03, "square", .025), flip: () => tone(320, .09, "triangle", .09, 0, 240),
  card: () => { tone(220, .05, "sawtooth", .05); tone(440, .08, "triangle", .07, .04); },
  coin: () => { tone(988, .07, "square", .05); tone(1319, .2, "square", .05, .07); },
  plink: () => tone(500 + Math.random() * 500, .06, "sine", .07),
  rise: m => tone(220 + Math.min(m, 20) * 45, .09, "triangle", .05),
  bomb: () => { tone(150, .45, "sawtooth", .14, 0, -110); tone(70, .5, "square", .1); },
  lose: () => arp([330, 262, 196], .22, "triangle", .09, .12),
  win: () => arp([523, 659, 784], .2, "triangle", .1, .09),
  big: () => arp([523, 659, 784, 1047, 1319, 1568], .25, "triangle", .11, .1),
  star4: () => arp([659, 784, 988], .25, "triangle", .1, .1),
  star5: () => arp([523, 659, 784, 1047, 1319, 1568, 2093], .35, "triangle", .12, .11),
  level: () => arp([392, 523, 659, 784, 1047], .3, "square", .06, .1),
};
const SCALE = [0, 2, 4, 7, 9, 12, 14];
function music(on) {
  musicOn = on; clearInterval(mt); $("mus").style.opacity = on ? 1 : .5; if (!on) return; ac(); let i = 0;
  mt = setInterval(() => {
    if (muted) return;
    const base = [261.6, 293.7, 329.6, 392, 440][(i >> 3) % 5], n = SCALE[Math.random() * SCALE.length | 0];
    tone(base * 2 ** (n / 12) * .5, 1.6, "sine", .035); if (i % 4 === 0) tone(base * .5, 2.4, "triangle", .03); i++;
  }, 520);
}
$("snd").textContent = muted ? "🔇" : "🔊";
$("snd").onclick = () => { muted = !muted; $("snd").textContent = muted ? "🔇" : "🔊"; try { localStorage.setItem("mute", muted ? "1" : "0"); } catch (e) {} };
$("mus").style.opacity = .5; $("mus").onclick = () => music(!musicOn);
$("vol").value = vol; $("vol").oninput = e => { vol = +e.target.value; if (MG) MG.gain.value = vol; try { localStorage.setItem("vol", vol); } catch (er) {} };
document.addEventListener("click", e => { if (e.target.closest("button,.gcard,.el")) SFX.click(); });
function shake() { const v = $("view"); v.classList.remove("shake"); void v.offsetWidth; v.classList.add("shake"); }
function toast(t) { let c = $("toasts"); if (!c) { c = document.createElement("div"); c.id = "toasts"; document.body.appendChild(c); } const d = document.createElement("div"); d.className = "toast"; d.textContent = t; c.appendChild(d); setTimeout(() => d.remove(), 3800); }
function burst(n = 22) {
  const d = document.createElement("div"), em = ["✨", "🪙", "⭐", TH[cur] ? TH[cur].ic : "✨"]; d.className = "bst";
  d.innerHTML = Array.from({ length: n }, () => `<span style="--x:${(Math.random() - .5) * 700}px;--y:${Math.random() * 500 - 250}px">${em[Math.random() * 4 | 0]}</span>`).join("");
  document.body.appendChild(d); setTimeout(() => d.remove(), 1500);
}
function bigWin(p, x) {
  const d = document.createElement("div"); d.className = "bigw"; d.innerHTML = `<b>${x >= 20 ? "VITÓRIA LENDÁRIA!" : "GRANDE VITÓRIA!"}</b><span id="bwn">0</span>`;
  document.body.appendChild(d); const t0 = performance.now();
  const tick = t => { const k = Math.min(1, (t - t0) / 1100); const el = $("bwn"); if (el) el.textContent = "+" + f(p * k) + " Mora"; if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick); setTimeout(() => d.remove(), 2400);
}
const fx = j => {
  const p = j.payout, b = j.bet;
  if (p > b) { const x = p / b; if (x >= 5 || p - b >= 1000) { SFX.big(); bigWin(p, x); burst(44); } else { SFX.win(); burst(22); } }
  else { SFX.lose(); if (p === 0) shake(); }
};
function flushEvt() { if (EVT) { toast(`⬆️ Nível ${EVT.lv}! Bônus de ${f(EVT.bonus)} Mora`); SFX.level(); burst(40); EVT = null; } }
function achList() {
  const l = LV(), P = ME.played.length;
  return [["Primeira jogada", P > 0], ["Lucro de 1.000+ em uma jogada", ME.best >= 1000], ["5.000 Mora no saldo", ME.bal >= 5000], ["Chegou ao nível 5", l >= 5], ["Chegou ao nível 10", l >= 10], ["Pegou uma recarga grátis", ME.lastTop > 0], ["Jogou 5 jogos diferentes", P >= 5], ["Jogou os 13 jogos", P >= 13], ["Sequência de 3 dias de bônus", ME.daily.streak >= 3]];
}
function checkAch() {
  try {
    const k = "ach:" + ME.name, first = localStorage.getItem(k) === null, old = new Set(JSON.parse(localStorage.getItem(k) || "[]")), now = achList().filter(x => x[1]).map(x => x[0]);
    if (!first) now.filter(n => !old.has(n)).forEach((n, i) => setTimeout(() => { toast("🏆 Conquista: " + n); SFX.star4(); }, i * 900));
    localStorage.setItem(k, JSON.stringify(now));
  } catch (e) {}
}
function gachaSfx(ps) { ps.forEach((p, i) => setTimeout(() => { if (cur !== "gacha") return; p.r === 5 ? SFX.star5() : p.r === 4 ? SFX.star4() : SFX.tick(); }, i * 140)); }

/* ---------- layout ---------- */
function head() {
  if (!ME) return;
  $("bal").textContent = f(ME.bal);
  const l = LV(), a = (l - 1) ** 2 * 150, z = l * l * 150;
  $("lv").innerHTML = `${ME.name} · Nv ${l} · ${TT[Math.min(l - 1, 5)]}<div class="xp"><i style="width:${Math.min(100, (ME.wag - a) / (z - a) * 100)}%"></i></div>`;
}
function nav() {
  $("nav").innerHTML = TABS.map(([k, n]) => `<button class="${cur === k ? "on" : ""}" data-k="${k}">${TH[k].ic} ${n}</button>`).join("");
}
$("nav").onclick = e => { const k = e.target.dataset.k; if (!k) return; cur = k; msg = ""; draw(); };
function theme() {
  const x = TH[cur], r = document.documentElement;
  r.style.setProperty("--gold", x.c); r.style.setProperty("--goldink", "#10151c");
  $("ban").innerHTML = `<div class="ban" style="background:linear-gradient(100deg,${x.c},${x.c}66)"><img src="${x.ch == null ? IMG.mora : IMG.ch[x.ch]}" alt=""><div><b>${x.ic} ${x.t}</b><small>${x.s}</small></div></div>`;
  $("fx").innerHTML = Array.from({ length: 9 }, (_, i) => `<span style="left:${i * 11 + 2}%;animation-delay:${-i * 1.8}s;animation-duration:${14 + i % 4 * 3}s">${x.ic}</span>`).join("");
}
const UIS = { home: homeUI, mines: minesUI, gacha: gachaUI, wheel: wheelUI, crash: crashUI, slots: slotsUI, bj: bjUI, dice: diceUI, pk: plinkoUI, rc: rcUI, hilo: hiloUI, tower: towerUI, coin: coinUI, fb: footballUI, stats: statsUI, top: topUI };
function draw() {
  if (!ME) return authUI();
  if (LATE) { ME = LATE; LATE = null; }
  document.body.classList.remove("out");
  clearInterval(window.ct); window.ct = 0; clearInterval(window.ct2);
  theme(); nav(); head(); $("view").onclick = null;
  UIS[cur](); checkAch(); flushEvt();
}

/* ---------- login / cadastro ---------- */
function authUI(mode) {
  mode = mode || "login";
  document.body.classList.add("out");
  document.documentElement.style.setProperty("--gold", "#f2c14e"); document.documentElement.style.setProperty("--goldink", "#10151c");
  $("view").innerHTML = `<div class="card auth"><h2>🏯 Teyvat Cassino</h2>
  <p class="mute">Jogos de mentirinha com Mora fictícia. Crie uma conta para salvar seu saldo, nível e histórico.</p>
  <div class="tabs"><button class="${mode === "login" ? "p" : "s"}" id="tl">Entrar</button><button class="${mode === "reg" ? "p" : "s"}" id="tg">Criar conta</button></div>
  <input id="u" placeholder="Usuário" autocomplete="username" maxlength="20">
  <input id="pw" type="password" placeholder="Senha (mínimo 6)" autocomplete="${mode === "reg" ? "new-password" : "current-password"}" maxlength="72">
  ${mode === "reg" ? `<label class="chk"><input type="checkbox" id="ack"><span>Tenho 18 anos ou mais e entendo que aqui só existe Mora fictícia, sem valor em dinheiro.</span></label>` : ""}
  <button class="p" id="go" style="width:100%">${mode === "reg" ? "Criar conta" : "Entrar"}</button><div id="msg" class="l">${msg}</div></div>`;
  $("tl").onclick = () => { msg = ""; authUI("login"); }; $("tg").onclick = () => { msg = ""; authUI("reg"); };
  const go = async () => {
    try {
      const j = await api(mode === "reg" ? "register" : "login", { user: $("u").value.trim(), pass: $("pw").value, ack: mode === "reg" ? $("ack").checked : undefined });
      msg = ""; ME = j.me; boot(j.active || {});
    } catch (e) { msg = e.message; authUI(mode); }
  };
  $("go").onclick = go; $("pw").onkeydown = e => { if (e.key === "Enter") go(); };
}
function boot(a) {
  mine = a.mines ? a.mines : null; mres = null;
  bj = a.bj ? a.bj : null; bjr = null; hl = a.hilo || null; tw = a.tower || null; twr = null; hlr = null;
  rcs = a.scratch ? { bet: a.scratch.bet, c: a.scratch.cells, v: Array(9).fill(0), done: false } : null;
  cr = null; cl = null;
  if (a.crash) {
    if (a.crash.done) { cl = { m: a.crash.cp, w: false }; msg = `O Barbatos caiu em ×${a.crash.cp.toFixed(2)}! Você perdeu ${f(a.crash.bet)}.`; }
    else cr = { bet: a.crash.bet, t0: performance.now() - a.crash.el * 1000, n: 0 };
  }
  cur = mine ? "mines" : bj ? "bj" : hl ? "hilo" : tw ? "tower" : cr ? "crash" : rcs ? "rc" : "home";
  draw();
}

/* ---------- início ---------- */
function homeUI() {
  const d = ME.daily, days = [100, 150, 200, 250, 300, 400, 600];
  $("view").innerHTML = `<div class="card"><h2>Bem-vindo, ${ME.name}</h2><p class="mute">Cofre global fictício: <b>${f(ME.pool)}</b> Mora restantes de 1 trilhão. Seu saldo fica salvo na sua conta.</p></div>
  <div class="card"><h2>🎁 Bônus diário · sequência de ${d.streak} dia${d.streak === 1 ? "" : "s"}</h2>
  <div class="days">${days.map((v, i) => `<div class="day ${i < d.done ? "got" : i === d.done && d.can ? "now" : ""}"><small>Dia ${i + 1}</small><b>${v}</b></div>`).join("")}</div>
  <button class="p" id="dly" ${d.can ? "" : "disabled"}>${d.can ? `Resgatar ${f(d.reward)} Mora` : "Volte amanhã"}</button><div id="msg" class="${cls()}">${msg}</div></div>
  <div class="card"><h2>📋 Missões do dia</h2><div id="ms" class="mute">Carregando…</div></div>
  <div class="hero">${TABS.slice(1).map(([k, n]) => `<div class="gcard" data-k="${k}" style="border-color:${TH[k].c};background:linear-gradient(160deg,${TH[k].c}40,var(--tile))"><span>${TH[k].ic}</span><b>${n}</b><small class="mute">${TH[k].sub}</small></div>`).join("")}</div>`;
  $("view").onclick = e => { const c = e.target.closest(".gcard"); if (c) { cur = c.dataset.k; msg = ""; draw(); } };
  $("dly").onclick = () => T(async () => { const j = okk(await api("daily/claim", {})); msg = `+${f(j.reward)} Mora do bônus diário! Sequência: ${j.streak} dia(s).`; SFX.big(); burst(40); draw(); });
  $("ms").onclick = e => { const k = e.target.dataset.k; if (!k) return; T(async () => { const j = okk(await api("missions/claim", { k })); msg = `+${f(j.reward)} Mora de missão!`; SFX.coin(); burst(30); draw(); }); };
  api("missions").then(m => {
    if (cur !== "home" || !$("ms")) return;
    $("ms").innerHTML = m.list.map(x => { const ready = x.p >= x.goal && !x.claimed; return `<div class="ms"><div><b>${x.t}</b> <small class="mute">${Math.min(x.p, x.goal)}/${x.goal} · +${x.rw} Mora</small><div class="xp" style="width:100%"><i style="width:${Math.min(100, x.p / x.goal * 100)}%"></i></div></div><button class="${ready ? "p" : "s"}" data-k="${x.k}" ${ready ? "" : "disabled"}>${x.claimed ? "✔ Feito" : "Resgatar"}</button></div>`; }).join("");
  }).catch(() => {});
}

/* ---------- MINAS ---------- */
let mine = null, mres = null;
function minesUI() {
  const live = !!mine, rv = new Set(live ? mine.rev : mres ? mres.rev : []), bo = new Set(mres ? mres.bomb : []);
  $("view").innerHTML = `<div class="card"><h2>🌪️ Minas do Venti</h2><p class="mute">Ache Mora e fuja dos slimes. Cada acerto aumenta o multiplicador. Saque antes de errar.</p>
  ${live ? "" : bet("b", 50) + `<div class="row"><label>Slimes <select id="n">${[1, 3, 5, 8, 12].map(x => `<option>${x}</option>`).join("")}</select></label><button class="p" id="start">Começar</button></div>`}
  <div id="msg" class="${cls()}">${msg}</div>
  ${live ? `<div class="row"><b>×${mine.m.toFixed(2)}</b><button class="p" id="cash" ${mine.rev.length ? "" : "disabled"}>Sacar ${f(mine.bet * mine.m)}</button></div>` : ""}
  <div id="grid">${Array.from({ length: 25 }, (_, i) => `<button class="t ${bo.has(i) ? "x" : rv.has(i) ? "ok" : ""}" data-i="${i}">${bo.has(i) ? (mres.hit === i ? "💥" : "🟢") : rv.has(i) ? "🪙" : "❔"}</button>`).join("")}</div></div>`;
  if (!live) $("start").onclick = () => T(async () => { const j = okk(await api("mines/start", { bet: sb("b"), n: +$("n").value })); mine = j.round; mres = null; msg = ""; minesUI(); });
  else {
    $("grid").onclick = e => {
      const t = e.target.closest(".t"); if (!t) return;
      T(async () => {
        const j = okk(await api("mines/pick", { i: +t.dataset.i }));
        if (j.over) { if (!j.payout) SFX.bomb(); mres = j; mine = null; msg = j.payout ? `+${f(j.payout)} Mora! Você abriu tudo!` : `Slime! Você perdeu ${f(j.bet)} Mora.`; fx(j); draw(); }
        else { SFX.coin(); mine = j.round; minesUI(); }
      });
    };
    $("cash").onclick = () => T(async () => { const j = okk(await api("mines/cash", {})); mres = j; mine = null; msg = `+${f(j.payout)} Mora sacados!`; fx(j); draw(); });
  }
}

/* ---------- GACHA ---------- */
let pulls = [];
function gachaUI() {
  $("view").innerHTML = `<div class="card"><h2>🎴 Giro de Destino</h2><p class="mute">Cada giro custa 160 Mora (1 <img src="${IMG.fate}" style="height:16px;vertical-align:middle" alt="">). 5★ paga 8×, 4★ paga 2×, 3★ não paga nada. Pity no giro 40.</p>
  <div class="row"><button class="p" id="g1">Girar ×1</button><button class="p" id="g10">Girar ×10</button><span class="mute">Pity: ${ME.pity}/40</span></div>
  <div id="msg" class="${cls()}">${msg}</div>
  <div class="pull">${pulls.map((p, i) => p.name ? `<div class="pc r${p.r}" style="animation-delay:${i * .12}s"><img src="${IMG.ch[CHN[p.name]]}" alt=""><div>${"★".repeat(p.r)} ${p.name}</div></div>` : `<div class="pc r3" style="animation-delay:${i * .12}s">★★★<br>Nada</div>`).join("")}</div></div>`;
  const run = n => T(async () => { const j = okk(await api("gacha/pull", { n })); pulls = j.pulls; gachaSfx(j.pulls); msg = j.payout ? `+${f(j.payout)} Mora de retorno (gasto ${f(j.bet)}).` : "Sem retorno nesta rodada."; fx(j); draw(); });
  $("g1").onclick = () => run(1); $("g10").onclick = () => run(10);
}

/* ---------- ROLETA ---------- */
const EL = [["🌪️", "Anemo"], ["🪨", "Geo"], ["⚡", "Electro"], ["💧", "Hydro"]]; let wp = 0, spin = false;
function wheelUI() {
  $("view").innerHTML = `<div class="card"><h2>🎡 Roleta Elemental</h2><p class="mute">Escolha um elemento. Se a roleta parar nele, paga 3,8×.</p>${bet("b", 50)}
  <div class="els">${EL.map((e, i) => `<div class="el ${wp === i ? "pick" : ""}" data-i="${i}">${e[0]}<small>${e[1]}</small></div>`).join("")}</div>
  <div class="row"><button class="p" id="sp" ${spin ? "disabled" : ""}>Girar</button></div><div id="msg" class="${cls()}">${msg}</div></div>`;
  document.querySelectorAll(".el").forEach(el => el.onclick = () => { if (!spin) { wp = +el.dataset.i; wheelUI(); } });
  $("sp").onclick = () => T(async () => {
    const j = late(await api("wheel/spin", { bet: sb("b"), pick: wp }));
    spin = true; msg = ""; $("sp").disabled = true;
    const els = document.querySelectorAll(".el"), target = 12 + j.res; let n = 0;
    const t = setInterval(() => {
      if (cur !== "wheel") { clearInterval(t); spin = false; return; }
      els.forEach((x, i) => x.classList.toggle("hot", i === n % 4)); SFX.tick();
      if (n >= target) {
        clearInterval(t); spin = false;
        msg = j.payout ? `+${f(j.payout)} Mora! Caiu em ${EL[j.res][1]}.` : `Caiu em ${EL[j.res][1]}. Você perdeu ${f(j.bet)}.`;
        fx(j); draw(); return;
      }
      n++;
    }, 90);
  });
}

/* ---------- CRASH ---------- */
let cr = null, cl = null, polling = false;
const crM = () => Math.exp(.1 * (performance.now() - cr.t0) / 1000);
function crashUI() {
  $("view").innerHTML = `<div class="card"><h2>🪁 Voo do Barbatos</h2><p class="mute">O multiplicador sobe enquanto o bardo voa. Saque antes que ele caia!</p>${cr ? "" : bet("b", 50) + '<div class="row"><button class="p" id="go">Decolar</button></div>'}
  <div class="big" id="cm" style="color:${cr || !cl ? "" : cl.w ? "var(--good)" : "var(--bad)"}">×${cr ? crM().toFixed(2) : cl ? cl.m.toFixed(2) : "1.00"}</div>${cr ? `<button class="p" id="cs" style="width:100%">Sacar ${f(cr.bet * crM())}</button>` : ""}<div id="msg" class="${cls()}">${msg}</div></div>`;
  if (!cr) $("go").onclick = () => T(async () => { const j = okk(await api("crash/start", { bet: sb("b") })); cl = null; msg = ""; cr = { bet: j.crash.bet, t0: performance.now(), n: 0 }; crashUI(); });
  else {
    $("cs").onclick = () => T(async () => {
      const j = okk(await api("crash/cash", {})); clearInterval(window.ct); window.ct = 0; cr = null;
      if (j.crashed) { cl = { m: j.cp, w: false }; msg = `O Barbatos caiu em ×${j.cp.toFixed(2)}! Você perdeu ${f(j.bet)}.`; SFX.lose(); }
      else { cl = { m: j.m, w: true }; msg = `+${f(j.payout)} Mora sacados em ×${j.m.toFixed(2)}!`; fx(j); }
      draw();
    });
    if (!window.ct) window.ct = setInterval(() => {
      if (!cr || cur !== "crash") return;
      const m = crM(); $("cm").textContent = "×" + m.toFixed(2); $("cs").textContent = "Sacar " + f(cr.bet * m);
      if (++cr.n % 5 === 0) { pollCrash(); SFX.rise(m); }
    }, 100);
  }
}
async function pollCrash() {
  if (polling || !cr) return; polling = true;
  try {
    const j = await api("crash/status");
    if (cr && j.crash && j.crash.done) {
      clearInterval(window.ct); window.ct = 0;
      cl = { m: j.crash.cp, w: false }; msg = `O Barbatos caiu em ×${j.crash.cp.toFixed(2)}! Você perdeu ${f(cr.bet)}.`; cr = null;
      okk(await api("me")); SFX.lose(); if (cur === "crash") draw();
    }
  } catch (e) {} finally { polling = false; }
}

/* ---------- SLOTS ---------- */
let sl = [0, 1, 2];
function slotsUI() {
  $("view").innerHTML = `<div class="card"><h2>🎰 Slots dos Viajantes</h2><p class="mute">3 iguais pagam 10×. 2 iguais pagam 1,5×.</p>${bet("b", 50)}<div class="reels">${sl.map(i => `<img src="${IMG.ch[i]}" alt="">`).join("")}</div><div class="row"><button class="p" id="sp">Girar</button></div><div id="msg" class="${cls()}">${msg}</div></div>`;
  $("sp").onclick = () => T(async () => {
    const j = late(await api("slots/spin", { bet: sb("b") })); msg = ""; $("sp").disabled = true;
    const im = document.querySelectorAll(".reels img"); let n = 0;
    const t = setInterval(() => {
      if (cur !== "slots") { clearInterval(t); return; }
      n++; SFX.tick(); im.forEach((x, i) => { x.src = IMG.ch[n > 8 + i * 4 ? j.fin[i] : Math.random() * 6 | 0]; });
      if (n >= 18) { clearInterval(t); sl = j.fin; msg = j.payout ? `+${f(j.payout)} Mora!` : "Nada desta vez."; fx(j); draw(); }
    }, 110);
  });
}

/* ---------- BLACKJACK ---------- */
let bj = null, bjr = null;
const rk = n => ["A", 2, 3, 4, 5, 6, 7, 8, 9, 10, "J", "Q", "K"][n - 1];
const val = h => { let s = 0, a = 0; h.forEach(c => { s += c === 1 ? 11 : Math.min(c, 10); if (c === 1) a++; }); while (s > 21 && a) { s -= 10; a--; } return s; };
function bjUI() {
  const live = bj && !bj.over, sh = h => h.map(c => `<span class="cd">${c === 0 ? "🂠" : rk(c) + "♠♥♦♣"[c % 4]}</span>`).join("");
  $("view").innerHTML = `<div class="card"><h2>🃏 21 de Teyvat</h2><p class="mute">Chegue a 21 sem estourar. Vitória paga 2×, blackjack paga 2,5×, empate devolve a aposta. A mesa para no 17.</p>
  ${live ? "" : bet("b", 50) + '<button class="p" id="deal">Distribuir</button>'}
  ${bj ? `<div class="mute">Mesa: ${live ? "?" : val(bj.d)}</div><div class="hand">${sh(bj.d)}</div><div class="mute">Você: ${val(bj.p)}</div><div class="hand">${sh(bj.p)}</div>` : ""}
  ${live ? '<div class="row"><button class="p" id="hit">Pedir carta</button><button class="s" id="stand">Parar</button></div>' : ""}
  <div id="msg" class="${cls()}">${msg}</div></div>`;
  const got = j => { SFX.card();
    if (j.over) {
      bj = j; const R = { bust: `Estourou! Você perdeu ${f(j.bet)}.`, win: `+${f(j.payout)} Mora! Você venceu.`, bj: `+${f(j.payout)} Mora! Blackjack!`, push: "Empate: aposta devolvida.", lose: `A mesa venceu. Você perdeu ${f(j.bet)}.` };
      msg = R[j.res]; fx(j); draw();
    } else { bj = j.round; bjUI(); }
  };
  if (!live) $("deal").onclick = () => T(async () => { const j = okk(await api("bj/deal", { bet: sb("b") })); msg = ""; got(j); });
  else { $("hit").onclick = () => T(async () => got(okk(await api("bj/hit", {})))); $("stand").onclick = () => T(async () => got(okk(await api("bj/stand", {})))); }
}

/* ---------- DADOS ---------- */
const dd = { t: 50, dir: "u", last: null, w: false };
function diceUI() {
  $("view").innerHTML = `<div class="card"><h2>🎲 Dados Dendro</h2><p class="mute">Role de 1 a 100. Escolha acima ou abaixo de um alvo: quanto menor a chance, maior o pagamento.</p>${bet("b", 50)}
  <div class="row"><select id="dir" style="width:auto"><option value="u" ${dd.dir === "u" ? "selected" : ""}>Abaixo de</option><option value="o" ${dd.dir === "o" ? "selected" : ""}>Acima de</option></select><input id="tg" type="range" min="5" max="95" value="${dd.t}" style="width:170px"><b id="tv">${dd.t}</b></div>
  <div class="mute" id="inf"></div><div class="big" id="rl" style="color:${dd.last == null ? "" : dd.w ? "var(--good)" : "var(--bad)"}">${dd.last == null ? "–" : dd.last}</div><button class="p" id="rollb">Rolar</button><div id="msg" class="${cls()}">${msg}</div></div>`;
  const ch = () => dd.dir === "u" ? dd.t - 1 : 100 - dd.t, up = () => { $("tv").textContent = dd.t; $("inf").textContent = `Chance ${ch()}% · paga ${(97 / ch()).toFixed(2)}×`; }; up();
  $("tg").oninput = e => { dd.t = +e.target.value; up(); }; $("dir").onchange = e => { dd.dir = e.target.value; up(); };
  $("rollb").onclick = () => T(async () => {
    const j = late(await api("dice/roll", { bet: sb("b"), t: dd.t, dir: dd.dir }));
    msg = ""; dd.last = null; $("rl").style.color = ""; $("rollb").disabled = true; let n = 0;
    const step = () => {
      if (cur !== "dice") return;
      n++; SFX.tick(); $("rl").textContent = n < 26 ? 1 + Math.random() * 100 | 0 : j.roll;
      if (n < 26) { setTimeout(step, 50 + n * n * .5); return; }
      dd.last = j.roll; dd.w = j.win;
      msg = j.win ? `+${f(j.payout)} Mora! Saiu ${j.roll}.` : `Saiu ${j.roll}. Você perdeu ${f(j.bet)}.`; fx(j); draw();
    };
    step();
  });
}

/* ---------- PLINKO ---------- */
const PM = [9, 2.5, 1.4, .7, .3, .7, 1.4, 2.5, 9]; let pl = { last: null };
function plinkoUI() {
  $("view").innerHTML = `<div class="card"><h2>🔮 Queda de Mora</h2><p class="mute">Solte a esfera e veja onde ela cai. As pontas pagam até 9×, o meio paga menos que a aposta.</p>${bet("b", 50)}
  <div class="pk">${Array.from({ length: 8 }, (_, r) => `<div class="pr">${"<i></i>".repeat(r + 1)}</div>`).join("")}<div class="pb">${PM.map((m, i) => `<b class="${pl.last === i ? "hit" : ""}">×${m}</b>`).join("")}</div><div class="ball" id="ball" style="display:none"></div></div>
  <button class="p" id="drop">Soltar</button><div id="msg" class="${cls()}">${msg}</div></div>`;
  $("drop").onclick = () => T(async () => {
    const j = late(await api("plinko/drop", { bet: sb("b") }));
    msg = ""; pl.last = null; $("drop").disabled = true; document.querySelectorAll(".pb b").forEach(x => x.classList.remove("hit"));
    const bl = $("ball"); bl.style.display = "block"; let r = 0, k = 0;
    const pos = () => { bl.style.left = 50 + (k - r / 2) * 11.11 + "%"; bl.style.top = 15 + r * 30 + "px"; };
    bl.style.transition = "none"; pos(); void bl.offsetWidth; bl.style.transition = "";
    const st = () => {
      if (cur !== "pk") return;
      if (r >= 8) { pl.last = j.k; msg = j.payout > j.bet ? `+${f(j.payout)} Mora! Caiu em ×${j.mult}.` : `Caiu em ×${j.mult}. Retorno de ${f(j.payout)} (aposta ${f(j.bet)}).`; fx(j); draw(); return; }
      k += j.path[r]; r++; pos(); SFX.plink(); setTimeout(st, 330);
    };
    setTimeout(st, 300);
  });
}

/* ---------- RASPADINHA ---------- */
let rcs = null;
function rcUI() {
  const live = rcs && !rcs.done;
  $("view").innerHTML = `<div class="card"><h2>🎟️ Raspadinha de Teyvat</h2><p class="mute">Raspe os 9 quadrados. Três personagens iguais ganham, e os mais raros pagam até 20×.</p>${live ? "" : bet("b", 50) + '<button class="p" id="buy">Comprar raspadinha</button>'}
  ${rcs ? `<div class="rg">${rcs.c.map((s, i) => `<button class="t rcb ${rcs.v[i] ? "rv" : ""}" data-i="${i}">${rcs.v[i] ? `<img src="${IMG.ch[s]}" alt="">` : "❔"}</button>`).join("")}</div>` : ""}
  ${live ? '<button class="s" id="all" style="margin-top:10px">Revelar tudo</button>' : ""}<div id="msg" class="${cls()}">${msg}</div></div>`;
  const fin = () => {
    if (!rcs.v.every(x => x)) return rcUI();
    T(async () => { const j = okk(await api("scratch/finish", {})); rcs.done = true; msg = j.payout ? `+${f(j.payout)} Mora! Três iguais (×${j.mult}).` : "Sem prêmio desta vez."; fx(j); draw(); });
  };
  if (!live) $("buy").onclick = () => T(async () => { const j = okk(await api("scratch/buy", { bet: sb("b") })); msg = ""; rcs = { bet: j.card.bet, c: j.card.cells, v: Array(9).fill(0), done: false }; rcUI(); });
  else {
    document.querySelector(".rg").onclick = e => { const x = e.target.closest(".rcb"); if (!x) return; rcs.v[+x.dataset.i] = 1; SFX.flip(); fin(); };
    $("all").onclick = () => { rcs.v = rcs.v.map(() => 1); fin(); };
  }
}

/* ---------- HI-LO ---------- */
let hl = null, hlr = null, hh = [];
function hiloUI() {
  const live = !!hl, c = live ? hl.c : 0, pu = (13 - c) / 13, pd = (c - 1) / 13;
  const cd = n => `<span class="cd big2">${rk(n)}${"♠♥♦♣"[n % 4]}</span>`;
  $("view").innerHTML = `<div class="card"><h2>🎴 Carta do Destino</h2><p class="mute">A próxima carta será maior ou menor? Acerte em sequência e o multiplicador cresce. Empate perde. A vale 1 e K vale 13.</p>
  ${live ? "" : bet("b", 50) + '<button class="p" id="st">Começar</button>'}
  ${live ? `<div class="hand">${cd(hl.c)}</div><div class="row"><b>×${hl.m.toFixed(2)}</b><span class="mute">${hl.n} acerto${hl.n === 1 ? "" : "s"}</span></div>
  <div class="row"><button class="p" id="up" ${pu ? "" : "disabled"}>⬆️ Maior (×${pu ? (.97 / pu).toFixed(2) : "–"})</button><button class="p" id="dn" ${pd ? "" : "disabled"}>⬇️ Menor (×${pd ? (.97 / pd).toFixed(2) : "–"})</button></div>
  <button class="s" id="cash" ${hl.n ? "" : "disabled"}>Sacar ${f(hl.bet * hl.m)}</button>` : hlr ? `<div class="mute">Carta anterior → carta que saiu</div><div class="hand">${cd(hlr.prev)}${cd(hlr.next)}</div>` : ""}
  ${hh.length ? `<div class="mute">Cartas: ${hh.map(n => rk(n)).join(" → ")}</div>` : ""}<div id="msg" class="${cls()}">${msg}</div></div>`;
  if (!live) $("st").onclick = () => T(async () => { const j = okk(await api("hilo/start", { bet: sb("b") })); hl = j.round; hlr = null; hh = [hl.c]; msg = ""; SFX.card(); hiloUI(); });
  else {
    const g = dir => () => T(async () => {
      const j = okk(await api("hilo/guess", { dir })); SFX.card();
      if (j.over) { hlr = { prev: j.prev, next: j.next }; hh.push(j.next); hl = null; msg = `Errou! Saiu ${rk(j.next)}. Você perdeu ${f(j.bet)}.`; fx(j); draw(); }
      else { hl = j.round; hh.push(j.next); SFX.coin(); hiloUI(); }
    });
    $("up").onclick = g("h"); $("dn").onclick = g("l");
    $("cash").onclick = () => T(async () => { const j = okk(await api("hilo/cash", {})); hlr = null; hl = null; msg = `+${f(j.payout)} Mora sacados!`; fx(j); draw(); });
  }
}

/* ---------- TORRE ---------- */
const TWD = { easy: [3, 1, "Fácil"], mid: [2, 1, "Médio"], hard: [3, 2, "Difícil"] };
let tw = null, twr = null, twd = "mid";
function towerUI() {
  const live = !!tw, dif = live ? tw.diff : twr ? twr.diff : twd, w = TWD[dif][0], pk = live ? tw.picks : twr ? twr.picks : [], bm = twr ? twr.bombs : [], rows = [];
  for (let l = 7; l >= 0; l--) {
    rows.push(`<div class="twr" style="grid-template-columns:repeat(${w},1fr)">${Array.from({ length: w }, (_, i) => {
      const bomb = bm[l] && bm[l].includes(i), got = pk[l] === i, cur_ = live && l === tw.lvl;
      return `<button class="t ${bomb ? "x" : got ? "ok" : cur_ ? "" : "lock"}" data-i="${i}" ${cur_ ? "" : "disabled"}>${bomb ? (twr.hit === i && twr.lvlHit === l ? "💥" : "🟢") : got ? "🪙" : cur_ ? "❔" : "▫️"}</button>`;
    }).join("")}</div>`);
  }
  $("view").innerHTML = `<div class="card"><h2>🗼 Torre do Abismo</h2><p class="mute">Suba 8 andares escolhendo uma casa em cada um, sem pisar em slime. Cada andar aumenta o multiplicador. Saque quando quiser.</p>
  ${live ? `<div class="row"><b>×${tw.m.toFixed(2)}</b><button class="p" id="cash" ${tw.lvl ? "" : "disabled"}>Sacar ${f(tw.bet * tw.m)}</button></div>` : bet("b", 50) + `<div class="row"><select id="df" style="width:auto">${Object.entries(TWD).map(([k, v]) => `<option value="${k}" ${twd === k ? "selected" : ""}>${v[2]}: ${v[0]} casas, ${v[1]} slime${v[1] > 1 ? "s" : ""}</option>`).join("")}</select><button class="p" id="st">Subir</button></div>`}
  <div id="msg" class="${cls()}">${msg}</div>${rows.join("")}</div>`;
  if (!live) { $("df").onchange = e => { twd = e.target.value; towerUI(); }; $("st").onclick = () => T(async () => { const j = okk(await api("tower/start", { bet: sb("b"), diff: $("df").value })); twd = $("df").value; tw = j.round; twr = null; msg = ""; towerUI(); }); }
  else {
    document.querySelectorAll(".twr .t").forEach(b => b.onclick = () => T(async () => {
      const j = okk(await api("tower/pick", { i: +b.dataset.i }));
      if (j.over) { twr = j; tw = null; if (!j.payout) SFX.bomb(); msg = j.payout ? `+${f(j.payout)} Mora! Você chegou ao topo!` : `Slime! Você perdeu ${f(j.bet)} Mora.`; fx(j); draw(); }
      else { SFX.coin(); tw = j.round; towerUI(); }
    }));
    $("cash").onclick = () => T(async () => { const j = okk(await api("tower/cash", {})); twr = j; tw = null; msg = `+${f(j.payout)} Mora sacados!`; fx(j); draw(); });
  }
}

/* ---------- MOEDA ---------- */
let cn = { pick: 0, res: null };
function coinUI() {
  $("view").innerHTML = `<div class="card"><h2>🪙 Moeda do Destino</h2><p class="mute">Escolha cara ☀️ ou coroa 🌙. Acertou? Paga 1,94×.</p>${bet("b", 50)}
  <div class="row"><button class="${cn.pick === 0 ? "p" : "s"}" data-p="0">☀️ Cara</button><button class="${cn.pick === 1 ? "p" : "s"}" data-p="1">🌙 Coroa</button></div>
  <div class="coinw"><div class="coin" id="coin">${cn.res === null ? "🪙" : cn.res === 0 ? "☀️" : "🌙"}</div></div><button class="p" id="fl">Girar moeda</button><div id="msg" class="${cls()}">${msg}</div></div>`;
  document.querySelectorAll("[data-p]").forEach(b => b.onclick = () => { cn.pick = +b.dataset.p; coinUI(); });
  $("fl").onclick = () => T(async () => {
    const j = late(await api("coin/flip", { bet: sb("b"), pick: cn.pick })); msg = ""; $("fl").disabled = true;
    const c = $("coin"); c.textContent = "🪙"; c.classList.add("flip"); SFX.flip();
    setTimeout(() => {
      if (cur !== "coin") return;
      cn.res = j.res; msg = j.payout ? `+${f(j.payout)} Mora! Deu ${j.res === 0 ? "cara" : "coroa"}.` : `Deu ${j.res === 0 ? "cara" : "coroa"}. Você perdeu ${f(j.bet)}.`; fx(j); draw();
    }, 1250);
  });
}

/* ---------- FUTEBOL ---------- */
let fbm = [], fbOff = 0, fbSlip = [], fbTab = "sim", fbReal = false, fbBets = [], fbStake = 50, fbOpen = null;
const PN = { H: (h) => h, D: () => "Empate", A: (h, a) => a, O: () => "Mais de 2,5 gols", U: () => "Menos de 2,5 gols", Y: () => "Ambos marcam: sim", N: () => "Ambos marcam: não" };
const MKT = { "1X2": [["H", "Casa"], ["D", "Empate"], ["A", "Fora"]], OU25: [["O", "+2,5"], ["U", "−2,5"]], BTTS: [["Y", "Ambos: sim"], ["N", "Ambos: não"]] };
const MKN = { "1X2": "Resultado", OU25: "Total de gols", BTTS: "Ambos marcam" };
function footballUI() {
  clearInterval(window.ct); clearInterval(window.ct2);
  $("view").innerHTML = `<div class="card"><h2>⚽ Futebol</h2><p class="mute">Palpites com Mora fictícia. As apostas fecham no apito inicial e podem ser múltiplas (até 5 jogos). As odds vêm de um modelo estatístico próprio.</p>
  <div class="tabs"><button class="${fbTab === "sim" ? "p" : "s"}" data-t="sim">Simulados</button><button class="${fbTab === "real" ? "p" : "s"}" data-t="real">Jogos reais</button><button class="${fbTab === "my" ? "p" : "s"}" data-t="my">Minhas apostas</button></div>
  <div id="fbm" class="mute">Carregando…</div></div><div class="card" id="fbs"></div>`;
  document.querySelector(".tabs").onclick = e => { const t = e.target.dataset.t; if (!t) return; fbTab = t; footballUI(); };
  $("fbm").onclick = e => {
    const b = e.target.closest(".od"); if (!b) return;
    const mid = +b.dataset.m, m = fbm.find(x => x.id === mid); if (!m || !m.odds) return;
    const same = fbSlip.find(s => s.mid === mid && s.market === b.dataset.k && s.pick === b.dataset.p);
    fbSlip = fbSlip.filter(s => s.mid !== mid);
    if (!same) { if (fbSlip.length >= 5) { toast("Máximo de 5 seleções."); return; } fbSlip.push({ mid, market: b.dataset.k, pick: b.dataset.p, odd: m.odds[b.dataset.k][b.dataset.p], home: m.home, away: m.away }); }
    fbRender(); fbSlipRender();
  };
  fbRender(); fbSlipRender(); loadFb();
  window.ct = setInterval(loadFb, 4000); window.ct2 = setInterval(fbCount, 1000);
}
async function loadFb() {
  if (cur !== "fb") return;
  try {
    const [m, b] = await Promise.all([api("football/matches"), api("football/bets")]);
    if (cur !== "fb") return;
    fbm = m.matches; fbOff = m.now - Date.now(); fbReal = m.real;
    const was = fbOpen; fbOpen = new Set(b.bets.filter(x => x.status === "open").map(x => x.id)); fbBets = b.bets;
    if (was) b.bets.filter(x => was.has(x.id) && x.status !== "open").forEach(x => {
      if (x.status === "won") { toast(`✅ Aposta ganha! +${f(x.payout)} Mora`); SFX.big(); burst(40); } else if (x.status === "lost") { toast("❌ Aposta perdida."); SFX.lose(); } else toast("↩️ Aposta anulada. Valor devolvido.");
    });
    okk(b); fbRender();
  } catch (e) {}
}
function fbCount() {
  document.querySelectorAll(".cd2").forEach(el => {
    const ko = +el.dataset.ko, s = Math.max(0, Math.floor((ko - (Date.now() + fbOff)) / 1000));
    el.textContent = s > 3600 ? "Começa " + new Date(ko).toLocaleString("pt-BR", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : s === 0 ? "Começando…" : `Começa em ${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  });
}
function fbRender() {
  const box = $("fbm"); if (!box) return;
  if (fbTab === "my") {
    box.innerHTML = fbBets.length ? fbBets.map(b => `<div class="fm"><div class="tm"><span>${b.status === "open" ? "⏳ Aberta" : b.status === "won" ? "✅ Ganhou" : b.status === "lost" ? "❌ Perdeu" : "↩️ Anulada"}</span><span>aposta ${f(b.stake)} · odd ${b.odds.toFixed(2)}${b.status === "won" ? ` · <b class="w">+${f(b.payout)}</b>` : ""}</span></div>
      ${b.sels.map(s => `<div class="mute">${s.res === "w" ? "✔" : s.res === "l" ? "✘" : s.res === "v" ? "↩" : "⏳"} ${s.h} x ${s.a}: ${MKN[s.market]} · ${PN[s.pick](s.h, s.a)} @${s.odd.toFixed(2)}${s.score ? " (placar " + s.score + ")" : ""}</div>`).join("")}</div>`).join("") : "Você ainda não fez apostas de futebol.";
    return;
  }
  const list = fbm.filter(m => m.src === fbTab);
  if (fbTab === "real" && !fbReal) { box.innerHTML = "Jogos reais não estão ativados neste servidor. Quem administra o site precisa configurar a chave da API de futebol (veja o README)."; return; }
  if (!list.length) { box.innerHTML = fbTab === "real" ? "Nenhum jogo real nas próximas horas nas competições configuradas." : "Preparando os próximos jogos simulados…"; return; }
  const ord = { live: 0, sched: 1, done: 2 }; list.sort((x, y) => ord[x.status] - ord[y.status] || x.ko - y.ko);
  const on = (m, k, p) => fbSlip.some(s => s.mid === m.id && s.market === k && s.pick === p) ? "on" : "";
  box.innerHTML = list.map(m => `<div class="fm"><div class="lg">${m.league}${m.src === "sim" ? " · simulado" : ""}</div>
    <div class="tm"><span>${m.hf} ${m.home}</span><b class="sc">${m.sh != null ? m.sh + " - " + m.sa : "vs"}</b><span>${m.away} ${m.af}</span></div>
    <div class="mute" style="text-align:center">${m.status === "live" ? `<span class="live">● AO VIVO${m.min != null ? " " + m.min + "'" : ""}</span>` : m.status === "done" ? "Encerrado" : `<span class="cd2" data-ko="${m.ko}"></span>`}</div>
    ${m.ev && m.ev.length ? `<div class="mute" style="text-align:center">${m.ev.map(e => `${e.m}' ⚽ ${e.t === "H" ? m.home : m.away}`).join(" · ")}</div>` : ""}
    ${m.odds ? Object.keys(MKT).map(k => `<div class="mk">${MKT[k].map(([p, n]) => `<button class="od ${on(m, k, p)}" data-m="${m.id}" data-k="${k}" data-p="${p}"><small>${n}</small><b>${m.odds[k][p].toFixed(2)}</b></button>`).join("")}</div>`).join("") : ""}</div>`).join("")
    + (fbTab === "real" ? '<p class="mute" style="font-size:11px">Agenda e placares: football-data.org. Odds estimadas por modelo próprio, só para diversão, sem valor real.</p>' : "");
  fbCount();
}
function fbSlipRender() {
  const box = $("fbs"); if (!box) return;
  const odds = Math.min(200, fbSlip.reduce((p, s) => p * s.odd, 1));
  box.innerHTML = `<h2>🧾 Bilhete${fbSlip.length > 1 ? " (múltipla)" : ""}</h2>${fbSlip.length ? fbSlip.map(s => `<div class="ms"><div><b>${s.home} x ${s.away}</b><br><small class="mute">${PN[s.pick](s.home, s.away)} @${s.odd.toFixed(2)}</small></div><button class="s" data-r="${s.mid}">✕</button></div>`).join("") + `
    <div class="row"><label>Aposta <input id="fst" type="number" min="1" value="${fbStake}"></label></div><div class="row"><span>Odd total</span><b>${odds.toFixed(2)}</b></div><div class="row"><span>Retorno possível</span><b id="fret">${f(fbStake * odds)}</b></div>
    <button class="p" id="fgo" style="width:100%">Apostar</button>` : '<div class="mute">Toque em uma odd para montar seu bilhete.</div>'}`;
  box.onclick = e => { const r = e.target.dataset.r; if (r) { fbSlip = fbSlip.filter(s => s.mid !== +r); fbRender(); fbSlipRender(); } };
  if (!fbSlip.length) return;
  $("fst").oninput = e => { fbStake = Math.max(0, Math.floor(+e.target.value)); $("fret").textContent = f(fbStake * odds); };
  $("fgo").onclick = async () => {
    try {
      okk(await api("football/bet", { bet: fbStake, sels: fbSlip.map(({ mid, market, pick }) => ({ mid, market, pick })) }));
      fbSlip = []; toast("🎟️ Aposta registrada! Boa sorte."); SFX.coin(); fbRender(); fbSlipRender(); loadFb();
    } catch (e) { toast("⚠️ " + e.message); }
  };
}

/* ---------- PERFIL ---------- */
async function statsUI() {
  const l = LV(), A = achList();
  $("view").innerHTML = `<div class="card"><h2>📊 ${ME.name}</h2><b>Nível ${l} · ${TT[Math.min(l - 1, 5)]}</b><p class="mute">Total apostado: ${f(ME.wag)} · Maior lucro: ${f(ME.best)}</p><button class="s" id="out">Sair da conta</button></div>
  <div class="card"><h2>🏆 Conquistas</h2>${A.map(a => `<div>${a[1] ? "✅" : "⬜"} ${a[0]}</div>`).join("")}</div>
  <div class="card"><h2>🥇 Ranking</h2><div id="lb" class="mute">Carregando…</div></div>
  <div class="card"><h2>Histórico</h2><div id="hs" class="mute">Carregando…</div></div>`;
  $("out").onclick = async () => { try { await api("logout", {}); } catch (e) {} ME = null; msg = ""; authUI(); };
  try {
    const [h, lb] = await Promise.all([api("history"), api("leaderboard")]);
    if (cur !== "stats" || !$("hs")) return;
    $("hs").innerHTML = h.rows.length ? h.rows.map(x => { const d = x.payout - x.bet; return `<div class="hl"><span>${x.game}</span><span>aposta ${f(x.bet)}</span><b class="${d >= 0 ? "w" : "l"}">${d >= 0 ? "+" : "−"}${f(Math.abs(d))}</b></div>`; }).join("") : "Nenhuma jogada ainda.";
    const col = (t, rows) => `<b>${t}</b>` + rows.map((r, i) => `<div class="lb"><span>${i + 1}. ${r.name}</span><b>${f(r.v)}</b></div>`).join("");
    $("lb").innerHTML = col("Maior saldo", lb.bal) + "<br>" + col("Maior lucro numa jogada", lb.best);
  } catch (e) {}
}

/* ---------- RECARGA ---------- */
function topUI() {
  const left = ME.lastTop + 3600000 - Date.now(), can = left <= 0;
  $("view").innerHTML = `<div class="card"><h2>🎁 Recarga grátis de Mora</h2><p class="mute">Pegue de 30 a 400 Mora a cada 1 hora. É um presente do cofre fictício, não envolve banco, Pix, cartão ou dinheiro real.</p>
  <div class="row"><label>Quantidade <input id="q" type="number" min="30" max="400" value="100"></label><button class="p" id="rc2" ${can ? "" : "disabled"}>${can ? "Receber" : "Volte em " + Math.ceil(left / 60000) + " min"}</button></div><div id="msg" class="${cls()}">${msg}</div></div>`;
  $("rc2").onclick = () => T(async () => { const j = okk(await api("topup", { amount: Math.floor(+$("q").value) })); msg = `+${f(j.amount)} Mora recebidos!`; draw(); });
}

/* ---------- início do app ---------- */
(async () => {
  try { const j = await api("me"); ME = j.me; boot(j.active || {}); } catch (e) { authUI(); }
})();
