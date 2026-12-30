// Progetto Mech - la schermata dei due alberi: arma e telaio. Mentre è aperta la partita è ferma.
import { RESEARCH, RKEYS, ROOT, MAINS, tipsOf, modelOf, researchBlock, backOf } from './albero.js';
import { BUILDINGS, CHASSIS, WEAPONS, design } from './sim.js';
import { $, G, snd, ME, hooks, note, icon, thumb, GEM } from './app.js';

const COL = {
  mitra: '#ffc83d', leggero: '#ffc83d',
  laser: '#f06be9', cannone: '#ff9f4a', supermitra: '#ffe05a', missili: '#ff7d6e', lame: '#e9f1f6',
  medio: '#5cb2f5', volante: '#5fdcec', corsa: '#7be394', pesante: '#bda8ff', zampe: '#ffb98a',
};
const ORD = { a: ['lame', 'supermitra', 'laser', 'cannone', 'missili'], v: ['zampe', 'corsa', 'medio', 'pesante', 'volante'] };
const ROOTS = {
  mitra: { name: 'Mitra', pro: ['Costa poco, va bene contro tutto'], con: ['Non eccelle in niente: è la partenza'] },
  leggero: { name: 'Gomme leggere', pro: ['Veloce ed economica'], con: ['Poca corazza: è la partenza'] },
};
// disegnini: arma (rivolta a destra) e base, centrati su 0,0
const R = (x, y, w, h, q = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${q}"/>`,
  C = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`,
  L = (d, w = 4) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const PIC = {
  mitra: R(-15, -7, 16, 14, 3) + R(1, -3, 15, 5),
  supermitra: R(-18, -9, 17, 18, 3) + R(-1, -8, 19, 4) + R(-1, -2, 19, 4) + R(-1, 4, 19, 4),
  laser: R(-18, -8, 15, 16, 7) + R(-3, -3, 10, 6) + L('M11 0H19', 2),
  cannone: R(-19, -10, 18, 20, 4) + R(-1, -5, 15, 10) + R(13, -8, 6, 16),
  missili: R(-19, -11, 25, 22, 3) + [-6, 1].map((y) => `<path d="M8 ${y}h6l5 3-5 3h-6z"/>`).join(''),
  lame: R(-18, -7, 14, 14, 3) + '<path d="M-4-9 19-13 8-3-4-3zM-4 9 19 13 8 3-4 3z"/>',
  leggero: R(-14, -7, 28, 7, 3) + C(-9, 4, 5) + C(9, 4, 5),
  corsa: '<path d="M-20 0-14-6H6L20 0z"/>' + C(-11, 3, 5) + C(11, 3, 5),
  medio: R(-19, -10, 38, 10, 3) + C(-14, 5, 5.5) + C(14, 5, 5.5) + C(0, 5, 5.5),
  pesante: R(-18, -12, 36, 9, 3) + L('M-14 4h28', 13),
  zampe: R(-11, -9, 22, 9, 4) + L('M-9-5-17-9-21 10M9-5 17-9 21 10M-5 0-10 10M5 0 10 10', 3.5),
  volante: '<path d="M-22-3 0-10 22-3 11 3H-11z"/>' + L('M-13 8h7M6 8h7', 4),
};
const NAME = (k) => (ROOTS[k] || RESEARCH[k]).name;

let tab = 'a',
  sure = '', // passo indietro in attesa del secondo tocco di conferma
  sig = '';
const pick = { a: ROOT.a, v: ROOT.v };
// zoom: '' si vede tutto l'albero, altrimenti un ramo solo con le sue specializzazioni ed evoluzioni
const zoom = { a: '', v: '' };
const mainOf = (k) => {
  while (RESEARCH[k] && RESEARCH[k].up) k = RESEARCH[k].up;
  return k;
};
export let treeOpen = false;
const labs = () => G.sim.buildings.filter((b) => b.team === ME && b.type === 'laboratorio' && !b.dead);
const running = (k) => labs().find((b) => b.res && b.res.key === k);

export function openTree(t) {
  treeOpen = true;
  sure = '';
  G.designOpen = true;
  sig = '';
  if (t === 'a' || t === 'v') tab = t;
  else if (!nextIn(tab) && nextIn(tab === 'a' ? 'v' : 'a')) tab = tab === 'a' ? 'v' : 'a';
  // si parte da ciò che si ha già
  for (const g of ['a', 'v']) {
    pick[g] = has(g, 3) || has(g, 2) || has(g, 1) || ROOT[g];
    zoom[g] = has(g, 2) ? mainOf(pick[g]) : '';
  }
  $('tree').classList.remove('hidden');
  hooks.updateHud();
}
export function closeTree() {
  if (!treeOpen) return;
  treeOpen = false;
  G.designOpen = false;
  $('tree').classList.add('hidden');
}
const has = (g, step) => RKEYS.find((k) => RESEARCH[k].g === g && RESEARCH[k].step === step && G.sim.techAll(ME)[k]);
const nextIn = (g) => !has(g, 3);

// stato di un nodo: done, run, open, closed (strada scartata), wait (prima serve il ramo)
function stateOf(k) {
  if (k === ROOT.a || k === ROOT.v || G.sim.teams[ME].tech[k]) return 'done';
  if (running(k)) return 'run';
  const all = G.sim.techAll(ME),
    r = RESEARCH[k],
    no = researchBlock(all, k);
  if (!no) return r.up && !G.sim.teams[ME].tech[r.up] ? 'wait' : 'open';
  // una strada è chiusa se lungo il ramo si è già scelto altro
  for (let q = k; q; q = RESEARCH[q].up) if (!all[q] && has(r.g, RESEARCH[q].step)) return 'closed';
  return 'wait';
}
// quale scelta va tolta per cambiare strada: il nodo stesso se è già scelto, altrimenti quella che lo tiene chiuso
function undoFor(k, z) {
  if (!RESEARCH[k] || (z !== 'done' && z !== 'closed')) return null;
  const tech = G.sim.teams[ME].tech,
    r = RESEARCH[k],
    // la prima scelta diversa da questa strada, partendo dal centro
    line = [];
  for (let q = k; q; q = RESEARCH[q].up) line.unshift(q);
  const key = z === 'done' ? k : [1, 2, 3].map((n) => has(r.g, n)).find((q, i) => q && tech[q] && q !== line[i]);
  const B = key && backOf(tech, key);
  return B ? { key, ...B } : null;
}
// come sarebbe il mech con questo nodo, tenendo ciò che si è scelto nell'altro albero
function withNode(k) {
  const t = {};
  for (const o in G.sim.teams[ME].tech) if (RESEARCH[o] && RESEARCH[o].g !== tab) t[o] = 1;
  if (RESEARCH[k]) {
    t[k] = 1;
    for (let q = RESEARCH[k].up; q; q = RESEARCH[q].up) t[q] = 1;
  }
  const m = modelOf(t);
  return { ...m, D: design(m.ch, m.wp, m.mods) };
}

// ---------------------------------------------------------------- disegno: centro, rami e punte su un'ellisse
function layout(W, H) {
  const cx = W / 2,
    cy = H / 2,
    rx = W / 2 - 42,
    ry = H / 2 - 17,
    pts = [];
  let len = 0;
  for (let i = 0; i <= 720; i++) {
    const a = Math.PI + (i / 360) * Math.PI,
      x = cx + rx * Math.cos(a),
      y = cy + ry * Math.sin(a);
    if (i) len += Math.hypot(x - pts[i - 1].x, y - pts[i - 1].y);
    pts.push({ x, y, len });
  }
  const at = (u) => pts.find((p) => p.len >= (((u % 1) + 1) % 1) * len),
    P = { [ROOT[tab]]: { x: cx, y: cy } };
  ORD[tab].forEach((k, i) => {
    const u = 0.25 + (i - 2) * 0.2,
      p = at(u);
    P[k] = { x: cx + (p.x - cx) * 0.56, y: cy + (p.y - cy) * 0.56 };
    tipsOf(k).forEach((c, j) => (P[c] = at(u + 0.1 * (j - 0.5))));
  });
  return P;
}
// un ramo solo: da sinistra a destra ramo, due specializzazioni, quattro evoluzioni
function layoutBranch(k, W, H) {
  const P = { [ROOT[tab]]: { x: 46, y: 40 }, [k]: { x: 76, y: H / 2 } };
  tipsOf(k).forEach((t, i) => {
    P[t] = { x: W * 0.47, y: H * (0.27 + 0.46 * i) };
    tipsOf(t).forEach((e, j) => (P[e] = { x: W - 66, y: H * (0.27 + 0.46 * i) + (j - 0.5) * H * 0.23 }));
  });
  return P;
}
function graph(st) {
  const el = $('tGraph'),
    z = Math.min(1, (el.clientWidth || 430) / 430), // sugli schermi stretti si rimpicciolisce tutto insieme
    W = (el.clientWidth || 430) / z,
    H = (el.clientHeight || 320) / z,
    near = zoom[tab],
    P = near ? layoutBranch(near, W, H) : layout(W, H),
    tips = near ? tipsOf(near) : ORD[tab].flatMap(tipsOf),
    keys = near ? [ROOT[tab], near, ...tips, ...tips.flatMap(tipsOf)] : [ROOT[tab], ...ORD[tab], ...tips];
  let h = '';
  // da lontano le evoluzioni sono solo due puntini accanto a ogni specializzazione
  if (!near)
    for (const t of tips)
      tipsOf(t).forEach((e, j) => {
        const on = st[e] === 'done' || st[e] === 'run';
        h += `<circle cx="${P[t].x + (j ? 9 : -9)}" cy="${P[t].y + (P[t].y < H / 2 ? 18 : -18)}" r="${on ? 5 : 3.5}" fill="${COL[RESEARCH[t].up]}" opacity="${st[e] === 'closed' ? 0.2 : on ? 1 : 0.6}"/>`;
      });
  for (const k of keys.slice(1)) {
    const a = P[RESEARCH[k].up || ROOT[tab]],
      b = P[k],
      on = st[k] === 'done' || st[k] === 'run';
    h += `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${COL[mainOf(k)]}" stroke-width="${on ? 6 : 2.5}" opacity="${st[k] === 'closed' ? 0.15 : on ? 1 : 0.55}"/>`;
  }
  for (const k of keys) {
    const tip = RESEARCH[k] && RESEARCH[k].up,
      col = COL[RESEARCH[k] ? mainOf(k) : k],
      wide = near ? 54 : 38,
      tall = near ? 17 : 13,
      on = st[k] === 'done',
      r = k === ROOT[tab] ? 34 : 31,
      ink = on ? '#10202c' : '#f2f8fc',
      sel = k === pick[tab],
      p = P[k],
      box = tip ? `x="${-wide}" y="${-tall}" width="${wide * 2}" height="${tall * 2}" rx="${tall}"` : `r="${r}"`,
      tag = tip ? 'rect' : 'circle',
      words = tip ? [NAME(k)] : NAME(k).split(' ');
    h +=
      `<g class="tn ${st[k]}" data-k="${k}" role="button" aria-label="${NAME(k)}" transform="translate(${p.x} ${p.y})">` +
      `<${tag} ${box} fill="#0d1621"/>` +
      `<g class="in"><${tag} ${box} fill="${on ? col : '#17344a'}" stroke="${sel ? '#fff' : col}" stroke-width="${sel ? 3.5 : 2}"${st[k] === 'run' ? ' stroke-dasharray="7 5"' : ''}/>` +
      (tip ? '' : `<g transform="translate(0 -11) scale(.86)" fill="${ink}" style="color:${ink}">${PIC[k]}</g>`) +
      words.map((w, i) => `<text y="${tip ? 0.5 : words.length > 1 ? 7 + i * 11.5 : 12}" fill="${ink}">${w}</text>`).join('') +
      '</g></g>';
  }
  if (near) h += `<g class="tn all" data-k="*" role="button" aria-label="Tutti i rami" transform="translate(58 ${H - 24})"><rect x="-52" y="-16" width="104" height="32" rx="10" fill="#17344a" stroke="#8fb4cc" stroke-width="1.5"/><text fill="#f2f8fc">‹ Tutti i rami</text></g>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W * z}" height="${H * z}">${h}</svg>`;
}
const bar = (label, v, max, text) =>
  '<div class="stat">' + label + '<i><b style="width:' + Math.min(100, Math.round((v / max) * 100)) + '%"></b></i><span>' + text + '</span></div>';

