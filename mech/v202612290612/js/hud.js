// Progetto Mech - barra in alto, produzione, riquadro della selezione, costruzione e officina.
import {
  N,
  CHASSIS,
  WEAPONS,
  BUILDINGS,
  B_KEYS,
  CH_KEYS,
  WP_KEYS,
  HARV,
  HARV_PER_REF,
  TURRET_LV,
  gunOf,
  turretStats,
  isTurret,
} from './sim.js';
import { TURRET_UP, RESEARCH, chassisLine } from './albero.js';
import { openTree, closeTree, renderTree, branchFor } from './tree.js';
import { WEAPON_COLORS } from './gfx.js';
import { $, G, R, snd, ME, hooks, root, jump, ping, note, thumb, fmtTime, css, icon, GEM } from './app.js';

// ---------------------------------------------------------------- testi
export const WP_SHORT = { mitra: 'Mitra', laser: 'Laser', cannone: 'Cannone', missili: 'Missili', lame: 'Lame' };
export const designName = (ch, wp) => CHASSIS[ch].name + ' ' + WP_SHORT[wp];
const CLASSES = ['Leggeri', 'Medi', 'Pesanti', 'Edifici', 'Volanti'];
const CH_ROLE = {
  leggero: 'Veloce ed economico, poca corazza.',
  medio: "Equilibrato: il cuore dell'esercito.",
  pesante: 'Lento e molto corazzato.',
  volante: 'Passa sopra rocce, acqua e dirupi.',
};
const CH_USE = {
  leggero: 'Esplorare, inseguire',
  medio: "Il grosso dell'esercito",
  pesante: 'Prima linea, assedi',
  volante: 'Aggirare, scoprire',
};
const WP_ROLE = {
  mitra: 'Raffiche continue, gittata corta.',
  laser: 'Colpo preciso, gittata media.',
  cannone: 'Colpi lenti e potenti: giusto contro le torrette.',
  missili: 'Gittata lunga: colpisce per primo.',
  lame: 'Solo da vicino, ma devastanti. Contro chi vola rendono poco.',
};
const B_DESC = {
  raffineria: 'Riceve il cobalto, fa i raccoglitori.',
  fabbrica: 'Costruisce i mech.',
  laboratorio: 'Potenzia telai e armi.',
  torretta: 'Difende la zona dove la metti.',
  lanciamissili: 'Va lontano, ma spara piano.',
};
const capText = () =>
  '<b>Limite dei mech</b>Puoi avere al massimo ' +
  G.sim.capOf(ME) +
  ' mech da combattimento alla volta, contando anche quelli in costruzione. I raccoglitori non contano. ' +
  (chassisLine(G.sim.teams[ME].tech)
    ? 'Il limite dipende dal telaio scelto.'
    : 'Il telaio scelto nell’albero lo cambia: 24 per il branco, 20 per i volanti, 15 per i colossi.');

const mine = (type) => G.sim.buildings.filter((b) => b.team === ME && b.type === type && b.done);
const selected = () => {
  const out = { mechs: [], harv: [], b: null };
  for (const id of G.sel) {
    const e = G.sim.byId.get(id);
    if (!e) continue;
    if (e.isB) out.b = e;
    else if (e.kind === 'mech') out.mechs.push(e);
    else out.harv.push(e);
  }
  return out;
};

// ---------------------------------------------------------------- aggiornamento generale
let prodSig = '',
  selSig = '';
export function resetHud() {
  prodSig = '';
  selSig = '';
  renderBuildMenu();
  closeBuildMenu();
  $('capInfo').classList.add('hidden');
}
export function updateHud() {
  const sim = G.sim,
    T = sim.teams[ME];
  $('money').textContent = Math.floor(T.money);
  const used = sim.capUsed(ME);
  $('cap').textContent = used + '/' + sim.capOf(ME);
  $('cap').classList.toggle('full', used >= sim.capOf(ME));
  $('clock').textContent = fmtTime(sim.time);
  for (const id of G.sel) if (!sim.byId.has(id)) G.sel.delete(id);
  if (G.flagMode && !sim.byId.has(G.flagMode)) G.flagMode = 0;
  updateFocus();
  renderTree();
  updateProd();
  updateSel();
  updateBuildMenu();
  if (G.placing) updatePlacing();
  const busy = !!G.placing || G.designOpen;
  $('buildBtn').classList.toggle('hidden', busy);
  hooks.guide();
}
// bersagli scelti dal giocatore per i mech selezionati: il campo li segna con un mirino
function updateFocus() {
  const f = R.focus;
  f.length = 0;
  for (const id of G.sel) {
    const u = G.sim.byId.get(id);
    if (u && !u.isB && u.order && u.order.type === 'attack' && u.order.tid && !f.includes(u.order.tid))
      f.push(u.order.tid);
  }
}

