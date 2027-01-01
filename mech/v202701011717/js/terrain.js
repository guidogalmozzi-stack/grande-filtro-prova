// Progetto Mech - il terreno in tre dimensioni: altezze, acqua, ponti, dirupi e alberi di una mappa.
import * as THREE from '../vendor/three.module.js';
import { N, ROCK, WOOD, WATER, CLIFF } from './maps.js';
import { makeRng } from './sim.js';

export const MARGIN = 6; // terreno in più attorno alla zona giocabile
export const FLY = 3.4; // quota dei mech volanti
const DECK = 0.14; // piano dei ponti
export const SEA_Y = -0.22; // pelo dell'acqua
const BED = -0.8; // fondo

// Altezze ai vertici delle celle: il terreno disegnato e gli oggetti che ci stanno sopra usano le stesse.
export class Terrain {
  constructor(map) {
    this.map = map;
    this.G = N + MARGIN * 2;
    this.flat = !map.rock.some((c) => c === WATER || c === CLIFF);
    const W = this.G + 1,
      H = (this.h = new Float32Array(W * W));
    if (this.flat) return;
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        let wet = 0,
          sum = 0,
          n = 0,
          all = 0;
        for (const [a, b] of [
          [-1, -1],
          [0, -1],
          [-1, 0],
          [0, 0],
        ]) {
          const c = this.cell(i - MARGIN + a, j - MARGIN + b);
          if (map.rock[c] === WATER || map.bridge[c]) wet++;
          all += map.hgt[c];
          if (map.rock[c] !== CLIFF) {
            sum += map.hgt[c];
            n++;
          }
        }
        H[j * W + i] = wet === 4 ? BED : wet ? 0 : n ? sum / n : all / 4;
      }
  }
  cell(x, y) {
    return Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x));
  }
  // altezza su cui poggia un oggetto
  at(x, z) {
    if (this.flat) return 0;
    if (this.map.bridge[this.cell(Math.floor(x), Math.floor(z))]) return DECK;
    return this.raw(x, z);
  }
  raw(x, z) {
    const W = this.G + 1,
      u = Math.max(0, Math.min(this.G - 0.001, x + MARGIN)),
      v = Math.max(0, Math.min(this.G - 0.001, z + MARGIN)),
      i = Math.floor(u),
      j = Math.floor(v),
      fu = u - i,
      fv = v - j,
      H = this.h,
      k = j * W + i;
    return (
      (H[k] * (1 - fu) + H[k + 1] * fu) * (1 - fv) + (H[k + W] * (1 - fu) + H[k + W + 1] * fu) * fv
    );
  }

  groundGeometry() {
    const step = this.flat ? this.G : 1,
      n = this.G / step,
      W = n + 1,
      P = new Float32Array(W * W * 3),
      U = new Float32Array(W * W * 2),
      I = [];
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        P[k * 3] = i * step - MARGIN;
        P[k * 3 + 1] = this.flat ? 0 : this.h[k];
        P[k * 3 + 2] = j * step - MARGIN;
        U[k * 2] = (i * step) / 14;
        U[k * 2 + 1] = (j * step) / 14;
        if (i < n && j < n) I.push(k, k + W, k + 1, k + 1, k + W, k + W + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }

  // superficie dell'acqua, più chiara vicino alla riva (null se la mappa è asciutta)
  waterGeometry() {
    const P = [],
      C = [],
      W = this.G + 1;
    const shore = (i, j) => (this.h[j * W + i] > BED + 0.01 ? 1.7 : 1);
    for (let j = 0; j < this.G; j++)
      for (let i = 0; i < this.G; i++) {
        const c = this.cell(i - MARGIN, j - MARGIN);
        if (this.map.rock[c] !== WATER && !this.map.bridge[c]) continue;
        const x = i - MARGIN,
          z = j - MARGIN;
        for (const [a, b] of [
          [0, 0],
          [0, 1],
          [1, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          P.push(x + a, SEA_Y, z + b);
          const s = shore(i + a, j + b);
          C.push(s, s, s);
        }
      }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.computeVertexNormals();
    return g;
  }

  // rocce, dirupi, sassi e bordo della mappa in un solo pezzo
  rockGeometry() {
    const rng = makeRng(77),
      b = new Tris(),
      rock = this.map.rock;
    const side = new THREE.Color(0x3d3632),
      side2 = new THREE.Color(0x2b2624),
      top = new THREE.Color(0x6e6258),
      top2 = new THREE.Color(0x857768);
    const is = (x, y, c) => x >= 0 && y >= 0 && x < N && y < N && rock[y * N + x] === c;
    const chunk = (cx, cz, R, H, y0 = 0) => {
      const n = 5 + Math.floor(rng() * 3),
        rot = rng() * 6.28,
        tr = 0.5 + rng() * 0.28,
        ox = (rng() - 0.5) * R * 0.3,
        oz = (rng() - 0.5) * R * 0.3,
        slope = (rng() - 0.5) * 0.5 * H,
        lo = [],
        hi = [];
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * 6.283,
          rr = R * (0.8 + rng() * 0.4);
        lo.push([cx + Math.cos(a) * rr, y0 - 0.1, cz + Math.sin(a) * rr]);
        hi.push([
          cx + ox + Math.cos(a) * rr * tr,
          y0 + H + Math.cos(a) * slope * 0.5 + (rng() - 0.5) * 0.12,
          cz + oz + Math.sin(a) * rr * tr,
        ]);
      }
      const tc = [cx + ox, y0 + H + 0.05, cz + oz],
        k = rng(),
        cs = side.clone().lerp(side2, rng()),
        ct = top.clone().lerp(top2, k);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          shade = cs.clone().multiplyScalar(0.85 + rng() * 0.3);
        b.tri(lo[i], hi[i], lo[j], shade);
        b.tri(lo[j], hi[i], hi[j], shade);
        b.tri(hi[i], tc, hi[j], ct);
      }
    };
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const c = rock[y * N + x];
        if (c === CLIFF) {
          // parete: massi che scendono dal ciglio al piano, sotto il livello dell'altopiano
          const px = x + 0.5 + (rng() - 0.5) * 0.4,
            pz = y + 0.5 + (rng() - 0.5) * 0.4,
            g = this.raw(px, pz);
          const h = this.map.hgt[y * N + x];
          // colonne alte quanto l'altopiano verso l'interno, massi più bassi ai piedi
          chunk(px, pz, 0.86, Math.max(0.5, h > 0.1 ? h * (0.8 + rng() * 0.2) : g * 0.5 + 0.3 + rng() * 0.5));
          continue;
        }
        if (c !== ROCK) continue;
        let nb = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) if (is(x + dx, y + dy, ROCK)) nb++;
        const inner = nb >= 9,
          px = x + 0.5 + (rng() - 0.5) * 0.3,
          pz = y + 0.5 + (rng() - 0.5) * 0.3;
        chunk(px, pz, inner ? 0.95 : 0.72, inner ? 1.1 + rng() * 1.1 : 0.5 + rng() * 0.7, this.raw(px, pz));
      }
    // bordo dell'altopiano, fuori dalla zona giocabile (dove passa un fiume resta aperto)
    for (let i = -2; i < N + 2; i++)
      for (let k = 0; k < 2; k++)
        for (const s of [0, 1, 2, 3]) {
          if (rng() < 0.22) continue;
          const d = -0.9 - k * 1.5 - rng() * 0.7,
            t = i + rng();
          const x = s < 2 ? t : s === 2 ? d : N - d,
            z = s === 0 ? d : s === 1 ? N - d : t,
            R = 0.75 + rng() * 0.6,
            H = 0.35 + rng() * 0.9 + k * 0.3;
          if (rock[this.cell(Math.floor(x), Math.floor(z))] !== WATER) chunk(x, z, R, H);
        }
    // sassi sparsi (solo decorativi, bassi)
    for (let i = 0; i < 260; i++) {
      const x = rng() * N,
        z = rng() * N,
        c = this.cell(Math.floor(x), Math.floor(z)),
        R = 0.1 + rng() * 0.16,
        H = 0.05 + rng() * 0.09;
      if (!rock[c] && !this.map.bridge[c]) chunk(x, z, R, H, this.raw(x, z));
    }
    return b.build();
  }

  // fango: una distesa scura e lucida, con il bordo irregolare (null se non ce n'è)
  mudGeometry() {
    const m = this.map,
      b = new Tris(),
      rng = makeRng(53),
      dark = new THREE.Color(0x3a2a1e),
      wet = new THREE.Color(0x6a5442),
      at = {};
    // ogni angolo è spostato un po', uguale per le quattro celle che lo toccano
    const P = (x, y) => (at[y * (N + 1) + x] ||= ((q, w) => [q, this.raw(q, w) + 0.025, w])(x + (rng() - 0.5) * 0.7, y + (rng() - 0.5) * 0.7));
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (m.soil[y * N + x] !== 1) continue;
        const col = () => dark.clone().lerp(wet, rng() < 0.12 ? 0.6 : rng() * 0.3);
        b.tri(P(x, y), P(x, y + 1), P(x + 1, y), col());
        b.tri(P(x + 1, y), P(x, y + 1), P(x + 1, y + 1), col());
      }
    return b.P.length ? b.build() : null;
  }

  // boschi: abeti e alberi tondi a poche facce, più i ponti (null se non c'è niente)
  propsGeometry(treeColor) {
    const b = new Tris(),
      rng = makeRng(41),
      m = this.map,
      base = new THREE.Color(treeColor),
      trunk = new THREE.Color(0x5a4030);
    const cone = (x, y, z, r, h, r2, n, col) => {
      const a0 = rng() * 6.28;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * 6.283,
          c = a0 + ((i + 1) / n) * 6.283;
        const p = [x + Math.cos(a) * r, y, z + Math.sin(a) * r],
          q = [x + Math.cos(c) * r, y, z + Math.sin(c) * r],
          s = col.clone().multiplyScalar(0.88 + rng() * 0.24);
        if (r2 > 0) {
          const p2 = [x + Math.cos(a) * r2, y + h, z + Math.sin(a) * r2],
            q2 = [x + Math.cos(c) * r2, y + h, z + Math.sin(c) * r2];
          b.tri(p, p2, q, s);
          b.tri(q, p2, q2, s);
          b.tri(p2, [x, y + h, z], q2, s);
        } else b.tri(p, [x, y + h, z], q, s);
      }
    };
    const tree = (x, z, s) => {
      const y = this.raw(x, z),
        col = base.clone().multiplyScalar(0.7 + rng() * 0.6);
      if (m.look.theme === 'viola') {
        // guglie di roccia: fermano colpi e vista
        cone(x, y, z, 0.62 * s, (1.1 + rng() * 0.9) * s, 0.12 * s, 5, col);
        cone(x + 0.3 * s, y, z + 0.2 * s, 0.4 * s, 0.8 * s, 0, 5, col.clone().multiplyScalar(0.85));
        return;
      }
      cone(x, y, z, 0.11 * s, 0.75 * s, 0.08 * s, 4, trunk);
      if (m.look.theme === 'neve' || rng() < 0.35) {
        const tip = m.look.theme === 'neve' ? new THREE.Color(0xe8f0f8) : col.clone().multiplyScalar(1.25);
        cone(x, y + 0.45 * s, z, 0.46 * s, 0.75 * s, 0, 6, col);
        cone(x, y + 0.85 * s, z, 0.36 * s, 0.7 * s, 0, 6, col.clone().multiplyScalar(1.12));
        cone(x, y + 1.25 * s, z, 0.24 * s, 0.56 * s, 0, 6, tip);
      } else {
        cone(x, y + 0.62 * s, z, 0.26 * s, 0.28 * s, 0.46 * s, 6, col);
        cone(x, y + 0.9 * s, z, 0.46 * s, 0.42 * s, 0.2 * s, 6, col.clone().multiplyScalar(1.15));
      }
    };
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (m.rock[y * N + x] !== WOOD) continue;
        tree(x + 0.3 + rng() * 0.4, y + 0.3 + rng() * 0.4, 0.95 + rng() * 0.6);
        if (rng() < 0.35) tree(x + rng(), y + rng(), 0.6 + rng() * 0.4);
      }
    // boscaglia: cespugli e canne, si attraversa e nasconde chi ci sta dentro
    const tuft = (x, z, s) => {
      const y = this.raw(x, z),
        col = base.clone().lerp(new THREE.Color(0x6f8f3c), 0.35).multiplyScalar(0.7 + rng() * 0.5);
      if (rng() < 0.5) {
        cone(x, y - 0.05, z, 0.3 * s, 0.34 * s, 0.4 * s, 5, col);
        cone(x, y + 0.29 * s, z, 0.4 * s, 0.3 * s, 0.14 * s, 5, col.clone().multiplyScalar(1.2));
      } else
        for (let i = 0; i < 4; i++) cone(x + (rng() - 0.5) * 0.5 * s, y, z + (rng() - 0.5) * 0.5 * s, 0.09 * s, (0.7 + rng() * 0.5) * s, 0, 3, col.clone().multiplyScalar(0.9 + rng() * 0.4));
    };
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const q = m.soil[y * N + x];
        if (q === 2) {
          tuft(x + rng(), y + rng(), 0.9 + rng() * 0.5);
          if (rng() < 0.5) tuft(x + rng(), y + rng(), 0.7 + rng() * 0.5);
        }
      }
    // ponti: assi di traverso, travi e parapetti
    const wood = new THREE.Color(0x9a7046),
      wood2 = new THREE.Color(0x7d5836),
      steel = new THREE.Color(0x4b525c);
    for (const q of m.bridges || []) {
      const box = (al, ac, y, la, lc, h, col) => {
        const u = [Math.cos(q.an), Math.sin(q.an)],
          v = [-u[1], u[0]];
        const P = (sa, sc, sy) => [
          q.x + u[0] * (al + (sa * la) / 2) + v[0] * (ac + (sc * lc) / 2),
          y + (sy * h) / 2,
          q.y + u[1] * (al + (sa * la) / 2) + v[1] * (ac + (sc * lc) / 2),
        ];
        const quad = (a, c, d, e) => {
          b.tri(a, c, d, col);
          b.tri(a, d, e, col);
        };
        quad(P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1), P(1, -1, 1));
        for (const s of [-1, 1]) {
          if (s > 0) {
            quad(P(-1, 1, 1), P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1));
            quad(P(1, 1, 1), P(1, 1, -1), P(1, -1, -1), P(1, -1, 1));
          } else {
            quad(P(1, -1, 1), P(1, -1, -1), P(-1, -1, -1), P(-1, -1, 1));
            quad(P(-1, -1, 1), P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1));
          }
        }
      };
      const L = q.len + 1.6,
        n = Math.round(L / 0.5);
      for (let i = 0; i < n; i++)
        box(-L / 2 + (i + 0.5) * (L / n), 0, 0.07, L / n - 0.06, q.w * 2 + 0.3, 0.14, i % 3 ? wood : wood2);
      for (const s of [-1, 1]) {
        box(0, s * (q.w + 0.2), 0.42, L, 0.12, 0.1, steel);
        for (let k = 0; k <= 4; k++)
          box(-L / 2 + 0.1 + (k * (L - 0.2)) / 4, s * (q.w + 0.2), 0.0, 0.2, 0.2, 1.1, steel);
      }
    }
    return b.P.length ? b.build() : null;
  }
}

// triangoli colorati a facce piatte
class Tris {
  constructor() {
    this.P = [];
    this.C = [];
  }
  tri(a, b, c, col) {
    this.P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) this.C.push(col.r, col.g, col.b);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.computeVertexNormals();
    return g;
  }
}
