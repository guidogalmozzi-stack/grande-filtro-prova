// Progetto Mech - avvio, partita, salvataggio automatico, menu e guida.
import './tocco.js'; // prima di tutto: i tocchi sui pulsanti
import { Sim, TICK, BUILDINGS } from './sim.js';
import { RESEARCH, HQ_UP } from './albero.js';
import { AI } from './ai.js';
import { LEVELS, rivals } from './levels.js';
import * as libera from './libera.js';
import { tribeOf } from './tribes.js';
import { setTeamColor } from './render.js';
import { STEPS, newsSteps } from './guide.js';
import { NEWS, MULTI } from './passi.js';
import * as gruppi from './gruppi.js';
import * as registro from './registro.js';
import * as store from './save.js';
import { Minimap, drawMapThumb } from './minimap.js';
import {
  $,
  params,
  root,
  canvas,
  R,
  snd,
  music,
  ME,
  G,
  hooks,
  toLocal,
  jump,
  ping,
  note,
  clearNotes,
  fmtTime,
  icon,
} from './app.js';
import {
  updateHud,
  resetHud,
  cancelPlacing,
  buildMenuOpen,
  designName,
} from './hud.js';
import { closeTree, renderTree } from './tree.js';
import { pick, selectAll, keysPan, keyHooks } from './input.js';

if (params.has('q')) R.quality = +params.get('q');
if (params.has('safe')) root.classList.add('fakesafe'); // prove: margini di sicurezza finti
const prefs = store.loadPrefs();
let progress = store.loadProgress();
snd.sfxOn = prefs.sfx;
snd.musicOn = prefs.music;
const minimap = new Minimap({ canvas: $('minimap'), box: $('minimapBox'), G, R, ME, root, toLocal });
const show = (id, on) => $(id).classList.toggle('hidden', !on);

// ---------------------------------------------------------------- schermo e rotazione
let forcedRot = false;
function layout() {
  const vw = window.innerWidth,
    vh = window.innerHeight,
    portrait = vh > vw * 1.05;
  if (!portrait) forcedRot = false;
  G.rot = portrait && forcedRot;
  show('rotate', portrait && !forcedRot);
  root.classList.toggle('rot', G.rot);
  if (G.rot) {
    G.W = vh;
    G.H = vw;
    root.style.transform = 'translate(' + vw + 'px,0) rotate(90deg)';
  } else {
    G.W = vw;
    G.H = vh;
    root.style.transform = 'none';
  }
  root.style.width = G.W + 'px';
  root.style.height = G.H + 'px';
  R.resize(G.W, G.H, window.devicePixelRatio || 1);
  if (portrait && !forcedRot && playing()) openPause();
  if (G.designOpen) renderTree();
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 250));
$('rotBtn').addEventListener('click', () => {
  forcedRot = true;
  layout();
});

// niente scorrimento, zoom o menu del browser
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'dblclick', 'selectstart']) {
  document.addEventListener(ev, (e) => e.preventDefault());
}
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

// ---------------------------------------------------------------- suoni, musica, scritte volanti
document.addEventListener('pointerdown', () => snd.unlock(), true);
snd.onReady = () => music.start();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    saveNow();
    if (playing()) {
      openPause();
      registro.flush('pausa');
    }
    snd.suspend();
  } else snd.resume();
});
window.addEventListener('pagehide', saveNow);
R.onContext = (ok) => {
  if (!ok && playing()) openPause();
  note(ok ? 'Grafica ripristinata' : 'Grafica sospesa dal sistema: attendi…', { alert: !ok, key: 'gl' });
};
R.onSound = (name, x, y) => {
  const d = Math.hypot(x - R.cam.x, y - R.cam.z);
  snd.play(name, Math.max(0, 1 - d / (R.cam.dist * 1.1)));
};
const popups = [];
for (let i = 0; i < 8; i++) {
  const el = document.createElement('div');
  el.className = 'popup hidden';
  $('popups').appendChild(el);
  popups.push({ el, t: 0, x: 0, y: 0, on: false });
}
R.onPopup = (x, y, text) => {
  const p = popups.find((q) => !q.on);
  if (!p) return;
  p.on = true;
  p.t = 0;
  p.x = x;
  p.y = y;
  p.el.textContent = text;
  p.el.classList.remove('hidden');
};
const _sp = { x: 0, y: 0, z: 0 };
function updatePopups(dt) {
  for (const p of popups) {
    if (!p.on) continue;
    p.t += dt;
    if (p.t > 1.2) {
      p.on = false;
      p.el.classList.add('hidden');
      continue;
    }
    R.worldToScreen(p.x, p.y, 1.6 + p.t * 1.2, _sp);
    p.el.style.transform = 'translate(' + (_sp.x - 14).toFixed(1) + 'px,' + (_sp.y - 10).toFixed(1) + 'px)';
    p.el.style.opacity = (1 - p.t / 1.2).toFixed(2);
  }
}