// ---------------------------------------------------------------- produzione (in basso)
function card(k, img, name, cost, color) {
  return (
    '<div class="pbtn" data-k="' +
    k +
    '" aria-label="' +
    name +
    '">' +
    '<img src="' +
    img +
    '" alt="">' +
    (color ? '<i class="wtag" style="color:' + color + '"></i>' : '') +
    '<div class="cost">' +
    cost +
    '</div><div class="name">' +
    name +
    '</div>' +
    '<div class="bar"><i></i></div></div>'
  );
}
function updateProd() {
  const sim = G.sim,
    T = sim.teams[ME],
    fabs = mine('fabbrica'),
    refs = mine('raffineria');
  const bar = $('prodbar');
  const sig =
    (fabs.length ? 'f' : '') + (refs.length ? 'r' : '') + G.designs.map((d) => d.ch + d.wp + sim.designOf(ME, d.ch, d.wp).cost).join(',');
  if (sig !== prodSig) {
    prodSig = sig;
    let h = '';
    if (refs.length) h += card('harv', thumb('harv', ''), 'Raccoglitore', HARV.cost, '');
    if (fabs.length) {
      for (const d of G.designs) {
        h += card(
          d.ch + ':' + d.wp,
          thumb('mech', d.ch, d.wp),
          designName(d.ch, d.wp),
          sim.designOf(ME, d.ch, d.wp).cost,
          css(WEAPON_COLORS[d.wp]),
        );
      }
      h +=
        '<div class="pbtn gold" id="newDesign" aria-label="Officina">' +
        icon('plus') +
        '<div class="name">Officina</div></div>';
    }
    bar.innerHTML = h;
  }
  // code e avanzamento
  const q = {},
    prog = {};
  for (const b of sim.buildings) {
    if (b.team !== ME) continue;
    b.queue.forEach((it, i) => {
      const k = it.kind === 'harv' ? 'harv' : it.ch + ':' + it.wp;
      q[k] = (q[k] || 0) + 1;
      if (i === 0) prog[k] = Math.max(prog[k] || 0, it.t / it.time);
    });
  }
  const full = sim.capUsed(ME) >= sim.capOf(ME);
  for (const el of bar.children) {
    const k = el.dataset.k;
    if (!k) continue;
    let ok;
    if (k === 'harv') ok = T.money >= HARV.cost && sim.harvCount(ME) < refs.length * HARV_PER_REF;
    else {
      const [ch, wp] = k.split(':');
      ok = T.money >= sim.designOf(ME, ch, wp).cost && !full && sim.designAllowed(ME, ch, wp);
    }
    el.classList.toggle('off', !ok);
    if (k === 'harv') {
      // quanti se ne hanno sul massimo possibile: due per ogni raffineria
      let cnt = el.querySelector('.cnt');
      if (!cnt) {
        cnt = document.createElement('div');
        cnt.className = 'cnt';
        el.appendChild(cnt);
      }
      const t = sim.harvCount(ME) + '/' + refs.length * HARV_PER_REF;
      if (cnt.textContent !== t) cnt.textContent = t;
    }
    let badge = el.querySelector('.q'),
      cancel = el.querySelector('.cancel');
    if (q[k]) {
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'q';
        el.appendChild(badge);
        cancel = document.createElement('div');
        cancel.className = 'cancel';
        cancel.setAttribute('aria-label', 'Togli dalla coda');
        cancel.innerHTML = icon('x');
        el.appendChild(cancel);
      }
      if (badge.textContent !== String(q[k])) badge.textContent = q[k];
    } else if (badge) {
      badge.remove();
      cancel.remove();
    }
    el.querySelector('.bar i').style.width = ((prog[k] || 0) * 100).toFixed(0) + '%';
  }
  bar.classList.toggle('hidden', !!G.placing || G.designOpen);
}
function queued(k) {
  let n = 0;
  for (const b of G.sim.buildings) {
    if (b.team !== ME) continue;
    for (const it of b.queue) if ((it.kind === 'harv' ? 'harv' : it.ch + ':' + it.wp) === k) n++;
  }
  return n;
}
export function produce(k) {
  const sim = G.sim,
    harv = k === 'harv';
  const name = harv ? 'Raccoglitore' : designName(...k.split(':'));
  const r = harv
    ? sim.cmd(ME, { c: 'harvester' })
    : sim.cmd(ME, { c: 'produce', ch: k.split(':')[0], wp: k.split(':')[1] });
  if (r.ok) {
    const n = queued(k);
    snd.play('click');
    note(name + ' in costruzione' + (n > 1 ? ' · ' + n + ' in coda' : ''), { key: 'prod' });
  } else {
    let why = r.reason || 'Non disponibile';
    if (why === 'Limite di mech raggiunto') why = 'Hai già ' + sim.capOf(ME) + ' mech: è il massimo';
    note(why, { alert: true, key: 'prod' });
    snd.play('error');
  }
  updateHud();
  return r.ok;
}
$('prodbar').addEventListener('click', (e) => {
  const el = e.target.closest('.pbtn');
  if (!el) return;
  if (el.id === 'newDesign') {
    openDesign();
    return;
  }
  const k = el.dataset.k,
    sim = G.sim;
  if (e.target.closest('.cancel')) {
    // togli l'ultimo di questo tipo dalla coda: i cristalli tornano indietro
    for (const b of sim.buildings) {
      if (b.team === ME && sim.cmd(ME, { c: 'cancel', bid: b.id, key: k }).ok) {
        snd.play('click');
        note('Tolto dalla coda: cobalto restituito', { key: 'prod' });
        break;
      }
    }
    updateHud();
    return;
  }
  produce(k);
});

