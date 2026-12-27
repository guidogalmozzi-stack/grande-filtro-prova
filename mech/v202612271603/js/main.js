// Progetto Mech - partita, comandi a tocco e interfaccia.
import { Sim, N, TICK, CAP, CHASSIS, WEAPONS, BUILDINGS, B_KEYS, CH_KEYS, WP_KEYS, HARV, HARV_PER_REF, designCost } from './sim.js';
import { AI } from './ai.js';
import { Renderer } from './render.js';
import { Sound } from './audio.js';
import { TEAM_CSS, WEAPON_COLORS } from './gfx.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const root = $('root'), canvas = $('gl');
const R = new Renderer(canvas);
const snd = new Sound();
const ME = 0;

const G = {
  sim: null, level: 'medio', started: false, over: false, paused: false, speed: 1, acc: 0,
  sel: R.selection, stance: 'amove', boxMode: false, placing: null, designOpen: false,
  designs: [{ ch: 'leggero', wp: 'mitra' }, { ch: 'medio', wp: 'cannone' }], cur: { ch: 'medio', wp: 'laser' },
  rot: false, W: 1, H: 1, manual: params.get('manual') === '1', qLock: params.has('q'), endT: 0, lastAlert: -99, sellArm: 0,
  hintI: -1, hintsOff: false, stats: { orders: 0, panned: 0 },
};
if (params.has('q')) R.quality = +params.get('q');
if (params.has('nofog')) R.fogEnabled = false;
try { G.hintsOff = localStorage.getItem('pm_hints') === 'off'; } catch (e) { /* archivio non disponibile */ }

const WP_DESC = {
  mitra: '<span class="good">Forte contro i telai leggeri.</span> <span class="bad">Debole contro i pesanti e gli edifici.</span> Gittata corta, raffiche continue.',
  laser: '<span class="good">Forte contro i telai medi.</span> <span class="bad">Debole contro leggeri, pesanti ed edifici.</span> Gittata media, colpisce all\'istante.',
  cannone: '<span class="good">Forte contro i telai pesanti e gli edifici.</span> <span class="bad">Debole contro i leggeri.</span> Gittata media, colpi lenti e potenti.',
  missili: '<span class="good">Gittata lunga: colpisce per primo e da fuori tiro delle torrette.</span> Buono contro medi, pesanti ed edifici. <span class="bad">Debole contro i leggeri.</span>',
};
const CH_DESC = { leggero: 'Veloce ed economico, poca corazza.', medio: 'Equilibrato.', pesante: 'Lento, molta corazza.' };
const css = (h) => '#' + h.toString(16).padStart(6, '0');

// ---------------------------------------------------------------- schermo e rotazione
let forcedRot = false;
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight, portrait = vh > vw * 1.05;
  if (!portrait) forcedRot = false;
  G.rot = portrait && forcedRot;
  $('rotate').classList.toggle('hidden', !(portrait && !forcedRot));
  root.classList.toggle('rot', G.rot);
  if (G.rot) { G.W = vh; G.H = vw; root.style.width = vh + 'px'; root.style.height = vw + 'px'; root.style.transform = 'translate(' + vw + 'px,0) rotate(90deg)'; }
  else { G.W = vw; G.H = vh; root.style.width = vw + 'px'; root.style.height = vh + 'px'; root.style.transform = 'none'; }
  R.resize(G.W, G.H, window.devicePixelRatio || 1);
  if (portrait && !forcedRot && G.started && !G.over) setPaused(true);
  if (G.designOpen) placePreview();
}
// coordinate del tocco nel sistema del gioco (anche quando il gioco è ruotato di 90 gradi)
function toLocal(e) { return G.rot ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY }; }
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 250));
$('rotBtn').addEventListener('click', () => { forcedRot = true; layout(); });

// niente scorrimento, zoom o menu del browser
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'dblclick', 'selectstart']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('pointerdown', () => snd.unlock(), true);
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G.started && !G.over) setPaused(true); snd.suspend(); } else snd.resume(); });
R.onContext = (ok) => { if (!ok && G.started && !G.over) setPaused(true); if (!ok) toast('Grafica sospesa dal sistema: attendi…', true); else toast('Grafica ripristinata'); };

// ---------------------------------------------------------------- suoni e scritte volanti
R.onSound = (name, x, y) => {
  const d = Math.hypot(x - R.cam.x, y - R.cam.z);
  snd.play(name, Math.max(0, 1 - d / (R.cam.dist * 1.1)));
};
const popups = [];
for (let i = 0; i < 8; i++) { const el = document.createElement('div'); el.className = 'popup hidden'; $('popups').appendChild(el); popups.push({ el, t: 0, x: 0, y: 0, on: false }); }
R.onPopup = (x, y, text) => { const p = popups.find(q => !q.on); if (!p) return; p.on = true; p.t = 0; p.x = x; p.y = y; p.el.textContent = text; p.el.classList.remove('hidden'); };
const _sp = { x: 0, y: 0, z: 0 };
function updatePopups(dt) {
  for (const p of popups) {
    if (!p.on) continue;
    p.t += dt; if (p.t > 1.2) { p.on = false; p.el.classList.add('hidden'); continue; }
    R.worldToScreen(p.x, p.y, 1.6 + p.t * 1.2, _sp);
    p.el.style.transform = 'translate(' + (_sp.x - 14).toFixed(1) + 'px,' + (_sp.y - 10).toFixed(1) + 'px)'; p.el.style.opacity = (1 - p.t / 1.2).toFixed(2);
  }
}
let toastT = 0;
function toast(msg, alert) { const t = $('toast'); t.textContent = msg; t.className = 'show' + (alert ? ' alert' : ''); clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2200); }

// ---------------------------------------------------------------- icone
const thumbs = new Map();
function thumb(kind, a, b) { const k = kind + a + (b || ''); if (!thumbs.has(k)) thumbs.set(k, R.thumb(kind, a, b)); return thumbs.get(k); }