// ---------------------------------------------------------------- partita
const playing = () => G.started && !G.over;
// tribù avversarie di un livello: di solito una, più d'una nei livelli finali
const foesOf = (L) => L.tribes || [L.tribe];
const ALLY = 0x9fe0ff; // l'alleato è sempre azzurro chiaro, qualunque sia la sua tribù
const colorOf = (r) => (r.ally ? ALLY : tribeOf(r.tribe).color);
const titleOf = (L) => (L.free ? 'Partita libera' : 'Livello ' + (LEVELS.indexOf(L) + 1));
// le prime frasi di un testo, quanto basta per una colonna stretta
const shortText = (t) => {
  let out = '';
  for (const q of t.split(/(?<=\.) /)) if (out.length < 30) out += (out && ' ') + q;
  return out;
};
// Presentazione dell'avversario, prima di cominciare: poche righe, la partita aspetta.
function showBrief(L) {
  const T = rivals(L).map((r) => ({ ...tribeOf(r.tribe), color: colorOf(r), ally: r.ally }));
  $('briefTop').textContent = titleOf(L) + ' · ' + L.name;
  $('briefFoes').innerHTML = T.map(
    (t) =>
      '<div><h2 style="color:' +
      TEAM_HEX(t.color) +
      '">' +
      t.name +
      (t.ally ? '<small>il tuo alleato</small>' : '') +
      '</h2><b>' +
      t.tag +
      '</b><p>' +
      // con tre tribù lo spazio è poco: basta l'inizio
      (T.length > 2 ? shortText(t.text) : t.text) +
      '</p></div>',
  ).join('');
  const lands = G.sim && G.sim.soil.some((q) => q); // mappe con fango e boscaglia
  $('briefMap').innerHTML =
    (NEWS[G.level + 1] ? '<span class="new"><b>Novità: ' + NEWS[G.level + 1].name + '.</b> ' + NEWS[G.level + 1].why + '</span>' : '') + (L.rule ? L.rule + ' ' : '') + L.text + (lands ? '<br><span style="color:#fff">Fango:</span> le ruote affondano; zampe, cingoli e volanti no. <span style="color:#fff">Boscaglia:</span> nasconde e ripara dai colpi lontani.' : '');
  $('briefFoes').parentNode.classList.toggle('two', T.length > 1);
  $('briefFoes').parentNode.classList.toggle('three', T.length > 2);
  show('brief', true);
  G.menuOpen = true;
  G.paused = true;
}
const TEAM_HEX = (h) => '#' + h.toString(16).padStart(6, '0');
$('briefGo').addEventListener('click', () => {
  snd.play('click');
  show('brief', false);
  setPaused(false);
});
const myCentre = () => {
  const own = G.sim.buildings.filter((b) => b.team === ME);
  return own.find((b) => b.type === 'centro') || own[0];
};

// Comincia un livello da capo, oppure riprende una partita salvata (saved = {sim, extra}).
// Al posto del numero del livello può esserci una partita libera (libera.js); in quel caso G.level vale -1.
function startMatch(level, saved) {
  const L = level && level.map ? level : LEVELS[level] || LEVELS[0];
  G.L = L;
  G.level = LEVELS.indexOf(L);
  let sim;
  if (G.gid) registro.flush('uscita', { ricominciata: true });
  G.gid = (saved && saved.extra.gid) || '';
  if (saved) {
    const x = saved.extra;
    sim = G.sim = saved.sim;
    rivals(L).forEach((q, i) => sim.ais[i + 1] && sim.ais[i + 1].tune(q)); // partite salvate prima di questa versione
    G.groups = x.groups || gruppi.fresh();
    G.stats = Object.assign({ orders: 0, panned: 0, attacks: 0, rally: 0, selAll: 0 }, x.stats);
    G.guide = x.guide || null;
    G.releaseAt = x.releaseAt === undefined ? -1 : x.releaseAt;
    G.speed = x.speed === 2 ? 2 : 1;
  } else {
    const seed = params.has('seed') ? +params.get('seed') : (Date.now() % 100000) + 1;
    const guided = !!L.tutorial && !params.has('noguide');
    sim = G.sim = new Sim({ seed, map: L.map, sides: L.sides, stage: L.free ? 0 : +params.get('stage') || G.level + 1 }); // stage: prove, per avere tutte le funzioni a qualsiasi livello
    G.groups = gruppi.fresh();
    rivals(L).forEach(({ tribe, skill, keen, sly, wise }, i) => {
      sim.ais[i + 1] = new AI(sim, i + 1, skill, seed + 3 + i * 17, {
        tribe,
        keen,
        sly,
        wise,
        hold: guided,
        tiny: !!L.tutorial,
        profile: tribeOf(tribe).adapt ? store.loadStyle() : null,
      });
    });
    if (params.has('auto')) sim.ais[0] = new AI(sim, 0, +params.get('auto') || 0.5, seed + 5); // prove: gioca da solo
    G.stats = { orders: 0, panned: 0, attacks: 0, rally: 0, selAll: 0 };
    // dal livello 2 la guida spiega solo la novità del livello, e solo finché non lo si è vinto
    const news = !L.free && !params.has('stage') && NEWS[G.level + 1] && (progress.won || 0) <= G.level && progress.unlocked <= G.level + 1 && !params.has('noguide');
    G.guide = guided || news ? { step: 0, entered: false, base: null, probe: 0, news: news ? G.level + 1 : 0 } : null;
    G.releaseAt = -1;
    G.speed = 1;
  }
  rivals(L).forEach((r, i) => setTeamColor(i + 1, colorOf(r)));
  G.gid = registro.begin(sim, G.level, G.gid, !!saved);
  recT = 0;
  R.fogEnabled = !params.has('nofog');
  R.setSim(sim, ME);
  G.started = true;
  G.over = false;
  G.acc = 0;
  G.endT = 0;
  G.placing = null;
  G.flagMode = 0;
  G.lastAlert = G.lastHarvAlert = -99;
  G.fightT = -99;
  G.pings.length = 0;
  G.sel.clear();
  const c = myCentre(),
    cam = saved && saved.extra.cam;
  R.cam.x = cam ? cam.x : c.x + 5;
  R.cam.z = cam ? cam.z : c.y + 3;
  R.cam.dist = cam ? cam.dist : 27;
  for (const id of ['start', 'levels', 'free', 'end', 'pause', 'brief', 'settings']) show(id, false);
  show('hud', true);
  closeTree();
  cancelPlacing();
  clearNotes();
  resetHud();
  R.guideRing = null;
  pulseEl = null;
  guideHtml = '';
  $('speedBtn').textContent = G.speed + '×';
  $('speedBtn').classList.toggle('on', G.speed === 2);
  setPaused(!!saved);
  updateHud();
  minimap.draw();
  if (!saved) saveNow();
  const auto = params.has('manual') || params.has('auto');
  if (!saved && !L.tutorial && (!auto || params.has('brief'))) showBrief(L);
}