// ---------------------------------------------------------------- limite dei mech
$('capBox').addEventListener('click', () => {
  const box = $('capInfo');
  box.innerHTML = capText();
  box.classList.toggle('hidden');
  snd.play('click');
});
$('capInfo').addEventListener('click', () => $('capInfo').classList.add('hidden'));

// ---------------------------------------------------------------- riquadro della selezione (a sinistra)
const btn = (a, ic, label, cls = '') =>
  '<div class="btn ' + cls + '" data-a="' + a + '">' + (ic ? icon(ic) : '') + label + '</div>';
function statRow(label, value, max, next) {
  const w = Math.round((value / max) * 100),
    w2 = next ? Math.round(((next - value) / max) * 100) : 0;
  return (
    '<div class="stat">' +
    label +
    '<i><b style="width:' +
    w +
    '%"></b>' +
    (next ? '<u style="left:' + w + '%;width:' + w2 + '%"></u>' : '') +
    '</i>' +
    '<span>' +
    value +
    (next ? ' <em>+' + (next - value) + '</em>' : '') +
    '</span></div>'
  );
}
function buildingPanel(b) {
  const def = BUILDINGS[b.type],
    sim = G.sim;
  const canFix = b.done && b.hp < b.maxHp,
    arm = G.sellArm === b.id;
  let title = def.name,
    body = '',
    main = '';
  let sub = b.done
    ? 'Integrità ' + Math.ceil(b.hp) + ' / ' + b.maxHp
    : 'In costruzione: ' + Math.floor(b.progress * 100) + '%';
  let sig = 'b' + b.id + b.done + b.repair + canFix + arm;
  if (isTurret(b.type) && b.done) {
    const g = gunOf(b),
      nx = TURRET_LV[b.type][b.lvl],
      ups = TURRET_UP[b.type],
      best = turretStats(b.type, ['gittata', 'gittata']).gun.range;
    title = def.name + (b.lvl > 1 ? ' · liv. ' + b.lvl : '');
    if (b.up) sub = ups[b.up.key].name + ': ' + Math.floor((b.up.t / b.up.time) * 100) + '%';
    body =
      statRow('Danni/s', Math.round(g.dmg / g.cd), b.type === 'torretta' ? 116 : 72) +
      statRow('Gittata', g.range, best) +
      statRow('Corazza', b.maxHp, b.type === 'torretta' ? 2290 : 700) +
      (g.splash ? '<div class="sub">Danni ad area</div>' : '');
    const needLab = nx && nx.lab && !sim.hasBuilding(ME, 'laboratorio'),
      poor = nx && sim.teams[ME].money < nx.cost;
    if (!b.up && !nx) sub += '<br>Potenziata al massimo.';
    else if (!b.up && needLab) sub += '<br>Per potenziarla ancora serve il laboratorio.';
    else if (!b.up) {
      sub += '<br>Potenzia, a scelta:' + GEM + nx.cost;
      body +=
        '<div class="row">' +
        Object.keys(ups)
          .map((k) => '<div class="btn gold pick' + (poor ? ' off' : '') + '" data-a="up" data-k="' + k + '">' + ups[k].name + '<small>' + ups[k].short + '</small></div>')
          .join('') +
        '</div>';
    }
    sig += 't' + b.lvl + (b.up ? b.up.key : '') + needLab + poor;
  } else if (b.type === 'laboratorio') {
    const tech = sim.teams[ME].tech,
      done = Object.keys(tech);
    if (b.res) sub = RESEARCH[b.res.key].name + ': ' + Math.floor((b.res.t / b.res.time) * 100) + '%';
    else if (b.done) sub = done.length ? 'Libero: puoi ricercare ancora.' : 'Qui si potenziano telai e armi.';
    if (done.length) body = '<ul class="unl">' + done.slice(-4).map((k) => '<li>' + RESEARCH[k].name + '</li>').join('') + '</ul>';
    if (b.done) main = btn('tree', 'up', 'Albero', 'gold');
    sig += 'r' + done.length + !!b.res;
  } else if (b.type === 'fabbrica' && b.done) {
    main = btn('flag', 'flag', 'Bandiera', 'gold');
    if (G.sim.countBuildings(ME, 'fabbrica', true) > 1) {
      // con più fabbriche si sceglie: una bandiera per tutte o una tutta sua
      sub += '<br>I mech nuovi vanno alla bandiera:';
      body =
        '<div class="row seg">' +
        btn('flagall', '', 'Comune', b.own ? '' : 'on') +
        btn('flagown', '', 'Solo sua', b.own ? 'on' : '') +
        '</div>';
      sig += 'f' + b.own;
    } else sub += '<br>I mech nuovi vanno alla bandiera.';
  } else if (b.type === 'centro') {
    sub += '<br>Difende la base. Se cade si continua, finché resta un edificio.';
  } else if (b.type === 'raffineria' && b.done) {
    const n = G.sim.harvAt(b);
    sub +=
      '<br>Raccoglitori qui: ' +
      n +
      (G.sim.oreNear(b) ? '' : ' (cobalto vicino finito)') +
      '. In tutto ' +
      refHarv() +
      ', due per raffineria.';
  }
  let small = '';
  if (b.done)
    small +=
      '<div class="btn col' +
      (b.repair ? ' on' : '') +
      (canFix ? '' : ' off') +
      '" data-a="repair">' +
      icon('fix') +
      'Ripara</div>';
  if (b.type !== 'centro')
    small +=
      '<div class="btn col' +
      (arm ? ' red on' : '') +
      '" data-a="sell">' +
      icon('sell') +
      (arm ? 'Sicuro?' : 'Vendi') +
      '</div>';
  return { title, sub, body, row: main + small, sig };
}
function refHarv() {
  return G.sim.harvCount(ME) + ' su ' + mine('raffineria').length * HARV_PER_REF;
}
// a chi appartiene la bandiera che si sta spostando (solo se le fabbriche sono più d'una)
export function flagScope(b) {
  if (!b || G.sim.countBuildings(ME, 'fabbrica', true) < 2) return '';
  return b.own ? ' di questa fabbrica' : ' di tutte le fabbriche';
}
// Il riquadro c'è solo per gli edifici: i mech si comandano toccando il campo, senza pulsanti di mezzo
function updateSel() {
  const box = $('selinfo'),
    s = selected();
  // acceso quando sono selezionati tutti
  $('allBtn').classList.toggle('on', s.mechs.length > 0 && s.mechs.length === G.sim.mechCount(ME));
  const none = !s.b || G.placing || G.designOpen;
  $('topstack').classList.toggle('low', !none);
  if (none) {
    if (selSig !== '') {
      selSig = '';
      box.classList.add('hidden');
    }
    $('hud').classList.remove('bsel');
    return;
  }
  let p;
  if (G.flagMode) {
    p = {
      title: 'Bandiera',
      sub: 'Tocca dove radunare i mech nuovi' + flagScope(G.sim.byId.get(G.flagMode)) + '.',
      body: '',
      row: btn('flagoff', 'x', 'Annulla'),
      sig: 'flag',
    };
  } else p = buildingPanel(s.b);
  if (p.sig !== selSig) {
    selSig = p.sig;
    box.innerHTML =
      '<div class="btn close" data-a="none" aria-label="Deseleziona">' +
      icon('x') +
      '</div>' +
      '<div class="title"></div><div class="sub"></div>' +
      p.body +
      (p.row ? '<div class="row">' + p.row + '</div>' : '');
    box.classList.remove('hidden');
  }
  box.children[1].textContent = p.title;
  if (box.children[2].innerHTML !== p.sub) box.children[2].innerHTML = p.sub;
  // su schermi molto stretti il riquadro arriverebbe sopra i pulsanti di produzione: finché è aperto li nasconde
  const r = box.getBoundingClientRect();
  let clash = false;
  for (const el of $('prodbar').children) {
    const q = el.getBoundingClientRect();
    if (q.left - 4 < r.right && q.right + 4 > r.left && q.top - 34 < r.bottom && q.bottom + 4 > r.top)
      clash = true;
  }
  $('hud').classList.toggle('bsel', clash);
}
$('selinfo').addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const a = el.dataset.a,
    sim = G.sim,
    s = selected(),
    b = s.b;
  snd.play('click');
  if (a === 'none') {
    G.sel.clear();
    G.flagMode = 0;
  } else if (a === 'flag' && b) G.flagMode = b.id;
  else if (a === 'flagoff') G.flagMode = 0;
  else if ((a === 'flagall' || a === 'flagown') && b) {
    sim.cmd(ME, { c: 'rallyMode', bid: b.id, own: a === 'flagown' });
    // bandiera propria: si sceglie subito dove metterla
    if (a === 'flagown') G.flagMode = b.id;
    else note('Questa fabbrica segue la bandiera comune', { key: 'flag' });
  }
  else if (a === 'tree') openTree();
  else if (a === 'up' && b) {
    const r = sim.cmd(ME, { c: 'upgrade', bid: b.id, key: el.dataset.k });
    if (r.ok) {
      snd.play('upgrade');
      note('Potenziamento avviato', { key: 'up' });
    } else {
      note(r.reason || 'Non disponibile', { alert: true, key: 'up' });
      snd.play('error');
    }
  } else if (a === 'repair' && b) {
    const r = sim.cmd(ME, { c: 'repair', bid: b.id });
    if (b.hp >= b.maxHp) note('Edificio già integro', { key: 'fix' });
    else if (r.ok && b.repair) note('Riparazione avviata: costa cobalto', { key: 'fix' });
  } else if (a === 'sell' && b) {
    if (G.sellArm === b.id) {
      const r = sim.cmd(ME, { c: 'sell', bid: b.id });
      G.sellArm = 0;
      if (r.ok) {
        G.sel.clear();
        note('Venduto: ' + r.refund + ' di cobalto recuperati', { key: 'fix' });
      }
    } else {
      G.sellArm = b.id;
      setTimeout(() => {
        G.sellArm = 0;
      }, 2500);
    }
  }
  updateHud();
});

