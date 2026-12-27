// Progetto Mech - le mappe.
// Ogni mappa è simmetrica rispetto al centro (ruotata di mezzo giro), quindi è uguale per le due squadre.
// Nessuna dipendenza da grafica o pagina.

import { MORE_MAPS } from './mappe.js';

// Lato della mappa in celle. Ogni mappa ha il suo: buildMap() lo imposta, e chi importa N vede sempre quello attuale.
export let N = 72;
export const N_MAX = 120;
export function setSize(n) {
  N = n;
}
// che cosa blocca il passaggio in una cella (m.rock): roccia, alberi, acqua, parete di un altopiano
export const ROCK = 1,
  WOOD = 2,
  WATER = 3,
  CLIFF = 4;
export const HILL = 2; // altezza degli altipiani

// Coordinate "di schermo": u corre da una base all'altra, v di traverso (positivo = in alto sullo schermo).
const uv = (u, v) => [u + v / 2, u - v / 2];

function blank() {
  return {
    rock: new Uint8Array(N * N),
    crystal: new Int16Array(N * N),
    fieldOf: new Int8Array(N * N).fill(-1),
    noBuild: new Uint8Array(N * N),
    bridge: new Uint8Array(N * N), // celle di ponte
    hgt: new Float32Array(N * N), // altezza del terreno
    bridges: [],
    fields: [],
  };
}

function disc(arr, cx, cy, r, val = 1) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const dx = x + 0.5 - cx,
        dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) arr[y * N + x] = val;
    }
  }
}

// Cresta di roccia fra due punti (u, v), disegnata insieme alla sua gemella dall'altra parte.
function ridge(m, a, b, r) {
  const [x1, y1] = uv(a[0], a[1]),
    [x2, y2] = uv(b[0], b[1]);
  const len = Math.hypot(x2 - x1, y2 - y1),
    n = Math.max(1, Math.ceil(len / 0.7));
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      x = x1 + (x2 - x1) * t,
      y = y1 + (y2 - y1) * t;
    const rr = r * (0.8 + 0.35 * Math.abs(Math.sin(i * 1.7 + a[0])));
    disc(m.rock, x, y, rr);
    disc(m.rock, N - x, N - y, rr);
  }
}

// Campo di cristalli a forma di ellisse, con il suo gemello. Al centro esatto il campo è uno solo.
function field(m, cx, cy, rx, ry, rot, perCell, single) {
  const central = single || Math.abs(cx - N / 2) < 0.01 && Math.abs(cy - N / 2) < 0.01;
  for (const mirror of [false, true]) {
    const id = m.fields.length;
    const f = { id, x: mirror ? N - cx : cx, y: mirror ? N - cy : cy, cells: [], total: 0 };
    const c = Math.cos(rot),
      s = Math.sin(rot);
    const R = Math.ceil(Math.max(rx, ry)) + 1;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const px = dx + 0.5 - (cx % 1),
          py = dy + 0.5 - (cy % 1);
        const a = (px * c + py * s) / rx,
          b = (-px * s + py * c) / ry;
        if (a * a + b * b > 1) continue;
        let x = Math.floor(cx) + dx,
          y = Math.floor(cy) + dy;
        if (mirror) {
          x = N - 1 - x;
          y = N - 1 - y;
        }
        if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue;
        const i = y * N + x;
        if (m.rock[i] || m.crystal[i]) continue;
        m.crystal[i] = perCell;
        m.fieldOf[i] = id;
        f.cells.push(i);
        f.total += perCell;
      }
    }
    m.fields.push(f);
    if (central) break;
  }
}

// campo senza gemello (mappe a più di due basi)
const lone = (m, cx, cy, rx, ry, rot, amt) => field(m, cx, cy, rx, ry, rot, amt, true);

const bases = () => [
  { gx: 8, gy: 8 },
  { gx: N - 12, gy: N - 12 },
];
const refs = () => [
  { gx: 14, gy: 9 },
  { gx: N - 17, gy: N - 12 },
];

// ---------------------------------------------------------------- 1. Altopiano: aperta, due strade
function altopiano() {
  const m = blank();
  // il massiccio centrale divide il campo in una strada alta e una bassa
  ridge(m, [29.5, 0], [36, 0], 4.2);
  ridge(m, [32, 5], [36, 9], 2.6);
  ridge(m, [32, -5], [36, -9], 2.6);
  // qualche masso di riparo lungo le due strade e ai lati delle basi
  ridge(m, [27, 30], [28.5, 33], 1.7);
  ridge(m, [27, -30], [28.5, -33], 1.7);
  ridge(m, [22, 20], [23.5, 22], 1.4);
  ridge(m, [22, -20], [23.5, -22], 1.4);
  ridge(m, [36, 44], [36, 47], 1.6);
  field(m, 19.5, 7.5, 3.2, 1.7, 0.5, 160); // campi di casa
  field(m, 9.5, 25.5, 2.6, 1.7, 1.2, 170); // seconda miniera, dietro la base
  field(m, 48, 24, 3.4, 2.0, -0.78, 210); // un campo conteso a metà di ogni strada
  return m;
}