// ---------------------------------------------------------------- partita
function startMatch(level) {
  G.level = level;
  const seed = params.has('seed') ? +params.get('seed') : (Date.now() % 100000) + 1;
  const sim = G.sim = new Sim({ seed });
  sim.ais[1] = new AI(sim, 1, level, seed + 3);
  if (params.has('auto')) sim.ais[0] = new AI(sim, 0, params.get('auto'), seed + 5); // prove: gioca da solo
  R.setSim(sim, ME);
  G.started = true; G.over = false; G.acc = 0; G.endT = 0; G.speed = 1; G.stance = 'amove'; G.boxMode = false; G.placing = null; G.lastAlert = -99;
  G.sel.clear(); G.stats.orders = 0; G.stats.panned = 0;
  R.cam.x = 15; R.cam.z = 13; R.cam.dist = 27;
  $('start').classList.add('hidden'); $('end').classList.add('hidden'); $('hud').classList.remove('hidden');
  setPaused(false); closeDesign(); cancelPlacing(); $('buildmenu').classList.add('hidden');
  $('speedBtn').textContent = '1×'; $('boxBtn').classList.remove('on');
  buildMenu(); prodSig = ''; selSig = '';
  G.hintI = -1; if (!G.hintsOff) nextHint();
  updateHud(true);
}
function showMenu() { $('end').classList.add('hidden'); $('hud').classList.add('hidden'); $('start').classList.remove('hidden'); G.started = false; R.fogEnabled = false; R.cam.dist = 30; }
function endMatch() {
  const sim = G.sim, win = sim.winner === ME, S = sim.teams[ME].stats, t = Math.floor(sim.time);
  const title = $('endTitle'); title.textContent = sim.winner < 0 ? 'Pareggio' : (win ? 'Vittoria' : 'Sconfitta'); title.className = win ? 'win' : 'lose';
  $('endSub').textContent = (sim.stalemate ? 'Cristalli esauriti: conta chi ha conservato più edifici · ' : (win ? 'Centro di comando nemico distrutto · ' : 'Il tuo centro di comando è stato distrutto · ')) + 'Livello ' + G.level;
  const rows = [['Durata', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')], ['Mech costruiti', S.built], ['Mech persi', S.lost], ['Mech nemici distrutti', S.kills], ['Edifici nemici distrutti', S.bKills], ['Cristalli raccolti', S.harvested]];
  $('stats').innerHTML = rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('');
  $('end').classList.remove('hidden'); $('hud').classList.add('hidden'); closeDesign(); cancelPlacing();
  snd.play(win ? 'win' : 'lose');
}
function setPaused(p) {
  G.paused = p;
  $('pausebanner').classList.toggle('hidden', !p || !G.started || G.over);
  $('pauseBtn').classList.toggle('on', p);
  $('pauseBtn').firstElementChild.firstElementChild.setAttribute('href', p ? '#i-play' : '#i-pause');
}

function stepSim(n) {
  const sim = G.sim;
  for (let i = 0; i < n; i++) {
    sim.step();
    if (sim.events.length) { R.handleEvents(sim.events); gameEvents(sim.events); sim.events.length = 0; }
  }
}
function gameEvents(events) {
  for (const e of events) {
    if (e.t === 'over') { G.over = true; G.endT = 2.6; G.sel.clear(); }
    else if (e.t === 'built' && e.team === ME) { if (e.type === 'fabbrica') hintEvent('factory'); if (e.type === 'laboratorio') toast('Laboratorio pronto: telaio Pesante e Missili sbloccati'); }
    else if (e.t === 'unit' && e.team === ME) hintEvent('unit');
    else if (e.t === 'die' && e.team === ME && e.b && e.type !== 'centro') toast(BUILDINGS[e.type].name + ' distrutta', true);
  }
  const L = G.sim.teams[ME].lastHit;
  if (L.t > G.lastAlert + 14 && G.sim.time - L.t < 0.2) { G.lastAlert = L.t; toast('La base è sotto attacco!', true); snd.play('alert'); G.ping = { x: L.x, y: L.y, t: 3 }; }
}

// ---------------------------------------------------------------- ciclo principale
let lastTs = 0, fAcc = 0, fN = 0, hudT = 0, mmT = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (ts - lastTs) / 1000 || 0.016); lastTs = ts;
  if (!G.sim || R.lost) return;
  const running = G.started && !G.paused && !G.manual;
  if (running) {
    G.acc += dt * G.speed;
    let n = Math.floor(G.acc / TICK); G.acc -= n * TICK; if (n > 8) n = 8;
    stepSim(n);
  }
  if (G.over && G.endT > 0) { G.endT -= dt; if (G.endT <= 0) endMatch(); }
  if (!G.started) { const t = ts / 1000; R.cam.x = 17 + Math.sin(t * 0.13) * 4; R.cam.z = 14 + Math.cos(t * 0.1) * 3; }
  keysPan(dt);
  R.frame(dt, G.manual ? 1 : G.acc / TICK, running || G.over || !G.started || G.manual);
  updatePopups(dt);
  if (G.started) {
    hudT -= dt; if (hudT <= 0) { hudT = 0.15; updateHud(); }
    mmT -= dt; if (mmT <= 0) { mmT = 0.2; drawMinimap(); }
    if (G.ping) { G.ping.t -= dt; if (G.ping.t <= 0) G.ping = null; }
  }
  // se i fotogrammi sono lenti si abbassa la qualità (mai durante le prove con qualità fissata)
  if (!G.qLock && running) { fAcc += dt; fN++; if (fN >= 100) { if (fAcc / fN > 0.027 && R.quality < 3) R.setQuality(R.quality + 1); fAcc = 0; fN = 0; } }
}