export function renderTree() {
  if (!treeOpen) return;
  const sim = G.sim,
    T = sim.teams[ME],
    st = { [ROOT.a]: 'done', [ROOT.v]: 'done' };
  for (const k of RKEYS) st[k] = stateOf(k);
  const L = labs(),
    lab = L.some((b) => b.done),
    free = L.some((b) => b.done && !b.res),
    k = pick[tab],
    r = RESEARCH[k],
    U = undoFor(k, st[k]),
    poor = r && T.money < (U ? U.cost : r.cost),
    prog = r && running(k),
    pct = prog ? Math.floor((prog.res.t / prog.res.time) * 100) : 0;
  const s = [tab, k, zoom[tab], sure, lab, free, poor, L.length, pct, $('tGraph').clientWidth, $('tGraph').clientHeight, ...Object.values(st)].join();
  if (s === sig) return;
  sig = s;
  for (const b of $('tTabs').children) b.classList.toggle('on', b.dataset.b === tab);
  graph(st);
  const I = r || ROOTS[k],
    M = withNode(k),
    W = M.D.W,
    now = sim.designNow(ME),
    diff = M.D.cost - now.cost;
  $('tInfo').innerHTML =
    '<b>' + I.name + '</b>' +
    I.pro.map((t) => '<p class="pro">' + t + '</p>').join('') +
    I.con.map((t) => '<p class="con">' + t + '</p>').join('');
  $('tBars').innerHTML =
    tab === 'a'
      ? bar('Danni/s', W.dmg / W.cd, 66, Math.round(W.dmg / W.cd) + (W.splash || W.chain ? '+' : '')) + bar('Gittata', W.range, 12, +W.range.toFixed(1)) + bar('Cadenza', Math.sqrt(1 / W.cd), 3, +(1 / W.cd).toFixed(1) + '/s')
      : bar('Corazza', M.D.hp, 770, M.D.hp) + bar('Velocità', M.D.speed, 5.2, +M.D.speed.toFixed(1)) + bar('Tempo', M.D.time, 28, Math.round(M.D.time) + ' s');
  $('tPrice').innerHTML = 'Ogni mech' + GEM + M.D.cost + (diff ? ' <em>(' + (diff > 0 ? '+' : '−') + Math.abs(diff) + ')</em>' : '');
  let label = 'Scegli' + GEM + (r ? r.cost : ''),
    cls = 'gold';
  const z = st[k];
  if (!r) [label, cls] = ['Tutti partono da qui', 'off'];
  else if (U && !lab) [label, cls] = [z === 'done' ? icon('ok') + 'Scelto' : 'Strada chiusa', 'off'];
  else if (U) {
    // si torna indietro pagando: due tocchi, così non capita per sbaglio
    cls = (sure === U.key ? 'red' : '') + (poor ? ' off' : '');
    label = (sure === U.key ? 'Confermi?' : z === 'done' ? 'Torna indietro' : 'Lascia ' + NAME(U.key)) + GEM + U.cost;
  } else if (z === 'done') [label, cls] = [icon('ok') + 'Scelto', 'off'];
  else if (z === 'run') [label, cls] = [icon('up') + 'In arrivo: ' + pct + '%', 'off'];
  else if (z === 'closed') [label, cls] = ['Strada chiusa', 'off'];
  else if (z === 'wait') [label, cls] = [icon('lock') + 'Prima ' + NAME(r.up), 'off'];
  else if (!L.length) label = icon('lab') + 'Serve il laboratorio' + GEM + BUILDINGS.laboratorio.cost;
  else if (!lab) [label, cls] = ['Laboratorio in arrivo', 'off'];
  else if (!free) [label, cls] = ['Laboratorio occupato', 'off'];
  else if (poor) cls = 'gold off';
  $('tBuy').className = 'btn ' + cls;
  $('tBuy').innerHTML = label;
  const m = sim.modelOf(ME),
    tips = m.mods.map(NAME).join(', ');
  $('tNow').innerHTML =
    '<img src="' + thumb('mech', m.ch, m.wp) + '" alt=""><div><b>Adesso produci</b>' + WEAPONS[m.wp].name + ' + ' + CHASSIS[m.ch].name.toLowerCase() + (tips ? '<br>' + tips : '') + '</div>';
}
$('tTabs').addEventListener('click', (e) => {
  const el = e.target.closest('[data-b]');
  if (!el) return;
  tab = el.dataset.b;
  sure = '';
  snd.play('click');
  renderTree();
});
$('tGraph').addEventListener('click', (e) => {
  const el = e.target.closest('[data-k]');
  if (!el) return;
  const k = el.dataset.k;
  if (k === '*' || k === ROOT[tab]) zoom[tab] = '';
  if (k !== '*') pick[tab] = k;
  // toccando una specializzazione ci si avvicina al suo ramo, dove si leggono anche le evoluzioni
  if (RESEARCH[k] && RESEARCH[k].up) zoom[tab] = mainOf(k);
  sure = '';
  snd.play('click');
  renderTree();
});
$('tBuy').addEventListener('click', () => {
  const key = pick[tab],
    st = stateOf(key),
    U = undoFor(key, st);
  if (U) {
    if (sure !== U.key && G.sim.teams[ME].money >= U.cost) {
      sure = U.key;
      snd.play('click');
      renderTree();
      return;
    }
    sure = '';
    const r = G.sim.cmd(ME, { c: 'back', key: U.key });
    if (r.ok) {
      snd.play('upgrade');
      note(NAME(U.key) + ': tolto. Adesso puoi cambiare strada', { key: 'up' });
      if (st === 'done') pick[tab] = RESEARCH[key].up || ROOT[tab];
    } else {
      note(r.reason || 'Non disponibile', { alert: true, key: 'up' });
      snd.play('error');
    }
    hooks.updateHud();
    renderTree();
    return;
  }
  if (st !== 'open') return;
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
  const r = lab ? G.sim.cmd(ME, { c: 'research', bid: lab.id, key }) : { ok: false, reason: 'Serve un laboratorio libero' };
  if (r.ok) {
    snd.play('upgrade');
    note('Ricerca avviata: ' + RESEARCH[key].name, { key: 'up' });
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