// ---------------------------------------------------------------- 2. Canyon: un muro con tre passaggi stretti
function canyon() {
  const m = blank();
  const gaps = [0, 21, -21]; // posizione dei passaggi lungo il muro
  for (let t = -36; t <= 36; t += 0.5) {
    let open = false;
    for (const g of gaps) if (Math.abs(t - g) < 2.6) open = true;
    if (open) continue;
    const r = 2.3 + 0.7 * Math.abs(Math.sin(t * 0.9));
    disc(m.rock, 36 + t, 36 - t, r);
  }
  for (const g of gaps) {
    // i passaggi restano liberi: niente edifici che li chiudano
    for (let k = -5; k <= 5; k++) disc(m.noBuild, 36 + g + k * 0.7, 36 - g + k * 0.7, 3.4);
  }
  // speroni che stringono l'accesso ai passaggi laterali
  ridge(m, [25, 34], [26.5, 37], 1.5);
  ridge(m, [27, -30], [29, -33], 1.5);
  ridge(m, [22, 6], [23.5, 8], 1.3);
  ridge(m, [22, -6], [23.5, -8], 1.3);
  field(m, 19.5, 7.5, 3.0, 1.6, 0.5, 150); // campi di casa
  field(m, 30.5, 27.5, 3.0, 1.8, -0.78, 210); // davanti al passaggio centrale
  field(m, 46.5, 17.5, 2.8, 1.8, 0.3, 200); // presso il passaggio laterale
  return m;
}

// ---------------------------------------------------------------- 3. Cuore di cobalto: il centro decide
function cuore() {
  const m = blank();
  // archi di roccia attorno al grande campo centrale, con quattro ingressi larghi
  for (let a = 0; a < Math.PI; a += 0.05) {
    const q = ((a + 0.2) % (Math.PI / 2)) / (Math.PI / 2);
    if (q < 0.42) continue;
    const r = 1.5 + 0.5 * Math.abs(Math.sin(a * 5));
    const x = 36 + Math.cos(a) * 14.5,
      y = 36 + Math.sin(a) * 14.5;
    disc(m.rock, x, y, r);
    disc(m.rock, N - x, N - y, r);
  }
  ridge(m, [17, 9], [18, 12], 1.4);
  ridge(m, [17, -9], [18, -12], 1.4);
  ridge(m, [36, 50], [36, 54], 1.8);
  field(m, 19.5, 7.5, 2.6, 1.5, 0.5, 150); // campi di casa poveri
  field(m, 36, 36, 5.4, 3.4, 0.78, 230); // il cuore
  return m;
}

// ---------------------------------------------------------------- mappe descritte a pezzi
// Le posizioni sono frazioni della mappa: u da 0 (base del giocatore) a 1 (base nemica), v di traverso da -1 a 1.
// Ogni pezzo ha il suo gemello dall'altra parte. Per una mappa nuova basta un elenco di pezzi in mappe.js.
const P = ([u, v]) => uv(u * N, v * N);
const segDist = (x, y, [x1, y1], [x2, y2]) => {
  const dx = x2 - x1,
    dy = y2 - y1,
    l2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2));
  return Math.hypot(x - x1 - dx * t, y - y1 - dy * t);
};
function each(fn) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fn(x + 0.5, y + 0.5, y * N + x);
}
// bordi irregolari, uguali per i due pezzi gemelli
function wob(x, y) {
  if (!TRI && (y > N / 2 || (y === N / 2 && x > N / 2))) {
    x = N - x;
    y = N - y;
  }
  return Math.sin(x * 0.9 + y * 0.35) * 0.5 + Math.sin(y * 0.8 - x * 0.5) * 0.5;
}
const twin = (p) => [N - p[0], N - p[1]];
// Mappe a tre basi: ogni pezzo ha due gemelli, girati di 120 e 240 gradi attorno al centro.
let TRI = false;
const rot = (p, deg) => {
  const c = Math.cos((deg * Math.PI) / 180),
    s = Math.sin((deg * Math.PI) / 180),
    x = p[0] - N / 2,
    y = p[1] - N / 2;
  return [N / 2 + x * c - y * s, N / 2 + x * s + y * c];
};
// tutte le copie di un punto o di una spezzata: [copia, gradi di cui è girata]
const copies = (pts) =>
  TRI ? [0, 120, 240].map((g) => [pts.map((p) => rot(p, g)), g]) : [[pts, 0], [pts.map(twin), 180]];