function endMatch() {
  if (!params.has('auto')) store.learnStyle(G.sim, ME);
  registro.flush('fine', { esito: G.sim.winner >= 0 && !G.sim.foes(G.sim.winner, ME) ? 'vittoria' : G.sim.winner < 0 ? 'pareggio' : 'sconfitta' });
  G.gid = '';
  const sim = G.sim,
    win = sim.winner >= 0 && !sim.foes(sim.winner, ME),
    S = sim.teams[ME].stats,
    L = G.L;
  const title = $('endTitle');
  title.textContent = sim.winner < 0 ? 'Pareggio' : win ? 'Vittoria' : 'Sconfitta';
  title.className = win ? 'win' : 'lose';
  let why = win ? (sim.nt > 2 ? 'Quartieri generali nemici distrutti' : 'Quartier generale nemico distrutto') : 'Il tuo quartier generale è stato distrutto';
  if (sim.stalemate) why = 'Nessuno può più vincere';
  $('endSub').textContent = titleOf(L) + ' · ' + L.name + ' · ' + why;
  // progressi: vincere sblocca il livello successivo
  const next = !L.free && G.level + 1 < LEVELS.length ? G.level + 1 : -1;
  let fresh = false;
  if (win && !L.free) {
    if (next > 0 && progress.unlocked < next + 1) {
      progress.unlocked = next + 1;
      fresh = true;
    }
    const best = progress.best[G.level];
    if (!best || sim.time < best) progress.best[G.level] = Math.round(sim.time);
    progress.won = Math.max(progress.won || 0, G.level + 1);
    store.saveProgress(progress);
  }
  $('unlock').textContent = fresh ? 'Sbloccato il livello ' + (next + 1) + ': ' + LEVELS[next].name : '';
  if (win && next < 0 && !L.free) $('unlock').textContent = 'Hai vinto tutti i ' + LEVELS.length + ' livelli!';
  show('unlock', fresh || (win && next < 0 && !L.free));
  const rows = [
    ['Durata', fmtTime(sim.time)],
    ['Mech costruiti', S.built],
    ['Mech persi', S.lost],
    ['Mech nemici distrutti', S.kills],
    ['Edifici nemici distrutti', S.bKills],
    ['Cobalto raccolto', S.harvested],
  ];
  $('stats').innerHTML = rows.map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('');
  show('nextBtn', win && next > 0);
  $('againBtn').textContent = L.free ? 'Altro campo' : win ? 'Rigioca' : 'Riprova';
  $('againBtn').classList.toggle('green', !win || !!L.free);
  show('end', true);
  show('hud', false);
  show('pause', false);
  closeTree();
  cancelPlacing();
  store.clearMatch();
  snd.play(win ? 'win' : 'lose');
}

function setPaused(p) {
  G.paused = p;
  if (!p) G.menuOpen = false;
  show('pause', G.menuOpen && playing());
  show('pausebanner', p && !G.menuOpen && playing());
  $('hud').classList.toggle('paused', p && !G.menuOpen);
  // in pausa: tasto verde con il triangolo, cornice dorata attorno al campo
  $('pauseBtn').classList.toggle('green', p);
  $('pauseBtn').setAttribute('aria-label', p ? 'Riprendi' : 'Pausa e menu');
  $('pauseIco').setAttribute('href', p ? '#i-play' : '#i-pause');
  if (p) saveNow();
}
function openPause() {
  if (!playing()) return;
  G.menuOpen = true;
  $('pauseSub').textContent =
    titleOf(G.L) + ' · ' + G.L.name + ' · ' + fmtTime(G.sim.time);
  $('pMusic').classList.toggle('yes', snd.musicOn);
  $('pSfx').classList.toggle('yes', snd.sfxOn);
  restartArm = false;
  $('pRestart').textContent = G.L.free ? 'Ricomincia' : 'Ricomincia livello';
  setPaused(true);
}
keyHooks.pause = () => {
  if (G.paused) setPaused(false);
  else openPause();
};

