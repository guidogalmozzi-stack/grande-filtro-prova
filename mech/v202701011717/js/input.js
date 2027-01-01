// Progetto Mech - comandi a tocco sul campo di gioco (e mouse/tastiera sul computer).
//   tocco su un proprio mech o edificio = selezione (doppio tocco: tutti i mech uguali sullo schermo)
//   tocco sul terreno = i mech selezionati ci vanno subito; tocco su un nemico = lo attaccano
//   trascinare = spostare la visuale; due dita = zoom; tenere premuto e trascinare = riquadro di selezione
import { N, BUILDINGS, CHASSIS, WEAPONS } from './sim.js';
import { $, G, R, snd, ME, canvas, toLocal, note } from './app.js';
import {
  updateHud,
  sendToFix,
  selected,
  movePlacing,
  cancelPlacing,
  closeBuildMenu,
  buildMenuOpen,
  flagScope,
} from './hud.js';
import { closeTree } from './tree.js';
import { MECH_DIM } from './gfx.js';
import { tapped, ghostFinger } from './registro.js';

const _sp = { x: 0, y: 0, z: 0 };
const g0 = { x: 0, y: 0 },
  g1 = { x: 0, y: 0 };
const ptrs = new Map();
let mode = 'none',
  longT = 0,
  pinch = null,
  boxStart = null,
  grab = null;
let lastTap = { t: 0, key: '', x: 0, y: 0 };

// ---------------------------------------------------------------- che cosa c'è sotto il dito
// Restituisce {unit}, {building}, {crystal, ground} oppure {ground}.
// Con dei mech selezionati bisogna toccare proprio il robot, amico o nemico: accanto è terreno, cioè "andate lì".
export function pick(x, y, mouse) {
  const sim = G.sim,
    T = sim.teams[ME],
    armed = selected().mechs.length > 0;
  const reach = mouse ? 24 : 38;
  let best = null,
    bd = 1e9,
    bestD = 0;
  for (const u of sim.units) {
    const foe = sim.foes(u.team, ME);
    if (u.team !== ME && !R.sees(u)) continue;
    R.worldToScreen(u.x, u.y, 0.6 + R.unitY(u) - R.groundY(u.x, u.y), _sp);
    const d = Math.hypot(_sp.x - x, _sp.y - y);
    let lim = reach;
    if (armed && d < reach) {
      // quanto è grande il robot sullo schermo, con un minimo per il dito quando si guarda da lontano
      const px = _sp.x,
        py = _sp.y;
      R.worldToScreen(u.x + 0.7, u.y + 0.7, 0.6 + R.unitY(u) - R.groundY(u.x, u.y), _sp);
      lim = Math.min(reach, Math.max(16, Math.hypot(_sp.x - px, _sp.y - py) * 0.7 * (u.kind === 'mech' ? MECH_DIM[u.ch].s : 1.2)));
    }
    const score = d * (foe && armed ? 0.7 : 1);
    if (d < lim && score < bd) {
      bd = score;
      best = u;
      bestD = d;
    }
  }
  const g = R.screenToGround(x, y),
    cx = Math.floor(g.x),
    cy = Math.floor(g.y);
  if (best && bestD > 17) {
    // il dito è proprio sopra un edificio e l'unità è solo lì accanto: vale l'edificio
    for (const b of sim.buildings) {
      if (b.team !== ME && R.fogEnabled && !T.known.has(b.id)) continue;
      R.worldToScreen(b.x, b.y, 1.0, _sp);
      const body = b.team === ME && Math.hypot(_sp.x - x, _sp.y - y) < Math.min(bestD, b.size * 9);
      if (body || (g.x >= b.gx && g.x <= b.gx + b.size && g.y >= b.gy && g.y <= b.gy + b.size))
        return { building: b };
    }
  }
  if (best) return { unit: best, d: bestD };
  // edifici: l'impronta a terra oppure il corpo visto in prospettiva
  let hitB = null,
    hd = 1e9;
  for (const b of sim.buildings) {
    if (b.team !== ME && R.fogEnabled && !T.known.has(b.id)) continue;
    const pad = 0.2;
    const inside =
      g.x >= b.gx - pad && g.x <= b.gx + b.size + pad && g.y >= b.gy - pad && g.y <= b.gy + b.size + pad;
    R.worldToScreen(b.x, b.y, 1.0, _sp);
    const d = Math.hypot(_sp.x - x, _sp.y - y);
    if ((inside || d < b.size * 9) && d < hd) {
      hd = d;
      hitB = b;
    }
  }
  if (hitB) return { building: hitB };
  if (sim.inMap(cx, cy)) {
    for (let r = 0; r <= 1; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = cx + dx,
            ny = cy + dy;
          if (sim.inMap(nx, ny) && (R.fogEnabled ? sim.teams[ME].ore : sim.crystal)[ny * N + nx] > 0)
            return { crystal: { x: nx + 0.5, y: ny + 0.5 }, ground: g };
        }
      }
    }
  }
  return { ground: g };
}

