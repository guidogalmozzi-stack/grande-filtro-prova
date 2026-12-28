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
// Restituisce {sim, extra} oppure null. Un salvataggio vecchio o illeggibile viene buttato.
export function loadMatch() {
  const d = read(KEY_MATCH);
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
  const d = read(KEY_MATCH);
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
  return { music: p.music !== false, sfx: p.sfx !== false, guideDone: !!p.guideDone };
}
export function savePrefs(p) {
  write(KEY_PREFS, p);
}