function stepSim(n) {
  const sim = G.sim;
  for (let i = 0; i < n; i++) {
    sim.step();
    if (sim.events.length) {
      R.handleEvents(sim.events);
      gameEvents(sim.events);
      sim.events.length = 0;
    }
  }
  if (G.releaseAt > 0 && sim.time >= G.releaseAt) releaseEnemy();
}
// la guida ha finito di tenere fermo l'avversario: da ora attacca, ma solo con piccoli gruppi
function releaseEnemy() {
  const ai = G.sim.ais[1];
  G.releaseAt = -1;
  if (!ai || !ai.hold) return;
  ai.hold = false;
  ai.nextAttackT = G.sim.time + 25;
}

function gameEvents(events) {
  const sim = G.sim;
  for (const e of events) {
    if (e.t === 'over') {
      G.over = true;
      G.endT = 2.6;
      G.sel.clear();
      show('pause', false);
      show('pausebanner', false);
    } else if (e.t === 'out') {
      if (e.team === ME) continue;
      const r = rivals(G.L)[e.team - 1];
      note(tribeOf(r.tribe).name + (r.ally ? ', tuoi alleati: eliminati' : ': eliminati!') + (e.loot && e.loot[ME] ? ' Bottino: +' + e.loot[ME] + ' di cobalto' : ''), { good: !r.ally, alert: r.ally, ms: 7000 });
    } else if (e.t === 'shot' || e.t === 'launch') {
      if (e.team === ME || R.seen(e.x, e.y)) G.fightT = sim.time;
    } else if (e.t === 'still') {
      note(
        e.left > 60
          ? (e.alone ? 'Non puoi più costruire né raccogliere: se nessuno attacca' : 'Nessuno ha più mech né cobalto in arrivo: se resta così') + ', fra 2 minuti è pareggio'
          : 'Nessuno può più costruire né raccogliere: fra 30 secondi è pareggio',
        { alert: true, ms: 9000, key: 'still' },
      );
    } else if (e.team !== ME) continue;
    else if (e.t === 'built') {
      const go = { x: e.x, y: e.y };
      ping(e.x, e.y, '#7df0a8');
      if (e.type === 'laboratorio') {
        note('Laboratorio pronto: tocca Potenzia per scegliere', {
          good: true,
          go,
          ms: 9000,
        });
      } else if (e.type === 'officina') {
        note('Officina pronta: scegli un robot danneggiato e tocca l’officina', { good: true, go, ms: 9000 });
      } else note(BUILDINGS[e.type].name + ' pronta', { good: true, go, key: 'built' + e.type });
    } else if (e.t === 'unit') {
      const name = e.kind === 'harv' ? 'Raccoglitore' : designName(e.ch, e.wp);
      note(name + ' pronto', { good: true, go: { x: e.x, y: e.y }, key: 'unit', ms: 3500 });
    } else if (e.t === 'fixed') {
      note('Riparazione finita', { good: true, go: { x: e.x, y: e.y }, key: 'fixed', ms: 3000 });
    } else if (e.t === 'repaired') {
      note(e.dry ? 'Cobalto finito: riparazione interrotta' : 'Edificio riparato', { good: !e.dry, alert: !!e.dry, go: { x: e.x, y: e.y }, key: 'fixed', ms: 3000 });
    } else if (e.t === 'upgraded') {
      note(e.type === 'centro' ? 'Quartier generale potenziato: ' + HQ_UP[e.key].name.toLowerCase() : 'Torre potenziata al livello ' + e.lvl, { good: true, go: { x: e.x, y: e.y }, key: 'up' });
    } else if (e.t === 'researched') {
      const R = RESEARCH[e.key];
      note(R.name + ': ricerca finita. Vale per i mech che costruisci da adesso', { good: true, go: { x: e.x, y: e.y }, ms: 7000 });
    } else if (e.t === 'die' && e.b) {
      if (e.type !== 'centro' && !sim.over) note(BUILDINGS[e.type].name + ' distrutta', { alert: true, key: 'lost' });
    }
  }
  const L = sim.teams[ME].lastHit;
  const harv = L.k === 'harv',
    last = harv ? 'lastHarvAlert' : 'lastAlert'; // chi colpisce un edificio si annuncia anche subito dopo un raccoglitore
  if (L.t > G[last] + 14 && sim.time - L.t < 0.2) {
    G[last] = L.t;
    note((harv ? 'Raccoglitore' : BUILDINGS[L.k] ? BUILDINGS[L.k].name : 'Edificio') + ' sotto attacco!', { alert: true, go: { x: L.x, y: L.y }, key: 'alert' });
    snd.play('alert');
    ping(L.x, L.y, '#ff5a3c', 3);
  }
}

