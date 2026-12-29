// Progetto Mech - il disegnatore delle mappe dal quarto livello in poi.
// Una mappa è un insieme di zone separate da barriere vere (fiumi, creste, boschi): da una zona all'altra si
// passa solo dai varchi e dai ponti, e la strada a piedi può essere molto più lunga della linea d'aria.
// Niente è simmetrico. Il terreno di un livello è sempre lo stesso (def.seme); la posizione di partenza e il
// cobalto cambiano a ogni partita (seme della partita), ma con una regola: tutte le squadre hanno a disposizione,
// contando quanto è lunga la strada per arrivarci, più o meno la stessa ricchezza.

const RICH = 1.4;
const ROCK = 1,
  WOOD = 2,
  WATER = 3,
  CLIFF = 4;

function rngOf(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Distanza a piedi da un punto a ogni cella (-1: irraggiungibile).
export function walkFrom(m, N, x0, y0) {
  const d = new Float32Array(N * N).fill(-1),
    q = new Int32Array(N * N);
  let h = 0,
    t = 0;
  const s = Math.floor(y0) * N + Math.floor(x0);
  d[s] = 0;
  q[t++] = s;
  while (h < t) {
    const i = q[h++],
      x = i % N,
      y = (i / N) | 0;
    for (let k = 0; k < 4; k++) {
      const X = x + (k === 0) - (k === 1),
        Y = y + (k === 2) - (k === 3);
      if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
      const j = Y * N + X;
      if (d[j] >= 0 || m.rock[j]) continue;
      d[j] = d[i] + 0.8; // la strada vera taglia in diagonale: è più corta dei soli passi dritti
      q[t++] = j;
    }
  }
  return d;
}

// ---------------------------------------------------------------- terreno
// def: zone, gruppi (terre divise dall'acqua), ponti, varchi (0..1: passaggi in più oltre al minimo),
// aperto (0..1: confini senza barriera), muro (tipi di barriera a terra), alture, sassi, basi, forma ('isola')
function terrain(def, N, m, seed) {
  const r = rngOf(seed),
    T = def.basi || 2,
    K = def.zone;
  const pick = (a) => a[Math.floor(r() * a.length)];
  // centri delle zone, ben sparsi
  const Z = [];
  let gap = (N * 0.95) / Math.sqrt(K);
  for (let tries = 0; Z.length < K && tries < 4000; tries++) {
    if (tries % 200 === 199) gap *= 0.93;
    const p = { x: 10 + r() * (N - 20), y: 10 + r() * (N - 20) };
    if (def.forma === 'isola' && Math.hypot(p.x - N / 2, p.y - N / 2) > N * 0.43) continue;
    if (Z.every((q) => dist(p, q) > gap)) Z.push(p);
  }
  if (Z.length < K) return null;
  // a quale zona appartiene ogni cella; i confini sono ondulati
  const zone = new Int8Array(N * N),
    second = new Int8Array(N * N),
    edge = new Float32Array(N * N), // distanza dal confine
    third = new Float32Array(N * N);
  const f1 = r() * 6,
    f2 = r() * 6;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5 + Math.sin(y * 0.23 + f1) * 1.7 + Math.sin(y * 0.09 + f2) * 2,
        py = y + 0.5 + Math.sin(x * 0.21 + f2) * 1.7 + Math.sin(x * 0.1 + f1) * 2;
      let a = 1e9,
        b = 1e9,
        c = 1e9,
        ia = 0,
        ib = 0;
      for (let k = 0; k < K; k++) {
        const d = Math.hypot(px - Z[k].x, py - Z[k].y);
        if (d < a) {
          c = b;
          b = a;
          ib = ia;
          a = d;
          ia = k;
        } else if (d < b) {
          c = b;
          b = d;
          ib = k;
        } else if (d < c) c = d;
      }
      const i = y * N + x;
      zone[i] = ia;
      second[i] = ib;
      edge[i] = ((b - a) * (b + a)) / (2 * dist(Z[ia], Z[ib]));
      third[i] = c - b;
    }
  // confini: per ogni coppia di zone vicine, le celle dove si toccano
  const E = new Map();
  for (let y = 5; y < N - 5; y++)
    for (let x = 5; x < N - 5; x++) {
      const i = y * N + x;
      if (edge[i] > 0.7) continue;
      const a = Math.min(zone[i], second[i]),
        b = Math.max(zone[i], second[i]),
        key = a * 100 + b;
      if (!E.has(key)) E.set(key, { a, b, cells: [], kind: ROCK, open: false, pass: false });
      E.get(key).cells.push(i);
    }
  const edges = [...E.values()].filter((e) => e.cells.length >= 9);

  // basi: zone lontane fra loro ma non per forza opposte
  const far = def.lontane || 0.5;
  const sets = [];
  const grow = (s) => {
    if (s.length === T) {
      sets.push(s);
      return;
    }
    for (let k = s.length ? s[s.length - 1] + 1 : 0; k < K; k++) if (s.every((q) => dist(Z[q], Z[k]) > N * far)) grow([...s, k]);
  };
  grow([]);
  if (!sets.length) return null;
  const home = pick(sets);

  // terre: si allargano dalle basi una zona alla volta; fra una terra e l'altra c'è acqua
  const G = Math.min(def.gruppi || 1, K),
    land = new Int8Array(K).fill(-1);
  const roots = home.slice(0, G);
  while (roots.length < G) {
    const k = Math.floor(r() * K);
    if (!roots.includes(k)) roots.push(k);
  }
  roots.forEach((k, g) => (land[k] = g));
  for (let left = K - G, n = 0; left > 0 && n < 5000; n++) {
    const g = n % G,
      c = edges.filter((e) => (land[e.a] === g && land[e.b] < 0) || (land[e.b] === g && land[e.a] < 0));
    if (!c.length) continue;
    const e = pick(c);
    land[land[e.a] < 0 ? e.a : e.b] = g;
    left--;
  }
  if (land.includes(-1)) return null;

  // passaggi: il minimo perché ogni terra sia unita (un albero), più qualcuno in più
  const tree = (list, id, n) => {
    const up = [...Array(n).keys()],
      root = (k) => (up[k] === k ? k : (up[k] = root(up[k])));
    const out = [];
    for (const e of list) {
      const p = root(id(e.a)),
        q = root(id(e.b));
      if (p === q) continue;
      up[p] = q;
      out.push(e);
    }
    return out;
  };
  const byZone = (k) => k,
    byLand = (k) => land[k];
  const mix = edges.map((e) => ({ e, k: r() })).sort((p, q) => p.k - q.k).map((p) => p.e);
  const dry = mix.filter((e) => land[e.a] === land[e.b]),
    wet = mix.filter((e) => land[e.a] !== land[e.b]);
  for (const e of tree(dry, byZone, K)) e.pass = true;
  for (const e of dry) {
    e.kind = pick(def.muro || [ROCK]);
    if (!e.pass && r() < (def.varchi ?? 0.25)) e.pass = true;
    if (e.pass && r() < (def.aperto ?? 0.15)) e.open = true;
  }
  // ponti: il primo per ogni coppia di terre non è mai vicino alla linea fra le basi, così il giro è lungo
  const mids = home.map((k) => Z[k]),
    cx = mids.reduce((s, p) => s + p.x, 0) / T,
    cy = mids.reduce((s, p) => s + p.y, 0) / T;
  const mid = (e) => e.cells.reduce((s, i) => ({ x: s.x + (i % N) / e.cells.length, y: s.y + Math.floor(i / N) / e.cells.length }), { x: 0, y: 0 });
  wet.sort((p, q) => dist(mid(q), { x: cx, y: cy }) - dist(mid(p), { x: cx, y: cy }));
  let bridges = tree(wet, byLand, G);
  for (const e of wet) {
    if (bridges.length >= (def.ponti || G - 1)) break;
    if (!bridges.includes(e) && bridges.every((b) => dist(mid(b), mid(e)) > N * 0.22)) bridges.push(e);
  }
  for (const e of wet) {
    e.kind = WATER;
    e.pass = bridges.includes(e);
  }
  if (tree([...dry.filter((e) => e.pass), ...bridges], byZone, K).length !== K - 1) return null;

  // barriere sul terreno
  const wide = def.spessore || 2.1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        e = E.get(Math.min(zone[i], second[i]) * 100 + Math.max(zone[i], second[i]));
      const same = land[zone[i]] === land[second[i]];
      const w = same ? wide + Math.sin(x * 0.7 + y * 0.4) * 0.5 : wide + 0.7 + Math.sin(x * 0.4 - y * 0.3) * 0.4;
      if (edge[i] < w && !(e && e.open)) m.rock[i] = same ? (e ? e.kind : ROCK) : WATER;
    }
  if (def.forma === 'isola')
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        if (Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) > N * 0.5 + Math.sin(x * 0.5 + y * 0.3)) m.rock[y * N + x] = WATER;

  // varchi e ponti: al centro del confine, dove è più lontano dalle altre zone
  const doors = [];
  for (const e of edges) {
    if (!e.pass || e.open) continue;
    let best = -1,
      bs = -1;
    for (const i of e.cells) {
      const x = i % N,
        y = (i / N) | 0,
        s = Math.min(third[i], x - 4, y - 4, N - 4 - x, N - 4 - y, 9) + r() * 3;
      if (s > bs) {
        bs = s;
        best = i;
      }
    }
    const x = (best % N) + 0.5,
      y = Math.floor(best / N) + 0.5,
      an = Math.atan2(Z[e.b].y - Z[e.a].y, Z[e.b].x - Z[e.a].x),
      ux = Math.cos(an),
      uy = Math.sin(an),
      water = e.kind === WATER,
      w = water ? 2.6 : 2.9,
      half = wide + (water ? 3 : 2.2);
    if (water) m.bridges.push({ x, y, an, len: half * 2, w });
    doors.push({ x, y });
    for (let Y = 0; Y < N; Y++)
      for (let X = 0; X < N; X++) {
        const al = Math.abs((X + 0.5 - x) * ux + (Y + 0.5 - y) * uy),
          ac = Math.abs((X + 0.5 - x) * uy - (Y + 0.5 - y) * ux);
        if (al > half + 1.5 || ac > w + 0.5) continue;
        const i = Y * N + X;
        m.noBuild[i] = 1;
        if (ac >= w) continue;
        if (al <= half && m.rock[i] === WATER) m.bridge[i] = water ? 1 : 0;
        m.rock[i] = 0;
      }
  }

  // spiazzi delle basi
  for (const k of home)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        if (Math.hypot(x + 0.5 - Z[k].x, y + 0.5 - Z[k].y) < 8 && !m.bridge[y * N + x]) m.rock[y * N + x] = 0;

  // alture: in zone senza base, con due rampe
  const free = [...Array(K).keys()].filter((k) => !home.includes(k)).sort((a, b) => dist(Z[a], { x: cx, y: cy }) - dist(Z[b], { x: cx, y: cy }));
  const high = [];
  for (const k of free) {
    if (high.length >= (def.alture || 0)) break;
    const near = Math.min(...Z.map((q, j) => (j === k ? 1e9 : dist(q, Z[k]) / 2)), Z[k].x, Z[k].y, N - Z[k].x, N - Z[k].y);
    const rad = Math.min(7.5, near - 6.5);
    if (rad < 3.8) continue;
    const d0 = doors.slice().sort((p, q) => dist(p, Z[k]) - dist(q, Z[k]));
    const a0 = Math.atan2(d0[0].y - Z[k].y, d0[0].x - Z[k].x);
    hill(m, N, Z[k], rad, [a0, a0 + Math.PI * (0.75 + r() * 0.5)]);
    high.push(k);
  }
  // sassi, boschetti e stagni sparsi
  const kinds = def.sassi || [ROCK, WOOD];
  for (let n = 0, tries = 0; n < (def.quanti ?? K) && tries < 400; tries++) {
    const p = { x: 5 + r() * (N - 10), y: 5 + r() * (N - 10) },
      rad = 1.3 + r() * 1.6;
    if (home.some((k) => dist(p, Z[k]) < 14) || doors.some((d) => dist(p, d) < 9)) continue;
    let ok = true;
    const cells = [];
    for (let y = Math.floor(p.y - 7); y <= p.y + 7; y++)
      for (let x = Math.floor(p.x - 7); x <= p.x + 7; x++) {
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y),
          i = y * N + x;
        if (d < rad + 3.4 && (m.rock[i] || m.hgt[i] || m.noBuild[i])) ok = false;
        if (d < rad + Math.sin(x * 2.1 + y) * 0.4) cells.push(i);
      }
    if (!ok) continue;
    const kind = pick(kinds);
    for (const i of cells) m.rock[i] = kind;
    n++;
  }
  return { homes: home.map((k) => Z[k]), doors };
}