// ---------------------------------------------------------------- barra in alto, produzione, selezione
let prodSig = '', selSig = '';
function myBuildings(type) { return G.sim.buildings.filter(b => b.team === ME && b.type === type && b.done); }
function updateHud(force) {
  const sim = G.sim, T = sim.teams[ME];
  $('money').textContent = Math.floor(T.money);
  $('cap').textContent = sim.capUsed(ME) + '/' + CAP;
  const t = Math.floor(sim.time); $('clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  for (const id of G.sel) if (!sim.byId.has(id)) G.sel.delete(id);
  updateProd(); updateSel(); updateBuildMenu(); checkHints();
  if (G.placing) updatePlaceMsg();
}

function updateProd() {
  const sim = G.sim, T = sim.teams[ME], fabs = myBuildings('fabbrica'), refs = myBuildings('raffineria');
  const sig = (fabs.length ? 'f' : '') + (refs.length ? 'r' : '') + G.designs.map(d => d.ch + d.wp).join(',');
  const bar = $('prodbar');
  if (sig !== prodSig) {
    prodSig = sig;
    let h = '';
    if (refs.length) h += '<div class="btn pbtn" data-k="harv" aria-label="Raccoglitore"><img src="' + thumb('harv', '') + '"><div class="cost">' + HARV.cost + '</div><div class="bar"><i></i></div></div>';
    if (fabs.length) {
      for (const d of G.designs) h += '<div class="btn pbtn" data-k="' + d.ch + ':' + d.wp + '" aria-label="' + CHASSIS[d.ch].name + ' ' + WEAPONS[d.wp].name + '"><i class="wtag" style="color:' + css(WEAPON_COLORS[d.wp]) + '"></i><img src="' + thumb('mech', d.ch, d.wp) + '"><div class="cost">' + designCost(d.ch, d.wp) + '</div><div class="bar"><i></i></div></div>';
      h += '<div class="btn pbtn gold" id="newDesign" aria-label="Nuovo progetto">+</div>';
    }
    bar.innerHTML = h;
  }
  // code e avanzamento
  const q = {}, prog = {};
  for (const b of sim.buildings) if (b.team === ME) b.queue.forEach((it, i) => { const k = it.kind === 'harv' ? 'harv' : it.ch + ':' + it.wp; q[k] = (q[k] || 0) + 1; if (i === 0) prog[k] = Math.max(prog[k] || 0, it.t / it.time); });
  const full = sim.capUsed(ME) >= CAP;
  for (const el of bar.children) {
    const k = el.dataset.k; if (!k) continue;
    let ok;
    if (k === 'harv') ok = T.money >= HARV.cost && sim.harvCount(ME) < refs.length * HARV_PER_REF;
    else { const [ch, wp] = k.split(':'); ok = T.money >= designCost(ch, wp) && !full && sim.designAllowed(ME, ch, wp); }
    el.classList.toggle('off', !ok);
    let badge = el.querySelector('.q');
    if (q[k]) { if (!badge) { badge = document.createElement('div'); badge.className = 'q'; el.appendChild(badge); } if (badge.textContent !== String(q[k])) badge.textContent = q[k]; }
    else if (badge) badge.remove();
    el.querySelector('.bar i').style.width = ((prog[k] || 0) * 100).toFixed(0) + '%';
  }
  bar.classList.toggle('hidden', !!G.placing || G.designOpen);
}
$('prodbar').addEventListener('click', (e) => {
  const el = e.target.closest('.pbtn'); if (!el) return;
  if (el.id === 'newDesign') { openDesign(); return; }
  const k = el.dataset.k, sim = G.sim;
  if (e.target.classList.contains('q')) { // tocco sul numero: annulla un mech in coda
    for (const b of sim.buildings) if (b.team === ME && sim.cmd(ME, { c: 'cancel', bid: b.id, key: k }).ok) { snd.play('click'); break; }
    updateHud(); return;
  }
  const r = k === 'harv' ? sim.cmd(ME, { c: 'harvester' }) : sim.cmd(ME, { c: 'produce', ch: k.split(':')[0], wp: k.split(':')[1] });
  if (r.ok) { snd.play('click'); hintEvent('produce'); } else { toast(r.reason || 'Non disponibile'); snd.play('error'); }
  updateHud();
});

function updateSel() {
  const sim = G.sim, box = $('selinfo');
  const ents = []; for (const id of G.sel) { const e = sim.byId.get(id); if (e) ents.push(e); }
  if (!ents.length || G.placing || G.designOpen) { if (selSig !== '') { selSig = ''; box.classList.add('hidden'); } return; }
  let title, sub, btns = '', sig;
  const b = ents[0].isB ? ents[0] : null;
  if (b) {
    const def = BUILDINGS[b.type];
    title = def.name; sub = b.done ? 'Integrità ' + Math.ceil(b.hp) + ' / ' + b.maxHp : 'In costruzione ' + Math.floor(b.progress * 100) + '%';
    const canFix = b.done && b.hp < b.maxHp, arm = G.sellArm === b.id;
    if (b.done) btns += '<div class="btn' + (b.repair ? ' on' : '') + (canFix ? '' : ' off') + '" data-a="repair"><svg class="i"><use href="#i-fix"/></svg>Ripara</div>';
    if (b.type !== 'centro') btns += '<div class="btn' + (arm ? ' red on' : '') + '" data-a="sell"><svg class="i"><use href="#i-sell"/></svg>' + (arm ? 'Sicuro?' : 'Vendi') + '</div>';
    if (b.type === 'fabbrica' && b.done) sub += ' · tocca il terreno: punto di raccolta';
    sig = 'b' + b.id + b.done + b.repair + canFix + arm;
  } else {
    const mechs = ents.filter(u => u.kind === 'mech'), harv = ents.length - mechs.length;
    if (mechs.length === 1 && !harv) { const u = mechs[0]; title = CHASSIS[u.ch].name + ' · ' + WEAPONS[u.wp].name; sub = 'Integrità ' + Math.ceil(u.hp) + ' / ' + u.maxHp; }
    else if (!mechs.length) { title = harv > 1 ? harv + ' raccoglitori' : 'Raccoglitore'; sub = 'Tocca i cristalli per raccogliere'; }
    else { title = mechs.length + ' mech' + (harv ? ' + ' + harv + ' racc.' : ''); sub = G.stance === 'amove' ? 'Attaccano chi incontrano' : 'Marciano senza fermarsi'; }
    if (mechs.length) {
      btns += '<div class="btn' + (G.stance === 'amove' ? ' on' : '') + '" data-a="stance"><svg class="i"><use href="#' + (G.stance === 'amove' ? 'i-atk' : 'i-move') + '"/></svg>' + (G.stance === 'amove' ? 'Attacco' : 'Marcia') + '</div>';
      btns += '<div class="btn" data-a="stop" aria-label="Fermi"><svg class="i"><use href="#i-stop"/></svg></div>';
    }
    sig = 'u' + ents.length + ':' + mechs.length + G.stance + (mechs.length === 1 ? mechs[0].id : '');
  }
  btns += '<div class="btn" data-a="none" aria-label="Deseleziona" style="flex:0 0 44px"><svg class="i"><use href="#i-x"/></svg></div>';
  if (sig !== selSig) { selSig = sig; box.innerHTML = '<div class="title"></div><div class="sub"></div><div class="row">' + btns + '</div>'; box.classList.remove('hidden'); }
  box.children[0].textContent = title; box.children[1].textContent = sub;
}
$('selinfo').addEventListener('click', (e) => {
  const el = e.target.closest('.btn'); if (!el) return;
  const a = el.dataset.a, sim = G.sim, ids = [...G.sel], first = sim.byId.get(ids[0]);
  snd.play('click');
  if (a === 'none') G.sel.clear();
  else if (a === 'stance') G.stance = G.stance === 'amove' ? 'move' : 'amove';
  else if (a === 'stop') sim.cmd(ME, { c: 'stop', ids });
  else if (a === 'repair' && first) { const r = sim.cmd(ME, { c: 'repair', bid: first.id }); if (first.hp >= first.maxHp) toast('Edificio già integro'); else if (r.ok && first.repair) toast('Riparazione avviata (costa cristalli)'); }
  else if (a === 'sell' && first) {
    if (G.sellArm === first.id) { const r = sim.cmd(ME, { c: 'sell', bid: first.id }); G.sellArm = 0; if (r.ok) G.sel.clear(); }
    else { G.sellArm = first.id; setTimeout(() => { G.sellArm = 0; }, 2500); }
  }
  updateHud();
});

// ---------------------------------------------------------------- costruzione
function buildMenu() {
  $('buildmenu').innerHTML = B_KEYS.map(k => '<div class="btn bbtn" data-t="' + k + '"><img src="' + thumb('building', k) + '"><div><b>' + BUILDINGS[k].name + '</b><span><i class="gem"></i>' + BUILDINGS[k].cost + '</span></div></div>').join('');
}
function updateBuildMenu() {
  const m = $('buildmenu'); if (m.classList.contains('hidden')) return;
  const money = G.sim.teams[ME].money;
  for (const el of m.children) el.classList.toggle('off', money < BUILDINGS[el.dataset.t].cost);
}
$('buildBtn').addEventListener('click', () => {
  snd.play('click');
  if (G.placing) { cancelPlacing(); return; }
  const m = $('buildmenu'); m.classList.toggle('hidden'); $('buildBtn').classList.toggle('on', !m.classList.contains('hidden'));
  updateBuildMenu(); hintEvent('menu');
});
$('buildmenu').addEventListener('click', (e) => {
  const el = e.target.closest('.bbtn'); if (!el) return;
  const type = el.dataset.t;
  if (G.sim.teams[ME].money < BUILDINGS[type].cost) { toast('Cristalli insufficienti: servono ' + BUILDINGS[type].cost); snd.play('error'); return; }
  snd.play('click'); startPlacing(type);
});
function startPlacing(type) {
  $('buildmenu').classList.add('hidden'); $('buildBtn').classList.remove('on');
  const sim = G.sim, s = BUILDINGS[type].size, c = R.screenToGround(G.W / 2, G.H / 2);
  // parte dal punto valido più vicino al centro dello schermo
  let best = null, bd = 1e9;
  for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
    const gx = Math.round(c.x + dx - s / 2), gy = Math.round(c.y + dy - s / 2), d = dx * dx + dy * dy;
    if (d < bd && sim.canPlace(ME, type, gx, gy).ok) { bd = d; best = { x: gx, y: gy }; }
  }
  if (!best) best = { x: Math.round(c.x - s / 2), y: Math.round(c.y - s / 2) };
  G.placing = { type, x: best.x, y: best.y, ok: false };
  G.sel.clear();
  $('placebar').classList.remove('hidden');
  updatePlaceMsg(); updateHud();
}
function updatePlaceMsg() {
  const p = G.placing, def = BUILDINGS[p.type], T = G.sim.teams[ME];
  let r = G.sim.canPlace(ME, p.type, p.x, p.y);
  if (r.ok && T.money < def.cost) r = { ok: false, reason: 'Cristalli insufficienti' };
  p.ok = r.ok; R.ghost = p;
  const m = $('placeMsg'); m.className = 'msg' + (r.ok ? '' : ' bad');
  m.innerHTML = def.name + ' · ' + def.cost + '<small>' + (r.ok ? 'Tocca il terreno per spostarla' : r.reason) + '</small>';
  $('placeOk').classList.toggle('off', !r.ok);
}
function movePlacing(gx, gy) { const p = G.placing, s = BUILDINGS[p.type].size; p.x = Math.round(gx - s / 2); p.y = Math.round(gy - s / 2); updatePlaceMsg(); }
function confirmPlacing() {
  const p = G.placing; if (!p) return;
  const r = G.sim.cmd(ME, { c: 'build', type: p.type, x: p.x, y: p.y });
  if (r.ok) { hintEvent('placed:' + p.type); cancelPlacing(); } else { toast(r.reason || 'Qui non si può costruire'); snd.play('error'); }
  updateHud();
}
function cancelPlacing() { G.placing = null; R.ghost = null; $('placebar').classList.add('hidden'); }
$('placeOk').addEventListener('click', confirmPlacing);
$('placeNo').addEventListener('click', () => { snd.play('click'); cancelPlacing(); updateHud(); });