// ---------------------------------------------------------------- salvataggio automatico
function saveNow() {
  if (!playing() || !G.sim || params.has('nosave')) return;
  const t0 = performance.now();
  G.saveSize = store.saveMatch(G.sim, {
    level: G.level,
    name: G.L.name,
    free: G.L.free ? G.L : undefined,
    time: Math.floor(G.sim.time),
    cam: { x: R.cam.x, z: R.cam.z, dist: R.cam.dist },
    speed: G.speed,
    stats: G.stats,
    guide: G.guide,
    groups: G.groups,
    gid: G.gid,
    releaseAt: G.releaseAt,
  });
  G.saveMs = performance.now() - t0;
}

// ---------------------------------------------------------------- ciclo principale
let lastTs = 0,
  fAcc = 0,
  fN = 0,
  hudT = 0,
  mmT = 0,
  saveT = 0,
  recT = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  if (!G.sim || R.lost) return;
  const running = G.started && !G.paused && !G.designOpen && !G.manual; // con gli alberi aperti il tempo è fermo
  if (running) {
    G.acc += dt * G.speed;
    let n = Math.floor(G.acc / TICK);
    G.acc -= n * TICK;
    if (n > 8) n = 8;
    stepSim(n);
    saveT += dt;
    if (saveT > 10) {
      saveT = 0;
      saveNow();
    }
    recT += dt;
    if (recT > 60) {
      recT = 0;
      registro.flush('minuto');
    }
  }
  if (G.over && G.endT > 0) {
    G.endT -= dt;
    if (G.endT <= 0) endMatch();
  }
  if (!G.started) {
    // dietro ai menu la visuale gira lentamente sulla base
    const t = ts / 1000;
    R.cam.x = scene.x + Math.sin(t * 0.13) * 4;
    R.cam.z = scene.z + Math.cos(t * 0.1) * 3;
  }
  keysPan(dt);
  R.frame(dt, G.manual ? 1 : G.acc / TICK, running || G.over || !G.started || G.manual);
  snd.ray(running ? R.rayVol || 0 : 0); // ronzio del raggio laser: tace in pausa
  updatePopups(dt);
  if (G.started) {
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.15;
      updateHud();
    }
    mmT -= dt;
    if (mmT <= 0) {
      mmT = 0.2;
      minimap.draw();
    }
    for (let i = G.pings.length - 1; i >= 0; i--) {
      G.pings[i].t -= dt;
      if (G.pings[i].t <= 0) G.pings.splice(i, 1);
    }
    music.setIntensity(playing() && G.sim.time - G.fightT < 7 ? 1 : 0);
  }
  // se i fotogrammi sono lenti si abbassa la qualità (mai durante le prove con qualità fissata)
  if (!G.qLock && running) {
    fAcc += dt;
    fN++;
    if (fN >= 100) {
      if (fAcc / fN > 0.027 && R.quality < 3) R.setQuality(R.quality + 1);
      fAcc = 0;
      fN = 0;
    }
  }
}

// ---------------------------------------------------------------- guida del primo livello
let pulseEl = null,
  guideHtml = '';
const guideApi = {
  menuOpen: buildMenuOpen,
  prodHidden: () => $('hud').classList.contains('bsel'),
  jump,
  // l'esploratore nemico viene mandato vicino alla base del giocatore, fuori dal tiro del centro di comando
  probe() {
    const g = G.guide,
      sim = G.sim;
    if (g.probe && sim.byId.has(g.probe)) return;
    const u = sim.units.find((q) => q.team !== ME && q.kind === 'mech');
    g.probe = u ? u.id : -1;
    if (u) this.sendProbe(u);
  },
  sendProbe(u) {
    const c = myCentre(),
      k = 7.2 / Math.SQRT2;
    const tx = c.x + (c.x < 36 ? k : -k),
      ty = c.y + (c.y < 36 ? k : -k);
    if (
      Math.hypot(u.x - tx, u.y - ty) > 3 &&
      !(u.order && u.order.type === 'move' && Math.hypot(u.order.x - tx, u.order.y - ty) < 3)
    ) {
      G.sim.cmd(1 - ME, { c: 'move', ids: [u.id], x: tx, y: ty });
    }
  },
  probeUnit() {
    const g = G.guide;
    return g.probe > 0 ? G.sim.byId.get(g.probe) : null;
  },
  probeGone() {
    return G.guide.probe !== 0 && !this.probeUnit();
  },
  probeVisible() {
    const u = this.probeUnit();
    return !!u && R.sees(u);
  },
  probeRing() {
    const u = this.probeUnit();
    if (u) this.sendProbe(u);
    return u && R.sees(u) ? { x: u.x, y: u.y, size: 2.8 } : null;
  },
  releaseIn(sec) {
    const t = G.sim.time + sec;
    G.releaseAt = G.releaseAt > 0 ? Math.min(G.releaseAt, t) : t;
  },
  showEnemySide() {
    const b = G.sim.buildings.find((q) => q.team !== ME && q.type === 'centro');
    if (b) ping(b.x, b.y, '#ff5a3c', 12);
  },
};
const guideCtx = { G, sim: null, ME, base: null, api: guideApi };
function setPulse(el) {
  if (el === pulseEl) return;
  if (pulseEl) pulseEl.classList.remove('pulse');
  pulseEl = el;
  if (el) el.classList.add('pulse');
}
function guideTick() {
  const g = G.guide;
  if (!g || !playing()) {
    show('guide', false);
    setPulse(null);
    R.guideRing = null;
    return;
  }
  const c = guideCtx;
  c.sim = G.sim;
  const steps = g.news ? newsSteps(g.news) : STEPS;
  let st = steps[g.step];
  for (let guard = 0; st && guard < steps.length; guard++) {
    if (!g.entered) {
      g.entered = true;
      g.base = Object.assign({}, G.stats);
      c.base = g.base;
      if (st.enter) st.enter(c);
    }
    c.base = g.base;
    if (!st.done(c)) break;
    g.step++;
    g.entered = false;
    st = steps[g.step];
    snd.play('step');
  }
  if (!st) {
    endGuide();
    return;
  }
  const html = typeof st.text === 'function' ? st.text(c) : st.text;
  if (html !== guideHtml) {
    guideHtml = html;
    $('guideText').innerHTML = html;
  }
  $('guideN').textContent = g.news ? '!' : g.step + 1 + '/' + steps.length;
  show('guideOk', !!st.ok);
  show('guideSkip', !st.ok);
  show('guide', !G.designOpen && !G.menuOpen);
  const q = st.btn && !G.menuOpen ? st.btn(c) : null;
  setPulse(q ? document.querySelector(q) : null);
  R.guideRing = st.world ? st.world(c) : null;
}
function endGuide() {
  if (!G.guide.news) prefs.guideDone = true;
  G.guide = null;
  store.savePrefs(prefs);
  guideHtml = '';
  if (G.sim.ais[1] && G.sim.ais[1].hold && G.releaseAt < 0) guideApi.releaseIn(60);
  guideTick();
}
hooks.guide = guideTick;
$('guideOk').addEventListener('click', () => {
  snd.play('click');
  if (!G.guide) return;
  G.guide.step++;
  G.guide.entered = false;
  guideTick();
});
$('guideSkip').addEventListener('click', () => {
  snd.play('click');
  endGuide();
  if (G.sim.ais[1] && G.sim.ais[1].tiny) note('Guida chiusa. Il nemico resta tranquillo ancora per un minuto.', { key: 'guide', ms: 4500 });
});

