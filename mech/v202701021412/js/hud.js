// Progetto Mech - barra in alto, produzione, riquadro della selezione, costruzione e officina.
import {
  N,
  CAP,
  CHASSIS,
  WEAPONS,
  BUILDINGS,
  B_KEYS,
  HARV,
  HARV_PER_REF,
  TURRET_LV,
  fixCost,
  gunOf,
  lookOf,
  turretStats,
  hqStats,
  hqNext,
  isTurret,
} from './sim.js';
import { TURRET_UP, HQ_UP, RESEARCH } from './albero.js';
import * as gruppi from './gruppi.js';
import { openTree, closeTree, renderTree } from './tree.js';
import { WEAPON_COLORS } from './gfx.js';
import { $, G, R, snd, ME, hooks, root, jump, ping, note, thumb, fmtTime, css, icon, GEM } from './app.js';

// ---------------------------------------------------------------- testi
export const designName = (ch, wp, mods) => CHASSIS[ch].short + ' ' + (lookOf(ch, wp, mods) === 'mine' ? 'Mine' : WEAPONS[wp].name);
const B_DESC = {
  raffineria: 'Riceve il cobalto, fa i raccoglitori.',
  fabbrica: 'Costruisce i mech.',
  laboratorio: 'Apre gli alberi di arma e telaio.',
  officina: 'Ripara i mech danneggiati.',
  torretta: 'Difende la zona dove la metti.',
  lanciamissili: 'Va lontano, ma spara piano.',
};
const capText = () =>
  '<b>Limite dei mech</b>Puoi avere al massimo ' +
  CAP +
  ' mech da combattimento alla volta, contando anche quelli in costruzione. Vale per tutti, avversari compresi. I raccoglitori non contano.';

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
  gruppi.reset();
  renderBuildMenu();
  closeBuildMenu();
  $('capInfo').classList.add('hidden');
}
export function updateHud() {
  const sim = G.sim,
    T = sim.teams[ME];
  $('money').textContent = Math.floor(T.money);
  const used = sim.capUsed(ME);
  $('cap').textContent = used + '/' + CAP;
  $('cap').classList.toggle('full', used >= CAP);
  $('clock').textContent = fmtTime(sim.time);
  for (const id of G.sel) if (!sim.byId.has(id)) G.sel.delete(id);
  if (G.flagMode && !sim.byId.has(G.flagMode)) G.flagMode = 0;
  updateFocus();
  renderTree();
  updateProd();
  updateSel();
  gruppi.render();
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
  const m = sim.modelOf(ME),
    D = sim.designNow(ME),
    sig = (fabs.length ? 'f' : '') + (refs.length ? 'r' : '') + m.ch + lookOf(m.ch, m.wp, m.mods) + D.cost;
  if (sig !== prodSig) {
    prodSig = sig;
    let h = '';
    if (refs.length) h += card('harv', thumb('harv', ''), 'Raccoglitore', HARV.cost, '');
    // un solo modello di mech: quello scelto nei due alberi
    if (fabs.length) h += card('mech', thumb('mech', m.ch, lookOf(m.ch, m.wp, m.mods)), designName(m.ch, m.wp, m.mods), D.cost, css(WEAPON_COLORS[m.wp]));
    if (sim.can('laboratorio')) h += '<div class="pbtn gold" id="treeBtn" aria-label="Alberi dei potenziamenti">' + icon('up') + '<div class="ring"><b></b></div><div class="name">Potenzia</div></div>';
    bar.innerHTML = h;
  }
  // code e avanzamento
  const q = {},
    prog = {};
  for (const b of sim.buildings) {
    if (b.team !== ME) continue;
    b.queue.forEach((it, i) => {
      const k = it.kind;
      q[k] = (q[k] || 0) + 1;
      if (i === 0) prog[k] = Math.max(prog[k] || 0, it.t / it.time);
    });
  }
  const full = sim.capUsed(ME) >= CAP;
  for (const el of bar.children) {
    const k = el.dataset.k;
    if (!k) continue;
    let ok;
    if (k === 'harv') ok = T.money >= HARV.cost && sim.harvCount(ME) < refs.length * HARV_PER_REF;
    else ok = T.money >= D.cost && !full;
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
  // ricerca in corso: il pulsante cambia aspetto, l'anello si riempie e dice a che punto è
  const tb = $('treeBtn');
  if (tb) {
    const jobs = sim.buildings.filter((b) => b.team === ME && b.res).map((b) => b.res.t / b.res.time),
      pct = jobs.length ? Math.min(99, Math.floor(Math.max(...jobs) * 100)) : -1,
      s = pct + '/' + jobs.length;
    if (tb.dataset.s !== s) {
      tb.dataset.s = s;
      tb.classList.toggle('busy', pct >= 0);
      tb.style.setProperty('--p', Math.max(0, pct) + '%');
      tb.querySelector('.ring b').textContent = pct + '%';
      tb.querySelector('.name').textContent = pct < 0 ? 'Potenzia' : jobs.length > 1 ? jobs.length + ' ricerche' : 'In ricerca';
      tb.setAttribute('aria-label', 'Alberi dei potenziamenti' + (pct < 0 ? '' : ', ricerca in corso: ' + pct + '%'));
    }
  }
  bar.classList.toggle('hidden', !!G.placing || G.designOpen);
}
function queued(k) {
  let n = 0;
  for (const b of G.sim.buildings) {
    if (b.team !== ME) continue;
    for (const it of b.queue) if (it.kind === k) n++;
  }
  return n;
}
export function produce(k) {
  const sim = G.sim,
    harv = k === 'harv';
  const m = sim.modelOf(ME),
    name = harv ? 'Raccoglitore' : designName(m.ch, m.wp, m.mods);
  const r = sim.cmd(ME, { c: harv ? 'harvester' : 'produce' });
  if (r.ok) {
    const n = queued(k);
    snd.play('click');
    note(name + ' in costruzione' + (n > 1 ? ' · ' + n + ' in coda' : ''), { key: 'prod' });
  } else {
    let why = r.reason || 'Non disponibile';
    if (why === 'Limite di mech raggiunto') why = 'Hai già ' + CAP + ' mech: è il massimo';
    note(why, { alert: true, key: 'prod' });
    snd.play('error');
  }
  updateHud();
  return r.ok;
}
$('prodbar').addEventListener('click', (e) => {
  const el = e.target.closest('.pbtn');
  if (!el) return;
  if (el.id === 'treeBtn') {
    snd.play('click');
    openTree();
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
  let sig = 'b' + b.id + b.done + (b.repair && canFix) + canFix + arm;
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
    else if (!b.up && !sim.can('torri')) sub += '';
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
    else if (b.done) sub = done.length ? 'Libero: puoi scegliere ancora.' : 'Qui scegli l’arma e il telaio dei tuoi mech.';
    if (done.length) body = '<ul class="unl">' + done.slice(-4).map((k) => '<li>' + RESEARCH[k].name + '</li>').join('') + '</ul>';
    if (b.done) main = btn('tree', 'up', 'Alberi', 'gold');
    sig += 'r' + done.length + !!b.res;
  } else if (b.type === 'fabbrica' && b.done && sim.can('bandiera')) {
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
  } else if (b.type === 'officina' && b.done) {
    const worn = wornUnits(),
      here = worn.filter((u) => inShop(u, b.id)),
      rest = worn.filter((u) => !inShop(u)); // quelli non ancora mandati in un'officina
    if (here.length) sub += '<br>' + (b.dry ? 'In attesa di cobalto. ' : '') + 'In riparazione o in arrivo: ' + here.length + '.';
    sub += worn.length
      ? '<br>Danneggiati: ' + worn.length + '. Ripararli tutti costa ' + GEM + Math.ceil(worn.reduce((n, u) => n + fixCost(u), 0))
      : '<br>Nessun robot danneggiato.';
    sub += '<br>Per mandarne solo alcuni, sceglili e tocca l’officina.';
    // tutti già mandati: il pulsante dice che ci si sta lavorando, e ritoccarlo non cambia niente
    main = here.length && !rest.length
      ? btn('fixall', 'fix', 'In riparazione: ' + here.length, 'busy')
      : btn('fixall', 'fix', here.length ? 'Ripara altri ' + rest.length : 'Ripara i robot', rest.length ? 'gold' : 'off');
    sig += 'o' + here.length + '/' + rest.length;
  } else if (b.type === 'centro') {
    const H = hqStats(b.mods),
      lab = sim.hasBuilding(ME, 'laboratorio'),
      keys = Object.keys(HQ_UP);
    if (b.up) sub += '<br>' + HQ_UP[b.up.key].name + ': ' + Math.floor((b.up.t / b.up.time) * 100) + '%';
    else sub += '<br>' + (H.cloak ? { nascosto: '<b class="cy">Nascosto: i nemici non lo vedono.</b>', spara: '<b class="rd">Scoperto: sta sparando.</b>', vicino: '<b class="rd">Scoperto: c’è un nemico vicino.</b>' }[sim.hqCloak(b)] || '' : 'Se cade, la partita è persa.');
    sub += '<br>Danni/s <b>' + Math.round(sim.hqGun(b).dmg / H.gun.cd) + '</b> · Gittata <b>' + String(H.gun.range).replace('.', ',') + '</b>';
    if (sim.can('sede')) body =
      '<div class="hqup">' +
      keys
        .map((k) => {
          const U = HQ_UP[k],
            nx = hqNext(b, k),
            off = !nx || b.up || (nx.lab && !lab) || sim.teams[ME].money < nx.cost;
          sig += nx ? (off ? 'x' : 'o') + nx.n : 'm';
          return (
            '<div class="btn gold pick' + (off ? ' off' : '') + (b.up && b.up.key === k ? ' busy' : '') + '" data-a="up" data-k="' + k + '">' + U.name + (nx && U.costs.length > 1 ? ' ' + nx.n + '/' + U.costs.length : '') +
            '<small>' + (nx ? U.short : 'al massimo') + '</small>' +
            (nx ? '<small>' + (nx.lab && !lab ? 'col laboratorio' : GEM + nx.cost) + '</small>' : '') + '</div>'
          );
        })
        .join('') +
      '</div>';
    sig += 'h' + sim.hqCloak(b) + b.mods.length + (b.up ? b.up.key : '');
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
      (b.repair && canFix ? ' busy' : '') +
      (canFix ? '' : ' off') +
      '" data-a="repair">' +
      // in corso: percentuale che sale e la scritta dice che cosa succede toccando
      (b.repair && canFix ? '<b class="fixp"></b>Ferma' : icon('fix') + 'Ripara') +
      '</div>';
  if (b.repair && canFix) sub += '<br>Riparazione in corso.';
  if (b.type !== 'centro')
    small +=
      '<div class="btn col sell' +
      (arm ? ' red on' : '') +
      '" data-a="sell">' +
      '<span>' + (arm ? 'Sicuro?' : 'Vendi') + '</span><b class="gain"></b></div>';
  return { title, sub, body, row: main + small, sig, gain: b.type === 'centro' ? 0 : sim.sellValue(b) };
}
// un robot già in officina o che ci sta andando (bid: proprio in quella)
const inShop = (u, bid) => {
  const at = u.kind === 'harv' ? u.hs === 'fix' && u.fixAt : u.order.type === 'fix' && u.order.bid;
  return bid ? at === bid : !!at;
};
let fixTap = 0; // quando si è avviata l'ultima riparazione: un doppio tocco non deve fermarla
const wornUnits = () => G.sim.units.filter((u) => u.team === ME && u.hp < u.maxHp);
export function sendToFix(units, b) {
  const r = G.sim.cmd(ME, { c: 'fix', ids: units.map((u) => u.id), bid: b.id });
  if (!r.ok) {
    note(r.reason || 'Non disponibile', { key: 'fix' });
    return;
  }
  R.marker(b.x, b.y, 'move');
  snd.play('order');
  G.stats.orders++;
  note((r.n > 1 ? r.n + ' robot in officina' : 'In officina') + ': la riparazione costa ' + Math.ceil(units.reduce((n, u) => n + fixCost(u), 0)) + ' di cobalto', { key: 'fix' });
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
  box.classList.toggle('wide', !none && s.b.type === 'centro'); // sei potenziamenti: serve più posto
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
  const fp = box.querySelector('.fixp');
  if (fp) {
    const v = Math.min(99, Math.floor((s.b.hp / s.b.maxHp) * 100)) + '%';
    if (fp.textContent !== v) {
      fp.textContent = v;
      fp.parentNode.style.setProperty('--p', v);
    }
  }
  // quanto rende la vendita in questo momento (cambia con la vita dell'edificio)
  const gain = box.querySelector('.gain');
  if (gain && gain.dataset.v !== String(p.gain)) {
    gain.dataset.v = p.gain;
    gain.innerHTML = '+' + p.gain + GEM;
  }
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
  else if (a === 'fixall' && b) {
    const rest = wornUnits().filter((u) => !inShop(u));
    if (rest.length) sendToFix(rest, b);
    else note(wornUnits().length ? 'Riparazione già in corso' : 'Nessun robot danneggiato', { key: 'fix' });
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
    if (b.hp >= b.maxHp) note('Edificio già integro', { key: 'fix' });
    else if (b.repair && performance.now() - fixTap < 800) return;
    else {
      const r = sim.cmd(ME, { c: 'repair', bid: b.id, on: !b.repair });
      if (r.ok && b.repair) fixTap = performance.now();
      if (r.ok) note(b.repair ? 'Riparazione avviata: costa cobalto' : 'Riparazione fermata', { key: 'fix' });
    }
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
  $('buildmenu').innerHTML = B_KEYS.filter((k) => !G.sim || G.sim.can(k)).map(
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
  closeTree();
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

gruppi.onChange(updateHud);
hooks.startPlacing = startPlacing;
hooks.updateHud = updateHud;
export { selected, mine };