// altopiano rotondo con le sue rampe
function hill(m, N, c, r, ramps) {
  const H = 2,
    L = 6.5;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        d = Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) - r;
      if (d >= 1.4) continue;
      m.hgt[i] = d < 0.2 ? H : 0;
      m.rock[i] = d < -0.8 ? 0 : CLIFF;
    }
  for (const an of ramps) {
    const ux = Math.cos(an),
      uy = Math.sin(an);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x,
          al = (x + 0.5 - c.x) * ux + (y + 0.5 - c.y) * uy - (r - 1.6),
          ac = Math.abs((x + 0.5 - c.x) * uy - (y + 0.5 - c.y) * ux);
        if (al < 0 || al > L + 1.5 || ac > 4) continue;
        const h = H * Math.max(0, Math.min(1, 1 - (al - 0.8) / (L - 1.6)));
        if (ac <= 2.7) {
          m.hgt[i] = al < 0.8 ? H : h;
          m.rock[i] = 0;
          m.noBuild[i] = 1;
        } else if (al > 1.6 && al < L - 1.5 && Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) >= r - 0.8) {
          m.rock[i] = CLIFF;
          m.hgt[i] = h * 0.5;
        }
      }
  }
}

// ---------------------------------------------------------------- cobalto
function putField(m, N, p, rx, ry, rot, total) {
  const id = m.fields.length,
    f = { id, x: p.x, y: p.y, cells: [], total: 0 },
    c = Math.cos(rot),
    s = Math.sin(rot);
  for (let y = Math.floor(p.y - rx - 1); y <= p.y + rx + 1; y++)
    for (let x = Math.floor(p.x - rx - 1); x <= p.x + rx + 1; x++) {
      if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue;
      const a = ((x + 0.5 - p.x) * c + (y + 0.5 - p.y) * s) / rx,
        b = (-(x + 0.5 - p.x) * s + (y + 0.5 - p.y) * c) / ry,
        i = y * N + x;
      if (a * a + b * b > 1 || m.rock[i] || m.crystal[i]) continue;
      f.cells.push(i);
    }
  // RICH: con l'albero dei potenziamenti le partite costano di più e il cobalto deve bastare
  const per = Math.max(10, Math.round((total * RICH) / f.cells.length / 10) * 10);
  for (const i of f.cells) {
    m.crystal[i] = per;
    m.fieldOf[i] = id;
    f.total += per;
  }
  m.fields.push(f);
}
// terreno libero e piano attorno a un punto
function clear(m, N, p, r) {
  const h = m.hgt[Math.floor(p.y) * N + Math.floor(p.x)];
  for (let y = Math.floor(p.y - r); y <= p.y + r; y++)
    for (let x = Math.floor(p.x - r); x <= p.x + r; x++) {
      if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > r) continue;
      if (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) return false;
      const i = y * N + x;
      if (m.rock[i] || m.noBuild[i] || Math.abs(m.hgt[i] - h) > 0.1) return false;
    }
  return true;
}
// Sceglie dove mettere il cobalto e quanto. homes: i centri di comando.
export function placeCobalt(m, N, homes, seed, opts = {}) {
  const r = rngOf(seed * 7919 + 13),
    T = homes.length,
    walk = homes.map((h) => walkFrom(m, N, h.x, h.y));
  const at = (d, p) => d[Math.floor(p.y) * N + Math.floor(p.x)];
  // miniera di casa: accanto alla base, da un lato qualsiasi, con la raffineria in mezzo
  const own = homes.map((h) => {
    for (let k = 0; k < 200; k++) {
      const a = r() * Math.PI * 2,
        R = 9.6 + k * 0.01,
        p = { x: h.x + Math.cos(a) * R, y: h.y + Math.sin(a) * R, a };
      const q = { x: h.x + Math.cos(a) * 5.4, y: h.y + Math.sin(a) * 5.4 };
      if (clear(m, N, p, k < 120 ? 3.6 : 2.6) && clear(m, N, q, 2.3) && at(walk[homes.indexOf(h)], p) >= 0) return p;
    }
    return null;
  });
  if (own.includes(null)) return null;
  // luoghi possibili per le altre: ovunque ci sia posto, bordi, angoli e alture compresi
  const spots = [];
  for (let k = 0; k < 900 && spots.length < 90; k++) {
    const p = { x: 4.5 + r() * (N - 9), y: 4.5 + r() * (N - 9) };
    if (!clear(m, N, p, 3.4)) continue;
    p.d = walk.map((w) => at(w, p));
    if (p.d.some((d) => d < 17) || own.some((o) => dist(o, p) < 13)) continue;
    spots.push(p);
  }
  const want = opts.miniere || 3 * T;
  let best = null,
    bs = 1e9;
  for (let k = 0; k < 140; k++) {
    const set = [];
    for (let n = 0; n < 60 && set.length < want; n++) {
      const p = spots[Math.floor(r() * spots.length)];
      if (p && set.every((q) => dist(p, q) > 13)) set.push({ ...p, amt: [1500, 2200, 3000, 3000, 4200][Math.floor(r() * 5)] });
    }
    if (set.length < Math.min(want, T + 1)) continue;
    // ricchezza alla portata di ciascuno e strada per la prima miniera fuori casa
    const worth = homes.map((_, t) => set.reduce((s, p) => s + p.amt * Math.exp(-p.d[t] / (N * 0.45)), 0)),
      first = homes.map((_, t) => Math.min(...set.map((p) => p.d[t])));
    const bad = Math.max(...worth) / Math.min(...worth) - 1 + (Math.max(...first) / Math.min(...first) - 1) * 0.6 + (want - set.length) * 0.3;
    if (bad < bs) {
      bs = bad;
      best = set;
    }
    if (bad < 0.12) break;
  }
  if (!best || bs > 0.9) return null;
  own.forEach((p) => putField(m, N, p, 3.2, 1.7, p.a + Math.PI / 2, opts.casa || 2600));
  for (const p of best) putField(m, N, p, 2.3 + p.amt / 2600, 1.6 + p.amt / 5200, r() * 3.2, p.amt);
  return { refs: own.map((p, t) => ({ gx: Math.round(homes[t].x + Math.cos(p.a) * 5.4 - 1.5), gy: Math.round(homes[t].y + Math.sin(p.a) * 5.4 - 1.5) })), bad: bs };
}

