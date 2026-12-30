// Progetto Mech - salvataggio automatico.
// La partita si scrive nella memoria del browser (localStorage) come testo JSON.
// Tutte le chiavi cominciano con "pm-": sullo stesso indirizzo vive un altro gioco, che non va toccato.
import { Sim, SAVE_VERSION, CHASSIS } from './sim.js';
import { AI } from './ai.js';

const KEY_MATCH = 'pm-partita',
  KEY_PROGRESS = 'pm-progressi',
  KEY_PREFS = 'pm-preferenze',
  KEY_STYLE = 'pm-stile';

function read(key) {
  let t = null;
  try {
    t = localStorage.getItem(key);
  } catch (e) {
    return null;
  } // archivio non disponibile
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch (e) {
    remove(key);
    return null;
  } // testo rovinato: si butta
}
function write(key, value) {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}
function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    /* archivio non disponibile */
  }
}

// ---------- partita
export function simFromData(d) {
  const sim = new Sim({ restore: d });
  (d.ais || []).forEach((a, t) => {
    if (a) sim.ais[t] = new AI(sim, t, a.skill, 1, { restore: a });
  });
  return sim;
}
// extra: livello, visuale, guida, progetti rapidi... tutto ciò che non è simulazione
export function saveMatch(sim, extra) {
  const text = JSON.stringify({ v: SAVE_VERSION, extra, sim: sim.serialize() });
  return write(KEY_MATCH, text) ? text.length : 0;
}
// Partite salvate prima dei due alberi (versioni 3 e 4): si continuano. I mech in campo restano; base e arma
// diventano quelle verso cui la squadra stava già andando.
export function modern(d) {
  if (!d || !(d.v >= 3 && d.v < SAVE_VERSION) || !d.sim) return d;
  // dalla versione 6 le mappe sono state ridisegnate: restano buone solo le partite sulle prime tre
  if (!['altopiano', 'canyon', 'cuore'].includes(d.sim.map)) return d;
  if (d.v === 5) {
    d.v = d.sim.v = SAVE_VERSION;
    return d;
  }
  const S = d.sim,
    older = d.v === 3;
  for (const u of S.units) u.mods = [];
  for (const b of S.buildings) {
    if (older) b.mods = ['gittata', 'cadenza'].slice(0, (b.lvl || 1) - 1);
    if (older) b.up = null;
    b.res = null;
    for (const q of b.queue) q.mods = [];
  }
  S.teams.forEach((T, t) => {
    const old = T.tech || {},
      lab = S.buildings.some((b) => b.team === t && b.type === 'laboratorio' && b.done),
      has = (...ks) => ks.some((k) => old[k]);
    T.tech = {};
    const base = has('volo', 'volante') ? 'volante' : has('pesante') || (older && lab) ? 'pesante' : has('agile') ? 'medio' : '',
      gun = has('lente', 'sovra') ? 'laser' : has('esplosivo', 'perforante') ? 'cannone' : has('falce', 'scatto') ? 'lame' : has('canna', 'raffica') ? 'supermitra' : has('missili') || (older && lab) ? 'missili' : '';
    if (base) T.tech[base] = 1;
    if (gun) T.tech[gun] = 1;
    if (older) for (const k of T.known) k.mods = [];
  });
  for (const a of S.ais) if (a) for (const k of ['path', 'nextDesign']) delete a[k];
  d.v = S.v = SAVE_VERSION;
  return d;
}
// Restituisce {sim, extra} oppure null. Un salvataggio vecchio o illeggibile viene buttato.
export function loadMatch() {
  const d = modern(read(KEY_MATCH));
  if (!d) return null;
  try {
    if (d.v !== SAVE_VERSION || !d.sim || !d.extra) throw new Error('versione');
    return { sim: simFromData(d.sim), extra: d.extra };
  } catch (e) {
    remove(KEY_MATCH);
    return null;
  }
}
export function hasMatch() {
  const d = modern(read(KEY_MATCH));
  if (d && d.v === SAVE_VERSION && d.sim && d.extra) return d.extra;
  if (d) remove(KEY_MATCH);
  return null;
}
export function clearMatch() {
  remove(KEY_MATCH);
}

// ---------- come gioca il giocatore: lo usano gli avversari che imparano (livelli finali)
export const loadStyle = () => read(KEY_STYLE);
export function learnStyle(sim, me) {
  if (sim.time < 90) return;
  const old = read(KEY_STYLE) || { n: 0, ch: {}, wp: {}, turrets: 0, refs: 0, attack: 0 },
    T = sim.teams[me],
    keep = 0.6, // le partite recenti contano di più
    out = { n: old.n * keep + T.stats.built, ch: {}, wp: {} };
  for (const k of new Set([...Object.keys(T.stats.mix), ...Object.keys(old.ch), ...Object.keys(old.wp)])) {
    const v = ((old.ch[k] || old.wp[k] || 0) * keep + (T.stats.mix[k] || 0)).toFixed(1);
    out[CHASSIS[k] ? 'ch' : 'wp'][k] = +v;
  }
  const mix = (a, b) => +(old.n ? a * 0.5 + b * 0.5 : b).toFixed(1);
  out.turrets = mix(old.turrets, T.peak.turrets);
  out.refs = mix(old.refs, T.peak.refs);
  out.attack = T.firstHit ? Math.round(mix(old.attack || T.firstHit, T.firstHit)) : old.attack;
  write(KEY_STYLE, out);
}

// ---------- progressi (livelli sbloccati) e preferenze (musica, effetti)
export function loadProgress() {
  const p = read(KEY_PROGRESS);
  // chi aveva vinto l'ultimo livello prima che ne arrivassero di nuovi trova aperto il successivo
  return { unlocked: Math.max(1, (p && p.unlocked) | 0, ((p && p.won) | 0) + 1), won: (p && p.won) | 0, best: (p && p.best) || {} };
}
export function saveProgress(p) {
  write(KEY_PROGRESS, p);
}
export function loadPrefs() {
  const p = read(KEY_PREFS) || {};
  return { music: p.music !== false, sfx: p.sfx !== false, guideDone: !!p.guideDone, free: p.free };
}
export function savePrefs(p) {
  write(KEY_PREFS, p);
}