// ---------------------------------------------------------------- officina (progetto dei mech)
function openDesign() { G.designOpen = true; R.pvSpin = 4.1; $('minimapBox').style.visibility = 'hidden'; $('design').classList.remove('hidden'); snd.play('click'); renderDesign(); placePreview(); updateHud(); hintEvent('design'); }
function closeDesign() { G.designOpen = false; $('minimapBox').style.visibility = ''; $('design').classList.add('hidden'); R.setPreview(null); }
function placePreview() {
  const el = $('dprev'); let x = 0, y = 0, n = el;
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  R.setPreview({ x: x + 2, y: y + 2, w: el.offsetWidth - 2, h: el.offsetHeight - 4 }, G.cur.ch, G.cur.wp);
}
function renderDesign() {
  const sim = G.sim, cur = G.cur, lab = sim.hasBuilding(ME, 'laboratorio');
  $('dCh').innerHTML = CH_KEYS.map(k => { const c = CHASSIS[k], lock = c.lab && !lab; return '<div class="btn opt' + (cur.ch === k ? ' on' : '') + (lock ? ' locked' : '') + '" data-k="' + k + '"><b>' + c.name + '</b><span>' + (lock ? 'Serve il Laboratorio' : 'Corazza ' + c.hp + ' · ' + c.cost) + '</span></div>'; }).join('');
  $('dWp').innerHTML = WP_KEYS.map(k => { const w = WEAPONS[k], lock = w.lab && !lab; return '<div class="btn opt' + (cur.wp === k ? ' on' : '') + (lock ? ' locked' : '') + '" data-k="' + k + '"><b style="color:' + css(WEAPON_COLORS[k]) + '">' + w.name + '</b><span>' + (lock ? 'Serve il Laboratorio' : 'Gittata ' + w.range + ' · ' + w.cost) + '</span></div>'; }).join('');
  const C = CHASSIS[cur.ch], W = WEAPONS[cur.wp];
  $('dName').textContent = C.name + ' · ' + W.name;
  $('dStats').innerHTML = '<span>Corazza ' + C.hp + '</span><span>Velocità ' + C.speed + '</span>';
  $('ddesc').innerHTML = '<b>' + W.name + '.</b> ' + WP_DESC[cur.wp] + '<br><b>Telaio ' + C.name.toLowerCase() + '.</b> ' + CH_DESC[cur.ch];
  const names = ['Leggeri', 'Medi', 'Pesanti', 'Edifici'];
  $('dbars').innerHTML = names.map((n, i) => '<div>Danni a ' + n.toLowerCase() + '<i><b style="width:' + Math.round(W.mult[i] / 1.6 * 100) + '%;background:' + (W.mult[i] >= 1.3 ? 'var(--green)' : W.mult[i] <= 0.75 ? '#ff7a66' : 'var(--gold)') + '"></b></i></div>').join('');
  const cost = designCost(cur.ch, cur.wp), locked = !sim.designAllowed(ME, cur.ch, cur.wp);
  $('dLock').textContent = locked ? 'Costruisci un Laboratorio per sbloccare questo progetto.' : '';
  $('dBuild').innerHTML = 'Costruisci · <i class="gem" style="display:inline-block;width:9px;height:9px;background:var(--green);transform:rotate(45deg);margin:0 2px 0 4px"></i>' + cost;
  $('dBuild').classList.toggle('off', locked);
  R.setPreview(R.pvRect, cur.ch, cur.wp);
}
$('dCh').addEventListener('click', (e) => { const el = e.target.closest('.opt'); if (!el) return; G.cur.ch = el.dataset.k; snd.play('click'); renderDesign(); });
$('dWp').addEventListener('click', (e) => { const el = e.target.closest('.opt'); if (!el) return; G.cur.wp = el.dataset.k; snd.play('click'); renderDesign(); });
$('dClose').addEventListener('click', () => { snd.play('click'); closeDesign(); updateHud(); });
$('design').addEventListener('click', (e) => { if (e.target === $('design')) { closeDesign(); updateHud(); } });
$('dBuild').addEventListener('click', () => {
  const { ch, wp } = G.cur, sim = G.sim;
  if (!sim.designAllowed(ME, ch, wp)) { toast('Serve il Laboratorio'); snd.play('error'); return; }
  // il progetto entra fra i pulsanti rapidi (i 4 più recenti)
  G.designs = [{ ch, wp }].concat(G.designs.filter(d => !(d.ch === ch && d.wp === wp))).slice(0, 4);
  const r = sim.cmd(ME, { c: 'produce', ch, wp });
  if (r.ok) { snd.play('click'); hintEvent('produce'); toast(CHASSIS[ch].name + ' · ' + WEAPONS[wp].name + ' in produzione'); } else { toast((r.reason || 'Non disponibile') + ' · progetto salvato'); snd.play('error'); }
  closeDesign(); updateHud();
});