// ---------------------------------------------------------------- ordini
function setRally(b, g) {
  if (!G.sim.inMap(Math.floor(g.x), Math.floor(g.y))) return false;
  const r = G.sim.cmd(ME, { c: 'rally', bid: b.id, x: g.x, y: g.y });
  if (r.ok) G.stats.rally++;
  return r.ok;
}
function describe(foe) {
  const ally = !G.sim.foes(foe.team, ME);
  if (foe.isB) return BUILDINGS[foe.type].name + (ally ? ' del tuo alleato' : ' del nemico');
  if (foe.kind === 'mech') return (ally ? 'Mech alleato: ' : 'Mech nemico: ') + CHASSIS[foe.ch].name + ' · ' + WEAPONS[foe.wp].name;
  return ally ? 'Raccoglitore alleato' : 'Raccoglitore nemico';
}
export function selectAll() {
  G.flagMode = 0;
  G.sel.clear();
  for (const u of G.sim.units) if (u.team === ME && u.kind === 'mech') G.sel.add(u.id);
  G.stats.selAll++;
  if (!G.sel.size) note('Non hai ancora mech da combattimento', { key: 'sel' });
  else
    note(G.sel.size === 1 ? '1 mech selezionato' : G.sel.size + ' mech selezionati, in tutta la mappa', {
      key: 'sel',
    });
  updateHud();
}

