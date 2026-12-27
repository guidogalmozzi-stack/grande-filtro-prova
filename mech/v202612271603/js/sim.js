// Progetto Mech - simulazione.
// Nessuna dipendenza da grafica o pagina: gira uguale nel browser e in node.
// Deterministica: stesso seme e stessi comandi = stessa partita.

export const N = 72;            // lato della mappa in celle
export const TICK = 0.05;       // secondi per passo di simulazione
export const CAP = 20;          // limite di mech per squadra
export const HARV_PER_REF = 2;  // raccoglitori per raffineria

// Classi di corazza: 0 leggero, 1 medio, 2 pesante, 3 edificio
export const CHASSIS = {
  leggero: { name: 'Leggero', hp: 90, speed: 3.0, cost: 65, armor: 0, r: 0.42, lab: false },
  medio:   { name: 'Medio',   hp: 200, speed: 2.2, cost: 100, armor: 1, r: 0.52, lab: false },
  pesante: { name: 'Pesante', hp: 420, speed: 1.6, cost: 160, armor: 2, r: 0.66, lab: true },
};
export const WEAPONS = {
  mitra:   { name: 'Mitragliatrice', dmg: 4,  cd: 0.2, range: 4.5, cost: 40, mult: [1.5, 1.0, 0.5, 0.35], speed: 0,  lab: false },
  laser:   { name: 'Laser',          dmg: 16, cd: 0.8, range: 5.5, cost: 50, mult: [0.65, 1.5, 0.7, 0.7], speed: 0,  lab: false },
  cannone: { name: 'Cannone',        dmg: 33, cd: 1.5, range: 5.5, cost: 60, mult: [0.5, 0.9, 1.6, 1.5],  speed: 18, lab: false },
  missili: { name: 'Missili',        dmg: 44, cd: 2.4, range: 8.0, cost: 60, mult: [0.7, 1.1, 1.2, 1.3],  speed: 10, lab: true },
};
export const CH_KEYS = ['leggero', 'medio', 'pesante'];
export const WP_KEYS = ['mitra', 'laser', 'cannone', 'missili'];

export const BUILDINGS = {
  centro:      { name: 'Centro di comando', size: 4, hp: 1800, cost: 0,   time: 0,  sight: 11, gun: { dmg: 12, cd: 0.4, range: 7.5, mult: [1.2, 1, 0.8, 1] } },
  raffineria:  { name: 'Raffineria',        size: 3, hp: 700,  cost: 200, time: 14, sight: 8 },
  fabbrica:    { name: 'Fabbrica',          size: 3, hp: 700,  cost: 150, time: 12, sight: 8 },
  laboratorio: { name: 'Laboratorio',       size: 3, hp: 500,  cost: 200, time: 18, sight: 8 },
  torretta:    { name: 'Torretta',          size: 2, hp: 450,  cost: 120, time: 10, sight: 10, gun: { dmg: 17, cd: 0.5, range: 7.5, mult: [1.1, 1, 0.9, 1] } },
};
export const B_KEYS = ['raffineria', 'fabbrica', 'laboratorio', 'torretta'];
export const HARV = { name: 'Raccoglitore', hp: 180, speed: 2.3, cost: 80, armor: 1, r: 0.55, carry: 40, loadT: 4.0, unloadT: 1.2, time: 8, sight: 7 };
export const BUILD_RADIUS = 8;      // distanza massima da un proprio edificio
export const REF_FIELD_RADIUS = 6;  // una raffineria si può mettere anche vicino ai cristalli
export const START_MONEY = 350;
export const MECH_SIGHT = 9;

export function designCost(ch, wp) { return CHASSIS[ch].cost + WEAPONS[wp].cost; }
export function designTime(ch, wp) { return 3 + designCost(ch, wp) / 14; }

// ---------- generatore casuale con seme ----------
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- mappa (una sola, simmetrica rispetto al centro) ----------
export function buildMap() {
  const rock = new Uint8Array(N * N);
  const crystal = new Int16Array(N * N);
  const fieldOf = new Int8Array(N * N).fill(-1);
  const fields = [];
  const uv = (u, v) => [u + v / 2, u - v / 2];
  function disc(cx, cy, r) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) rock[y * N + x] = 1;
      }
  }
  function ridge(a, b, r) { // a, b in coordinate (u,v); disegnata insieme alla sua gemella
    const [x1, y1] = uv(a[0], a[1]), [x2, y2] = uv(b[0], b[1]);
    const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.ceil(len / 0.7));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
      const rr = r * (0.8 + 0.35 * Math.abs(Math.sin(i * 1.7 + a[0])));
      disc(x, y, rr); disc(N - x, N - y, rr);
    }
  }
  // muro davanti alle basi, con un varco centrale
  ridge([19, 6], [20.5, 13.5], 1.5);
  ridge([19, -6], [20.5, -13.5], 1.5);
  // creste che separano la via centrale dalle due vie laterali, con un varco a metà
  ridge([20.5, 13.5], [31, 18], 1.6);
  ridge([20.5, -13.5], [31, -18], 1.6);
  // massi nella via centrale e nelle laterali
  ridge([28, -6], [29.5, -8], 1.7);
  ridge([35.5, 9.5], [36.5, 11], 1.3);
  ridge([27, 36], [28.5, 39], 1.8);
  ridge([27, -36], [28.5, -39], 1.8);
  ridge([36, 27], [36.4, 28], 1.5);
  ridge([14, 21], [15, 23], 1.3);
  ridge([14, -21], [15, -23], 1.3);

  function field(cx, cy, rx, ry, rot, perCell) {
    for (const mirror of [false, true]) {
      const id = fields.length;
      const f = { id, x: mirror ? N - cx : cx, y: mirror ? N - cy : cy, cells: [], total: 0 };
      const c = Math.cos(rot), s = Math.sin(rot);
      const R = Math.ceil(Math.max(rx, ry)) + 1;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const px = dx + 0.5 - (cx % 1), py = dy + 0.5 - (cy % 1);
        const a = (px * c + py * s) / rx, b = (-px * s + py * c) / ry;
        if (a * a + b * b > 1) continue;
        let x = Math.floor(cx) + dx, y = Math.floor(cy) + dy;
        if (mirror) { x = N - 1 - x; y = N - 1 - y; }
        if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue;
        const i = y * N + x;
        if (rock[i] || crystal[i]) continue;
        crystal[i] = perCell; fieldOf[i] = id; f.cells.push(i); f.total += perCell;
      }
      fields.push(f);
      if (Math.abs(cx - N / 2) < 0.01 && Math.abs(cy - N / 2) < 0.01) break; // il campo centrale è uno solo
    }
  }
  field(19.5, 7.5, 3.2, 1.7, 0.5, 160);        // campi di casa
  field(57.5, 14.5, 3.4, 2.0, -0.78, 200);     // campi laterali contesi
  field(36, 36, 3.6, 2.2, 0.78, 240);          // campo centrale
  const bases = [{ gx: 8, gy: 8 }, { gx: N - 12, gy: N - 12 }];
  const refs = [{ gx: 14, gy: 9 }, { gx: N - 17, gy: N - 12 }];
  return { rock, crystal, fieldOf, fields, bases, refs };
}

