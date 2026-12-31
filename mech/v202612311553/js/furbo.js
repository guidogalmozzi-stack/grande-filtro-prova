// Progetto Mech - avversari dal livello 35 in poi: come reagire a chi colpisce da lontano e si ritira.
// Le mosse arrivano una alla volta (MOVES) e ogni livello le usa un po' meglio, sempre con le sole informazioni che
// l'avversario ha davanti agli occhi:
//   accerchiare: due ali fanno il giro largo mentre il centro aspetta, poi si stringe da tutti i lati insieme
//   ripararsi: chi aspetta, o è troppo debole per attaccare, sta dietro una montagna invece che sotto il tiro
//   rincorrere: contro un esercito più veloce si passa a un telaio da corsa, pagando come il giocatore
//   sparare e ritirarsi: chi ha la gittata più lunga indietreggia quando il nemico si avvicina
//   copiare: la tribù che impara costruisce lei stessa tiratori veloci
import { N, CHASSIS, weaponOf, RESEARCH, BUSH } from './sim.js';
import { backOf } from './albero.js';

// ai.sly: 0 fino al livello 34, poi 1 al livello 35, 2 al 36… 16 al 50
export const MOVES = { cover: 1, chase: 3, ring: 6, kite: 9, copy: 12 };
export const can = (ai, k) => (ai.sly || 0) >= MOVES[k];

const NEAR = 24; // fin dove un gruppo di tiratori riguarda questo esercito
const FRESH = 5; // secondi per cui vale ancora ciò che si è visto

// il gruppo nemico che tira da più lontano di noi, se c'è: centro, gittata, forza e verso in cui si muove
export function shooters(ai, army, cx, cy) {
  const now = ai.sim.time;
  let mine = 0;
  for (const u of army) mine += weaponOf(u).range;
  mine /= army.length;
  const all = [];
  for (const [id, e] of ai.seen) {
    if (e.kind !== 'mech' || now - e.t > FRESH) continue;
    const d = Math.hypot(e.x - cx, e.y - cy);
    if (d < NEAR || Math.hypot(e.x - ai.home.x, e.y - ai.home.y) < 18) all.push({ id, d, ...e });
  }
  const far = all.filter((e) => e.r > mine + 1);
  if (far.length < 4 || far.length < all.length * 0.6) return null;
  const n = far.length,
    g = { n, x: 0, y: 0, r: 0, v: 0, val: 0, mine };
  for (const e of far) {
    g.x += e.x / n;
    g.y += e.y / n;
    g.r += e.r / n;
    g.v += e.v / n;
  }
  for (const e of all) g.val += e.cost * 0.9;
  const o = ai.lastG;
  g.t = now;
  g.dx = o && now - o.t < 3 && now > o.t ? o.dx * 0.5 + (0.5 * (g.x - o.x)) / (now - o.t) : 0;
  g.dy = o && now - o.t < 3 && now > o.t ? o.dy * 0.5 + (0.5 * (g.y - o.y)) / (now - o.t) : 0;
  const sp = Math.hypot(g.dx, g.dy);
  if (sp > g.v) (g.dx *= g.v / sp), (g.dy *= g.v / sp);
  ai.lastG = { x: g.x, y: g.y, t: now, dx: g.dx, dy: g.dy };
  return g;
}

