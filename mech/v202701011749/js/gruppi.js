// Progetto Mech - i gruppi: i robot sono già divisi in due (o tre, o quattro), così si attacca da più lati.
// È solo comodità di comando: la simulazione non ne sa niente.
//   A B C D = seleziona quel gruppo; toccandolo di nuovo la visuale va da lui
//   ÷ = cambia il numero di gruppi (2, 3, 4) e ridivide in parti uguali, dal robot più vecchio al più nuovo
//   con dei robot scelti a mano, ÷ diventa + e ne fa un gruppo nuovo
import { $, G, R, ME, snd, jump, note } from './app.js';

const LET = 'ABCD';
export const COLORS = ['#ffc94a', '#4fe0ee', '#ff86cf', '#86ee6a'];
let refresh = () => {};
export const onChange = (f) => (refresh = f);
export const fresh = () => ({ n: 2, of: {} });
export const active = () => !!G.sim && G.sim.can('gruppi') && G.started;

const mechs = () => G.sim.units.filter((u) => u.team === ME && u.kind === 'mech');
const count = () => {
  const c = Array(G.groups.n).fill(0);
  for (const id in G.groups.of) c[G.groups.of[id]]++;
  return c;
};
const smallest = (c) => c.indexOf(Math.min(...c));
// toglie i robot caduti e mette quelli nuovi nel gruppo con meno robot
export function tidy() {
  const g = G.groups,
    all = mechs(),
    of = {};
  for (const u of all) if (g.of[u.id] < g.n) of[u.id] = g.of[u.id];
  g.of = of;
  const c = count();
  for (const u of all)
    if (of[u.id] === undefined) {
      const k = smallest(c);
      of[u.id] = k;
      c[k]++;
    }
  return c;
}
export function split(n) {
  const all = mechs().sort((a, b) => a.id - b.id);
  G.groups = { n, of: {} };
  all.forEach((u, i) => (G.groups.of[u.id] = Math.floor((i * n) / all.length)));
}
// robot scelti a mano: diventano un gruppo. Se sono già quattro, prendono il posto dell'ultimo, che si unisce agli altri
export function make(ids) {
  const g = G.groups,
    k = Math.min(g.n, LET.length - 1);
  if (k < g.n) for (const id in g.of) if (g.of[id] === k) delete g.of[id];
  g.n = k + 1;
  for (const id of ids) g.of[id] = k;
  tidy();
  return k;
}
const members = (k) => mechs().filter((u) => G.groups.of[u.id] === k);
const picked = () => mechs().filter((u) => G.sel.has(u.id));
const isGroup = (sel) => {
  const k = sel.length ? G.groups.of[sel[0].id] : -1;
  return k >= 0 && sel.every((u) => G.groups.of[u.id] === k) && members(k).length === sel.length ? k : -1;
};

let sig = '';
export const reset = () => (sig = '');
export function render() {
  const on = active(),
    box = $('groups');
  R.groups = on ? G.groups.of : null;
  if (!on) {
    if (sig !== 'off') box.innerHTML = '';
    box.classList.add('hidden');
    $('topstack').classList.remove('down', 'side');
    sig = 'off';
    return;
  }
  const c = tidy(),
    sel = picked(),
    cur = isGroup(sel),
    hand = cur < 0 && sel.length > 1 && sel.length < mechs().length,
    s = [c, cur, hand].join('/');
  R.groups = G.groups.of;
  if (s === sig) return;
  sig = s;
  box.classList.remove('hidden');
  box.innerHTML =
    '<div class="btn gdiv' + (hand ? ' gold' : '') + '" data-g="n" aria-label="' + (hand ? 'Fai un gruppo con i robot scelti' : 'Cambia il numero di gruppi') + '"><b>' + (hand ? '+' : '÷') + '</b><small>' + (hand ? 'gruppo' : G.groups.n) + '</small></div>' +
    c.map((n, k) => '<div class="btn grp' + (k === cur ? ' on' : '') + (n ? '' : ' off') + '" data-g="' + k + '" style="--c:' + COLORS[k] + '" aria-label="Gruppo ' + LET[k] + ', ' + n + ' robot"><b>' + LET[k] + '</b><small>' + n + '</small></div>').join('');
  // con tanti gruppi gli avvisi scendono sotto la fila dei pulsanti
  $('topstack').classList.toggle('down', G.groups.n > 2 || G.W < 760);
  $('topstack').classList.toggle('side', G.groups.n === 2 && G.W >= 760);
}
$('groups').addEventListener('click', (e) => {
  const el = e.target.closest('[data-g]');
  if (!el || !active()) return;
  snd.play('click');
  G.flagMode = 0;
  const sel = picked();
  if (el.dataset.g === 'n') {
    if (el.classList.contains('gold')) {
      const k = make(sel.map((u) => u.id));
      note('Gruppo ' + LET[k] + ': ' + sel.length + ' robot', { key: 'sel' });
    } else {
      const n = G.groups.n >= LET.length ? 2 : G.groups.n + 1;
      split(n);
      G.sel.clear();
      note('Robot divisi in ' + n + ' gruppi', { key: 'sel' });
    }
  } else {
    const k = +el.dataset.g,
      us = members(k);
    if (!us.length) note('Il gruppo ' + LET[k] + ' è vuoto: i prossimi robot vanno qui', { key: 'sel' });
    else if (isGroup(sel) === k) {
      // secondo tocco: la visuale va dove sta il grosso del gruppo
      const mid = (f) => us.map(f).sort((a, b) => a - b)[us.length >> 1];
      jump(mid((u) => u.x), mid((u) => u.y));
    } else {
      G.sel.clear();
      for (const u of us) G.sel.add(u.id);
      note('Gruppo ' + LET[k] + ': ' + us.length + ' robot', { key: 'sel' });
      G.stats.groups = (G.stats.groups || 0) + 1;
    }
  }
  refresh();
});