const PIECES = {
  // tratto di roccia, bosco o acqua lungo una spezzata: [tipo, punti, mezza larghezza]
  line(m, code, pts, r) {
    for (const [side] of copies(pts.map(P)))
      each((x, y, i) => {
        for (let k = 0; k + 1 < side.length; k++)
          if (segDist(x, y, side[k], side[k + 1]) < r + wob(x, y) * Math.min(0.7, r * 0.25)) m.rock[i] = code;
      });
  },
  blob(m, code, p, r, squash = 1) {
    for (const [[c], g] of copies([P(p)]))
      each((x, y, i) => {
        const [ex, ey] = g % 180 ? rot([N / 2 + x - c[0], N / 2 + y - c[1]], -g) : [N / 2 + x - c[0], N / 2 + y - c[1]];
        const a = ex - N / 2,
          b = ey - N / 2,
          al = (a + b) * Math.SQRT1_2,
          ac = ((a - b) * Math.SQRT1_2) / squash;
        if (Math.hypot(al, ac) < r + wob(x, y) * Math.min(0.9, r * 0.2)) m.rock[i] = code;
      });
  },
  // altopiano: attorno a un segmento, con rampe [punto sul bordo in gradi, 0 = verso la base nemica]
  hill(m, a, b, r, ramps) {
    const A = P(a),
      B = P(b);
    const own = Math.hypot(A[0] + B[0] - N, A[1] + B[1] - N) < 0.5; // al centro: è il gemello di se stesso
    if (own && !TRI) ramps = [...ramps, ...ramps.map(([deg, from]) => [deg + 180, from ? 0 : 1])];
    const make = (p, q, turn) => {
      each((x, y, i) => {
        const d = segDist(x, y, p, q) - r;
        if (d < 1.4) m.hgt[i] = Math.max(m.hgt[i], d < 0.2 ? HILL : 0);
        if (d < -0.8) {
          if (m.rock[i] !== ROCK) m.rock[i] = 0;
        } else if (d < 1.4) m.rock[i] = CLIFF;
      });
      for (const [deg, from] of ramps) {
        const o = from ? q : p,
          an = ((deg + turn) * Math.PI) / 180 + Math.PI / 4,
          ux = Math.cos(an),
          uy = Math.sin(an),
          L = 6.5;
        each((x, y, i) => {
          const al = (x - o[0]) * ux + (y - o[1]) * uy - (r - 1.6),
            ac = Math.abs((x - o[0]) * uy - (y - o[1]) * ux);
          if (al < 0 || al > L + 1.5 || ac > 4) return;
          const h = HILL * Math.max(0, Math.min(1, 1 - (al - 0.8) / (L - 1.6)));
          if (ac <= 2.7) {
            m.hgt[i] = al < 0.8 ? HILL : h;
            m.rock[i] = 0;
            m.noBuild[i] = 1;
          } else if (al > 1.6 && al < L - 1.5 && !(segDist(x, y, p, q) < r - 0.8)) {
            m.rock[i] = CLIFF;
            m.hgt[i] = h * 0.5;
          }
        });
      }
    };
    if (own && TRI) ramps = [0, 120, 240].flatMap((g) => ramps.map(([deg, from]) => [deg + g, from]));
    if (own) make(A, B, 0);
    else for (const [[p, q], g] of copies([A, B])) make(p, q, g);
  },
  // ponte sull'acqua: centro, direzione in gradi (0 = da una base all'altra), lunghezza
  bridge(m, p, deg, len, w = 2.6) {
    for (const [[c], t] of copies([P(p)])) {
      const an = ((deg + t) * Math.PI) / 180 + Math.PI / 4,
        ux = Math.cos(an),
        uy = Math.sin(an);
      if (!t || Math.hypot(c[0] - P(p)[0], c[1] - P(p)[1]) > 0.5) m.bridges.push({ x: c[0], y: c[1], an, len, w });
      each((x, y, i) => {
        const al = Math.abs((x - c[0]) * ux + (y - c[1]) * uy),
          ac = Math.abs((x - c[0]) * uy - (y - c[1]) * ux);
        if (al > len / 2 + 2 || ac > w + 0.4) return;
        if (al < len / 2 + 1 && ac < w) {
          if (m.rock[i] === WATER) m.bridge[i] = 1;
          if (m.rock[i]) m.rock[i] = 0;
        }
        m.noBuild[i] = 1;
      });
    }
  },
  // mare tutto attorno, oltre una certa distanza dal centro
  rim(m, code, r) {
    each((x, y, i) => {
      if (Math.hypot(x - N / 2, y - N / 2) > r * N + wob(x, y)) m.rock[i] = code;
    });
  },
  field(m, p, rx, ry, turn, amt) {
    if (!TRI) return field(m, ...P(p), rx, ry, turn, amt);
    if (Math.hypot(p[0] - 0.5, p[1]) < 0.01) return lone(m, N / 2, N / 2, rx, ry, turn, amt);
    for (const [[c], g] of copies([P(p)])) lone(m, ...c, rx, ry, turn + (g * Math.PI) / 180, amt);
  },
};
// tre basi alla stessa distanza dal centro e fra loro, ognuna con le stesse miniere di casa
const TRI_U = 0.21; // posizione della base del giocatore lungo la diagonale
function triBases(m, home) {
  m.bases = [];
  m.refs = [];
  const c = [TRI_U * N, TRI_U * N];
  for (const g of [0, 120, 240]) {
    const at = (dx, dy) => rot([c[0] + dx, c[1] + dy], g),
      b = at(0, 0),
      r = at(5.7, 0.5);
    m.bases.push({ gx: Math.round(b[0] - 2), gy: Math.round(b[1] - 2) });
    m.refs.push({ gx: Math.round(r[0] - 1.5), gy: Math.round(r[1] - 1.5) });
  }
  return () => {
    for (const g of [0, 120, 240]) {
      lone(m, ...rot([c[0] + 9.8, c[1] - 2.5], g), 3.2, 1.7, 0.5 + (g * Math.PI) / 180, home);
      lone(m, ...rot([c[0] - 0.5, c[1] + 15], g), 2.6, 1.7, 1.2 + (g * Math.PI) / 180, 170);
    }
  };
}