// ---------------------------------------------------------------- mappa completa
const cache = {}; // seme del terreno buono per ogni mappa: si cerca una volta sola
export function generate(id, def, N, blank, seed) {
  for (let k = cache[id] || 0; k < 400; k++) {
    const m = blank(),
      t = terrain(def, N, m, def.seme * 1000 + k);
    if (!t) continue;
    const walk = walkFrom(m, N, t.homes[0].x, t.homes[0].y);
    const d = t.homes.slice(1).map((h) => walk[Math.floor(h.y) * N + Math.floor(h.x)]);
    if (d.some((v) => v < 0)) continue;
    // a tre basi: nessuna molto più vicina delle altre
    if (t.homes.length > 2) {
      const w1 = walkFrom(m, N, t.homes[1].x, t.homes[1].y);
      d.push(w1[Math.floor(t.homes[2].y) * N + Math.floor(t.homes[2].x)]);
      if (Math.max(...d) > Math.min(...d) * 1.6) continue;
    }
    m.detour = d[0] / dist(t.homes[0], t.homes[1]);
    if (m.detour < (def.giro || 1)) continue;
    // il terreno va bene se ci sta anche il cobalto: si prova con un seme fisso, poi con quello della partita
    if (cache[id] === undefined) {
      let good = 0;
      for (let s = 1; s <= 6; s++) if (placeCobalt({ ...m, crystal: m.crystal.slice(), fieldOf: m.fieldOf.slice(), fields: [] }, N, t.homes, s, def)) good++;
      if (good < 6) continue;
      cache[id] = k;
    }
    // le basi cambiano di posto da una partita all'altra
    const turn = seed % t.homes.length,
      homes = t.homes.map((_, i) => t.homes[(i + turn) % t.homes.length]);
    let c = null;
    for (let s = 0; s < 40 && !c; s++) c = placeCobalt(m, N, homes, seed + s * 1009, def);
    if (!c) continue;
    m.bases = homes.map((h) => ({ gx: Math.round(h.x - 2), gy: Math.round(h.y - 2) }));
    m.refs = c.refs;
    m.doors = t.doors;
    m.reach = walk.map((d) => (d >= 0 ? 1 : 0)); // celle raggiungibili a piedi
    m.bad = c.bad;
    return m;
  }
  throw new Error('mappa impossibile: ' + id);
}