function tap(x, y, mouse, rightClick, shift, stamp) {
  const sim = G.sim;
  $('capInfo').classList.add('hidden');
  if (G.placing) {
    // un tocco sposta l'edificio; si conferma solo con il pulsante verde
    if (rightClick) {
      cancelPlacing();
      updateHud();
      return;
    }
    const g = R.screenToGround(x, y);
    movePlacing(g.x, g.y);
    snd.play('click');
    return;
  }
  if (buildMenuOpen()) {
    closeBuildMenu();
    return;
  }
  const sel = selected();
  if (G.flagMode) {
    const b = sim.byId.get(G.flagMode),
      g = R.screenToGround(x, y);
    if (b && setRally(b, g)) {
      R.marker(b.rx, b.ry, 'move');
      snd.play('order');
      note('Bandiera spostata: lì andranno i mech nuovi' + flagScope(b), { key: 'flag' });
    }
    G.flagMode = 0;
    updateHud();
    return;
  }
  const hit = pick(x, y, mouse),
    now = stamp || performance.now();
  tapped(x, y, hit.unit ? 'u' + hit.unit.id : hit.building ? 'b' + hit.building.id : hit.crystal ? 'c' : 't');
  const mechIds = sel.mechs.map((u) => u.id),
    harvIds = sel.harv.map((u) => u.id);
  // --- tocco su una propria unità o edificio: selezione
  if (!rightClick && hit.unit && hit.unit.team === ME) {
    const u = hit.unit;
    const dbl =
      lastTap.key === u.key && now - lastTap.t < 420 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40;
    lastTap = { t: now, key: u.key, x, y };
    const only = G.sel.size === 1 && G.sel.has(u.id);
    if (!shift) G.sel.clear();
    if (dbl) {
      for (const o of sim.units) {
        if (o.team !== ME || o.key !== u.key) continue;
        R.worldToScreen(o.x, o.y, 0.5, _sp);
        if (_sp.x > -20 && _sp.y > -20 && _sp.x < G.W + 20 && _sp.y < G.H + 20) G.sel.add(o.id);
      }
      if (G.sel.size > 1) note(G.sel.size + ' mech uguali selezionati', { key: 'sel' });
    } else if (only) {
      // toccando di nuovo l'unico selezionato lo si lascia
      G.sel.delete(u.id);
    } else {
      G.sel.add(u.id);
      if (!shift)
        note(
          u.kind === 'mech'
            ? CHASSIS[u.ch].short + ' · ' + WEAPONS[u.wp].name
            : 'Raccoglitore: tocca il cobalto dove mandarlo',
          { key: 'sel' },
        );
    }
    snd.play('click');
    updateHud();
    return;
  }
  lastTap.t = 0;
  // officina con dei robot scelti: ci vanno a farsi riparare quelli danneggiati
  if (hit.building && hit.building.team === ME && hit.building.type === 'officina' && hit.building.done) {
    const worn = [...sel.mechs, ...sel.harv].filter((u) => u.hp < u.maxHp);
    if (worn.length) {
      sendToFix(worn, hit.building);
      updateHud();
      return;
    }
    if (mechIds.length + harvIds.length) note('Non c’è niente da riparare', { key: 'fix' });
  }
  if (!rightClick && hit.building && hit.building.team === ME) {
    G.sel.clear();
    G.sel.add(hit.building.id);
    G.sellArm = 0;
    snd.play('click');
    updateHud();
    return;
  }
  // --- tocco su un nemico: i mech selezionati attaccano proprio quello
  const other = hit.unit && hit.unit.team !== ME ? hit.unit : hit.building && hit.building.team !== ME ? hit.building : null,
    foe = other && sim.foes(other.team, ME) ? other : null;
  // un alleato non si attacca: con dei mech selezionati il tocco vale come "andate lì"
  if (other && !foe && !mechIds.length && !harvIds.length) {
    note(describe(other), { key: 'sel' });
    return;
  }
  if (foe) {
    if (mechIds.length) {
      // then: distrutto quello, chi è ancora per strada prosegue fin lì invece di fermarsi
      sim.cmd(ME, { c: 'attack', ids: mechIds, tid: foe.id, then: true });
      R.marker(foe.x, foe.y, 'attack');
      snd.play('order');
      G.stats.orders++;
      G.stats.attacks++;
    } else note(describe(foe), { key: 'sel' });
    updateHud();
    return;
  }
  const g = hit.ground || (other && R.screenToGround(x, y));
  if (!g) return;
  // --- cristalli con raccoglitori selezionati
  if (hit.crystal && harvIds.length) {
    sim.cmd(ME, { c: 'harvest', ids: harvIds, x: hit.crystal.x, y: hit.crystal.y });
    R.marker(hit.crystal.x, hit.crystal.y, 'harvest');
    snd.play('order');
    if (!mechIds.length) return;
  }
  if (mechIds.length + harvIds.length > 0) {
    const gx = Math.max(0.5, Math.min(N - 0.5, g.x)),
      gy = Math.max(0.5, Math.min(N - 0.5, g.y));
    // ordine di spostamento: obbediscono subito, anche in mezzo a uno scontro
    if (mechIds.length) sim.cmd(ME, { c: 'move', ids: mechIds, x: gx, y: gy });
    if (harvIds.length && !hit.crystal) sim.cmd(ME, { c: 'move', ids: harvIds, x: gx, y: gy });
    R.marker(gx, gy, 'move');
    snd.play('order');
    G.stats.orders++;
    updateHud();
  } else if (sel.b && sel.b.type === 'fabbrica' && sel.b.done) {
    // con la fabbrica selezionata: sposta la bandiera
    if (setRally(sel.b, g)) {
      R.marker(sel.b.rx, sel.b.ry, 'move');
      snd.play('order');
    }
    updateHud();
  } else if (sel.b) {
    G.sel.clear();
    updateHud();
  }
}

function boxSelect(x0, y0, x1, y1) {
  const xa = Math.min(x0, x1),
    xb = Math.max(x0, x1),
    ya = Math.min(y0, y1),
    yb = Math.max(y0, y1);
  if (xb - xa < 8 && yb - ya < 8) {
    // dito tenuto fermo, senza trascinare: si lascia la selezione
    if (G.sel.size) note('Selezione tolta', { key: 'sel' });
    G.sel.clear();
    updateHud();
    return;
  }
  const mechs = [],
    harv = [];
  for (const u of G.sim.units) {
    if (u.team !== ME) continue;
    R.worldToScreen(u.x, u.y, 0.5, _sp);
    if (_sp.x >= xa && _sp.x <= xb && _sp.y >= ya && _sp.y <= yb)
      (u.kind === 'mech' ? mechs : harv).push(u.id);
  }
  G.sel.clear();
  G.flagMode = 0;
  for (const id of mechs.length ? mechs : harv) G.sel.add(id);
  if (G.sel.size) snd.play('click');
  updateHud();
}