// ---------------------------------------------------------------- pulsanti vari
$('pauseBtn').addEventListener('click', () => { snd.play('click'); setPaused(!G.paused); });
$('speedBtn').addEventListener('click', () => { snd.play('click'); G.speed = G.speed === 1 ? 2 : 1; $('speedBtn').textContent = G.speed + '×'; $('speedBtn').classList.toggle('on', G.speed === 2); });
$('muteBtn').addEventListener('click', () => { snd.setMuted(!snd.muted); $('muteBtn').firstElementChild.firstElementChild.setAttribute('href', snd.muted ? '#i-mute' : '#i-snd'); $('muteBtn').classList.toggle('on', snd.muted); snd.play('click'); });
$('allBtn').addEventListener('click', () => {
  snd.play('click'); G.sel.clear();
  for (const u of G.sim.units) if (u.team === ME && u.kind === 'mech') G.sel.add(u.id);
  if (!G.sel.size) toast('Non hai ancora mech da combattimento');
  updateHud();
});
$('boxBtn').addEventListener('click', () => { snd.play('click'); G.boxMode = !G.boxMode; $('boxBtn').classList.toggle('on', G.boxMode); if (G.boxMode) toast('Trascina sul terreno per selezionare un gruppo'); });
$('lvls').addEventListener('click', (e) => { const el = e.target.closest('.btn'); if (!el) return; for (const b of $('lvls').children) b.classList.toggle('on', b === el); G.level = el.dataset.lv; snd.play('click'); });
$('playBtn').addEventListener('click', () => { snd.unlock(); R.fogEnabled = !params.has('nofog'); startMatch(G.level); });
$('againBtn').addEventListener('click', () => startMatch(G.level));
$('menuBtn').addEventListener('click', showMenu);