const SQRT2 = Math.SQRT2;
const FORM = (() => { // posizioni di formazione a spirale
  const out = [[0, 0]];
  for (let ring = 1; ring < 5; ring++) {
    const n = ring * 6;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + ring * 0.5; out.push([Math.cos(a) * ring * 1.25, Math.sin(a) * ring * 1.25]); }
  }
  return out;
})();

function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function turnTo(cur, want, max) { const d = angDiff(want, cur); return Math.abs(d) <= max ? want : cur + Math.sign(d) * max; }

export class Sim {
  constructor(opts = {}) {
    this.seed = opts.seed || 1;
    this.rng = makeRng(this.seed);
    this.recordEvents = opts.recordEvents !== false;
    const m = buildMap();
    this.map = m;
    this.rock = m.rock; this.crystal = m.crystal; this.fieldOf = m.fieldOf; this.fields = m.fields;
    this.block = new Uint8Array(N * N);   // 1 roccia, 2 cristalli, 3 edificio
    this.bAt = new Int32Array(N * N);     // id dell'edificio che occupa la cella
    for (let i = 0; i < N * N; i++) this.block[i] = this.rock[i] ? 1 : (this.crystal[i] > 0 ? 2 : 0);
    this.tick = 0; this.time = 0;
    this.units = []; this.buildings = []; this.projectiles = [];
    this.byId = new Map(); this.nextId = 1;
    this.events = [];
    this.over = false; this.winner = -1;
    this.teams = [0, 1].map(t => ({
      id: t, money: START_MONEY,
      vis: new Uint8Array(N * N), explored: new Uint8Array(N * N),
      known: new Map(),       // edifici nemici visti: id -> {id,type,x,y,gx,gy}
      lastHit: { t: -99, x: 0, y: 0 },
      stats: { built: 0, lost: 0, kills: 0, harvested: 0, bBuilt: 0, bLost: 0, bKills: 0, spent: 0 },
    }));
    // ricerca dei percorsi
    this._g = new Float32Array(N * N); this._from = new Int32Array(N * N);
    this._stamp = new Uint32Array(N * N); this._closed = new Uint32Array(N * N); this._gen = 0;
    this._heap = new Int32Array(N * N * 4); this._heapF = new Float32Array(N * N * 4);
    this.harvStall = 0; // misura per i test: secondi in cui un raccoglitore è rimasto fermo senza motivo
    this.ais = [null, null];
    for (let t = 0; t < 2; t++) {
      const b = m.bases[t], r = m.refs[t];
      this._addBuilding(t, 'centro', b.gx, b.gy, true);
      const ref = this._addBuilding(t, 'raffineria', r.gx, r.gy, true);
      this._spawnHarvester(ref);
    }
    this._updateVis();
  }

  // ---------- utilità di griglia ----------
  inMap(cx, cy) { return cx >= 0 && cy >= 0 && cx < N && cy < N; }
  blockedCell(cx, cy) { return cx < 0 || cy < 0 || cx >= N || cy >= N || this.block[cy * N + cx] !== 0; }
  blockedAt(x, y) { return this.blockedCell(Math.floor(x), Math.floor(y)); }
  visible(team, x, y) { const cx = Math.floor(x), cy = Math.floor(y); return this.inMap(cx, cy) && this.teams[team].vis[cy * N + cx] === 1; }
  explored(team, x, y) { const cx = Math.floor(x), cy = Math.floor(y); return this.inMap(cx, cy) && this.teams[team].explored[cy * N + cx] === 1; }
  ev(e) { if (this.recordEvents) this.events.push(e); }

