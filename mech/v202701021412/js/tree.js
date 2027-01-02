// Progetto Mech - la schermata dei due alberi: arma e telaio. Mentre è aperta la partita è ferma.
import { RESEARCH, RKEYS, ROOT, MAINS, tipsOf, modelOf, backOf } from './albero.js';
import { BUILDINGS, design } from './sim.js';
import { $, G, snd, ME, hooks, note, icon, GEM } from './app.js';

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
  if (!G.sim.can('telaio')) tab = 'a';
  for (const g of ['a', 'v']) {
    pick[g] = deepest(g);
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
const nextIn = (g) => !has(g, G.sim.can('albero') ? 3 : 1);
const deepest = (g) => has(g, 3) || has(g, 2) || has(g, 1) || ROOT[g];

// stato di un nodo: done, run, open, closed (strada scartata), wait (prima serve il ramo)
function stateOf(k) {
  if (k === ROOT.a || k === ROOT.v || G.sim.teams[ME].tech[k]) return 'done';
  if (running(k)) return 'run';
  const all = G.sim.techAll(ME),
    r = RESEARCH[k],
    no = G.sim.noResearch(all, k);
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

// ---------------------------------------------------------------- disegno: tutto l'albero in una schermata
// Al centro la partenza, poi tre anelli: rami, specializzazioni, evoluzioni. Ogni pallino ha un'icona che dice che cosa fa;
// il nome e i numeri si leggono di lato, toccandolo.
const S = {
  gittata: L('M-9 0H7M3-5 8 0 3 5M-9-4V4', 2.6),
  cadenza: L('M-8-6 -2 0-8 6M-1-6 5 0-1 6', 3),
  danno: '<path d="M0-10 3-3.5 10-3 4.8 1.6 6.4 9 0 5-6.4 9-4.8 1.6-10-3-3-3.5z"/>',
  area: C(0, 0, 3) + L('M0-9V-6M0 9V6M-9 0H-6M9 0H6M-6.400-6.400-4.500-4.500M6.400 6.400 4.500 4.500M-6.400 6.400-4.500 4.500M6.400-6.400 4.500-4.500', 2.6),
  scatto: L('M-9 5H-3M-9 0H-5M-9-5H-3', 2.4) + '<path d="M0-8 10 0 0 8z"/>',
  gancio: L('M-6-9V2A6 6 0 0 0 6 2V-1M6-1 2 2.500M6-1 9 3', 2.8),
  salti: L('M-9 5-3-5 2 4 8-6', 2.8) + C(8, -6, 2.4),
  fulmine: '<path d="M3-10-6 2H-1L-3 10 6-3H1z"/>',
  torre: '<path d="M-7-9h3v3h2.500v-3h3v3H4v-3h3v6H5V9H-5V-3h-2z"/>',
  corazza: '<path d="M0-10 8-7V0C8 5 4 8.500 0 10-4 8.500-8 5-8 0V-7z"/>',
  ali: L('M-9 4 0-5 9 4M-9 9 0 0 9 9', 3),
  ripara: '<path d="M-3-9H3V-3H9V3H3V9H-3V3H-9V-3H-3z"/>',
  acqua: L('M-9-4Q-6-8-3-4T3-4 9-4M-9 3Q-6-1-3 3T3 3 9 3', 2.6),
  monte: '<path d="M-10 8-3-8 1-1 4-5 10 8z"/>',
  prezzo: C(-5, 4, 4) + C(5, 4, 4) + C(0, -5, 4),

};
const SIGN = {
  balzo: 'scatto', mine: 'area', rotanti: 'cadenza', canna: 'gittata', raggio: 'gittata', elettrico: 'salti', perforante: 'danno', esplosivo: 'area', assedio: 'torre', grappolo: 'area',
  uncini: 'gancio', dilania: 'danno', campo: 'area', cariche: 'torre', tempesta: 'cadenza', perforanti: 'torre', tiratore: 'gittata', gemelle: 'cadenza', prisma: 'gittata', fusione: 'danno',
  fulmine: 'fulmine', scossa: 'gancio', uranio: 'danno', obice: 'gittata', onda: 'area', automatico: 'cadenza', balistico: 'gittata', bunker: 'torre', tappeto: 'area', salva: 'cadenza',
  anfibie: 'acqua', ragno: 'monte', turbo: 'ali', sciame: 'prezzo', assalto: 'ali', blindata: 'corazza', fortezza: 'corazza', motori: 'ali', caccia: 'ali', bombardiere: 'corazza',
  granchio: 'corazza', abissale: 'acqua', tarantola: 'corazza', saltatore: 'scatto', razzo: 'ali', composito: 'corazza', locuste: 'prezzo', alveare: 'ripara', incursore: 'ali', ariete: 'corazza',
  bastione: 'corazza', componibile: 'prezzo', colosso: 'corazza', reattore: 'ripara', panzer: 'corazza', turbina: 'ali', fantasma: 'ali', intercettore: 'corazza', incrociatore: 'corazza', vento: 'ali',
};
const full = () => G.sim.can('albero');
function layout(W, H) {
  const cx = W / 2,
    cy = H / 2,
    P = { [ROOT[tab]]: { x: cx, y: cy } };
  // punti a distanza uguale lungo un'ellisse: così i pallini non si ammucchiano sui lati
  const ellipse = (rx, ry) => {
    const pts = [];
    let len = 0;
    for (let i = 0; i <= 360; i++) {
      const a = -Math.PI / 2 + (i / 180) * Math.PI,
        x = cx + rx * Math.cos(a),
        y = cy + ry * Math.sin(a);
      if (i) len += Math.hypot(x - pts[i - 1].x, y - pts[i - 1].y);
      pts.push({ x, y, len });
    }
    return (u) => pts.find((p) => p.len >= (((u % 1) + 1) % 1) * len);
  };
  const X = W / 2 - 19,
    Y = H / 2 - 19,
    f = full(),
    r1 = f ? ellipse(X * 0.38, Y * 0.4) : ellipse(Math.min(X - 20, 150), Y - 22),
    r2 = ellipse(X * 0.7, Y * 0.7),
    r3 = ellipse(X, Y);
  ORD[tab].forEach((k, i) => {
    const u = i * 0.2;
    P[k] = r1(u);
    if (!f) return;
    tipsOf(k).forEach((t, j) => {
      P[t] = r2(u + 0.1 * (j - 0.5));
      tipsOf(t).forEach((e, q) => (P[e] = r3(u + 0.1 * (j - 0.5) + 0.05 * (q - 0.5))));
    });
  });
  return P;
}
function graph(st) {
  const el = $('tGraph'),
    W = el.clientWidth || 430,
    H = el.clientHeight || 320,
    P = layout(W, H),
    keys = Object.keys(P),
    f = full(),
    small = Math.min(W / 430, 1);
  let h = '';
  for (const k of keys) {
    if (k === ROOT[tab]) continue;
    const a = P[RESEARCH[k].up || ROOT[tab]],
      b = P[k],
      on = st[k] === 'done' || st[k] === 'run';
    h += `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${COL[mainOf(k)]}" stroke-width="${on ? 6 : 2.5}" opacity="${st[k] === 'closed' ? 0.15 : on ? 1 : 0.5}"/>`;
  }
  for (const k of keys) {
    const step = RESEARCH[k] ? RESEARCH[k].step : 0,
      col = COL[RESEARCH[k] ? mainOf(k) : k],
      on = st[k] === 'done',
      r = !f ? 36 : [24, 24, 18, 16][step] * (0.55 + 0.45 * small),
      ink = on ? '#10202c' : '#f2f8fc',
      sel = k === pick[tab],
      pic = step < 2 ? PIC[k] : S[SIGN[k]],
      z = step < 2 ? (f ? r / 27 : 1.15) : r / 15.5;
    h +=
      `<g class="tn ${st[k]}" data-k="${k}" role="button" aria-label="${NAME(k)}" transform="translate(${P[k].x} ${P[k].y})">` +
      // la zona che sente il dito è più larga del disegno
      `<circle r="${Math.max(r + 3, 21)}" fill="transparent"/><circle r="${r}" fill="#0d1621"/>` +
      (sel ? `<circle r="${r + 4}" fill="none" stroke="#fff" stroke-width="3"/>` : '') +
      `<g class="in"><circle r="${r}" fill="${on ? col : '#17344a'}" stroke="${col}" stroke-width="2.2"${st[k] === 'run' ? ' stroke-dasharray="6 4"' : ''}/>` +
      `<g transform="translate(0 ${f ? 0 : -7}) scale(${z.toFixed(2)})" fill="${ink}" style="color:${ink}">${pic}</g>` +
      (f ? '' : NAME(k).split(' ').map((w, i, a) => `<text y="${a.length > 1 ? 13 + i * 11 : 18}" fill="${ink}">${w}</text>`).join('')) +
      '</g></g>';
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${h}</svg>`;
}
// Una caratteristica: barra gialla fin dove arrivano tutti e due i modelli, poi azzurro ciò che si guadagna o rosso ciò che si perde.
// down: per questa voce meno è meglio (prezzo, tempo)
function bar(label, now, next, max, dec, unit = '', down) {
  const w = (v) => Math.min(100, (v / max) * 100),
    show = (v) => (dec ? v.toFixed(dec).replace('.', ',') : Math.round(v)),
    d = +(next - now).toFixed(dec),
    same = Math.abs(d) < (dec ? 0.05 : 0.5),
    good = d > 0 !== !!down,
    a = w(Math.min(now, next)),
    b = w(Math.max(now, next));
  return (
    '<div class="stat">' + label + '<i><b style="width:' + a.toFixed(1) + '%"></b>' +
    (same ? '' : '<u class="' + (good ? 'up' : 'dn') + '" style="left:' + a.toFixed(1) + '%;width:' + Math.max(2, b - a).toFixed(1) + '%"></u>') +
    '</i><span>' + show(next) + unit + '</span><em class="' + (same ? '' : good ? 'up' : 'dn') + '">' + (same ? '=' : (d > 0 ? '+' : '−') + show(Math.abs(d))) + '</em></div>'
  );
}
// danni al secondo contro un tipo di bersaglio: numero, barretta e differenza dal robot di adesso
const AGAINST = ['Leggeri', 'Medi', 'Pesanti', 'Edifici', 'Volanti'];
function cell(name, now, next) {
  const a = Math.round(now),
    b = Math.round(next),
    c = a === b ? '' : b > a ? 'up' : 'dn',
    w = (v) => Math.min(100, v);
  return (
    '<div>' + name + '<span>' + b + '</span><i><b style="width:' + w(Math.min(a, b)) + '%"></b>' +
    (c && '<u class="' + c + '" style="left:' + w(Math.min(a, b)) + '%;width:' + Math.max(4, w(Math.max(a, b)) - w(Math.min(a, b))) + '%"></u>') +
    '</i><em class="' + c + '">' + (c ? (b > a ? '+' : '−') + Math.abs(b - a) : '=') + '</em></div>'
  );
}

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
  const s = [tab, k, sure, G.sim.designNow(ME).cost, lab, free, poor, L.length, pct, $('tGraph').clientWidth, $('tGraph').clientHeight, ...Object.values(st)].join();
  if (s === sig) return;
  sig = s;
  for (const b of $('tTabs').children) b.classList.toggle('on', b.dataset.b === tab);
  $('tTabs').lastElementChild.classList.toggle('hidden', !sim.can('telaio')); // i telai arrivano un livello dopo le armi
  graph(st);
  const I = r || ROOTS[k],
    M = withNode(k),
    W = M.D.W,
    now = sim.designNow(ME);
  $('tInfo').innerHTML =
    '<b>' + I.name + '</b>' +
    I.pro.map((t) => '<p class="pro">' + t + '</p>').join('') +
    I.con.map((t) => '<p class="con">' + t + '</p>').join('');
  const N0 = now.W;
  // nella scheda delle armi si vede sempre contro chi si fa danno; il resto compare solo se questa scelta lo cambia
  const same = (a, b, e) => Math.abs(a - b) < e,
    mine = k === deepest(tab),
    arm = tab === 'a',
    dps = (w, i) => (w.dmg / w.cd) * w.mult[i],
    hit = AGAINST.some((n, i) => !same(dps(N0, i), dps(W, i), 0.5)),
    row = (show, label, a, b, e, ...o) => (show || !same(a, b, e) ? bar(label, a, b, ...o) : '');
  $('tCmp').textContent = (arm || hit ? 'Danni al secondo contro' : 'Il robot') + (mine || !r ? '' : ' (rispetto ad adesso)');
  $('tBars').innerHTML =
    (arm || hit ? '<div class="vs">' + AGAINST.map((n, i) => cell(n, dps(N0, i), dps(W, i))).join('') + '</div>' : '') +
    row(arm, 'Gittata', N0.range, W.range, 0.05, 14, 1) +
    row(arm && mine, 'Colpi/s', 1 / N0.cd, 1 / W.cd, 0.05, 14, 1) +
    (W.mine ? row(true, 'Mine', N0.mine ? N0.mine.max : 0, W.mine.max, 0.5, 16, 0) : '') +
    row(false, 'Area', N0.splash ? N0.splash[0] : 0, W.splash ? W.splash[0] : 0, 0.05, 4, 1) +
    row(!arm, 'Corazza', now.hp, M.D.hp, 0.5, 900, 0) +
    row(!arm, 'Velocità', now.speed, M.D.speed, 0.05, 5.6, 1) +
    bar('Prezzo', now.cost, M.D.cost, 420, 0, '', true);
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
  pick[tab] = k;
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