// ---------------------------------------------------------------- suggerimenti della prima partita
const HINTS = [
  { text: 'Trascina con un dito per muovere la visuale, pizzica con due dita per lo zoom.', done: () => G.stats.panned > 60 },
  { text: 'Tocca il martello in basso a destra e costruisci una Fabbrica vicino alla base.', done: () => G.sim.countBuildings(ME, 'fabbrica', true) > 0 },
  { text: 'Con la Fabbrica pronta, in basso compaiono i mech: tocca un progetto per produrlo, oppure + per crearne uno tuo.', wait: () => G.sim.countBuildings(ME, 'fabbrica') > 0, done: () => G.sim.teams[ME].stats.built > 0 || G.sim.capUsed(ME) > 0 },
  { text: 'Tocca un mech per selezionarlo (doppio tocco: tutti quelli uguali), poi tocca il terreno per muoverlo o un nemico per attaccarlo.', wait: () => G.sim.mechCount(ME) > 0, done: () => G.stats.orders > 0 },
  { text: 'I cristalli finiscono: costruisci un\'altra Raffineria vicino a un nuovo campo. Vinci distruggendo il centro di comando nemico.', done: () => false, time: 12 },
];
let hintShown = false, hintT = 0;
function nextHint() { G.hintI++; hintShown = false; $('hint').classList.add('hidden'); }
function hintEvent() { checkHints(); }
function checkHints() {
  if (G.hintsOff || G.hintI < 0 || G.hintI >= HINTS.length || !G.started) return;
  const h = HINTS[G.hintI];
  if (!hintShown) { if (h.wait && !h.wait()) return; hintShown = true; hintT = G.sim.time; $('hintText').textContent = h.text; $('hint').classList.remove('hidden'); }
  if (h.done() || (h.time && G.sim.time - hintT > h.time)) nextHint();
  $('hint').classList.toggle('hidden', !hintShown || G.designOpen || !!G.placing);
}
$('hintOk').addEventListener('click', () => { snd.play('click'); nextHint(); });
$('hintSkip').addEventListener('click', () => { snd.play('click'); G.hintsOff = true; $('hint').classList.add('hidden'); try { localStorage.setItem('pm_hints', 'off'); } catch (e) { /* pazienza */ } });

// ---------------------------------------------------------------- minimappa (ruotata come la visuale)
const mm = $('minimap'), mctx = mm.getContext('2d'), MW = 136, MH = 104;
const mmImg = mctx.createImageData(MW, MH), mmTmp = document.createElement('canvas'); mmTmp.width = MW; mmTmp.height = MH;
const mmCell = new Int32Array(MW * MH);
for (let py = 0; py < MH; py++) for (let px = 0; px < MW; px++) {
  const a = (px + 0.5) / MW * 2 * N, b = (MH / 2 - py - 0.5) / MH * 2 * N, x = Math.floor((a + b) / 2), y = Math.floor((a - b) / 2);
  mmCell[py * MW + px] = (x >= 0 && y >= 0 && x < N && y < N) ? y * N + x : -1;
}
function mmPos(x, y) { return [(x + y) / (2 * N) * MW * 2, (MH / 2 - (x - y) / (2 * N) * MH) * 2]; }
function drawMinimap() {
  const sim = G.sim, T = sim.teams[ME], d = mmImg.data, fog = R.fogEnabled;
  for (let i = 0; i < MW * MH; i++) {
    const c = mmCell[i]; let r = 0, g = 0, b = 0, a = 0;
    if (c >= 0) {
      a = 235;
      if (sim.rock[c]) { r = 58; g = 50; b = 46; } else if (sim.crystal[c] > 0) { r = 80; g = 255; b = 110; } else { r = 205; g = 150; b = 88; }
      const k = !fog || T.vis[c] ? 1 : (T.explored[c] ? 0.6 : 0.3);
      r = r * k + (1 - k) * 16; g = g * k + (1 - k) * 24; b = b * k + (1 - k) * 34;
    }
    d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = a;
  }
  mmTmp.getContext('2d').putImageData(mmImg, 0, 0);
  mctx.clearRect(0, 0, MW * 2, MH * 2); mctx.imageSmoothingEnabled = true; mctx.drawImage(mmTmp, 0, 0, MW * 2, MH * 2);
  for (const b of sim.buildings) {
    if (b.team !== ME && fog && !T.known.has(b.id)) continue;
    const [x, y] = mmPos(b.x, b.y), s = b.size * 2.2; mctx.fillStyle = TEAM_CSS[b.team]; mctx.fillRect(x - s / 2, y - s / 2, s, s); mctx.strokeStyle = '#fff'; mctx.lineWidth = 1; mctx.strokeRect(x - s / 2, y - s / 2, s, s);
  }
  for (const u of sim.units) {
    if (u.team !== ME && fog && !T.vis[Math.floor(u.y) * N + Math.floor(u.x)]) continue;
    const [x, y] = mmPos(u.x, u.y); mctx.fillStyle = u.team === ME ? (G.sel.has(u.id) ? '#ffffff' : '#7cc4ff') : '#ff6a4a'; mctx.fillRect(x - 2.5, y - 2.5, 5, 5);
  }
  const c = R.viewCorners(); mctx.strokeStyle = 'rgba(255,255,255,0.9)'; mctx.lineWidth = 2; mctx.beginPath();
  c.forEach((p, i) => { const [x, y] = mmPos(p.x, p.y); if (i) mctx.lineTo(x, y); else mctx.moveTo(x, y); }); mctx.closePath(); mctx.stroke();
  if (G.ping) { const [x, y] = mmPos(G.ping.x, G.ping.y), r = 6 + (G.ping.t % 0.8) * 22; mctx.strokeStyle = '#ff5a3c'; mctx.lineWidth = 3; mctx.beginPath(); mctx.arc(x, y, r, 0, 6.283); mctx.stroke(); }
}
function mmJump(e) {
  // posizione del tocco dentro la minimappa, valida anche con il gioco ruotato
  const p = toLocal(e), box = $('minimapBox'); let ox = 0, oy = 0, n = box; while (n && n !== root) { ox += n.offsetLeft; oy += n.offsetTop; n = n.offsetParent; }
  const px = (p.x - ox) / box.offsetWidth * MW, py = (p.y - oy) / box.offsetHeight * MH;
  const a = px / MW * 2 * N, b = (MH / 2 - py) / MH * 2 * N;
  R.cam.x = Math.max(1, Math.min(N - 1, (a + b) / 2)); R.cam.z = Math.max(1, Math.min(N - 1, (a - b) / 2));
}
let mmDown = false;
mm.addEventListener('pointerdown', (e) => { mmDown = true; try { mm.setPointerCapture(e.pointerId); } catch (x) { /* non importa */ } mmJump(e); e.preventDefault(); });
mm.addEventListener('pointermove', (e) => { if (mmDown) mmJump(e); });
mm.addEventListener('pointerup', () => { mmDown = false; }); mm.addEventListener('pointercancel', () => { mmDown = false; });