// ---------------------------------------------------------------- menu degli edifici
function renderBuildMenu() {
  $('buildmenu').innerHTML = B_KEYS.map(
    (k) =>
      '<div class="btn bbtn" data-t="' +
      k +
      '">' +
      '<img src="' +
      thumb('building', k) +
      '" alt=""><div><b>' +
      BUILDINGS[k].name +
      '</b><span>' +
      B_DESC[k] +
      '</span></div>' +
      '<em>' +
      GEM +
      BUILDINGS[k].cost +
      '</em></div>',
  ).join('');
}
function updateBuildMenu() {
  const m = $('buildmenu');
  if (m.classList.contains('hidden')) return;
  const money = G.sim.teams[ME].money;
  const lab = G.sim.hasBuilding(ME, 'laboratorio');
  for (const el of m.children) {
    const B = BUILDINGS[el.dataset.t],
      need = !!B.lab && !lab;
    el.classList.toggle('off', money < B.cost || need);
    const d = el.querySelector('span'),
      t = need ? 'Serve un laboratorio.' : B_DESC[el.dataset.t];
    if (d.textContent !== t) d.textContent = t;
  }
}
export const buildMenuOpen = () => !$('buildmenu').classList.contains('hidden');
export function closeBuildMenu() {
  $('buildmenu').classList.add('hidden');
  $('buildBtn').classList.remove('on');
}
$('buildBtn').addEventListener('click', () => {
  snd.play('click');
  const open = !buildMenuOpen();
  $('buildmenu').classList.toggle('hidden', !open);
  $('buildBtn').classList.toggle('on', open);
  updateHud();
});
$('buildmenu').addEventListener('click', (e) => {
  const el = e.target.closest('.bbtn');
  if (!el) return;
  const type = el.dataset.t,
    cost = BUILDINGS[type].cost;
  if (G.sim.teams[ME].money < cost) {
    note('Servono ' + cost + ' di cobalto: aspetta i raccoglitori', { alert: true, key: 'build' });
    snd.play('error');
    return;
  }
  if (BUILDINGS[type].lab && !G.sim.hasBuilding(ME, 'laboratorio')) {
    note('Per la torre missilistica serve il laboratorio', { alert: true, key: 'build' });
    snd.play('error');
    return;
  }
  snd.play('click');
  startPlacing(type);
});

