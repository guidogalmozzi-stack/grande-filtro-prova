// Progetto Mech - la schermata dell'albero dei potenziamenti (si apre dal laboratorio o dall'officina).
import { RESEARCH, RKEYS, SHORT, BRANCHES, researchBlock, chassisLine } from './albero.js';
import { BUILDINGS, WEAPONS } from './sim.js';
import { $, G, snd, ME, hooks, note, icon, GEM } from './app.js';

const NAMES = { telaio: 'Telaio', mitra: 'Mitra', laser: 'Laser', cannone: 'Cannone', missili: 'Missili', lame: 'Lame' };
const INTRO = {
  telaio: 'Il telaio che scegli è quello di tutto l’esercito, fino alla fine della partita.',
  missili: 'I missili vanno prima sbloccati.',
};
let branch = 'telaio',
  pick = '',
  sig = '';
export let treeOpen = false;

const labs = () => G.sim.buildings.filter((b) => b.team === ME && b.type === 'laboratorio');
const running = (k) => labs().find((b) => b.res && b.res.key === k);

export function openTree(b) {
  treeOpen = true;
  G.designOpen = true;
  sig = '';
  if (b && BRANCHES.includes(b)) branch = b;
  pick = firstOpen(branch);
  $('tree').classList.remove('hidden');
  hooks.updateHud();
}
export function closeTree() {
  if (!treeOpen) return;
  treeOpen = false;
  G.designOpen = false;
  $('tree').classList.add('hidden');
}
// di solito si guarda la prossima ricerca possibile di questo ramo
function firstOpen(b) {
  const tech = G.sim.techAll(ME),
    ks = RKEYS.filter((k) => RESEARCH[k].g === b);
  return ks.find((k) => running(k)) || ks.find((k) => !researchBlock(tech, k)) || ks.filter((k) => tech[k]).pop() || ks[0];
}
// stato di una ricerca: done, run, open, closed (strada scartata), wait (prima ne serve un'altra)
function stateOf(k) {
  const T = G.sim.teams[ME];
  if (T.tech[k]) return 'done';
  if (running(k)) return 'run';
  const no = researchBlock(G.sim.techAll(ME), k);
  if (!no) return RESEARCH[k].need.some((n) => running(n)) || (RESEARCH[k].need.includes('telaio1') && !chassisLine(T.tech)) ? 'wait' : 'open';
  if (no.startsWith('Hai già')) return 'closed';
  // chi ha scelto l'altra strada non arriverà mai qui
  return RESEARCH[k].need.some((n) => RESEARCH[n] && stateOf(n) === 'closed') ? 'closed' : 'wait';
}
export function renderTree() {
  if (!treeOpen) return;
  const sim = G.sim,
    T = sim.teams[ME],
    st = {};
  for (const k of RKEYS) st[k] = stateOf(k);
  const lab = labs().some((b) => b.done),
    free = labs().some((b) => b.done && !b.res),
    R = RESEARCH[pick],
    poor = T.money < R.cost;
  const s = [branch, pick, lab, free, poor, labs().length, ...Object.values(st)].join();
  if (s !== sig) {
    sig = s;
    $('tTabs').innerHTML = BRANCHES.map((b) => {
      const ks = RKEYS.filter((k) => RESEARCH[k].g === b),
        top = Math.max(...ks.map((k) => RESEARCH[k].step)),
        n = ks.filter((k) => st[k] === 'done').length;
      return (
        '<div class="btn' + (b === branch ? ' on' : '') + '" data-b="' + b + '">' + NAMES[b] +
        '<i>' + Array.from({ length: top }, (_, i) => '<u class="' + (i < n ? 'ok' : '') + '"></u>').join('') + '</i></div>'
      );
    }).join('');
    const ks = RKEYS.filter((k) => RESEARCH[k].g === branch);
    let h = '';
    for (let step = 1; step <= 3; step++) {
      const row = ks.filter((k) => RESEARCH[k].step === step);
      if (!row.length) continue;
      if (step > 1) h += '<div class="tjoin">' + row.map(() => '<i></i>').join('') + '</div>';
      h +=
        '<div class="trow">' +
        row
          .map((k) => {
            const r = RESEARCH[k],
              z = st[k];
            return (
              '<div class="tcard ' + z + (k === pick ? ' on' : '') + '" data-k="' + k + '"><b>' + r.name + '</b><em>' +
              (z === 'done' ? icon('ok') : z === 'closed' ? icon('x') : (z === 'wait' ? icon('lock') : '') + GEM + r.cost) +
              '</em><span>' + (SHORT[k] || r.pro) + '</span><div class="bar"><i></i></div></div>'
            );
          })
          .join('') +
        '</div>';
    }
    $('tGraph').innerHTML = h;
    const z = st[pick];
    $('tInfo').innerHTML =
      '<b>' + R.name + '</b><p class="pro">' + R.pro + '</p><p class="con">' + R.con + '</p>';
    let label = 'Ricerca' + GEM + R.cost,
      cls = 'gold';
    if (z === 'done') [label, cls] = [icon('ok') + 'Fatta', 'off'];
    else if (z === 'run') [label, cls] = [icon('up') + 'In corso…', 'off'];
    else if (z === 'closed') [label, cls] = ['Strada chiusa', 'off'];
    else if (!labs().length) [label, cls] = [icon('lab') + 'Fai il laboratorio' + GEM + BUILDINGS.laboratorio.cost, 'gold'];
    else if (!lab) [label, cls] = ['Laboratorio in arrivo', 'off'];
    else if (z === 'wait') [label, cls] = [icon('lock') + 'Prima il passo sopra', 'off'];
    else if (!free) [label, cls] = ['Laboratorio occupato', 'off'];
    else if (poor) cls = 'gold off';
    $('tBuy').className = 'btn ' + cls;
    $('tBuy').innerHTML = label;
    $('tNote').textContent = INTRO[branch] || 'Una sola delle due strade: non si torna indietro.';
  }
  // avanzamento della ricerca in corso
  for (const b of labs())
    if (b.res) {
      const el = $('tGraph').querySelector('[data-k="' + b.res.key + '"] .bar i');
      if (el) el.style.width = Math.floor((b.res.t / b.res.time) * 100) + '%';
    }
}
$('tTabs').addEventListener('click', (e) => {
  const el = e.target.closest('[data-b]');
  if (!el) return;
  branch = el.dataset.b;
  pick = firstOpen(branch);
  snd.play('click');
  renderTree();
});
$('tGraph').addEventListener('click', (e) => {
  const el = e.target.closest('[data-k]');
  if (!el) return;
  pick = el.dataset.k;
  snd.play('click');
  renderTree();
});
$('tBuy').addEventListener('click', () => {
  if (!labs().length) {
    const cost = BUILDINGS.laboratorio.cost;
    if (G.sim.teams[ME].money < cost) {
      note('Per il laboratorio servono ' + cost + ' di cobalto', { alert: true, key: 'build' });
      snd.play('error');
      return;
    }
    closeTree();
    hooks.startPlacing('laboratorio');
    return;
  }
  const lab = labs().find((b) => b.done && !b.res);
  const r = lab ? G.sim.cmd(ME, { c: 'research', bid: lab.id, key: pick }) : { ok: false, reason: 'Serve un laboratorio libero' };
  if (r.ok) {
    snd.play('upgrade');
    note('Ricerca avviata: ' + RESEARCH[pick].name, { key: 'up' });
  } else {
    note(r.reason || 'Non disponibile', { alert: true, key: 'up' });
    snd.play('error');
  }
  hooks.updateHud();
});
const close = () => {
  snd.play('click');
  closeTree();
  hooks.updateHud();
};
$('tClose').addEventListener('click', close);
$('tree').addEventListener('click', (e) => {
  if (e.target === $('tree')) close();
});
// che cosa manca per costruire un progetto: il ramo da aprire
export const branchFor = (wp) => (WEAPONS[wp].tech && !G.sim.teams[ME].tech[WEAPONS[wp].tech] ? 'missili' : 'telaio');