// ---------------------------------------------------------------- pulsanti del gioco
$('pauseBtn').addEventListener('click', () => {
  snd.play('click');
  if (G.paused) setPaused(false);
  else openPause();
});
$('bannerMenu').addEventListener('click', () => {
  snd.play('click');
  openPause();
});
$('resumeBtn').addEventListener('click', () => {
  snd.play('click');
  setPaused(false);
});
$('speedBtn').addEventListener('click', () => {
  snd.play('click');
  G.speed = G.speed === 1 ? 2 : 1;
  $('speedBtn').textContent = G.speed + '×';
  $('speedBtn').classList.toggle('on', G.speed === 2);
});
$('allBtn').addEventListener('click', () => {
  snd.play('click');
  selectAll();
});
$('homeBtn').addEventListener('click', () => {
  snd.play('click');
  const c = myCentre();
  if (c) jump(c.x + 3, c.y + 2);
});

// ---------------------------------------------------------------- menu di pausa
let restartArm = false;
$('pResume').addEventListener('click', () => {
  snd.play('click');
  setPaused(false);
});
$('pLook').addEventListener('click', () => {
  snd.play('click');
  G.menuOpen = false;
  setPaused(true);
});
for (const id of ['pMusic', 'sMusic']) $(id).addEventListener('click', () => {
  prefs.music = !prefs.music;
  snd.setMusic(prefs.music);
  store.savePrefs(prefs);
  for (const k of ['pMusic', 'sMusic']) $(k).classList.toggle('yes', prefs.music);
  snd.play('click');
});
for (const id of ['pSfx', 'sSfx']) $(id).addEventListener('click', () => {
  prefs.sfx = !prefs.sfx;
  snd.setSfx(prefs.sfx);
  store.savePrefs(prefs);
  for (const k of ['pSfx', 'sSfx']) $(k).classList.toggle('yes', prefs.sfx);
  snd.play('click');
});
$('pRestart').addEventListener('click', () => {
  snd.play('click');
  if (!restartArm) {
    // secondo tocco di conferma: si perde la partita in corso
    restartArm = true;
    $('pRestart').textContent = 'Sicuro? Tocca ancora';
    return;
  }
  store.clearMatch();
  startMatch(G.L.free ? G.L : G.level);
});
$('pExit').addEventListener('click', () => {
  snd.play('click');
  saveNow();
  showMenu();
});

