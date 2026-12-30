// Progetto Mech - registro delle partite, per capire a distanza che cosa è successo.
// Funziona solo sul sito (window.PM_STATS è l'indirizzo del foglio che raccoglie i dati, messo da tools/pubblica.js)
// e solo dopo un "sì" del giocatore. Nessun dato personale: un codice a caso per il telefono e uno per la partita.
// Ogni minuto parte una riga con gli ordini dati, i tocchi e la situazione; con seme e ordini la partita si può rifare.
import { ME, G, R } from './app.js';

const URL = typeof window.PM_STATS === 'string' && window.PM_STATS ? window.PM_STATS : null;
const K_ON = 'pm-dati',
  K_ID = 'pm-telefono',
  K_QUEUE = 'pm-coda';
const MAX_QUEUE = 600000, // caratteri in attesa di rete: lo spazio serve prima di tutto ai salvataggi
  MAX_LIST = 400; // ordini o tocchi in una riga
const rid = () => Math.random().toString(36).slice(2, 10);
const get = (k) => {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
};
const put = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch (e) {
    /* archivio non disponibile */
  }
};
const r2 = (v) => Math.round(v * 100) / 100;

let cur = null; // partita in corso: {gid, level, cmds, taps, errs, ghosts}
let queue = [];
try {
  queue = JSON.parse(get(K_QUEUE) || '[]');
} catch (e) {
  queue = [];
}

export const available = !!URL;
export const asked = () => get(K_ON) !== null;
export const enabled = () => available && get(K_ON) === 'si';
export function setEnabled(v) {
  put(K_ON, v ? 'si' : 'no');
  if (!v) {
    // spegnendo si buttano anche i dati non ancora partiti
    queue = [];
    put(K_QUEUE, '[]');
  }
}

// ---------- che cosa si annota
export function begin(sim, level, gid, resumed) {
  cur = { gid: gid || rid(), sim, level, cmds: [], taps: [], errs: [], ghosts: 0 };
  const cmd = sim.cmd.bind(sim);
  sim.cmd = (team, c) => {
    if (team !== ME) return cmd(team, c);
    // le coordinate si arrotondano prima di dare l'ordine: così il registro e la partita coincidono
    if (typeof c.x === 'number') c = { ...c, x: r2(c.x), y: r2(c.y) };
    const tick = sim.tick,
      r = cmd(team, c),
      list = cur && cur.sim === sim ? cur.cmds : null;
    if (list) {
      const last = list[list.length - 1];
      // trascinando la bandiera conta solo dove si ferma
      if (last && c.c === 'rally' && last[1].c === 'rally' && last[1].bid === c.bid) list.pop();
      if (list.length < MAX_LIST) list.push(r.ok ? [tick, c] : [tick, c, r.reason || 'no']);
    }
    return r;
  };
  send(resumed ? 'ripresa' : 'inizio', {
    seme: sim.seed,
    mappa: sim.mapId,
    schermo: [window.innerWidth, window.innerHeight, window.devicePixelRatio],
    app: !!(navigator.standalone || matchMedia('(display-mode: fullscreen)').matches),
    ios: (/OS (\d+_\d+)/.exec(navigator.userAgent) || [])[1] || '',
  });
  return cur.gid;
}
// tocco sul campo e che cosa ha colpito
export function tapped(x, y, what) {
  if (cur && cur.taps.length < MAX_LIST) cur.taps.push([cur.sim.tick, Math.round(x), Math.round(y), what]);
}
// dito rimasto registrato per errore e tolto
export function ghostFinger() {
  if (cur) cur.ghosts++;
}
window.addEventListener('error', (e) => {
  if (cur && cur.errs.length < 10) cur.errs.push(String(e.message).slice(0, 200) + ' @' + e.lineno);
});

function situation(sim) {
  const side = (t) => {
    const S = sim.teams[t].stats,
      b = {};
    for (const q of sim.buildings) if (q.team === t) b[q.type] = (b[q.type] || 0) + 1;
    return { cristalli: Math.round(sim.teams[t].money), mech: sim.mechCount(t), edifici: b, albero: Object.keys(sim.teams[t].tech), conti: S };
  };
  const out = { io: side(ME), nemico: side(1) };
  // con più squadre: nemico2 e nemico3 sono solo i nomi delle colonne, chi è alleato lo dice "squadre"
  for (let t = 2; t < sim.nt; t++) out['nemico' + t] = side(t);
  if (sim.nt > 2) out.squadre = sim.sides;
  return out;
}
// type: minuto, pausa, uscita, fine
export function flush(type, extra) {
  if (!cur) return;
  const x = { ...situation(cur.sim), ordini: cur.cmds, tocchi: cur.taps, qualita: R.quality, vel: G.speed, ...extra };
  if (cur.errs.length) x.errori = cur.errs;
  if (cur.ghosts) x.dita_fantasma = cur.ghosts;
  send(type, x);
  cur.cmds = [];
  cur.taps = [];
  cur.errs = [];
  cur.ghosts = 0;
  if (type === 'fine' || type === 'uscita') cur = null;
}

// ---------- invio: una riga alla volta; senza rete resta nel telefono e si riprova
function send(type, x) {
  if (!enabled() || !cur) return;
  const sim = cur.sim,
    c = sim.buildings.find((b) => b.team === ME && b.type === 'centro');
  // stesse colonne dell'altro gioco; "scenario" comincia con "mech" per distinguere le righe
  const row = {
    t: type,
    p: get(K_ID) || (put(K_ID, rid()), get(K_ID)),
    g: cur.gid,
    sc: cur.level < 0 ? 'mech-libera' : 'mech-' + (cur.level + 1),
    diff: '',
    gov: '',
    anno: Math.floor(sim.time), // secondi di partita
    stab: c ? Math.round((c.hp / c.maxHp) * 100) : 0, // integrità del centro di comando
    fondi: Math.round(sim.teams[ME].money),
    int: sim.mechCount(ME),
    anarchia: 0,
    uscite: 0,
    min: Math.round(sim.time / 60),
    x,
  };
  let text = JSON.stringify(row);
  // una casella del foglio tiene 50.000 caratteri
  if (text.length > 45000) text = JSON.stringify({ ...row, x: { ...x, tocchi: [], tagliato: true } });
  queue.push(text);
  while (queue.length > 1 && queue.reduce((n, q) => n + q.length, 0) > MAX_QUEUE) queue.shift();
  put(K_QUEUE, JSON.stringify(queue));
  pump();
}
let busy = false,
  retry = 0;
function pump() {
  if (busy || !queue.length || !enabled()) return;
  busy = true;
  const body = queue[0],
    stop = new AbortController(), // con il telefono messo via un invio può restare appeso: dopo un po' si riprova
    late = setTimeout(() => stop.abort(), 25000);
  fetch(URL, {
    signal: stop.signal,
    method: 'POST',
    mode: 'no-cors',
    keepalive: document.hidden && body.length < 60000,
    headers: { 'Content-Type': 'text/plain' },
    body,
  })
    .then(() => {
      clearTimeout(late);
      if (queue[0] === body) queue.shift();
      put(K_QUEUE, JSON.stringify(queue));
      busy = false;
      pump();
    })
    .catch(() => {
      clearTimeout(late);
      busy = false;
      clearTimeout(retry);
      retry = setTimeout(pump, 30000);
    });
}
setTimeout(pump, 3000);
window.addEventListener('online', pump);
document.addEventListener('visibilitychange', () => document.hidden || pump());