function fromParts(def) {
  TRI = !!def.tri;
  const m = blank();
  const late = [];
  for (const [kind, ...args] of def.parts) {
    if (kind === 'field' || kind === 'bridge') late.push([kind, args]);
    else PIECES[kind](m, ...args);
  }
  for (const [kind, args] of late) if (kind === 'bridge') PIECES.bridge(m, ...args);
  // attorno alle basi il terreno è sempre libero e piano
  const home = TRI ? triBases(m, def.home || 160) : null;
  for (const b of m.bases || bases())
    each((x, y, i) => {
      const d = Math.hypot(x - b.gx - 2, y - b.gy - 2);
      if (d < 10.5) {
        m.rock[i] = 0;
        m.hgt[i] = 0;
        m.bridge[i] = 0;
        m.noBuild[i] = 0;
      }
    });
  if (home) home();
  else {
    field(m, 19.5, 7.5, 3.2, 1.7, 0.5, def.home || 160);
    field(m, 9.5, 25.5, 2.6, 1.7, 1.2, 170);
  }
  for (const [kind, args] of late) if (kind === 'field') PIECES.field(m, ...args);
  return m;
}

export const MAPS = {
  altopiano: {
    name: 'Altopiano',
    make: altopiano,
    look: {
      ground: 0xffffff,
      rock: 0xffffff,
      cliff: 0x4a3a30,
      sea: 0x2c9a8b,
      clear: 0x1f6f66,
      sun: 0xffeccb,
      sunI: 3.9,
      sunDir: [-0.42, 1.0, -0.62],
      sky: 0xe2ebff,
      bounce: 0xc08a58,
      hemiI: 1.0,
      mini: [205, 150, 88],
      miniRock: [58, 50, 46],
    },
  },
  canyon: {
    name: 'Canyon',
    make: canyon,
    look: {
      ground: 0xecb39c,
      rock: 0xd9a08c,
      cliff: 0x4a2a22,
      sea: 0x7a4a3a,
      clear: 0x4a2c26,
      sun: 0xffd9b0,
      sunI: 4.1,
      sunDir: [-0.62, 0.85, -0.4],
      sky: 0xffe4d6,
      bounce: 0xb0603c,
      hemiI: 1.0,
      mini: [196, 112, 78],
      miniRock: [62, 40, 36],
    },
  },
  cuore: {
    name: 'Cuore di cobalto',
    make: cuore,
    look: {
      ground: 0x9fb4bd,
      rock: 0xa8b8c8,
      cliff: 0x2a3640,
      sea: 0x1d4f5c,
      clear: 0x153843,
      sun: 0xffd2c2,
      sunI: 3.6,
      sunDir: [-0.7, 0.62, -0.3],
      sky: 0xbfe6ea,
      bounce: 0x5f7f8c,
      hemiI: 1.25,
      mini: [126, 140, 142],
      miniRock: [44, 50, 58],
    },
  },
};

Object.assign(MAPS, MORE_MAPS);

export function buildMap(id) {
  const key = MAPS[id] ? id : 'altopiano',
    def = MAPS[key];
  N = def.size || 72;
  const m = def.parts ? fromParts(def) : def.make();
  m.id = key;
  m.n = N;
  m.look = def.look;
  m.bases = m.bases || bases();
  m.refs = m.refs || refs();
  return m;
}
