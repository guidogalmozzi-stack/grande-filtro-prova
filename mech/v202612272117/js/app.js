// Progetto Mech - stato condiviso fra le parti dell'interfaccia (main.js, hud.js, input.js).
import { N } from './sim.js';
import { Renderer } from './render.js';
import { Sound } from './audio.js';
import { Music } from './music.js';

export const $ = (id) => document.getElementById(id);
export const params = new URLSearchParams(location.search);
export const root = $('root'),
  canvas = $('gl');
export const R = new Renderer(canvas);
export const snd = new Sound();
export const music = new Music(snd);
export const ME = 0; // la squadra del giocatore

// Stato della partita in corso e dell'interfaccia.
export const G = {
  sim: null,
  level: 0,
  started: false,
  over: false,
  paused: false,
  menuOpen: false,
  speed: 1,
  acc: 0,
  sel: R.selection, // id delle unità o dell'edificio selezionati
  placing: null, // edificio che si sta piazzando: {type, x, y, ok}
  flagMode: 0, // id della fabbrica di cui si sta spostando la bandiera
  designOpen: false,
  designs: [],
  cur: { ch: 'medio', wp: 'laser' }, // progetti rapidi e progetto aperto in officina
  rot: false,
  W: 1,
  H: 1,
  manual: params.get('manual') === '1',
  qLock: params.has('q'),
  endT: 0,
  lastAlert: -99,
  sellArm: 0,
  fightT: -99,
  stats: { orders: 0, panned: 0, attacks: 0, rally: 0, selAll: 0 }, // per la guida
  guide: null, // guida del primo livello: {step, entered, base, probe}
  releaseAt: -1, // quando l'avversario della guida comincia ad attaccare
  pings: [], // richiami sulla minimappa: {x, y, t, col}
  gid: '', // codice a caso della partita, per il registro
  saveMs: 0,
  saveSize: 0,
};
export function defaultDesigns() {
  return [
    { ch: 'leggero', wp: 'mitra' },
    { ch: 'medio', wp: 'cannone' },
  ];
}

// Funzioni che main.js mette a disposizione delle altre parti.
export const hooks = { refresh() {}, guide() {}, startPlacing() {} };

// ---------------------------------------------------------------- coordinate
// tocco nel sistema del gioco (anche quando il gioco è ruotato di 90 gradi)
export function toLocal(e) {
  return G.rot ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
}
export function jump(x, y) {
  R.cam.x = Math.max(1, Math.min(N - 1, x));
  R.cam.z = Math.max(1, Math.min(N - 1, y));
}
export function ping(x, y, col = '#ffc94a', t = 4) {
  G.pings.push({ x, y, t, col });
  if (G.pings.length > 6) G.pings.shift();
}
export const fmtTime = (s) => {
  const t = Math.floor(s);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};
export const css = (h) => '#' + h.toString(16).padStart(6, '0');
export const icon = (name) => '<svg class="i"><use href="#i-' + name + '"/></svg>';
export const GEM = '<i class="gem"></i>';

// ---------------------------------------------------------------- icone degli oggetti
const thumbs = new Map();
export function thumb(kind, a, b) {
  const k = kind + a + (b || '');
  if (!thumbs.has(k)) thumbs.set(k, R.thumb(kind, a, b));
  return thumbs.get(k);
}

// ---------------------------------------------------------------- avvisi
// note(testo, {alert, good, go: {x, y}, key, ms}): se c'è "go", toccando l'avviso la visuale va lì.
const notes = [];
export function note(text, o = {}) {
  const box = $('notes');
  let n = o.key ? notes.find((q) => q.key === o.key) : null;
  if (!n) {
    if (notes.length >= 2) dropNote(notes[0]);
    n = { el: document.createElement('div'), key: o.key || '', go: null, timer: 0 };
    n.el.innerHTML = '<span></span><b>Vai</b>';
    // solo il pulsante "Vai" riceve il tocco: il resto dell'avviso lascia passare i tocchi verso il campo
    n.el.lastChild.addEventListener('click', () => {
      if (n.go) {
        jump(n.go.x, n.go.y);
        snd.play('click');
      }
      dropNote(n);
    });
    box.appendChild(n.el);
    notes.push(n);
  }
  n.go = o.go || null;
  n.el.className = 'note' + (o.alert ? ' alert' : '') + (o.good ? ' good' : '') + (n.go ? ' go' : '');
  n.el.firstChild.textContent = text;
  clearTimeout(n.timer);
  n.timer = setTimeout(() => dropNote(n), o.ms || (n.go ? 6000 : 2600));
}
function dropNote(n) {
  const i = notes.indexOf(n);
  if (i < 0) return;
  notes.splice(i, 1);
  clearTimeout(n.timer);
  n.el.remove();
}
export function clearNotes() {
  while (notes.length) dropNote(notes[0]);
}