// ---------------------------------------------------------------- tocchi
function startBox(p) {
  mode = 'box';
  boxStart = { x: p.sx, y: p.sy };
  $('boxsel').classList.remove('hidden');
  drawBox(p);
}
function drawBox(p) {
  const b = $('boxsel').style,
    x0 = Math.min(boxStart.x, p.x),
    y0 = Math.min(boxStart.y, p.y);
  b.left = x0 + 'px';
  b.top = y0 + 'px';
  b.width = Math.abs(p.x - boxStart.x) + 'px';
  b.height = Math.abs(p.y - boxStart.y) + 'px';
}
// il dito è sopra l'edificio che si sta piazzando?
function onGhost(x, y) {
  const p = G.placing,
    s = BUILDINGS[p.type].size,
    g = R.screenToGround(x, y);
  if (g.x >= p.x - 1.2 && g.x <= p.x + s + 1.2 && g.y >= p.y - 1.2 && g.y <= p.y + s + 1.2) return true;
  R.worldToScreen(p.x + s / 2, p.y + s / 2, 0.8, _sp);
  return Math.hypot(_sp.x - x, _sp.y - y) < 46;
}
// un solo dito sul campo: tocco, spostamento della visuale, riquadro, edificio o bandiera da trascinare
function firstFinger(p) {
  mode = 'tap';
  if (p.mouse && p.button !== 0) mode = p.button === 2 ? 'rtap' : 'pan';
  else if (G.placing && onGhost(p.x, p.y)) {
    // si afferra l'edificio: segue il dito mantenendo la distanza iniziale dal punto toccato
    const g = R.screenToGround(p.x, p.y),
      s = BUILDINGS[G.placing.type].size;
    grab = { dx: G.placing.x + s / 2 - g.x, dy: G.placing.y + s / 2 - g.y, moved: false };
    mode = 'ghost';
  } else if (G.flagMode) mode = 'flag';
  else if (!p.mouse && !G.placing) {
    longT = setTimeout(() => {
      if (mode === 'tap' && ptrs.size === 1) {
        startBox(p);
        note('Trascina per selezionare un gruppo', { key: 'sel' });
      }
    }, 450);
  }
}
// A volte il telefono non avvisa che un dito si è alzato. Quel dito "fantasma" faceva credere che ce ne fossero
// sempre due: ogni trascinamento diventava uno zoom e i tocchi sugli edifici non arrivavano più.
// Qui restano solo le n dita usate per ultime.
function dropFingers(n) {
  if (ptrs.size <= n) return;
  const old = [...ptrs.entries()].sort((a, b) => a[1].last - b[1].last);
  for (const [id] of old.slice(0, old.length - n)) {
    ptrs.delete(id);
    ghostFinger();
  }
  clearTimeout(longT);
  if (mode === 'box') $('boxsel').classList.add('hidden');
  if (ptrs.size === 0) mode = 'none';
  else if (ptrs.size === 1) firstFinger([...ptrs.values()][0]);
}
// quante dita ci sono davvero sullo schermo lo dice il browser a ogni tocco
let fingers = 0;
const touchPtrs = () => [...ptrs.values()].filter((p) => p.touch).length;
for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
  window.addEventListener(
    type,
    (e) => {
      fingers = e.touches.length;
      if (touchPtrs() <= fingers) return;
      if (type === 'touchstart' || type === 'touchmove') dropFingers(fingers);
      // dito appena alzato: il suo avviso può arrivare un attimo dopo
      else
        setTimeout(() => {
          if (touchPtrs() > fingers) dropFingers(fingers);
        }, 80);
    },
    { capture: true, passive: true },
  );
}
// uscendo dal gioco non resta nessun dito appoggiato
window.addEventListener('blur', () => dropFingers(0));
window.addEventListener('pagehide', () => dropFingers(0));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) dropFingers(0);
});
canvas.addEventListener('pointerdown', (e) => {
  if (!G.started || G.over) return;
  e.preventDefault();
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch (x) {
    /* non importa */
  }
  const l = toLocal(e);
  const p = {
    x: l.x,
    y: l.y,
    sx: l.x,
    sy: l.y,
    cam: [R.cam.x, R.cam.z],
    t0: e.timeStamp, // quando il dito è sceso davvero, anche se il telefono era occupato
    t: performance.now(),
    last: performance.now(),
    mouse: e.pointerType === 'mouse',
    touch: e.pointerType === 'touch',
    button: e.button,
  };
  // il primo dito appoggiato: se ne risultano altri, sono rimasti registrati per errore
  if (e.pointerType === 'touch' && e.isPrimary && ptrs.size) dropFingers(0);
  ptrs.set(e.pointerId, p);
  clearTimeout(longT);
  if (ptrs.size === 1) firstFinger(p);
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    mode = 'pinch';
    a.two = b.two = true;
    $('boxsel').classList.add('hidden');
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  const l = toLocal(e),
    px = p.x,
    py = p.y;
  p.x = l.x;
  p.y = l.y;
  p.last = performance.now();
  const far = Math.hypot(p.x - p.sx, p.y - p.sy) > (p.mouse ? 5 : 10);
  if (mode === 'tap' || mode === 'rtap') {
    if (far) {
      clearTimeout(longT);
      if (mode === 'rtap' || G.placing || !p.mouse) mode = 'pan';
      else startBox(p);
    }
  }
  if (mode === 'ghost') {
    if (far) grab.moved = true;
    if (grab.moved) {
      const g = R.screenToGround(p.x, p.y);
      movePlacing(g.x + grab.dx, g.y + grab.dy);
    }
  } else if (mode === 'flag') {
    const b = G.sim.byId.get(G.flagMode);
    if (far && b) setRally(b, R.screenToGround(p.x, p.y));
  } else if (mode === 'pan') {
    R.screenToGround(px, py, g0);
    R.screenToGround(p.x, p.y, g1);
    R.cam.x -= g1.x - g0.x;
    R.cam.z -= g1.y - g0.y;
    G.stats.panned += Math.abs(p.x - px) + Math.abs(p.y - py);
  } else if (mode === 'box') drawBox(p);
  else if (mode === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y),
      mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    if (pinch.d > 0 && d > 0) R.cam.dist = Math.max(15, Math.min(46, (R.cam.dist * pinch.d) / d));
    R.screenToGround(pinch.mx, pinch.my, g0);
    R.screenToGround(mx, my, g1);
    R.cam.x -= g1.x - g0.x;
    R.cam.z -= g1.y - g0.y;
    pinch.d = d;
    pinch.mx = mx;
    pinch.my = my;
    G.stats.panned += 5;
  }
});
function pointerEnd(e, cancelled) {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  ptrs.delete(e.pointerId);
  clearTimeout(longT);
  const held = e.timeStamp - p.t0,
    slid = Math.hypot(p.x - p.sx, p.y - p.sy);
  // tocco svelto col dito che scivola un po', oppure lento ma fermo: sono tocchi, non trascinamenti né riquadri
  if (p.touch && !p.two && !cancelled && ((mode === 'pan' && held < 300 && slid < 28) || (mode === 'box' && held < 750 && slid < 8))) {
    $('boxsel').classList.add('hidden');
    // la visuale torna dov'era quando il dito è sceso: conta quello che c'era lì sotto
    if (mode === 'pan') {
      [R.cam.x, R.cam.z] = p.cam;
      R._camera();
      [p.x, p.y] = [p.sx, p.sy];
    }
    mode = 'tap';
  }
  if ((mode === 'tap' || mode === 'flag') && !cancelled)
    tap(p.x, p.y, p.mouse, false, e.shiftKey, e.timeStamp);
  else if (mode === 'rtap' && !cancelled) tap(p.x, p.y, true, true, false);
  else if (mode === 'ghost' && !cancelled && !grab.moved) snd.play('click');
  else if (mode === 'box') {
    if (!cancelled) boxSelect(boxStart.x, boxStart.y, p.x, p.y);
    $('boxsel').classList.add('hidden');
  }
  if (ptrs.size === 1 && mode === 'pinch') mode = 'pan';
  else if (ptrs.size === 0) mode = 'none';
}
window.addEventListener('pointerup', (e) => pointerEnd(e, false));
window.addEventListener('pointercancel', (e) => pointerEnd(e, true));
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    R.cam.dist = Math.max(15, Math.min(46, R.cam.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
  },
  { passive: false },
);

// ---------------------------------------------------------------- tastiera (computer)
const keys = new Set();
export const keyHooks = { pause() {} };
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (!G.started) return;
  if (e.code === 'Space') {
    keyHooks.pause();
    e.preventDefault();
  }
  if (e.code === 'Escape') {
    if (G.designOpen) closeTree();
    else if (G.placing) cancelPlacing();
    else {
      G.sel.clear();
      G.flagMode = 0;
    }
    updateHud();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
export function keysPan(dt) {
  if (!keys.size || !G.started) return;
  const s = 560 * dt;
  let dx = 0,
    dy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= s;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += s;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= s;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += s;
  if (dx || dy) {
    R.panBy(dx, dy);
    G.stats.panned += s;
  }
}