// ---------------------------------------------------------------- menu principale e scelta del livello
// dietro ai menu si vede una base: una partita ferma, senza nebbia
const scene = { x: 17, z: 14 };
function menuScene() {
  G.sim = new Sim({ seed: 1, map: LEVELS[Math.min(progress.unlocked, LEVELS.length) - 1].map });
  R.fogEnabled = false;
  R.setSim(G.sim, ME);
  const b = G.sim.buildings.find((q) => q.team === ME);
  scene.x = R.cam.x = b.x + 5;
  scene.z = R.cam.z = b.y + 2;
  R.cam.dist = 30;
  R.guideRing = null;
}
function showMenu() {
  if (G.gid) registro.flush('uscita');
  G.gid = '';
  G.started = false;
  G.over = false;
  G.paused = false;
  G.menuOpen = false;
  closeTree();
  cancelPlacing();
  clearNotes();
  G.sel.clear();
  menuScene();
  for (const id of ['end', 'hud', 'pause', 'levels', 'free', 'settings']) show(id, false);
  const sv = store.hasMatch();
  show('continueBtn', !!sv);
  if (sv)
    $('continueSub').textContent = (sv.free ? 'Partita libera' : 'Livello ' + (sv.level + 1)) + ' · ' + sv.name + ' · ' + fmtTime(sv.time);
  $('playBtn').classList.toggle('green', !sv);
  $('playTxt').textContent = 'Campagna';
  $('multiBtn').classList.toggle('off', !multiOpen());
  $('multiSub').textContent = multiOpen() ? '' : 'dal livello ' + MULTI;
  showDataChoice();
  show('start', true);
}
const multiOpen = () => progress.unlocked >= MULTI;
// registro delle partite: si chiede una volta sola, poi si cambia nelle impostazioni
function showDataChoice() {
  const ask = registro.available && !registro.asked();
  show('dataAsk', ask);
  show('startMenu', !ask);
  show('setBtn', !ask);
}
// Impostazioni. Il registro si spegne solo con un secondo tocco di conferma, per non perdere dati per sbaglio
let dataArm = false;
function showSettings() {
  $('sMusic').classList.toggle('yes', snd.musicOn);
  $('sSfx').classList.toggle('yes', snd.sfxOn);
  show('dataBtn', registro.available);
  show('dataNote', registro.available);
  $('dataBtn').classList.toggle('yes', registro.enabled());
  $('dataBtn').classList.toggle('red', dataArm);
  $('dataBtn').textContent = dataArm ? 'Spegnere davvero? Tocca ancora' : 'Invio dei dati delle partite';
}
$('setBtn').addEventListener('click', () => {
  snd.play('click');
  dataArm = false;
  showSettings();
  show('start', false);
  show('settings', true);
});
$('setBack').addEventListener('click', () => {
  snd.play('click');
  show('settings', false);
  show('start', true);
});
$('dataBtn').addEventListener('click', () => {
  snd.play('click');
  if (!registro.enabled()) registro.setEnabled(true);
  else if (dataArm) registro.setEnabled(false);
  dataArm = registro.enabled() && !dataArm && $('dataBtn').classList.contains('yes');
  showSettings();
});
for (const [id, v] of [
  ['dataYes', () => true],
  ['dataNo', () => false],
]) {
  $(id).addEventListener('click', () => {
    snd.play('click');
    registro.setEnabled(v());
    showDataChoice();
  });
}
let armLevel = -1,
  lvlPage = 0;
const PER_PAGE = 3;
// si apre sulla pagina dell'ultimo livello sbloccato
function showLevels() {
  progress = store.loadProgress();
  lvlPage = Math.floor((Math.min(progress.unlocked, LEVELS.length) - 1) / PER_PAGE);
  renderLevels();
  show('start', false);
  show('levels', true);
}
function renderLevels() {
  armLevel = -1;
  const saved = store.hasMatch(),
    pages = Math.ceil(LEVELS.length / PER_PAGE),
    from = lvlPage * PER_PAGE,
    shown = LEVELS.slice(from, from + PER_PAGE);
  const list = $('lvlList');
  list.innerHTML = shown.map((L, k) => {
    const i = from + k;
    const open = i < progress.unlocked,
      won = (progress.won || 0) > i || progress.unlocked > i + 1;
    return (
      '<div class="lvl' +
      (open ? '' : ' locked') +
      '" data-i="' +
      i +
      '"><canvas></canvas><div class="num">' +
      (i + 1) +
      '</div>' +
      (won ? '<div class="done">' + icon('ok') + 'Vinto</div>' : '') +
      '<b>' +
      L.name +
      '</b><p>' +
      L.text +
      '</p><div class="foe' + (rivals(L).length > 1 ? ' many' : '') + '">' +
      rivals(L)
        .map((r) => '<span><i style="background:' + TEAM_HEX(colorOf(r)) + '"></i>' + (r.ally ? 'con ' : '') + tribeOf(r.tribe).name + '</span>')
        .join('') +
      '</div>' +
      (open
        ? '<div class="btn' + (won ? '' : ' green') + '">' + (won ? 'Rigioca' : 'Gioca') + '</div>'
        : '<div class="btn off">' + icon('lock') + 'Vinci il livello ' + i + '</div>') +
      '</div>'
    );
  }).join('');
  [...list.children].forEach((el, i) => drawMapThumb(el.querySelector('canvas'), shown[i].map, !((progress.won || 0) > from + i || progress.unlocked > from + i + 1)));
  $('lvlPrev').classList.toggle('off', lvlPage === 0);
  $('lvlNext').classList.toggle('off', lvlPage === pages - 1);
  $('lvlNote').textContent = saved
    ? "C'è una partita salvata: cominciandone un'altra si perde."
    : '';
  // salto veloce: un tasto ogni dieci livelli
  const ten = Math.floor((from + 1) / 10);
  $('lvlTens').innerHTML = Array.from({ length: Math.ceil(LEVELS.length / 10) }, (_, k) => {
    const a = k * 10 + 1;
    return '<span class="chip' + (k === ten ? ' on' : '') + '" data-p="' + Math.floor((a - 1) / PER_PAGE) + '">' + a + '-' + Math.min(LEVELS.length, a + 9) + '</span>';
  }).join('');
}
$('lvlTens').addEventListener('click', (e) => {
  const el = e.target.closest('.chip');
  if (!el) return;
  snd.play('click');
  lvlPage = +el.dataset.p;
  renderLevels();
});
for (const [id, d] of [
  ['lvlPrev', -1],
  ['lvlNext', 1],
])
  $(id).addEventListener('click', () => {
    const p = lvlPage + d;
    if (p < 0 || p * PER_PAGE >= LEVELS.length) return;
    snd.play('click');
    lvlPage = p;
    renderLevels();
  });