// ---------------------------------------------------------------- tocchi sul campo di gioco
const ptrs = new Map();
let mode = 'none', longT = 0, pinch = null, boxStart = null, lastTap = { t: 0, key: '', x: 0, y: 0 };
const g0 = { x: 0, y: 0 }, g1 = { x: 0, y: 0 };
function startBox(p) { mode = 'box'; boxStart = { x: p.sx, y: p.sy }; const b = $('boxsel'); b.classList.remove('hidden'); drawBox(p); }
function drawBox(p) { const b = $('boxsel').style, x0 = Math.min(boxStart.x, p.x), y0 = Math.min(boxStart.y, p.y); b.left = x0 + 'px'; b.top = y0 + 'px'; b.width = Math.abs(p.x - boxStart.x) + 'px'; b.height = Math.abs(p.y - boxStart.y) + 'px'; }
canvas.addEventListener('pointerdown', (e) => {
  if (!G.started || G.over) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* non importa */ }
  const l = toLocal(e), p = { x: l.x, y: l.y, sx: l.x, sy: l.y, t: performance.now(), mouse: e.pointerType === 'mouse', button: e.button };
  ptrs.set(e.pointerId, p);
  clearTimeout(longT);
  if (ptrs.size === 1) {
    mode = 'tap';
    if (p.mouse && p.button !== 0) mode = p.button === 2 ? 'rtap' : 'pan';
    else if (!p.mouse && !G.placing) longT = setTimeout(() => { if (mode === 'tap' && ptrs.size === 1) { startBox(p); toast('Trascina per selezionare un gruppo'); } }, 380);
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    mode = 'pinch'; $('boxsel').classList.add('hidden');
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) { if (G.placing && e.pointerType === 'mouse') { const l = toLocal(e), g = R.screenToGround(l.x, l.y); movePlacing(g.x, g.y); } return; }
  const l = toLocal(e), px = p.x, py = p.y; p.x = l.x; p.y = l.y;
  if (mode === 'tap' || mode === 'rtap') {
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > (p.mouse ? 5 : 10)) {
      clearTimeout(longT);
      if (mode === 'rtap') mode = 'pan';
      else if (G.placing) mode = 'pan';
      else if (G.boxMode || p.mouse) startBox(p); else mode = 'pan';
    }
  }
  if (mode === 'pan') {
    R.screenToGround(px, py, g0); R.screenToGround(p.x, p.y, g1);
    R.cam.x -= g1.x - g0.x; R.cam.z -= g1.y - g0.y; G.stats.panned += Math.abs(p.x - px) + Math.abs(p.y - py);
  } else if (mode === 'box') drawBox(p);
  else if (mode === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (pinch.d > 0 && d > 0) R.cam.dist = Math.max(15, Math.min(46, R.cam.dist * pinch.d / d));
    R.screenToGround(pinch.mx, pinch.my, g0); R.screenToGround(mx, my, g1); R.cam.x -= g1.x - g0.x; R.cam.z -= g1.y - g0.y;
    pinch.d = d; pinch.mx = mx; pinch.my = my; G.stats.panned += 5;
  }
});
function pointerEnd(e, cancelled) {
  const p = ptrs.get(e.pointerId); if (!p) return;
  ptrs.delete(e.pointerId); clearTimeout(longT);
  if (mode === 'tap' && !cancelled) tap(p.x, p.y, p.mouse, false, e.shiftKey, e.timeStamp);
  else if (mode === 'rtap' && !cancelled) tap(p.x, p.y, true, true, false);
  else if (mode === 'box') { if (!cancelled) boxSelect(boxStart.x, boxStart.y, p.x, p.y); $('boxsel').classList.add('hidden'); if (G.boxMode) { G.boxMode = false; $('boxBtn').classList.remove('on'); } }
  if (ptrs.size === 1 && mode === 'pinch') mode = 'pan'; else if (ptrs.size === 0) mode = 'none';
}
canvas.addEventListener('pointerup', (e) => pointerEnd(e, false));
canvas.addEventListener('pointercancel', (e) => pointerEnd(e, true));
canvas.addEventListener('wheel', (e) => { e.preventDefault(); R.cam.dist = Math.max(15, Math.min(46, R.cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });

const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (!G.started) return;
  if (e.code === 'Space') { setPaused(!G.paused); e.preventDefault(); }
  if (e.code === 'Escape') { if (G.designOpen) closeDesign(); else if (G.placing) cancelPlacing(); else G.sel.clear(); updateHud(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
function keysPan(dt) {
  if (!keys.size || !G.started) return;
  const s = 560 * dt; let dx = 0, dy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= s; if (keys.has('KeyD') || keys.has('ArrowRight')) dx += s;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= s; if (keys.has('KeyS') || keys.has('ArrowDown')) dy += s;
  if (dx || dy) { R.panBy(dx, dy); G.stats.panned += s; }
}

// che cosa c'è sotto il dito: un'unità, un edificio, dei cristalli o il terreno
function pick(x, y, mouse) {
  const sim = G.sim, T = sim.teams[ME];
  let best = null, bd = mouse ? 24 : 36;
  for (const u of sim.units) {
    if (u.team !== ME && !R.seen(u.x, u.y)) continue;
    R.worldToScreen(u.x, u.y, 0.6, _sp);
    const d = Math.hypot(_sp.x - x, _sp.y - y) * (u.team === ME ? 0.85 : 1);
    if (d < bd) { bd = d; best = u; }
  }
  if (best) return { unit: best };
  const g = R.screenToGround(x, y), cx = Math.floor(g.x), cy = Math.floor(g.y);
  // edifici: l'impronta a terra oppure il corpo visto in prospettiva
  for (const b of sim.buildings) {
    if (b.team !== ME && R.fogEnabled && !T.known.has(b.id)) continue;
    if (g.x >= b.gx - 0.2 && g.x <= b.gx + b.size + 0.2 && g.y >= b.gy - 0.2 && g.y <= b.gy + b.size + 0.2) return { building: b };
    R.worldToScreen(b.x, b.y, 1.0, _sp);
    if (Math.hypot(_sp.x - x, _sp.y - y) < b.size * 9) return { building: b };
  }
  if (sim.inMap(cx, cy)) {
    for (let r = 0; r <= 1; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (sim.inMap(nx, ny) && sim.crystal[ny * N + nx] > 0) return { crystal: { x: nx + 0.5, y: ny + 0.5 }, ground: g };
    }
  }
  return { ground: g };
}

function selected() { const out = { mechs: [], harv: [], b: null }; for (const id of G.sel) { const e = G.sim.byId.get(id); if (!e) continue; if (e.isB) out.b = e; else if (e.kind === 'mech') out.mechs.push(id); else out.harv.push(id); } return out; }

function tap(x, y, mouse, rightClick, shift, stamp) {
  const sim = G.sim;
  if (G.placing) {
    const g = R.screenToGround(x, y), p = G.placing, s = BUILDINGS[p.type].size;
    const same = Math.round(g.x - s / 2) === p.x && Math.round(g.y - s / 2) === p.y, inside = g.x >= p.x && g.x <= p.x + s && g.y >= p.y && g.y <= p.y + s;
    if (rightClick) { cancelPlacing(); updateHud(); return; }
    if (mouse || ((same || inside) && p.ok)) { if (mouse) movePlacing(g.x, g.y); confirmPlacing(); } else { movePlacing(g.x, g.y); snd.play('click'); }
    return;
  }
  if (!$('buildmenu').classList.contains('hidden')) { $('buildmenu').classList.add('hidden'); $('buildBtn').classList.remove('on'); }
  const hit = pick(x, y, mouse), sel = selected(), now = stamp || performance.now(); // l'ora dell'evento: il doppio tocco funziona anche se un fotogramma tarda
  const hasUnits = sel.mechs.length + sel.harv.length > 0;
  // --- tocco su una propria unità o edificio: selezione
  if (!rightClick && hit.unit && hit.unit.team === ME) {
    const u = hit.unit, dbl = lastTap.key === u.key && now - lastTap.t < 420 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40;
    lastTap = { t: now, key: u.key, x, y };
    if (!shift) G.sel.clear();
    if (dbl) { for (const o of sim.units) { if (o.team !== ME || o.key !== u.key) continue; R.worldToScreen(o.x, o.y, 0.5, _sp); if (_sp.x > -20 && _sp.y > -20 && _sp.x < G.W + 20 && _sp.y < G.H + 20) G.sel.add(o.id); } }
    else G.sel.add(u.id);
    snd.play('click'); updateHud(); return;
  }
  lastTap.t = 0;
  if (!rightClick && hit.building && hit.building.team === ME) { G.sel.clear(); G.sel.add(hit.building.id); G.sellArm = 0; snd.play('click'); updateHud(); return; }
  // --- tocco su un nemico: attacco
  const foe = hit.unit && hit.unit.team !== ME ? hit.unit : (hit.building && hit.building.team !== ME ? hit.building : null);
  if (foe) {
    if (sel.mechs.length) { sim.cmd(ME, { c: 'attack', ids: sel.mechs, tid: foe.id }); R.marker(foe.x, foe.y, 'attack'); snd.play('order'); G.stats.orders++; }
    else toast(foe.isB ? BUILDINGS[foe.type].name + ' nemica' : (foe.kind === 'mech' ? 'Mech nemico: ' + CHASSIS[foe.ch].name + ' · ' + WEAPONS[foe.wp].name : 'Raccoglitore nemico'));
    return;
  }
  const g = hit.ground; if (!g) return;
  // --- cristalli con raccoglitori selezionati
  if (hit.crystal && sel.harv.length) {
    sim.cmd(ME, { c: 'harvest', ids: sel.harv, x: hit.crystal.x, y: hit.crystal.y }); R.marker(hit.crystal.x, hit.crystal.y, 'harvest'); snd.play('order');
    if (!sel.mechs.length) return;
  }
  if (hasUnits) {
    const gx = Math.max(0.5, Math.min(N - 0.5, g.x)), gy = Math.max(0.5, Math.min(N - 0.5, g.y));
    if (sel.mechs.length) sim.cmd(ME, { c: G.stance, ids: sel.mechs, x: gx, y: gy });
    if (sel.harv.length && !hit.crystal) sim.cmd(ME, { c: 'move', ids: sel.harv, x: gx, y: gy });
    R.marker(gx, gy, 'move'); snd.play('order'); G.stats.orders++;
  } else if (sel.b && sel.b.type === 'fabbrica' && sim.inMap(Math.floor(g.x), Math.floor(g.y))) {
    sim.cmd(ME, { c: 'rally', bid: sel.b.id, x: g.x, y: g.y }); R.marker(g.x, g.y, 'move'); snd.play('order');
  } else if (sel.b) { G.sel.clear(); updateHud(); }
}

function boxSelect(x0, y0, x1, y1) {
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1), ya = Math.min(y0, y1), yb = Math.max(y0, y1);
  if (xb - xa < 8 && yb - ya < 8) return;
  const mechs = [], harv = [];
  for (const u of G.sim.units) {
    if (u.team !== ME) continue;
    R.worldToScreen(u.x, u.y, 0.5, _sp);
    if (_sp.x >= xa && _sp.x <= xb && _sp.y >= ya && _sp.y <= yb) (u.kind === 'mech' ? mechs : harv).push(u.id);
  }
  G.sel.clear();
  for (const id of (mechs.length ? mechs : harv)) G.sel.add(id);
  if (G.sel.size) snd.play('click');
  updateHud();
}

// ---------------------------------------------------------------- avvio
layout();
{ // dietro al menu si vede la base: una partita ferma, senza nebbia
  G.sim = new Sim({ seed: 1 }); R.fogEnabled = false; R.setSim(G.sim, ME); R.cam.x = 16; R.cam.z = 14; R.cam.dist = 30;
}
requestAnimationFrame(loop);

// accesso per le prove automatiche
window.__pm = { G, R, snd, stepSim, startMatch, endMatch, updateHud, drawMinimap, setPaused, pick };