// posto vicino a (x, y) coperto da una montagna rispetto a chi spara; altrimenti null
export function cover(sim, x, y, g, max = 11) {
  let best = null,
    bs = 1e9;
  for (let k = 0; k < 72; k++) {
    const d = 2 + (max - 2) * ((k % 6) / 5),
      a = (Math.floor(k / 6) / 12) * Math.PI * 2,
      px = x + Math.cos(a) * d,
      py = y + Math.sin(a) * d,
      e = Math.hypot(px - g.x, py - g.y);
    if (px < 2 || py < 2 || px > N - 2 || py > N - 2 || e < 5 || sim.blockedAt(px, py)) continue;
    // devono starci in tanti: contano anche i punti attorno
    let hid = 0;
    for (const [qx, qy] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (sim.shotReach(g.x, g.y, px + qx, py + qy) < 1) hid++;
    // la boscaglia nasconde quanto una montagna, purché chi spara non sia lì accanto
    if (hid < 4 && !(e > 7 && sim.soil[Math.floor(py) * N + Math.floor(px)] === BUSH)) continue;
    const v = d + Math.abs(e - g.r * 0.7) * 0.3;
    if (v < bs) {
      bs = v;
      best = { x: px, y: py };
    }
  }
  return best;
}

const len = (p, x, y) => {
  let n = 0;
  for (let i = 0; i < p.length; i += 2) {
    n += Math.hypot(p[i] - x, p[i + 1] - y);
    x = p[i];
    y = p[i + 1];
  }
  return n;
};

// Muove l'esercito contro i tiratori. true: per questo giro gli ordini li ha dati lui.
export function handle(ai, army, cx, cy, own) {
  const s = ai.sim,
    now = s.time,
    fly = army.filter((u) => u.fly).length > army.length / 2;
  const g = shooters(ai, army, cx, cy);
  if (g) ai.sniped = (ai.sniped || 0) + (now - (ai.snipT || now) < 3 ? now - (ai.snipT || now) : 0.1), (ai.snipT = now);
  const T = ai.trap;
  if (!g) {
    // persi di vista: si torna alla condotta di sempre
    if (T && now - T.seen > 4) ai.trap = null;
    return !!ai.trap;
  }
  const go = (c, us, x, y) => {
    const ids = us.filter((u) => !(u.order.type === c && Math.hypot(u.order.x - x, u.order.y - y) < 2)).map((u) => u.id);
    if (ids.length) s.cmd(ai.team, { c, ids, x, y });
  };
  const near = Math.hypot(g.x - ai.home.x, g.y - ai.home.y) < 16; // sono già addosso alla base: non si aspetta
  if (own < g.val * 0.45 && !near && !ai.allIn) {
    // troppo pochi: al riparo, senza farsi prendere a bersaglio
    ai.trap = null;
    if (now - (ai.hideT || -9) < 3) return true;
    ai.hideT = now;
    const p = (!fly && cover(s, cx, cy, g)) || ai.rally;
    go('move', army, p.x, p.y);
    return true;
  }
  if (army.length < 6 || !can(ai, 'ring')) return false;
  // chi è troppo lento per chiudere il cerchio non perde tempo a fare il giro
  if (!T && army.reduce((n, u) => n + u.speed, 0) / army.length < g.v * 0.55) return false;
  if (!T) {
    const d = Math.hypot(g.x - cx, g.y - cy) || 1,
      ax = (g.x - cx) / d,
      ay = (g.y - cy) / d,
      w = g.r + 1,
      wings = [];
    for (const k of [1, -1]) {
      const [x, y] = s.nearestFree(Math.max(3, Math.min(N - 3, g.x - ay * k * w + ax * 2)), Math.max(3, Math.min(N - 3, g.y + ax * k * w + ay * 2))),
        p = fly ? [x, y] : s.findPath(cx, cy, x, y, 0, ai.team),
        L = p.length ? len(p, cx, cy) : 1e9,
        end = p.length ? Math.hypot(p[p.length - 2] - x, p[p.length - 1] - y) : 1e9;
      // il giro deve esistere e non essere lunghissimo
      if (end < 4 && L < (d + w) * 1.7) wings.push({ x, y, k });
    }
    // i più veloci fanno il giro; ognuno dal lato in cui si trova già
    const by = army.slice().sort((a, b) => b.speed - a.speed || a.id - b.id),
      m = wings.length === 2 ? Math.floor(army.length * 0.3) : wings.length ? Math.floor(army.length * 0.4) : 0,
      go2 = by.slice(0, m * wings.length).sort((a, b) => (a.x - cx) * -ay + (a.y - cy) * ax - ((b.x - cx) * -ay + (b.y - cy) * ax) || a.id - b.id);
    wings.sort((a, b) => a.k - b.k);
    const part = {};
    go2.forEach((u, i) => (part[u.id] = Math.floor(i / m)));
    ai.trap = { t: now, seen: now, wings, part, ax, ay, shut: !wings.length || g.mine < 2.5, // le lame caricano subito, da più lati
      hold: !fly && cover(s, cx, cy, g, 8) };
    ai.raidIds.clear();
  }
  const t = ai.trap;
  t.seen = now;
  const wing = (i) => army.filter((u) => t.part[u.id] === i),
    front = army.filter((u) => t.part[u.id] === undefined);
  if (!t.shut) {
    let there = 0,
      all = 0;
    t.wings.forEach((w, i) => {
      for (const u of wing(i)) {
        all++;
        if (Math.hypot(u.x - w.x, u.y - w.y) < 5) there++;
      }
    });
    const touch = front.some((u) => Math.hypot(u.x - g.x, u.y - g.y) < g.mine + 1);
    if (there >= all * 0.6 || touch || now - t.t > (near ? 4 : 9)) t.shut = now;
  }
  if (now - (t.ord || -9) < 0.9) return true;
  t.ord = now;
  if (!t.shut) {
    t.wings.forEach((w, i) => go('move', wing(i), w.x, w.y));
    let h = t.hold;
    if (!h) {
      // niente montagne vicine: il centro aspetta appena fuori tiro
      const d = Math.hypot(cx - g.x, cy - g.y) || 1,
        [x, y] = s.nearestFree(g.x + ((cx - g.x) / d) * (g.r + 2.5), g.y + ((cy - g.y) / d) * (g.r + 2.5));
      h = { x, y };
    }
    go(near ? 'amove' : 'move', front, near ? g.x : h.x, near ? g.y : h.y);
    return true;
  }
  // si stringe: il centro addosso, le ali dove i tiratori stanno scappando
  const q = (k, lead) => {
    const [x, y] = s.nearestFree(Math.max(2, Math.min(N - 2, g.x + g.dx * lead - t.ay * k)), Math.max(2, Math.min(N - 2, g.y + g.dy * lead + t.ax * k)));
    return [x, y];
  };
  go('amove', front, ...q(0, 1));
  t.wings.forEach((w, i) => go('amove', wing(i), ...q(w.k * 2, 2.5)));
  // dopo un po' si rifà il giro: chi scappa ha cambiato posto
  if (now - t.shut > 14) ai.trap = null;
  return true;
}

// Dopo averli subiti per un po', chi è più lento cambia telaio e passa alle ruote da corsa.
export function chase(ai) {
  const s = ai.sim,
    T = s.teams[ai.team];
  if (!can(ai, 'chase') || ai.chased || !ai.path || ai.path.length < 4 || (Object.keys(ai.fastFar || {}).length < 4 && (ai.sniped || 0) < 5)) return false;
  if (!s.buildings.some((b) => b.team === ai.team && b.type === 'laboratorio' && b.done && !b.res)) return false;
  const old = ai.path.find((k) => RESEARCH[k].g === 'v' && RESEARCH[k].step === 1);
  if (!old || CHASSIS[old].mob || old === 'volante' || old === 'corsa') return false;
  if (s.designNow(ai.team).speed > 3.4) return false; // è già abbastanza svelto
  const B = backOf(T.tech, old);
  if (T.money < (B ? B.cost : 0) + RESEARCH.corsa.cost) {
    ai.reserve = (B ? B.cost : 0) + RESEARCH.corsa.cost; // si mette da parte
    return false;
  }
  if (B && !s.cmd(ai.team, { c: 'back', key: old }).ok) return false;
  ai.chased = true;
  ai.path = ai.path.filter((k) => RESEARCH[k].g === 'a');
  ai.path.splice(1, 0, 'corsa');
  ai.path.push('turbo');
  (ai.ends ||= {}).turbo = 'razzo';
  return true;
}

// Chi tira più lontano non si fa raggiungere: arretra insieme e poi torna a sparare. Con l'esperienza reagisce prima.
export function kite(ai, army, cx, cy) {
  if (!can(ai, 'kite') || army.length < 4 || ai.allIn) return false;
  const s = ai.sim,
    now = s.time;
  if (now < (ai.backT || 0)) return true; // sta arretrando
  if (now < (ai.kiteT || 0)) return false;
  let r = 0,
    v = 0;
  for (const u of army) {
    r += weaponOf(u).range / army.length;
    v += u.speed / army.length;
  }
  let n = 0,
    fx = 0,
    fy = 0,
    fr = 0,
    fv = 0,
    near = 1e9;
  for (const e of ai.seen.values()) {
    if (e.kind !== 'mech' || now - e.t > 1.5) continue;
    let d = 1e9;
    for (const u of army) d = Math.min(d, Math.hypot(e.x - u.x, e.y - u.y));
    if (d > r) continue;
    near = Math.min(near, d);
    n++;
    fx += e.x;
    fy += e.y;
    fr += e.r;
    fv += e.v;
  }
  // serve davvero la gittata più lunga, e gambe abbastanza buone da non farsi riprendere subito
  if (n < 2 || r < fr / n + 1.5 || v < (fv / n) * 0.9 || near > Math.max(r * 0.5, fr / n + 1)) return false;
  fx /= n;
  fy /= n;
  const d = Math.hypot(cx - fx, cy - fy) || 1,
    ux = (cx - fx) / d,
    uy = (cy - fy) / d;
  let best = null,
    bs = -1e9;
  for (const a of [0, 0.6, -0.6, 1.2, -1.2]) {
    const x = cx + (ux * Math.cos(a) - uy * Math.sin(a)) * 7,
      y = cy + (ux * Math.sin(a) + uy * Math.cos(a)) * 7;
    if (x < 3 || y < 3 || x > N - 3 || y > N - 3 || s.blockedAt(x, y) || (!army[0].fly && !s.lineFree(cx, cy, x, y))) continue;
    const q = -Math.abs(a) * 3 - Math.hypot(x - ai.rally.x, y - ai.rally.y) * 0.1;
    if (q > bs) {
      bs = q;
      best = { x, y };
    }
  }
  if (!best) return false; // spalle al muro: si combatte
  const slow = Math.max(0, 16 - ai.sly) / 7; // 1 quando la impara, 0 all'ultimo livello
  ai.backT = now + 5 / Math.max(1.5, v);
  ai.kiteT = ai.backT + 1.6 + 3 * slow;
  s.cmd(ai.team, { c: 'move', ids: army.map((u) => u.id), x: best.x, y: best.y });
  ai.lastOrderT = -99;
  return true;
}
