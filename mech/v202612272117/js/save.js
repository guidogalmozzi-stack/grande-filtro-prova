// Progetto Mech - salvataggio automatico.
// La partita si scrive nella memoria del browser (localStorage) come testo JSON.
// Tutte le chiavi cominciano con "pm-": sullo stesso indirizzo vive un altro gioco, che non va toccato.
import { Sim, SAVE_VERSION } from './sim.js';
import { AI } from './ai.js';

const KEY_MATCH = 'pm-partita',
  KEY_PROGRESS = 'pm-progressi',
  KEY_PREFS = 'pm-preferenze';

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

// ---------- progressi (livelli sbloccati) e preferenze (musica, effetti)
export function loadProgress() {
  const p = read(KEY_PROGRESS);
  return { unlocked: Math.max(1, (p && p.unlocked) | 0), won: (p && p.won) | 0, best: (p && p.best) || {} };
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