// ---------------------------------------------------------------- piazzamento di un edificio
let mask = new Uint8Array(0),
  okAt = mask;
let maskT = 0,
  anyOk = false;
// segna tutte le celle dove l'edificio può stare: il campo le mostra in verde
function computeMask(type) {
  const sim = G.sim,
    s = BUILDINGS[type].size;
  mask = new Uint8Array(N * N);
  okAt = new Uint8Array(N * N);
  anyOk = false;
  for (let gy = 1; gy + s < N; gy++) {
    for (let gx = 1; gx + s < N; gx++) {
      if (!sim.canPlace(ME, type, gx, gy).ok) continue;
      okAt[gy * N + gx] = 1;
      anyOk = true;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) mask[(gy + dy) * N + gx + dx] = 1;
    }
  }
  R.setBuildMask(mask);
  maskT = performance.now();
}
// il posto valido più vicino a un punto della mappa
function nearestOk(type, x, y) {
  const s = BUILDINGS[type].size;
  let best = null,
    bd = 1e9;
  for (let gy = 1; gy + s < N; gy++) {
    for (let gx = 1; gx + s < N; gx++) {
      if (!okAt[gy * N + gx]) continue;
      const d = Math.hypot(gx + s / 2 - x, gy + s / 2 - y);
      if (d < bd) {
        bd = d;
        best = { x: gx, y: gy, d };
      }
    }
  }
  return best;
}
export function startPlacing(type) {
  closeBuildMenu();
  closeDesign();
  const s = BUILDINGS[type].size,
    c = R.screenToGround(G.W / 2, G.H * 0.45);
  computeMask(type);
  const best = nearestOk(type, c.x, c.y);
  G.placing = { type, x: Math.round(c.x - s / 2), y: Math.round(c.y - s / 2), ok: false };
  if (best) {
    G.placing.x = best.x;
    G.placing.y = best.y;
    if (best.d > R.cam.dist * 0.3) {
      // la zona edificabile è fuori vista: ci si va
      jump(best.x + s / 2, best.y + s / 2);
      note('Ti ho portato dove puoi costruire: la zona verde', { key: 'build' });
    }
  }
  G.sel.clear();
  G.flagMode = 0;
  $('placebar').classList.remove('hidden');
  updateHud();
}
function updatePlacing() {
  const p = G.placing,
    def = BUILDINGS[p.type],
    T = G.sim.teams[ME];
  if (performance.now() - maskT > 500) computeMask(p.type);
  let r = G.sim.canPlace(ME, p.type, p.x, p.y);
  if (r.ok && T.money < def.cost) r = { ok: false, reason: 'Cobalto insufficiente: ne servono ' + def.cost };
  if (!r.ok && !anyOk) r.reason = 'Nessuno spazio libero vicino ai tuoi edifici';
  p.ok = r.ok;
  R.ghost = p;
  const m = $('placeMsg');
  m.className = 'msg' + (r.ok ? '' : ' bad');
  const line = r.ok ? 'Trascinalo dove vuoi nella zona verde.' : r.reason + '.';
  const h = def.name + ' ' + GEM + def.cost + '<small>' + line + '</small>';
  if (m.innerHTML !== h) m.innerHTML = h;
  $('placeOk').classList.toggle('off', !r.ok);
}
export function movePlacing(gx, gy) {
  const p = G.placing,
    s = BUILDINGS[p.type].size;
  p.x = Math.max(1, Math.min(N - s - 1, Math.round(gx - s / 2)));
  p.y = Math.max(1, Math.min(N - s - 1, Math.round(gy - s / 2)));
  updatePlacing();
}
export function confirmPlacing() {
  const p = G.placing;
  if (!p) return;
  const def = BUILDINGS[p.type],
    s = def.size;
  const r = G.sim.cmd(ME, { c: 'build', type: p.type, x: p.x, y: p.y });
  if (r.ok) {
    const x = p.x + s / 2,
      y = p.y + s / 2;
    R.marker(x, y, 'site');
    ping(x, y, '#ffc94a', 5);
    note(def.name + ' in costruzione', { go: { x, y }, key: 'site' });
    snd.play('place');
    cancelPlacing();
  } else {
    note((r.reason || 'Qui non si può costruire') + ": sposta l'edificio nella zona verde", {
      alert: true,
      key: 'build',
    });
    snd.play('error');
  }
  updateHud();
}
export function cancelPlacing() {
  G.placing = null;
  R.ghost = null;
  R.setBuildMask(null);
  $('placebar').classList.add('hidden');
}
$('placeOk').addEventListener('click', confirmPlacing);
$('placeNo').addEventListener('click', () => {
  snd.play('click');
  cancelPlacing();
  updateHud();
});

