// Progetto Mech - il disegnatore delle mappe dal quarto livello in poi.
// Una mappa è un insieme di zone separate da barriere vere (fiumi, creste, boschi): da una zona all'altra si
// passa solo dai varchi e dai ponti, e la strada a piedi può essere molto più lunga della linea d'aria.
// Ci sono due modi di comporla:
//  - campagna: un disegno preciso (def.piano, scritto in mappe.js) dice dove sta ogni zona, quali passaggi ha e quanto
//    cobalto; a ogni partita cambiano solo l'orientamento, chi parte dove e il punto esatto delle miniere;
//  - campo libero (multigiocatore): zone e passaggi nascono dal seme, ogni volta diversi.
// In tutti e due tutte le squadre hanno a portata, contando la strada, più o meno la stessa ricchezza.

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
    K = def.piano ? def.piano.zones.length : def.zone;
  const pick = (a) => a[Math.floor(r() * a.length)];
  // centri delle zone, ben sparsi
  const L = def.piano,
    Z = L ? L.zones.map((z) => ({ x: 7 + z.u * (N - 14), y: 7 + z.v * (N - 14) })) : [];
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
  const edges = [...E.values()].filter((e) => e.cells.length >= (L ? 7 : 9));

  // basi: zone lontane fra loro ma non per forza opposte
  const far = def.lontane || (T > 3 ? 0.38 : 0.5);
  const sets = [];
  const grow = (s) => {
    if (s.length === T) {
      sets.push(s);
      return;
    }
    for (let k = s.length ? s[s.length - 1] + 1 : 0; k < K; k++) if (s.every((q) => dist(Z[q], Z[k]) > N * far)) grow([...s, k]);
  };
  if (!L) grow([]);
  // campo libero in due: ognuno nella sua metà (divisa in un verso o nell'altro), a qualunque distanza dai bordi, ma mai
  // in due posti che si corrispondono girando o specchiando la mappa: sapere dov'è la propria base non dice dov'è l'altra
  if (def.libera) {
    const C = N / 2,
      twin = (a, b) =>
        [[N - a.x, N - a.y], [N - a.x, a.y], [a.x, N - a.y]].some(([x, y]) => Math.hypot(b.x - x, b.y - y) < N * 0.14),
      split = (a, b) => (a.x - C) * (b.x - C) < 0 || (a.y - C) * (b.y - C) < 0;
    for (let i = sets.length; i--; ) {
      const h = sets[i].map((k) => Z[k]);
      if (h.some((a, p) => h.some((b, q) => q > p && (T === 2 ? twin(a, b) || !split(a, b) : Math.hypot(N - a.x - b.x, N - a.y - b.y) < N * 0.1)))) sets.splice(i, 1);
    }
  }
  if (!L && !sets.length) return null;
  const home = L ? L.homes : pick(sets);
  // due contro due: gli alleati sono i vicini di casa (le prime due basi, poi le altre due)
  if (T === 4 && !L) {
    const near = [1, 2, 3].sort((a, b) => {
      const w = (k) => {
        const o = [1, 2, 3].filter((q) => q !== k);
        return dist(Z[home[0]], Z[home[k]]) + dist(Z[home[o[0]]], Z[home[o[1]]]);
      };
      return w(a) - w(b);
    })[0];
    home.splice(0, 4, home[0], home[near], ...home.filter((_, i) => i && i !== near));
  }

  // terre: si allargano dalle basi una zona alla volta; fra una terra e l'altra c'è acqua
  const G = L ? 1 : Math.min(def.gruppi || 1, K),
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
  // mappa disegnata: ogni confine è deciso, uno per uno
  if (L) {
    for (const e of edges) {
      const q = L.links[e.a * 100 + e.b] || {};
      e.kind = q.kind || L.full[e.a] || L.full[e.b] || L.wall;
      e.pass = !!q.pass;
      e.open = !!q.open;
      e.w = q.w;
      q.found = true;
    }
    const lost = Object.values(L.links).filter((q) => !q.found);
    if (lost.length) throw new Error('confini che non si toccano: ' + lost.map((q) => q.name).join(' '));
  }
  if (!L) for (const e of tree(dry, byZone, K)) e.pass = true;
  for (const e of L ? [] : dry) {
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
  if (tree(L ? edges.filter((e) => e.pass) : [...dry.filter((e) => e.pass), ...bridges], byZone, K).length !== K - 1 - (L ? Object.keys(L.full).length : 0)) {
    if (L) throw new Error('zone isolate');
    return null;
  }

  // barriere sul terreno
  const wide = def.spessore || 2.1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        e = E.get(Math.min(zone[i], second[i]) * 100 + Math.max(zone[i], second[i]));
      const same = L ? !e || e.kind !== WATER : land[zone[i]] === land[second[i]];
      const w = same ? wide + Math.sin(x * 0.7 + y * 0.4) * 0.5 : wide + 0.7 + Math.sin(x * 0.4 - y * 0.3) * 0.4;
      if (edge[i] < w && !(e && e.open)) m.rock[i] = same ? (e ? e.kind : L ? L.wall : ROCK) : WATER;
    }
  // zone tutte piene: laghi e massicci
  if (L) for (let i = 0; i < N * N; i++) if (L.full[zone[i]]) m.rock[i] = L.full[zone[i]];
  if (def.forma === 'isola')
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        if (Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) > N * 0.5 + Math.sin(x * 0.5 + y * 0.3)) m.rock[y * N + x] = WATER;

  // varchi e ponti: al centro del confine, dove è più lontano dalle altre zone
  const doors = [];
  const joined = (a, b) => {
    const q = [],
      seen = new Uint8Array(N * N),
      c = Z[a],
      g = Z[b];
    // dal centro di una zona al centro dell'altra senza uscire dalle due
    for (let i = 0; i < N * N; i++) if (zone[i] === a && !m.rock[i] && Math.hypot((i % N) - c.x, Math.floor(i / N) - c.y) < 3) (seen[i] = 1), q.push(i);
    while (q.length) {
      const i = q.pop();
      if (zone[i] === b && Math.hypot((i % N) - g.x, Math.floor(i / N) - g.y) < 3) return true;
      for (const j of [i % N ? i - 1 : -1, (i + 1) % N ? i + 1 : -1, i - N, i + N])
        if (j >= 0 && j < N * N && !seen[j] && !m.rock[j] && (zone[j] === a || zone[j] === b)) (seen[j] = 1), q.push(j);
    }
    return false;
  };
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
      w = e.w || (water ? 2.6 : 2.9);
    let half = wide + (water ? 3 : 2.2);
    doors.push({ x, y });
    // se il confine è storto il varco può non bucarlo tutto: si allunga finché le due zone comunicano davvero
    for (let tries = 0; tries < 5; tries++, half += 1.2) {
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
      if (joined(e.a, e.b)) break;
    }
    if (water) m.bridges.push({ x, y, an, len: half * 2, w });
  }

  // spiazzi delle basi
  for (const k of home)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        if (Math.hypot(x + 0.5 - Z[k].x, y + 0.5 - Z[k].y) < (L ? 6.3 : def.libera ? 10 : 8) && !m.bridge[y * N + x]) m.rock[y * N + x] = 0;

  // alture: in zone senza base, con due rampe
  const free = L ? L.high : [...Array(K).keys()].filter((k) => !home.includes(k)).sort((a, b) => dist(Z[a], { x: cx, y: cy }) - dist(Z[b], { x: cx, y: cy }));
  const high = [];
  for (const k of free) {
    if (!L && high.length >= (def.alture || 0)) break;
    const near = Math.min(...Z.map((q, j) => (j === k ? 1e9 : dist(q, Z[k]) / 2)), Z[k].x, Z[k].y, N - Z[k].x, N - Z[k].y);
    const rad = Math.min(7.5, L ? Math.max(4.7, near - 5) : near - 6.5);
    if (rad < 3.8) continue;
    const d0 = doors.slice().sort((p, q) => dist(p, Z[k]) - dist(q, Z[k]));
    const a0 = d0.length ? Math.atan2(d0[0].y - Z[k].y, d0[0].x - Z[k].x) : Math.atan2(cy - Z[k].y, cx - Z[k].x) + 0.6;
    let a1 = a0 + Math.PI * (0.75 + r() * 0.5);
    if (L) {
      // le rampe guardano i passaggi della zona: la seconda verso quello più opposto alla prima
      const turn = (d) => Math.abs(Math.atan2(Math.sin(d), Math.cos(d))),
        near = doors.filter((d) => dist(d, Z[k]) < 17).map((d) => Math.atan2(d.y - Z[k].y, d.x - Z[k].x)).sort((p, q) => turn(q - a0) - turn(p - a0));
      if (near.length > 1 && turn(near[0] - a0) > 1) a1 = near[0];
    }
    hill(m, N, Z[k], rad, [a0, a1]);
    high.push(k);
  }
  // sassi, boschetti e stagni sparsi
  const kinds = def.sassi || [ROCK, WOOD];
  for (let n = 0, tries = 0; n < (def.quanti ?? (L ? K / 2 : K)) && tries < 400; tries++) {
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
  return { homes: home.map((k) => Z[k]), doors, zone, Z };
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
// MORE: una volta e mezza il cobalto del disegno, così la partita non la decide la fine delle risorse e anche chi perde un esercito può rifarlo:
// una miniera in più per ogni base, più o meno alla stessa distanza da casa, e tutte le altre più ricche fino al totale voluto.
const MORE = 1.5;
// twin: mappa simmetrica (le prime tre), la seconda miniera nuova è lo specchio della prima.
export function enrich(m, N, homes, seed, twin) {
  const r = rngOf(seed * 6101 + 29),
    T = homes.length,
    sum = (fs) => fs.reduce((a, f) => a + f.total, 0),
    old = sum(m.fields),
    walk = homes.map((h) => walkFrom(m, N, h.x, h.y)),
    near = homes.map(() => []);
  for (let k = 0; k < 2500; k++) {
    const p = { x: 4.5 + r() * (N - 9), y: 4.5 + r() * (N - 9) };
    if (!clear(m, N, p, 3.2) || m.fields.some((f) => dist(f, p) < 9)) continue;
    const d = walk.map((w) => w[Math.floor(p.y) * N + Math.floor(p.x)]),
      t = d.indexOf(Math.min(...d));
    if (d[t] >= 17) near[t].push({ ...p, d: d[t] });
  }
  let best = null,
    bs = 0.3; // oltre questo scarto non è più pari: meglio solo miniere più ricche
  if (near.every((q) => q.length))
    for (let k = 0; k < 400; k++) {
      const set = near.map((q) => q[Math.floor(r() * q.length)]);
      if (twin) set[1] = { ...set[0], x: N - set[0].x, y: N - set[0].y };
      if (set.some((p, i) => set.some((q, j) => j > i && dist(p, q) < 9))) continue;
      const ds = set.map((p) => p.d),
        bad = Math.max(...ds) / Math.min(...ds) - 1;
      if (bad < bs) {
        bs = bad;
        best = set;
      }
      if (bad < 0.06) break;
    }
  const amt = (old / T) * 0.18;
  const turn = r() * 3.2;
  if (best) for (const p of best) putField(m, N, p, 3, 2, twin ? turn : r() * 3.2, amt / RICH);
  const first = best ? m.fields.slice(0, -T) : m.fields,
    more = ((MORE + 1) * old - sum(m.fields)) / old; // il totale, meno ciò che sta già nelle miniere nuove
  for (const f of first) {
    const per = Math.round((m.crystal[f.cells[0]] * more) / 10) * 10;
    for (const i of f.cells) m.crystal[i] = per;
    f.total = per * f.cells.length;
  }
}
// Sceglie dove mettere il cobalto e quanto. homes: i centri di comando.
export function placeCobalt(m, N, homes, seed, opts = {}, land) {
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
  const worthOf = (set) => homes.map((_, t) => set.reduce((s, p) => s + p.amt * Math.exp(-p.d[t] / (N * 0.45)), 0));
  if (opts.piano) {
    // miniere decise dal disegno: ogni zona la sua. Dentro la zona il punto esatto cambia, e quelle
    // facoltative compaiono in metà delle partite
    const sites = [];
    for (const o of opts.piano.ore) {
      const c = land.Z[o.z];
      let best = null,
        bd = 1e9;
      for (let k = 0; k < 260; k++) {
        const R = 2 + (k / 260) * 13,
          a = r() * 6.283,
          q = Math.sqrt(r()) * R,
          p = { x: c.x + Math.cos(a) * q, y: c.y + Math.sin(a) * q };
        if (p.x < 5 || p.y < 5 || p.x > N - 5 || p.y > N - 5 || land.zone[Math.floor(p.y) * N + Math.floor(p.x)] !== o.z || !clear(m, N, p, 3.4)) continue;
        if (own.some((w) => dist(w, p) < 9) || sites.some((w) => dist(w, p) < 9)) continue;
        const d = r() * 3 + k / 90;
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (!best) return null;
      best.d = walk.map((w) => at(w, best));
      if (best.d.some((d) => d < 0)) return null;
      sites.push({ ...best, amt: o.amt, may: o.may, g: o.g });
    }
    const on = {}; // le gemelle compaiono insieme, così nessuno è favorito
    for (const p of sites) if (p.may && on[p.g] === undefined) on[p.g] = r() < 0.5;
    const set = sites.filter((p) => !p.may || on[p.g]),
      w = worthOf(set);
    return finish(set, Math.max(...w) / Math.min(...w) - 1);
  }
  function finish(best, bs) {
    own.forEach((p) => putField(m, N, p, 3.2, 1.7, p.a + Math.PI / 2, opts.casa || 2600));
    for (const p of best) putField(m, N, p, 2.3 + p.amt / 2600, 1.6 + p.amt / 5200, r() * 3.2, p.amt);
    return { refs: own.map((p, t) => ({ gx: Math.round(homes[t].x + Math.cos(p.a) * 5.4 - 1.5), gy: Math.round(homes[t].y + Math.sin(p.a) * 5.4 - 1.5) })), bad: bs };
  }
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
    // si pareggia: un po' più ricche le miniere vicine a chi ha di meno, un po' più povere quelle di chi ha di più
    let worth = worthOf(set);
    for (let q = 0; q < 8 && Math.max(...worth) > Math.min(...worth) * 1.1; q++) {
      const lo = worth.indexOf(Math.min(...worth)),
        hi = worth.indexOf(Math.max(...worth)),
        lean = (p) => p.d[lo] - p.d[hi];
      const a = set.reduce((x, y) => (lean(y) < lean(x) ? y : x)),
        b = set.reduce((x, y) => (lean(y) > lean(x) ? y : x));
      a.amt = Math.min(4800, Math.round(a.amt * 1.25));
      b.amt = Math.max(1200, Math.round(b.amt * 0.8));
      worth = worthOf(set);
    }
    const first = homes.map((_, t) => Math.min(...set.map((p) => p.d[t])));
    const bad = Math.max(...worth) / Math.min(...worth) - 1 + (Math.max(...first) / Math.min(...first) - 1) * 0.6 + (want - set.length) * 0.08;
    if (bad < bs) {
      bs = bad;
      best = set;
    }
    if (bad < 0.12) break;
  }
  if (!best || bs > 0.9) return null;
  return finish(best, bs);
}

// ---------------------------------------------------------------- mappa completa
// Come si scambiano i posti le squadre: a coppie quando si gioca due contro due (gli alleati restano vicini).
const SWAPS = {
  2: [[0, 1], [1, 0]],
  3: [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1]],
  4: [[0, 1, 2, 3], [1, 0, 3, 2], [2, 3, 0, 1], [3, 2, 1, 0]],
};
// Gira o specchia la mappa finita: il disegno è lo stesso ma si guarda da un altro lato, così non si impara a memoria.
function turnMap(m, N, t, k) {
  if (!k) return t;
  const at = (x, y) => {
      if (k & 1) x = N - x;
      if (k & 2) y = N - y;
      return k & 4 ? [y, x] : [x, y];
    },
    cells = (a) => {
      const o = a.slice();
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const [X, Y] = at(x + 0.5, y + 0.5);
          o[Math.floor(Y) * N + Math.floor(X)] = a[y * N + x];
        }
      return o;
    },
    spot = (p) => {
      const [x, y] = at(p.x, p.y);
      return { ...p, x, y };
    };
  for (const q of ['rock', 'noBuild', 'bridge', 'hgt']) m[q] = cells(m[q]);
  m.bridges = m.bridges.map((b) => {
    const [x0, y0] = at(b.x, b.y),
      [x1, y1] = at(b.x + Math.cos(b.an), b.y + Math.sin(b.an));
    return { ...b, x: x0, y: y0, an: Math.atan2(y1 - y0, x1 - x0) };
  });
  return { homes: t.homes.map(spot), doors: t.doors.map(spot), Z: t.Z.map(spot), zone: cells(t.zone) };
}
const cache = {}; // seme del terreno buono per ogni mappa: si cerca una volta sola
export function generate(id, def, N, blank, seed) {
  if (def.piano) {
    const m = blank(),
      t = turnMap(m, N, terrain({ ...def, basi: def.piano.homes.length }, N, m, def.seme || 1), seed % 8),
      set = SWAPS[t.homes.length],
      homes = set[Math.floor(seed / 8) % set.length].map((k) => t.homes[k]);
    let c = null;
    for (let s = 0; s < 60 && !c; s++) c = placeCobalt(m, N, homes, seed + s * 1009, def, t);
    if (!c) throw new Error('cobalto senza posto: ' + id);
    return finishMap(m, N, t, homes, c);
  }
  for (let k = cache[id] || 0; k < 400; k++) {
    const m = blank(),
      t = terrain(def, N, m, def.seme * 1000 + k);
    if (!t) continue;
    const far = t.homes.map((h) => walkFrom(m, N, h.x, h.y)),
      d = [];
    t.homes.forEach((h, i) => t.homes.forEach((g, j) => j > i && d.push(far[i][Math.floor(g.y) * N + Math.floor(g.x)])));
    if (d.some((v) => v < 0)) continue;
    // con più di due basi: ognuna ha il nemico più vicino a una distanza simile
    if (t.homes.length > 2) {
      const near = far.map((w, i) => Math.min(...t.homes.map((g, j) => (j === i ? 1e9 : w[Math.floor(g.y) * N + Math.floor(g.x)]))));
      if (Math.max(...near) > Math.min(...near) * (1.5 + k * 0.01)) continue; // più si cerca, più ci si accontenta
    }
    m.detour = d[0] / dist(t.homes[0], t.homes[1]);
    if (m.detour < (def.giro || 1) - k * 0.005) continue;
    // il terreno va bene se ci sta anche il cobalto: si prova con un seme fisso, poi con quello della partita
    if (cache[id] === undefined) {
      let good = 0;
      const tries = def.libera ? 1 : 6; // campo libero: serve una volta sola
      for (let s = 1; s <= tries; s++) if (placeCobalt({ ...m, crystal: m.crystal.slice(), fieldOf: m.fieldOf.slice(), fields: [] }, N, t.homes, s, def)) good++;
      if (good < tries) continue;
      cache[id] = k;
    }
    // le basi cambiano di posto da una partita all'altra
    const set = SWAPS[t.homes.length],
      homes = set[seed % set.length].map((q) => t.homes[q]);
    let c = null;
    for (let s = 0; s < 40 && !c; s++) c = placeCobalt(m, N, homes, seed + s * 1009, def);
    if (!c) continue;
    return finishMap(m, N, t, homes, c);
  }
  throw new Error('mappa impossibile: ' + id);
}
function finishMap(m, N, t, homes, c) {
  m.bases = homes.map((h) => ({ gx: Math.round(h.x - 2), gy: Math.round(h.y - 2) }));
  m.refs = c.refs;
  m.doors = t.doors;
  m.areas = { homes: t.homes, Z: t.Z, zone: t.zone }; // per i terreni speciali (zone.js)
  m.reach = walkFrom(m, N, t.homes[0].x, t.homes[0].y).map((d) => (d >= 0 ? 1 : 0)); // celle raggiungibili a piedi
  m.bad = c.bad;
  return m;
}