  nearestFree(x, y) {
    let cx = Math.floor(x), cy = Math.floor(y);
    if (!this.blockedCell(cx, cy)) return [x, y];
    for (let r = 1; r < 12; r++) {
      let best = -1, bd = 1e9, bx = 0, by = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (this.blockedCell(cx + dx, cy + dy)) continue;
        const d = (cx + dx + 0.5 - x) ** 2 + (cy + dy + 0.5 - y) ** 2;
        if (d < bd) { bd = d; best = 1; bx = cx + dx + 0.5; by = cy + dy + 0.5; }
      }
      if (best > 0) return [bx, by];
    }
    return [x, y];
  }

  lineFree(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.3), m = 0.32;
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      if (this.blockedAt(x - m, y - m) || this.blockedAt(x + m, y - m) || this.blockedAt(x - m, y + m) || this.blockedAt(x + m, y + m)) return false;
    }
    return true;
  }

  // A* a 8 direzioni. Se la meta è bloccata o irraggiungibile porta al punto libero più vicino.
  findPath(sx, sy, tx, ty) {
    const scx = Math.min(N - 1, Math.max(0, Math.floor(sx))), scy = Math.min(N - 1, Math.max(0, Math.floor(sy)));
    let gcx = Math.min(N - 1, Math.max(0, Math.floor(tx))), gcy = Math.min(N - 1, Math.max(0, Math.floor(ty)));
    const goalBlocked = this.block[gcy * N + gcx] !== 0;
    if (!goalBlocked && this.lineFree(sx, sy, tx, ty)) return [tx, ty];
    const gen = ++this._gen, g = this._g, from = this._from, stamp = this._stamp, closed = this._closed;
    const heap = this._heap, heapF = this._heapF; let hn = 0;
    const push = (i, f) => { let k = hn++; while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heap[k] = heap[p]; heapF[k] = heapF[p]; k = p; } heap[k] = i; heapF[k] = f; };
    const pop = () => { const top = heap[0]; hn--; if (hn > 0) { const i = heap[hn], f = heapF[hn]; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= hn) break; if (c + 1 < hn && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heap[k] = heap[c]; heapF[k] = heapF[c]; k = c; } heap[k] = i; heapF[k] = f; } return top; };
    const h = (x, y) => { const dx = Math.abs(x - gcx), dy = Math.abs(y - gcy); return (dx + dy) + (SQRT2 - 2) * Math.min(dx, dy); };
    const start = scy * N + scx;
    g[start] = 0; stamp[start] = gen; from[start] = -1; push(start, h(scx, scy));
    let best = start, bestH = h(scx, scy), found = -1;
    while (hn > 0) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      const cx = cur % N, cy = (cur / N) | 0;
      const hh = h(cx, cy);
      if (hh < bestH) { bestH = hh; best = cur; }
      if (cx === gcx && cy === gcy) { found = cur; break; }
      if (goalBlocked && hh <= 1.5) { found = cur; break; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx;
        if (this.block[ni] !== 0 || closed[ni] === gen) continue;
        if (dx && dy && (this.block[cy * N + nx] !== 0 || this.block[ny * N + cx] !== 0)) continue;
        const ng = g[cur] + (dx && dy ? SQRT2 : 1);
        if (stamp[ni] !== gen || ng < g[ni]) { g[ni] = ng; stamp[ni] = gen; from[ni] = cur; push(ni, ng + h(nx, ny)); }
      }
    }
    const end = found >= 0 ? found : best;
    const cells = [];
    for (let c = end; c !== -1; c = from[c]) cells.push(c);
    cells.reverse();
    const pts = [];
    for (let i = 1; i < cells.length; i++) pts.push((cells[i] % N) + 0.5, ((cells[i] / N) | 0) + 0.5);
    if (found >= 0 && !goalBlocked && pts.length >= 2) { pts[pts.length - 2] = tx; pts[pts.length - 1] = ty; }
    // semplificazione: salta i punti intermedi quando la linea è libera
    const out = []; let ax = sx, ay = sy, i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 2, i + 40);
      while (j > i && !this.lineFree(ax, ay, pts[j], pts[j + 1])) j -= 2;
      out.push(pts[j], pts[j + 1]); ax = pts[j]; ay = pts[j + 1]; i = j + 2;
    }
    return out;
  }

  // ---------- edifici ----------
  canPlace(team, type, gx, gy) {
    const def = BUILDINGS[type]; if (!def) return { ok: false, reason: 'tipo' };
    const s = def.size;
    if (gx < 1 || gy < 1 || gx + s > N - 1 || gy + s > N - 1) return { ok: false, reason: 'Fuori dalla mappa' };
    for (let y = gy - 1; y <= gy + s; y++) for (let x = gx - 1; x <= gx + s; x++) {
      const b = this.block[y * N + x];
      if (b !== 0) return { ok: false, reason: b === 3 ? 'Troppo vicino a un altro edificio' : (b === 2 ? 'Troppo vicino ai cristalli' : 'Terreno roccioso') };
    }
    const T = this.teams[team];
    for (let y = gy; y < gy + s; y++) for (let x = gx; x < gx + s; x++) if (!T.explored[y * N + x]) return { ok: false, reason: 'Zona inesplorata' };
    let near = false;
    for (const b of this.buildings) {
      const dx = Math.max(b.gx - (gx + s), gx - (b.gx + b.size), 0), dy = Math.max(b.gy - (gy + s), gy - (b.gy + b.size), 0);
      if (b.team === team) { if (Math.max(dx, dy) <= BUILD_RADIUS) near = true; }
      else if (Math.max(dx, dy) < 4 && T.known.has(b.id)) return { ok: false, reason: 'Troppo vicino al nemico' };
    }
    if (!near && type === 'raffineria') {
      const R = REF_FIELD_RADIUS;
      for (let y = Math.max(0, gy - R); y < Math.min(N, gy + s + R) && !near; y++)
        for (let x = Math.max(0, gx - R); x < Math.min(N, gx + s + R); x++) if (this.crystal[y * N + x] > 0) { near = true; break; }
    }
    if (!near) return { ok: false, reason: type === 'raffineria' ? 'Vicino a un tuo edificio o ai cristalli' : 'Troppo lontano dai tuoi edifici' };
    return { ok: true };
  }

  _addBuilding(team, type, gx, gy, done) {
    const def = BUILDINGS[type], s = def.size;
    const b = {
      id: this.nextId++, isB: true, team, type, gx, gy, size: s, x: gx + s / 2, y: gy + s / 2,
      hp: done ? def.hp : def.hp * 0.1, maxHp: def.hp, armor: 3, progress: done ? 1 : 0, done: !!done,
      queue: [], repair: false, aim: team === 0 ? 0.8 : -2.3, cd: 0, target: 0, lastShot: -9,
      rx: 0, ry: 0, spawned: 0, r: s / 2, face: team === 0 ? 1 : -1,
    };
    const toC = Math.atan2(N / 2 - b.y, N / 2 - b.x);
    b.rx = b.x + Math.cos(toC) * (s / 2 + 3); b.ry = b.y + Math.sin(toC) * (s / 2 + 3);
    [b.rx, b.ry] = this.nearestFree(b.rx, b.ry);
    for (let y = gy; y < gy + s; y++) for (let x = gx; x < gx + s; x++) { this.block[y * N + x] = 3; this.bAt[y * N + x] = b.id; }
    this.buildings.push(b); this.byId.set(b.id, b);
    return b;
  }

  _removeBuilding(b) {
    for (let y = b.gy; y < b.gy + b.size; y++) for (let x = b.gx; x < b.gx + b.size; x++) { this.block[y * N + x] = 0; this.bAt[y * N + x] = 0; }
    b.dead = true; this.byId.delete(b.id);
    for (const T of this.teams) T.known.delete(b.id);
  }

  hasBuilding(team, type) { for (const b of this.buildings) if (b.team === team && b.type === type && b.done && !b.dead) return true; return false; }
  countBuildings(team, type, includeUnfinished) { let n = 0; for (const b of this.buildings) if (b.team === team && b.type === type && !b.dead && (b.done || includeUnfinished)) n++; return n; }
  mechCount(team) { let n = 0; for (const u of this.units) if (u.team === team && u.kind === 'mech') n++; return n; }
  capUsed(team) {
    let n = this.mechCount(team);
    for (const b of this.buildings) if (b.team === team) for (const q of b.queue) if (q.kind === 'mech') n++;
    return n;
  }
  harvCount(team) {
    let n = 0;
    for (const u of this.units) if (u.team === team && u.kind === 'harv') n++;
    for (const b of this.buildings) if (b.team === team) for (const q of b.queue) if (q.kind === 'harv') n++;
    return n;
  }
  designAllowed(team, ch, wp) {
    if (!CHASSIS[ch] || !WEAPONS[wp]) return false;
    return !(CHASSIS[ch].lab || WEAPONS[wp].lab) || this.hasBuilding(team, 'laboratorio');
  }

  // ---------- comandi (gli stessi per giocatore e computer) ----------
  cmd(team, c) {
    if (this.over) return { ok: false, reason: 'Partita finita' };
    const T = this.teams[team];
    switch (c.c) {
      case 'build': {
        const def = BUILDINGS[c.type];
        if (!def || c.type === 'centro') return { ok: false, reason: 'tipo' };
        if (T.money < def.cost) return { ok: false, reason: 'Cristalli insufficienti' };
        const p = this.canPlace(team, c.type, c.x, c.y);
        if (!p.ok) return p;
        T.money -= def.cost; T.stats.spent += def.cost;
        const b = this._addBuilding(team, c.type, c.x, c.y, false);
        this.ev({ t: 'place', id: b.id, team, x: b.x, y: b.y });
        return { ok: true, id: b.id };
      }
      case 'produce': {
        if (!this.designAllowed(team, c.ch, c.wp)) return { ok: false, reason: 'Serve il Laboratorio' };
        const cost = designCost(c.ch, c.wp);
        if (T.money < cost) return { ok: false, reason: 'Cristalli insufficienti' };
        if (this.capUsed(team) >= CAP) return { ok: false, reason: 'Limite di mech raggiunto' };
        let best = null;
        for (const b of this.buildings) if (b.team === team && b.type === 'fabbrica' && b.done && (c.bid ? b.id === c.bid : true) && (!best || b.queue.length < best.queue.length)) best = b;
        if (!best) return { ok: false, reason: 'Serve una Fabbrica' };
        if (best.queue.length >= 6) return { ok: false, reason: 'Coda piena' };
        T.money -= cost; T.stats.spent += cost;
        best.queue.push({ kind: 'mech', ch: c.ch, wp: c.wp, cost, time: designTime(c.ch, c.wp), t: 0 });
        return { ok: true, id: best.id };
      }
      case 'harvester': {
        if (T.money < HARV.cost) return { ok: false, reason: 'Cristalli insufficienti' };
        const nRef = this.countBuildings(team, 'raffineria');
        if (!nRef) return { ok: false, reason: 'Serve una Raffineria' };
        if (this.harvCount(team) >= nRef * HARV_PER_REF) return { ok: false, reason: 'Massimo ' + HARV_PER_REF + ' raccoglitori per raffineria' };
        let best = null;
        for (const b of this.buildings) if (b.team === team && b.type === 'raffineria' && b.done && (c.bid ? b.id === c.bid : true) && (!best || b.queue.length < best.queue.length)) best = b;
        if (!best) return { ok: false, reason: 'Serve una Raffineria' };
        T.money -= HARV.cost; T.stats.spent += HARV.cost;
        best.queue.push({ kind: 'harv', cost: HARV.cost, time: HARV.time, t: 0 });
        return { ok: true, id: best.id };
      }
      case 'cancel': {
        const b = this.byId.get(c.bid);
        if (!b || b.team !== team || !b.queue.length) return { ok: false };
        let idx = -1;
        for (let i = b.queue.length - 1; i >= 0; i--) { const q = b.queue[i]; if (!c.key || (q.kind === 'mech' && q.ch + ':' + q.wp === c.key) || (q.kind === 'harv' && c.key === 'harv')) { idx = i; break; } }
        if (idx < 0) return { ok: false };
        const q = b.queue.splice(idx, 1)[0];
        T.money += q.cost; T.stats.spent -= q.cost;
        return { ok: true };
      }
      case 'move': case 'amove': {
        let k = 0;
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team) continue;
          const off = FORM[Math.min(k, FORM.length - 1)]; k++;
          let tx = Math.min(N - 0.6, Math.max(0.6, c.x + off[0])), ty = Math.min(N - 0.6, Math.max(0.6, c.y + off[1]));
          [tx, ty] = this.nearestFree(tx, ty);
          if (u.kind === 'harv') { u.hs = 'manual'; u.timer = 8; u.path = this.findPath(u.x, u.y, tx, ty); u.pi = 0; continue; }
          u.order = { type: c.c, x: tx, y: ty, tid: 0 };
          u.path = this.findPath(u.x, u.y, tx, ty); u.pi = 0; u.pathFor = 1; u.target = 0;
        }
        return { ok: true };
      }
      case 'attack': {
        const t = this.byId.get(c.tid);
        if (!t || t.team === team) return { ok: false };
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team || u.kind !== 'mech') continue;
          u.order = { type: 'attack', x: t.x, y: t.y, tid: t.id }; u.target = t.id; u.path = null; u.pathFor = 0;
        }
        return { ok: true };
      }
      case 'harvest': {
        const cx = Math.floor(c.x), cy = Math.floor(c.y);
        if (!this.inMap(cx, cy)) return { ok: false };
        const f = this.fieldOf[cy * N + cx];
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.team !== team || u.kind !== 'harv') continue;
          if (f >= 0) u.field = f;
          u.hs = u.cargo >= HARV.carry ? 'toBase' : 'seek'; u.path = null;
        }
        return { ok: true };
      }
      case 'stop': {
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team || u.kind !== 'mech') continue;
          u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 }; u.path = null; u.pathFor = 0;
        }
        return { ok: true };
      }
      case 'repair': {
        const b = this.byId.get(c.bid);
        if (!b || !b.isB || b.team !== team) return { ok: false };
        b.repair = c.on === undefined ? !b.repair : !!c.on;
        return { ok: true };
      }
      case 'sell': {
        const b = this.byId.get(c.bid);
        if (!b || !b.isB || b.team !== team || b.type === 'centro') return { ok: false };
        let refund = Math.round(BUILDINGS[b.type].cost * 0.5 * b.hp / b.maxHp);
        for (const q of b.queue) refund += q.cost;
        T.money += refund;
        this.ev({ t: 'sold', id: b.id, team, x: b.x, y: b.y, size: b.size, refund });
        this._removeBuilding(b);
        return { ok: true, refund };
      }
      case 'rally': {
        const b = this.byId.get(c.bid);
        if (!b || !b.isB || b.team !== team) return { ok: false };
        [b.rx, b.ry] = this.nearestFree(c.x, c.y);
        return { ok: true };
      }
    }
    return { ok: false, reason: 'comando sconosciuto' };
  }

  // ---------- unità ----------
  _spawnMech(team, ch, wp, x, y) {
    const C = CHASSIS[ch];
    const u = {
      id: this.nextId++, isB: false, kind: 'mech', team, ch, wp, key: ch + ':' + wp,
      x, y, px: x, py: y, dir: team === 0 ? 0.8 : -2.3, aim: 0, hp: C.hp, maxHp: C.hp, speed: C.speed, r: C.r, armor: C.armor,
      order: { type: 'idle', x, y, tid: 0 }, path: null, pi: 0, pathFor: 0, pathT: 0,
      target: 0, aggro: 0, cd: 0, moving: false, lastShot: -9, ckx: x, cky: y, stuck: 0,
    };
    u.aim = u.dir;
    this.units.push(u); this.byId.set(u.id, u);
    this.teams[team].stats.built++;
    return u;
  }
  _spawnHarvester(ref) {
    const x = ref.x, y = ref.face > 0 ? ref.gy + ref.size + 0.5 : ref.gy - 0.5;
    const u = {
      id: this.nextId++, isB: false, kind: 'harv', team: ref.team, key: 'harv',
      x, y, px: x, py: y, dir: 1.57 * ref.face, aim: 1.57 * ref.face, hp: HARV.hp, maxHp: HARV.hp, speed: HARV.speed, r: HARV.r, armor: HARV.armor,
      hs: 'seek', cargo: 0, field: -1, cell: -1, timer: 0, home: ref.id, path: null, pi: 0, moving: false, wait: 0, ckx: x, cky: y, stuck: 0,
    };
    // campo più vicino alla raffineria
    let bd = 1e9;
    for (const f of this.fields) { const d = Math.hypot(f.x - ref.x, f.y - ref.y); if (d < bd && f.total > 0) { bd = d; u.field = f.id; } }
    this.units.push(u); this.byId.set(u.id, u);
    return u;
  }

  _moveAlong(u, dt) {
    if (!u.path || u.pi >= u.path.length) { u.moving = false; return false; }
    const tx = u.path[u.pi], ty = u.path[u.pi + 1];
    const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy), step = u.speed * dt;
    if (d <= step) { u.x = tx; u.y = ty; u.pi += 2; u.moving = true; return u.pi < u.path.length; }
    const nx = u.x + dx / d * step, ny = u.y + dy / d * step;
    if (this.blockedAt(nx, ny) && !this.blockedAt(u.x, u.y)) { // il terreno è cambiato: ricalcola
      const gx = u.path[u.path.length - 2], gy = u.path[u.path.length - 1];
      u.path = this.findPath(u.x, u.y, gx, gy); u.pi = 0; u.moving = false;
      return true;
    }
    u.x = nx; u.y = ny; u.moving = true;
    u.dir = turnTo(u.dir, Math.atan2(dy, dx), 7 * dt);
    return true;
  }

  _distTo(x, y, t) {
    if (t.isB) { const dx = Math.max(t.gx - x, 0, x - (t.gx + t.size)), dy = Math.max(t.gy - y, 0, y - (t.gy + t.size)); return Math.hypot(dx, dy); }
    return Math.hypot(t.x - x, t.y - y) - t.r * 0.5;
  }

  _findTarget(team, x, y, range, mult) {
    let best = 0, bs = 1e9;
    const vis = this.teams[team].vis;
    for (const e of this.units) {
      if (e.team === team) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > range + 0.5 || !vis[Math.floor(e.y) * N + Math.floor(e.x)]) continue;
      const s = (d + 1.5) / mult[e.armor] * (e.kind === 'harv' ? 1.6 : 1) * (0.6 + 0.4 * e.hp / e.maxHp); // meglio finire i feriti
      if (s < bs) { bs = s; best = e.id; }
    }
    for (const e of this.buildings) {
      if (e.team === team) continue;
      const d = this._distTo(x, y, e);
      if (d > range || !vis[Math.floor(e.y) * N + Math.floor(e.x)]) continue;
      const s = (d + 1.5) / mult[3] * (BUILDINGS[e.type].gun && e.done ? 1.3 : 2.2);
      if (s < bs) { bs = s; best = e.id; }
    }
    return best;
  }

  _damage(t, amount, srcTeam, src) {
    if (t.dead || t.hp <= 0) return;
    t.hp -= amount;
    if (!t.isB && t.kind === 'mech' && src && !t.target) t.aggro = src;
    if (t.isB || t.kind === 'harv') { const L = this.teams[t.team].lastHit; L.t = this.time; L.x = t.x; L.y = t.y; }
    else this.teams[t.team].lastUnitHit = this.time;
    if (t.hp <= 0) {
      t.hp = 0; t.dead = true;
      const S = this.teams[srcTeam].stats, V = this.teams[t.team].stats;
      if (t.isB) {
        S.bKills++; V.bLost++;
        this.ev({ t: 'die', b: true, type: t.type, id: t.id, team: t.team, x: t.x, y: t.y, size: t.size });
        this._removeBuilding(t);
        if (t.type === 'centro') { this.over = true; this.winner = 1 - t.team; this.ev({ t: 'over', winner: this.winner }); }
      } else {
        if (t.kind === 'mech') { S.kills++; V.lost++; }
        this.ev({ t: 'die', b: false, kind: t.kind, ch: t.ch, id: t.id, team: t.team, x: t.x, y: t.y, dir: t.dir });
        this.byId.delete(t.id);
      }
    }
  }

  _fire(src, t, W, wpKey, team) {
    src.cd = W.cd; src.lastShot = this.time;
    const m = W.mult[t.armor];
    if (W.speed > 0) {
      this.projectiles.push({ id: this.nextId++, wp: wpKey, team, src: src.id, x: src.x, y: src.y, px: src.x, py: src.y, tid: t.id, tx: t.x, ty: t.y, speed: W.speed, dmg: W.dmg, mult: W.mult, life: 0, dist0: Math.hypot(t.x - src.x, t.y - src.y) });
      this.ev({ t: 'launch', wp: wpKey, src: src.id, team, x: src.x, y: src.y, tx: t.x, ty: t.y });
    } else {
      this.ev({ t: 'shot', wp: wpKey, src: src.id, tid: t.id, team, x: src.x, y: src.y, tx: t.x, ty: t.y, tb: t.isB });
      this._damage(t, W.dmg * m, team, src.id);
    }
  }

  _tickMech(u, dt) {
    const W = WEAPONS[u.wp], o = u.order;
    u.cd -= dt; u.moving = false;
    let t = u.target ? this.byId.get(u.target) : null;
    if (t && (t.dead || t.team === u.team)) { t = null; u.target = 0; }
    if (((this.tick + u.id) % 6) === 0 || !t) {
      if (o.type === 'attack') {
        const ot = this.byId.get(o.tid);
        if (!ot || ot.dead) { u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 }; u.path = null; u.pathFor = 0; t = null; u.target = 0; }
        else { t = ot; u.target = ot.id; }
      }
      if (u.order.type !== 'attack') {
        const acq = u.order.type === 'move' ? W.range : Math.max(W.range + 1.5, 7);
        let id = this._findTarget(u.team, u.x, u.y, acq, W.mult);
        if (!id && u.aggro) { const a = this.byId.get(u.aggro); if (a && !a.dead && this.visible(u.team, a.x, a.y) && Math.hypot(a.x - u.x, a.y - u.y) < 11) id = a.id; else u.aggro = 0; }
        u.target = id; t = id ? this.byId.get(id) : null;
      }
    }
    const ord = u.order;
    let inRange = false;
    if (t) {
      const d = this._distTo(u.x, u.y, t);
      const vis = t.isB || this.visible(u.team, t.x, t.y);
      if (d <= W.range && vis) {
        inRange = true;
        const want = Math.atan2(t.y - u.y, t.x - u.x);
        u.aim = turnTo(u.aim, want, 7 * dt);
        if (u.cd <= 0 && Math.abs(angDiff(want, u.aim)) < 0.25) this._fire(u, t, W, u.wp, u.team);
      }
    }
    if (!inRange || !t) { if (!t) u.aim = turnTo(u.aim, u.dir, 4 * dt); }
    if (ord.type === 'move') {
      if (u.pathFor !== 1) { u.path = this.findPath(u.x, u.y, ord.x, ord.y); u.pi = 0; u.pathFor = 1; }
      if (!this._moveAlong(u, dt)) { u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 }; u.pathFor = 0; }
      return;
    }
    if (t) {
      if (inRange) { if (!u.moving) u.dir = turnTo(u.dir, u.aim, 2.5 * dt); return; }
      // insegui il bersaglio (da fermo solo entro un certo raggio dal posto assegnato)
      const leash = ord.type === 'idle' ? Math.hypot(u.x - ord.x, u.y - ord.y) < 9 : true;
      if (leash) {
        if (u.pathFor !== 2 || this.tick - u.pathT > 14 || !u.path || u.pi >= u.path.length) {
          let gx = t.x, gy = t.y;
          if (t.isB) { gx = Math.min(t.gx + t.size + 0.5, Math.max(t.gx - 0.5, u.x)); gy = Math.min(t.gy + t.size + 0.5, Math.max(t.gy - 0.5, u.y)); }
          u.path = this.findPath(u.x, u.y, gx, gy); u.pi = 0; u.pathFor = 2; u.pathT = this.tick;
        }
        this._moveAlong(u, dt);
        return;
      }
      u.target = 0; u.aggro = 0;
    }
    if (ord.type === 'amove') {
      if (u.pathFor !== 1) { u.path = this.findPath(u.x, u.y, ord.x, ord.y); u.pi = 0; u.pathFor = 1; }
      if (!this._moveAlong(u, dt)) { u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 }; u.pathFor = 0; }
    } else if (ord.type === 'idle') {
      if (Math.hypot(u.x - ord.x, u.y - ord.y) > 2.5) {
        if (u.pathFor !== 1) { u.path = this.findPath(u.x, u.y, ord.x, ord.y); u.pi = 0; u.pathFor = 1; }
        if (!this._moveAlong(u, dt)) u.pathFor = 0;
      } else u.pathFor = 0;
    }
  }

  _dropFor(u) {
    let best = null, bd = 1e9;
    for (const b of this.buildings) {
      if (b.team !== u.team || !b.done || (b.type !== 'raffineria' && b.type !== 'centro')) continue;
      const d = Math.hypot(b.x - u.x, b.y - u.y) + (b.type === 'centro' ? 6 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  _pickCrystal(u) {
    // campo preferito se ha ancora cristalli, altrimenti il più vicino non esaurito
    let f = u.field >= 0 ? this.fields[u.field] : null;
    if (!f || f.total <= 0) {
      const home = this.byId.get(u.home) || this._dropFor(u) || u;
      let bd = 1e9; f = null;
      for (const g of this.fields) {
        if (g.total <= 0) continue;
        const d = Math.hypot(g.x - home.x, g.y - home.y) + Math.hypot(g.x - u.x, g.y - u.y) * 0.3;
        if (d < bd) { bd = d; f = g; }
      }
      if (!f) return -1;
      u.field = f.id;
    }
    let best = -1, bs = 1e9;
    for (const i of f.cells) {
      if (this.crystal[i] <= 0) continue;
      const cx = i % N, cy = (i / N) | 0;
      let open = false;
      for (let k = 0; k < 4 && !open; k++) { const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0); if (!this.blockedCell(nx, ny)) open = true; }
      if (!open) continue;
      let s = Math.hypot(cx + 0.5 - u.x, cy + 0.5 - u.y);
      for (const o of this.units) if (o !== u && o.kind === 'harv' && o.cell === i) s += 4;
      if (s < bs) { bs = s; best = i; }
    }
    if (best < 0) { // nessuna cella col bordo libero (non dovrebbe succedere): prendi la prima non vuota
      for (const i of f.cells) if (this.crystal[i] > 0) { best = i; break; }
    }
    return best;
  }

  _tickHarv(u, dt) {
    u.moving = false;
    switch (u.hs) {
      case 'seek': {
        if (u.wait > 0) { u.wait -= dt; break; }
        if (u.cargo >= HARV.carry) { u.hs = 'toBase'; u.path = null; break; }
        const c = this._pickCrystal(u);
        if (c < 0) { if (u.cargo > 0) { u.hs = 'toBase'; u.path = null; } else u.wait = 1.5; break; }
        u.cell = c;
        u.path = this.findPath(u.x, u.y, (c % N) + 0.5, ((c / N) | 0) + 0.5); u.pi = 0;
        u.hs = 'toField';
        break;
      }
      case 'toField': {
        if (u.cell < 0 || this.crystal[u.cell] <= 0) { u.hs = 'seek'; break; }
        if (!this._moveAlong(u, dt)) {
          const cx = (u.cell % N) + 0.5, cy = ((u.cell / N) | 0) + 0.5;
          if (Math.hypot(cx - u.x, cy - u.y) < 1.7) { u.hs = 'load'; u.timer = HARV.loadT; u.dir = Math.atan2(cy - u.y, cx - u.x); }
          else { u.hs = 'seek'; u.wait = 0.3; }
        }
        break;
      }
      case 'load': {
        if (u.cell < 0 || this.crystal[u.cell] <= 0) { u.hs = 'seek'; break; }
        u.timer -= dt;
        if (u.timer <= 0) {
          const take = Math.min(HARV.carry - u.cargo, this.crystal[u.cell]);
          this.crystal[u.cell] -= take; u.cargo += take;
          const f = this.fields[this.fieldOf[u.cell]]; f.total -= take;
          if (this.crystal[u.cell] <= 0) { this.block[u.cell] = 0; this.ev({ t: 'depleted', cell: u.cell }); }
          u.cell = -1; u.hs = u.cargo >= HARV.carry ? 'toBase' : 'seek'; u.path = null;
        }
        break;
      }
      case 'toBase': {
        const b = this._dropFor(u);
        if (!b) { u.wait = 1; u.hs = 'waitBase'; break; }
        if (!u.path || u.dropId !== b.id) {
          const tx = Math.min(b.gx + b.size + 0.5, Math.max(b.gx - 0.5, u.x)), ty = Math.min(b.gy + b.size + 0.5, Math.max(b.gy - 0.5, u.y));
          u.dropId = b.id; u.path = this.findPath(u.x, u.y, tx, ty); u.pi = 0;
        }
        if (!this._moveAlong(u, dt)) {
          if (this._distTo(u.x, u.y, b) < 1.3) { u.hs = 'unload'; u.timer = HARV.unloadT; }
          else u.path = null;
        }
        break;
      }
      case 'waitBase': { u.wait -= dt; if (u.wait <= 0) u.hs = 'toBase'; break; }
      case 'unload': {
        u.timer -= dt;
        if (u.timer <= 0) {
          const T = this.teams[u.team];
          T.money += u.cargo; T.stats.harvested += u.cargo;
          this.ev({ t: 'cash', team: u.team, x: u.x, y: u.y, amount: u.cargo });
          u.cargo = 0; u.hs = 'seek'; u.path = null;
        }
        break;
      }
      case 'manual': {
        if (!this._moveAlong(u, dt)) { u.timer -= dt; if (u.timer <= 0) u.hs = u.cargo >= HARV.carry ? 'toBase' : 'seek'; }
        break;
      }
    }
    // controllo per i test: un raccoglitore in viaggio da almeno un secondo che non avanza
    u.trav = (u.hs === 'toField' || u.hs === 'toBase') ? (u.trav || 0) + 1 : 0;
    if ((this.tick + u.id) % 20 === 0) {
      const travelling = u.trav >= 20;
      if (travelling && Math.hypot(u.x - u.ckx, u.y - u.cky) < 0.3) {
        u.stuck++; this.harvStall += 1; u.path = null;
        if (u.hs === 'toField') u.hs = 'seek';
        if (u.stuck >= 3) { [u.x, u.y] = this.nearestFree(u.x, u.y); }
      } else u.stuck = 0;
      u.ckx = u.x; u.cky = u.y;
    }
  }

  _tickBuilding(b, dt) {
    const def = BUILDINGS[b.type], T = this.teams[b.team];
    if (!b.done) {
      b.progress += dt / def.time;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * dt / def.time);
      if (b.progress >= 1) {
        b.progress = 1; b.done = true; T.stats.bBuilt++;
        this.ev({ t: 'built', id: b.id, team: b.team, type: b.type, x: b.x, y: b.y });
        if (b.type === 'raffineria') this._spawnHarvester(b);
      }
      return;
    }
    if (b.repair) {
      if (b.hp >= b.maxHp) b.repair = false;
      else {
        const heal = Math.min(b.maxHp - b.hp, 25 * dt), cost = heal * 0.2;
        if (T.money >= cost) { T.money -= cost; b.hp += heal; } else b.repair = false;
      }
    }
    if (b.queue.length) {
      const q = b.queue[0];
      q.t += dt;
      if (q.t >= q.time) {
        b.queue.shift();
        const n = b.spawned++;
        const ex = b.x + ((n % 3) - 1) * 0.9 * b.face, ey = b.face > 0 ? b.gy + b.size + 0.5 : b.gy - 0.5;
        if (q.kind === 'mech') {
          const u = this._spawnMech(b.team, q.ch, q.wp, ex, ey);
          const off = FORM[n % 19];
          const [tx, ty] = this.nearestFree(b.rx + off[0], b.ry + off[1]);
          u.order = { type: 'amove', x: tx, y: ty, tid: 0 };
          this.ev({ t: 'unit', id: u.id, team: b.team, x: ex, y: ey, bid: b.id });
        } else {
          const u = this._spawnHarvester(b);
          this.ev({ t: 'unit', id: u.id, team: b.team, x: u.x, y: u.y, bid: b.id });
        }
      }
    }
    if (def.gun) {
      b.cd -= dt;
      let t = b.target ? this.byId.get(b.target) : null;
      if (t && (t.dead || this._distTo(b.x, b.y, t) > def.gun.range || !this.visible(b.team, t.x, t.y))) t = null;
      if (!t && (this.tick + b.id) % 5 === 0) { const id = this._findTarget(b.team, b.x, b.y, def.gun.range, def.gun.mult); t = id ? this.byId.get(id) : null; if (t && t.isB) t = null; }
      b.target = t ? t.id : 0;
      if (t) {
        const want = Math.atan2(t.y - b.y, t.x - b.x);
        b.aim = turnTo(b.aim, want, 5 * dt);
        if (b.cd <= 0 && Math.abs(angDiff(want, b.aim)) < 0.25) this._fire(b, t, def.gun, b.type, b.team);
      }
    }
  }

  _updateVis() {
    for (const T of this.teams) T.vis.fill(0);
    const stamp = (T, x, y, r) => {
      const vis = T.vis, ex = T.explored, r2 = r * r;
      const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(N - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(N - 1, Math.ceil(y + r));
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const dx = cx + 0.5 - x, dy = cy + 0.5 - y;
        if (dx * dx + dy * dy <= r2) { vis[cy * N + cx] = 1; ex[cy * N + cx] = 1; }
      }
    };
    for (const u of this.units) stamp(this.teams[u.team], u.x, u.y, u.kind === 'mech' ? MECH_SIGHT : HARV.sight);
    for (const b of this.buildings) stamp(this.teams[b.team], b.x, b.y, b.done ? BUILDINGS[b.type].sight : 5);
    for (const b of this.buildings) {
      const T = this.teams[1 - b.team];
      if (!T.known.has(b.id) && T.vis[Math.floor(b.y) * N + Math.floor(b.x)]) T.known.set(b.id, { id: b.id, type: b.type, x: b.x, y: b.y, gx: b.gx, gy: b.gy, size: b.size });
    }
  }

  // Stallo: cristalli finiti e nessuno può più costruire un mech. Vince chi ha conservato più edifici.
  _checkStalemate() {
    for (const f of this.fields) if (f.total > 0) return;
    if (this.units.some(u => u.kind === 'mech' || u.cargo > 0) || this.projectiles.length) return;
    const score = [0, 0];
    for (let t = 0; t < 2; t++) {
      let sell = 0;
      for (const b of this.buildings) if (b.team === t) { if (b.queue.length) return; score[t] += b.hp; if (b.type !== 'centro') sell += BUILDINGS[b.type].cost * 0.5; }
      if (this.hasBuilding(t, 'fabbrica') ? this.teams[t].money >= 105 : this.teams[t].money + sell >= 255) return;
    }
    this.over = true; this.winner = score[0] === score[1] ? -1 : (score[0] > score[1] ? 0 : 1); this.stalemate = true;
    this.ev({ t: 'over', winner: this.winner, stalemate: true });
  }

  // ---------- un passo di simulazione ----------
  step() {
    if (this.over) return;
    const dt = TICK;
    this.tick++; this.time += dt;
    for (const u of this.units) { u.px = u.x; u.py = u.y; }
    for (const p of this.projectiles) { p.px = p.x; p.py = p.y; }
    for (let t = 0; t < 2; t++) if (this.ais[t]) this.ais[t].update(dt);
    for (const b of this.buildings) if (!b.dead) this._tickBuilding(b, dt);
    for (const u of this.units) {
      if (u.dead) continue;
      if (this.blockedAt(u.x, u.y)) { // finito dentro un ostacolo (per esempio un edificio appena piazzato): esci
        const [fx, fy] = this.nearestFree(u.x, u.y), d = Math.hypot(fx - u.x, fy - u.y) || 1, st = Math.min(d, 4 * dt);
        u.x += (fx - u.x) / d * st; u.y += (fy - u.y) / d * st; u.path = null; u.pathFor = 0; u.moving = true;
        continue;
      }
      if (u.kind === 'mech') this._tickMech(u, dt); else this._tickHarv(u, dt);
    }
    // i mech si spingono leggermente per non sovrapporsi (i raccoglitori no: così non si incastrano mai)
    const us = this.units;
    for (let i = 0; i < us.length; i++) {
      const a = us[i]; if (a.dead || a.kind !== 'mech') continue;
      for (let j = i + 1; j < us.length; j++) {
        const b = us[j]; if (b.dead || b.kind !== 'mech') continue;
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + 0.12;
        if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
        let d = Math.hypot(dx, dy);
        if (d >= rr) continue;
        let nx, ny;
        if (d < 0.001) { const an = ((a.id * 7 + b.id * 13) % 16) / 16 * 6.283; nx = Math.cos(an); ny = Math.sin(an); d = 0; } else { nx = dx / d; ny = dy / d; }
        const push = (rr - d) * 0.25;
        const wa = a.moving ? 0.6 : 1, wb = b.moving ? 0.6 : 1;
        let ax = a.x - nx * push * wa, ay = a.y - ny * push * wa, bx = b.x + nx * push * wb, by = b.y + ny * push * wb;
        if (!this.blockedAt(ax, ay)) { a.x = ax; a.y = ay; }
        if (!this.blockedAt(bx, by)) { b.x = bx; b.y = by; }
      }
    }
    // proiettili
    for (const p of this.projectiles) {
      const t = this.byId.get(p.tid);
      if (t && !t.dead) { p.tx = t.x; p.ty = t.y; }
      const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy), st = p.speed * dt;
      p.life += dt;
      if (d <= st + 0.2) {
        p.dead = true;
        this.ev({ t: 'impact', wp: p.wp, x: p.tx, y: p.ty, team: p.team, tb: !!(t && t.isB) });
        if (t && !t.dead) this._damage(t, p.dmg * p.mult[t.armor], p.team, p.src);
      } else { p.x += dx / d * st; p.y += dy / d * st; }
    }
    if (this.projectiles.some(p => p.dead)) this.projectiles = this.projectiles.filter(p => !p.dead);
    if (this.units.some(u => u.dead)) this.units = this.units.filter(u => !u.dead);
    if (this.buildings.some(b => b.dead)) this.buildings = this.buildings.filter(b => !b.dead);
    if (this.tick % 4 === 0) this._updateVis();
    if (this.tick % 100 === 0) this._checkStalemate();
  }
}