// ---------------------------------------------------------------- officina: progetto dei mech
let compare = false;
export function openDesign() {
  G.designOpen = true;
  compare = false;
  R.pvSpin = 4.1;
  closeBuildMenu();
  $('design').classList.remove('hidden');
  snd.play('click');
  renderDesign();
  placePreview();
  updateHud();
}
export function closeDesign() {
  closeTree();
  if (!G.designOpen) return;
  G.designOpen = false;
  $('design').classList.add('hidden');
  R.setPreview(null);
}
// il mech in 3D viene disegnato dentro il riquadro di sinistra dell'officina
export function placePreview() {
  const el = $('dprev');
  let x = 0,
    y = 0,
    n = el;
  while (n && n !== root) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent;
  }
  if (!el.offsetWidth) {
    R.setPreview(null);
    return;
  } // riquadro nascosto (confronto su schermi stretti)
  R.setPreview({ x: x + 3, y: y + 3, w: el.offsetWidth - 4, h: el.offsetHeight - 6 }, G.cur.ch, G.cur.wp);
}
const strong = (m) => m.map((v, i) => (v >= 1.2 ? CLASSES[i] : '')).filter(Boolean);
const weak = (m) => m.map((v, i) => (v <= 0.75 ? CLASSES[i] : '')).filter(Boolean);
const chips = (list, cls) => list.map((n) => '<span class="chip ' + cls + '">' + n + '</span>').join('');
const dps = (w) => w.dmg / w.cd;
const bar = (label, v, max, text) =>
  '<div class="stat">' +
  label +
  '<i><b style="width:' +
  Math.round((v / max) * 100) +
  '%"></b></i><span>' +
  text +
  '</span></div>';