$('lvlList').addEventListener('click', (e) => {
  const el = e.target.closest('.lvl');
  if (!el || !e.target.closest('.btn')) return;
  const i = +el.dataset.i;
  if (i >= progress.unlocked) {
    snd.play('error');
    return;
  }
  snd.play('click');
  if (store.hasMatch() && armLevel !== i) {
    // conferma: la partita salvata verrà sostituita
    armLevel = i;
    for (const b of $('lvlList').querySelectorAll('.btn:not(.off)'))
      b.textContent = b.closest('.lvl') === el ? 'Confermi?' : 'Gioca';
    return;
  }
  store.clearMatch();
  startMatch(i);
});
$('playBtn').addEventListener('click', () => {
  snd.unlock();
  snd.play('click');
  showLevels();
});
$('lvlBack').addEventListener('click', () => {
  snd.play('click');
  showMenu();
});
// ---------- multigiocatore: per ora gli altri posti sono del computer
let freeOpts = libera.clean(prefs.free),
  freeArm = false;
function renderFree() {
  freeArm = false;
  $('freeRows').innerHTML = libera.ROWS.map(
    ([k, title, vs]) =>
      '<div class="frow"><b>' + title + '</b><div>' +
      vs.map(([v, name]) => '<span class="chip' + (freeOpts[k] === v ? ' on' : '') + '" data-k="' + k + '" data-v="' + v + '">' + name + '</span>').join('') +
      '</div></div>',
  ).join('');
  $('freeGo').textContent = 'Gioca';
  $('freeNote').textContent = store.hasMatch()
    ? "C'è una partita salvata: cominciandone un'altra si perde."
    : 'Il campo cambia a ogni partita. Per ora gli altri giocatori sono il computer.';
}
$('freeRows').addEventListener('click', (e) => {
  const el = e.target.closest('.chip');
  if (!el) return;
  snd.play('click');
  freeOpts = { ...freeOpts, [el.dataset.k]: el.dataset.v };
  prefs.free = freeOpts;
  store.savePrefs(prefs);
  renderFree();
});
$('multiBtn').addEventListener('click', () => {
  snd.unlock();
  if (!multiOpen()) {
    snd.play('error');
    $('multiSub').textContent = 'Prima arriva al livello ' + MULTI + ' della campagna';
    return;
  }
  snd.play('click');
  renderFree();
  show('start', false);
  show('free', true);
});
$('freeBack').addEventListener('click', () => {
  snd.play('click');
  showMenu();
});
$('freeInvite').addEventListener('click', () => {
  snd.play('error');
  $('freeNote').textContent = 'Le partite con gli amici arriveranno più avanti: per ora si gioca contro il computer.';
});
$('freeGo').addEventListener('click', () => {
  snd.play('click');
  if (store.hasMatch() && !freeArm) {
    freeArm = true;
    $('freeGo').textContent = 'Confermi?';
    return;
  }
  store.clearMatch();
  startMatch(libera.freeMatch(freeOpts));
});
$('continueBtn').addEventListener('click', () => {
  snd.unlock();
  snd.play('click');
  const saved = store.loadMatch();
  if (!saved) {
    note('Il salvataggio non è più leggibile', { alert: true });
    showMenu();
    return;
  }
  startMatch(saved.extra.free || saved.extra.level, saved);
});
$('nextBtn').addEventListener('click', () => {
  snd.play('click');
  startMatch(G.level + 1);
});
$('againBtn').addEventListener('click', () => {
  snd.play('click');
  startMatch(G.L.free ? libera.freeMatch(G.L.free) : G.level);
});
$('menuBtn').addEventListener('click', () => {
  snd.play('click');
  showMenu();
});

// ---------------------------------------------------------------- avvio
hooks.refresh = updateHud;
layout();
showMenu();
requestAnimationFrame(loop);
if (params.has('level')) startMatch(+params.get('level') - 1); // prove: entra subito in un livello

// accesso per le prove automatiche e per lo strumento di pubblicazione
window.__pm = {
  resetHud,
  G,
  R,
  snd,
  music,
  store,
  LEVELS,
  STEPS,
  stepSim,
  startMatch,
  libera,
  endMatch,
  updateHud,
  setPaused,
  openPause,
  pick,
  saveNow,
  showMenu,
  showLevels,
  canvas,
  drawMinimap: () => minimap.draw(),
};