const mini = (v, max) =>
  '<span class="mini"><b style="width:' + Math.round((v / max) * 100) + '%"></b></span>';
function option(k, def, on, lock, sub) {
  return (
    '<div class="btn opt' +
    (on ? ' on' : '') +
    (lock ? ' locked' : '') +
    '" data-k="' +
    k +
    '"><b>' +
    def.name +
    '</b>' +
    '<span>' +
    (lock ? icon('lock') + (lock === true ? 'Laboratorio' : lock) : sub) +
    '</span></div>'
  );
}
function renderDesign() {
  const sim = G.sim,
    cur = G.cur,
    lab = sim.hasBuilding(ME, 'laboratorio'),
    line = chassisLine(sim.teams[ME].tech),
    chLock = (k) => {
      const l = CHASSIS[k].tech || 'agile';
      return line ? l !== line && 'Escluso' : l !== 'agile' && 'Nell’albero';
    },
    wpLock = (k) => WEAPONS[k].tech && !sim.teams[ME].tech[WEAPONS[k].tech] && 'Nell’albero';
  const D = sim.designOf(ME, cur.ch, cur.wp),
    C = CHASSIS[cur.ch],
    W = D.W;
  $('dCh').innerHTML = CH_KEYS.map((k) =>
    option(k, CHASSIS[k], cur.ch === k, chLock(k), GEM + CHASSIS[k].cost),
  ).join('');
  $('dWp').innerHTML = WP_KEYS.map((k) =>
    option(k, WEAPONS[k], cur.wp === k, wpLock(k), GEM + WEAPONS[k].cost),
  ).join('');
  $('dName').textContent = designName(cur.ch, cur.wp);
  const cost = D.cost,
    no = sim.designBlock(ME, cur.ch, cur.wp),
    locked = !!no,
    clash = (C.fly && cur.wp === 'lame') || chLock(cur.ch) === 'Escluso';
  $('dCost').innerHTML = GEM + cost;
  $('drole').innerHTML =
    '<b>' + C.name + '.</b> ' + CH_ROLE[cur.ch] + '<br><b>' + W.name + '.</b> ' + WP_ROLE[cur.wp];
  const s = strong(W.mult),
    w = weak(W.mult);
  $('dchips').innerHTML =
    '<div class="chips"><span>Forte</span>' +
    (chips(s, 'good') || '–') +
    '</div>' +
    '<div class="chips"><span>Debole</span>' +
    (chips(w, 'bad') || '–') +
    '</div>';
  $('dbars').innerHTML =
    bar('Corazza', D.hp, 604, D.hp) +
    bar('Velocità', D.speed, 6, +D.speed.toFixed(1)) +
    bar('Gittata', W.range, 11, +W.range.toFixed(1)) +
    bar('Danni/s', dps(W), 70, Math.round(dps(W)) + (W.splash ? '+' : ''));
  // tabella di confronto
  let t = '<table><tr><th>Telaio</th><th>Costo</th><th>Corazza</th><th>Velocità</th><th>Serve per</th></tr>';
  for (const k of CH_KEYS) {
    const c = CHASSIS[k],
      d = sim.designOf(ME, k, 'mitra');
    t +=
      '<tr><td>' +
      c.name +
      '</td><td>' +
      c.cost +
      '</td><td>' +
      mini(d.hp, 604) +
      ' ' +
      d.hp +
      '</td><td>' +
      mini(d.speed, 4.6) +
      ' ' +
      +d.speed.toFixed(1) +
      '</td><td class="use">' +
      CH_USE[k] +
      '</td></tr>';
  }
  t +=
    '<tr class="sep"><td>Arma</td><td>Costo</td><td>Gittata</td><td>Forte contro</td><td>Debole contro</td></tr>';
  for (const k of WP_KEYS) {
    const x = sim.designOf(ME, 'medio', k).W;
    t +=
      '<tr><td style="color:' +
      css(WEAPON_COLORS[k]) +
      '">' +
      x.name +
      '</td><td>' +
      x.cost +
      '</td><td>' +
      mini(x.range, 11) +
      ' ' +
      +x.range.toFixed(1) +
      '</td><td>' +
      (chips(strong(x.mult), 'good') || '–') +
      '</td><td>' +
      (chips(weak(x.mult), 'bad') || '–') +
      '</td></tr>';
  }
  $('dcomp').innerHTML = t + '</table>';
  $('dmain').classList.toggle('hidden', compare);
  $('dcomp').classList.toggle('hidden', !compare);
  $('dInfoTxt').textContent = compare ? 'Progetto' : 'Confronta';
  $('dInfo').classList.toggle('on', compare);
  $('dpanel').classList.toggle('cmp', compare);
  placePreview();
  $('dLock').textContent = locked
    ? no + '.'
    : mine('fabbrica').length
      ? ''
      : 'Serve una fabbrica per costruirlo.';
  $('dLab').classList.toggle('hidden', !locked || clash);
  $('dLab').innerHTML = icon('lab') + (lab ? 'Apri l’albero' : 'Costruisci il laboratorio');
  $('dBuild').classList.toggle('hidden', locked);
  $('dBuild').innerHTML = 'Costruisci' + GEM + cost;
}
function pickOption(e, field) {
  const el = e.target.closest('.opt');
  if (!el) return;
  G.cur[field] = el.dataset.k;
  snd.play('click');
  renderDesign();
}
$('dCh').addEventListener('click', (e) => pickOption(e, 'ch'));
$('dWp').addEventListener('click', (e) => pickOption(e, 'wp'));
$('dTree').addEventListener('click', () => {
  snd.play('click');
  closeDesign();
  openTree();
});
$('dInfo').addEventListener('click', () => {
  compare = !compare;
  snd.play('click');
  renderDesign();
});
$('dClose').addEventListener('click', () => {
  snd.play('click');
  closeDesign();
  updateHud();
});
$('design').addEventListener('click', (e) => {
  if (e.target === $('design')) {
    closeDesign();
    updateHud();
  }
});
$('dLab').addEventListener('click', () => {
  const lab = mine('laboratorio').find((b) => !b.dead);
  if (lab) {
    closeDesign();
    openTree(branchFor(G.cur.wp));
    return;
  }
  const cost = BUILDINGS.laboratorio.cost;
  if (G.sim.countBuildings(ME, 'laboratorio', true)) {
    note('Il laboratorio è già in costruzione', { key: 'build' });
    return;
  }
  if (G.sim.teams[ME].money < cost) {
    note('Per il laboratorio servono ' + cost + ' di cobalto', { alert: true, key: 'build' });
    snd.play('error');
    return;
  }
  snd.play('click');
  startPlacing('laboratorio');
});
$('dBuild').addEventListener('click', () => {
  const { ch, wp } = G.cur;
  // il progetto entra fra i pulsanti rapidi (i 3 più recenti)
  G.designs = [{ ch, wp }].concat(G.designs.filter((d) => !(d.ch === ch && d.wp === wp))).slice(0, 3);
  closeDesign();
  if (mine('fabbrica').length) produce(ch + ':' + wp);
  else {
    note('Progetto salvato: per costruirlo serve una fabbrica', { key: 'prod' });
    updateHud();
  }
});

hooks.startPlacing = startPlacing;
hooks.updateHud = updateHud;
export { selected, mine };

// scelto un telaio, i progetti che non si possono più fare lasciano il posto a quelli nuovi
export function refreshDesigns() {
  const sim = G.sim,
    line = chassisLine(sim.teams[ME].tech);
  if (!line) return;
  const ch = { agile: 'medio', pesante: 'pesante', volante: 'volante' }[line],
    out = [];
  for (const d of [...G.designs, { ch, wp: 'laser' }]) {
    const c = (CHASSIS[d.ch].tech || 'agile') === line ? d.ch : ch,
      wp = CHASSIS[c].fly && d.wp === 'lame' ? 'laser' : d.wp;
    if (!out.some((o) => o.ch === c && o.wp === wp)) out.push({ ch: c, wp });
  }
  G.designs = out.slice(0, 3);
  if (sim.designBlock(ME, G.cur.ch, G.cur.wp)) G.cur = { ...G.designs[0] };
}
