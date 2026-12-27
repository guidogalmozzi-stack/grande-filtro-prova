// Progetto Mech - modelli e immagini generati dal codice (nessun file esterno).
import * as THREE from '../vendor/three.module.js';
import { N, makeRng } from './sim.js';

export const TEAM_COLORS = [0x1e8fff, 0xff4a2e];
export const TEAM_CSS = ['#3aa0ff', '#ff5a3c'];
export const WEAPON_COLORS = {
  mitra: 0xffd36b,
  laser: 0xff58e6,
  cannone: 0xffa040,
  missili: 0xffb060,
  centro: 0xfff0a0,
  torretta: 0xfff0a0,
};

const WHITE = 0xeef1f3,
  LIGHT = 0xb9c2ca,
  GREY = 0x7b8692,
  DARK = 0x363e49,
  BLACK = 0x1d2128,
  YELLOW = 0xffc531,
  STEEL = 0x56606c;

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _v = new THREE.Vector3(),
  _c = new THREE.Color();

// Costruttore di geometrie: somma pezzi semplici in un'unica maglia con colore per vertice.
// Attributo aFx: x = quanto il pezzo prende il colore della squadra, y = quanto è luminoso.
export class GB {
  constructor() {
    this.p = [];
    this.c = [];
    this.f = [];
  }
  add(geo, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const r = o.r || [0, 0, 0],
      p = o.p || [0, 0, 0],
      s = o.s || [1, 1, 1];
    _e.set(r[0], r[1], r[2]);
    _q.setFromEuler(_e);
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
    _c.set(o.c === undefined ? WHITE : o.c);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
      this.p.push(_v.x, _v.y, _v.z);
      this.c.push(_c.r, _c.g, _c.b);
      this.f.push(o.team || 0, o.glow || 0);
    }
    return this;
  }
  box(w, h, d, o) {
    return this.add(new THREE.BoxGeometry(w, h, d), o);
  }
  // scatola con la faccia superiore ristretta (tx, tz) e spostata (ox)
  tbox(w, h, d, tx, tz, o, ox = 0) {
    const g = new THREE.BoxGeometry(w, h, d),
      pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++)
      if (pos.getY(i) > 0) {
        pos.setX(i, pos.getX(i) * tx + ox);
        pos.setZ(i, pos.getZ(i) * tz);
      }
    return this.add(g, o);
  }
  cyl(rt, rb, h, n, o) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, n), o);
  }
  // cilindro con l'asse lungo X (canne, tubi)
  tube(r, len, n, o = {}) {
    return this.add(new THREE.CylinderGeometry(r, r, len, n), { ...o, r: [0, 0, Math.PI / 2] });
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.f, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- mech
export const MECH_DIM = {
  leggero: { s: 0.86, hipY: 0.5, legZ: 0.21, wz: 0.3, wy: 0.26, muzzle: 0.55, h: 1.15 },
  medio: { s: 1.0, hipY: 0.6, legZ: 0.27, wz: 0.43, wy: 0.3, muzzle: 0.68, h: 1.4 },
  pesante: { s: 1.22, hipY: 0.72, legZ: 0.36, wz: 0.6, wy: 0.36, muzzle: 0.85, h: 1.75 },
};
export const LEG_L1 = 0.36,
  LEG_L2 = 0.4;

export function legGeometries() {
  const thigh = new GB();
  thigh.tbox(0.2, LEG_L1 + 0.04, 0.2, 0.8, 0.9, { p: [0, -LEG_L1 / 2, 0], r: [0, 0, Math.PI], c: LIGHT });
  thigh.box(0.06, LEG_L1 * 0.7, 0.22, { p: [0.09, -LEG_L1 * 0.45, 0], team: 1 });
  thigh.cyl(0.11, 0.11, 0.24, 8, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0], c: DARK });
  const shin = new GB();
  shin.tbox(0.17, LEG_L2, 0.18, 0.75, 0.85, { p: [0, -LEG_L2 / 2, 0], r: [0, 0, Math.PI], c: DARK });
  shin.box(0.05, LEG_L2 * 0.6, 0.14, { p: [-0.08, -LEG_L2 * 0.5, 0], c: STEEL });
  shin.cyl(0.1, 0.1, 0.22, 8, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0], c: BLACK });
  const foot = new GB();
  foot.tbox(0.46, 0.1, 0.3, 0.8, 0.8, { p: [0.06, 0.05, 0], c: LIGHT });
  foot.box(0.14, 0.06, 0.3, { p: [0.24, 0.035, 0], c: DARK });
  foot.cyl(0.08, 0.1, 0.1, 6, { p: [0, 0.12, 0], c: DARK });
  return { thigh: thigh.build(), shin: shin.build(), foot: foot.build() };
}

export function mechHip(ch) {
  const g = new GB(),
    d = MECH_DIM[ch],
    s = d.s;
  g.tbox(0.34 * s, 0.2 * s, d.legZ * 2 - 0.12, 0.8, 0.9, { p: [0, 0, 0], c: DARK });
  g.cyl(0.13 * s, 0.16 * s, 0.1 * s, 8, { p: [0, 0.12 * s, 0], c: STEEL });
  g.box(0.12 * s, 0.14 * s, d.legZ * 2 + 0.1, { p: [0, -0.01, 0], c: BLACK });
  return g.build();
}

function addWeapon(g, wp, d) {
  const s = d.s * 0.95,
    y = d.wy,
    z0 = d.wz;
  for (const side of [-1, 1]) {
    const z = z0 * side;
    // attacco alla spalla
    g.box(0.16 * s, 0.14 * s, 0.1 * s, { p: [-0.02, y, z - side * 0.09 * s], c: DARK });
    if (wp === 'mitra') {
      g.box(0.34 * s, 0.2 * s, 0.17 * s, { p: [0.02, y, z], c: STEEL });
      g.box(0.12 * s, 0.22 * s, 0.19 * s, { p: [-0.08 * s, y, z], c: YELLOW });
      for (const o of [-1, 1])
        g.tube(0.032 * s, 0.4 * s, 6, { p: [0.36 * s, y + o * 0.05 * s, z], c: BLACK });
      g.box(0.05 * s, 0.17 * s, 0.1 * s, { p: [0.5 * s, y, z], c: DARK });
    } else if (wp === 'laser') {
      g.tbox(0.3 * s, 0.2 * s, 0.18 * s, 0.8, 0.8, { p: [0, y, z], c: WHITE });
      g.tube(0.05 * s, 0.46 * s, 8, { p: [0.36 * s, y, z], c: LIGHT });
      for (const k of [0.22, 0.36, 0.5])
        g.tube(0.075 * s, 0.045 * s, 8, { p: [k * s, y, z], c: 0xff58e6, glow: 0.9 });
      g.tube(0.06 * s, 0.05 * s, 8, { p: [0.6 * s, y, z], c: 0xffc4fa, glow: 1 });
    } else if (wp === 'cannone') {
      g.box(0.36 * s, 0.26 * s, 0.24 * s, { p: [-0.04 * s, y, z], c: LIGHT });
      g.box(0.14 * s, 0.28 * s, 0.26 * s, { p: [-0.16 * s, y, z], c: DARK });
      g.tube(0.075 * s, 0.56 * s, 8, { p: [0.4 * s, y, z], c: DARK });
      g.tube(0.11 * s, 0.14 * s, 8, { p: [0.66 * s, y, z], c: BLACK });
      g.tube(0.095 * s, 0.07 * s, 8, { p: [0.22 * s, y, z], c: 0xffa040 });
    } else {
      // missili
      const a = 0.28;
      g.box(0.42 * s, 0.3 * s, 0.3 * s, { p: [0, y + 0.08 * s, z], r: [0, 0, a], c: WHITE });
      g.box(0.44 * s, 0.08 * s, 0.32 * s, { p: [0, y + 0.08 * s, z], r: [0, 0, a], team: 1 });
      const fx = Math.cos(a) * 0.215 * s,
        fy = Math.sin(a) * 0.215 * s;
      for (const u of [-1, 1])
        for (const v of [-1, 1]) {
          g.box(0.03 * s, 0.1 * s, 0.1 * s, {
            p: [fx - v * 0.02 * s, y + 0.08 * s + fy + v * 0.075 * s, z + u * 0.075 * s],
            r: [0, 0, a],
            c: 0xff5030,
            glow: 0.7,
          });
        }
      g.box(0.1 * s, 0.26 * s, 0.26 * s, { p: [-0.2 * s, y + 0.02 * s, z], r: [0, 0, a], c: DARK });
    }
  }
}

// busto + armi; origine sul perno del bacino, fronte verso +X
export function mechUpper(ch, wp) {
  const g = new GB(),
    d = MECH_DIM[ch];
  if (ch === 'leggero') {
    g.tbox(0.56, 0.34, 0.44, 0.72, 0.8, { p: [0.02, 0.24, 0], c: WHITE }, 0.04);
    g.box(0.3, 0.06, 0.3, { p: [0, 0.44, 0], team: 1 });
    g.box(0.06, 0.13, 0.3, { p: [0.29, 0.27, 0], team: 1, glow: 1 });
    g.box(0.2, 0.22, 0.36, { p: [-0.3, 0.22, 0], c: DARK });
    g.box(0.14, 0.05, 0.46, { p: [0.05, 0.1, 0], c: GREY });
    g.cyl(0.012, 0.012, 0.34, 4, { p: [-0.25, 0.55, 0.12], c: BLACK });
  } else if (ch === 'medio') {
    g.tbox(0.68, 0.42, 0.62, 0.76, 0.82, { p: [0, 0.3, 0], c: WHITE }, 0.05);
    g.box(0.36, 0.08, 0.44, { p: [0.0, 0.55, 0], team: 1 });
    g.box(0.07, 0.15, 0.4, { p: [0.36, 0.34, 0], team: 1, glow: 1 });
    g.box(0.24, 0.3, 0.52, { p: [-0.36, 0.28, 0], c: DARK });
    for (const z of [-0.14, 0.14]) g.box(0.1, 0.2, 0.1, { p: [-0.4, 0.5, z], c: STEEL });
    g.box(0.5, 0.07, 0.74, { p: [0, 0.1, 0], c: GREY });
    for (const side of [-1, 1]) g.tbox(0.4, 0.12, 0.2, 0.8, 0.7, { p: [-0.02, 0.5, side * 0.36], team: 1 });
  } else {
    g.tbox(0.86, 0.5, 0.86, 0.78, 0.84, { p: [0, 0.36, 0], c: WHITE }, 0.05);
    g.tbox(0.5, 0.16, 0.5, 0.8, 0.8, { p: [-0.02, 0.69, 0], c: LIGHT });
    g.box(0.34, 0.05, 0.36, { p: [-0.02, 0.79, 0], team: 1 });
    g.box(0.08, 0.17, 0.52, { p: [0.45, 0.4, 0], team: 1, glow: 1 });
    g.box(0.3, 0.4, 0.74, { p: [-0.46, 0.36, 0], c: DARK });
    for (const z of [-0.2, 0.2]) g.cyl(0.07, 0.08, 0.3, 6, { p: [-0.5, 0.68, z], c: BLACK });
    g.box(0.66, 0.09, 1.02, { p: [0, 0.12, 0], c: GREY });
    for (const side of [-1, 1]) {
      g.tbox(0.56, 0.2, 0.3, 0.8, 0.7, { p: [-0.02, 0.62, side * 0.52], team: 1 });
      g.box(0.5, 0.05, 0.1, { p: [0, 0.5, side * 0.66], c: DARK });
    }
  }
  addWeapon(g, wp, d);
  return g.build();
}

export function harvesterGeometry() {
  const g = new GB();
  g.box(1.25, 0.26, 0.74, { p: [0, 0.36, 0], c: DARK });
  for (const x of [-0.42, 0, 0.42])
    for (const z of [-0.42, 0.42]) {
      g.cyl(0.21, 0.21, 0.16, 8, { p: [x, 0.21, z], r: [Math.PI / 2, 0, 0], c: BLACK });
      g.cyl(0.09, 0.09, 0.18, 6, { p: [x, 0.21, z], r: [Math.PI / 2, 0, 0], c: GREY });
    }
  g.tbox(0.46, 0.36, 0.7, 0.75, 0.86, { p: [0.4, 0.66, 0], c: WHITE }, 0.03);
  g.box(0.06, 0.14, 0.5, { p: [0.62, 0.68, 0], team: 1, glow: 1 });
  g.box(0.3, 0.05, 0.5, { p: [0.38, 0.86, 0], team: 1 });
  // cassone
  g.box(0.74, 0.34, 0.06, { p: [-0.24, 0.66, 0.36], c: LIGHT });
  g.box(0.74, 0.34, 0.06, { p: [-0.24, 0.66, -0.36], c: LIGHT });
  g.box(0.06, 0.34, 0.78, { p: [-0.62, 0.66, 0], c: LIGHT });
  g.box(0.76, 0.08, 0.8, { p: [-0.24, 0.52, 0], c: GREY });
  g.box(0.76, 0.07, 0.07, { p: [-0.24, 0.84, 0.36], team: 1 });
  g.box(0.76, 0.07, 0.07, { p: [-0.24, 0.84, -0.36], team: 1 });
  // pala anteriore
  g.box(0.3, 0.08, 0.12, { p: [0.72, 0.34, 0.3], c: STEEL });
  g.box(0.3, 0.08, 0.12, { p: [0.72, 0.34, -0.3], c: STEEL });
  g.tbox(0.16, 0.26, 0.9, 1.6, 1, { p: [0.9, 0.24, 0], c: YELLOW });
  return g.build();
}
export function harvesterCargo() {
  // il carico di cristalli nel cassone
  const g = new GB();
  const rng = makeRng(5);
  for (let i = 0; i < 7; i++) {
    const x = -0.5 + rng() * 0.52,
      z = -0.24 + rng() * 0.48,
      h = 0.14 + rng() * 0.14;
    g.cyl(0.1, 0.1, h, 6, {
      p: [x, 0.62 + h / 2, z],
      r: [rng() * 0.5 - 0.25, rng() * 3, rng() * 0.5 - 0.25],
      c: 0x3a78ff,
      glow: 0.75,
    });
  }
  return g.build();
}

// ---------------------------------------------------------------- edifici
// Ogni edificio: { body, parts: [{ geo, pivot:[x,y,z], kind:'spin'|'aim', speed }], height, smoke:[x,y,z]? }
// Origine al centro dell'impronta, fronte verso +Z.
function slab(g, size, h = 0.16) {
  const r = size / 2 - 0.08;
  g.tbox(r * 2, h, r * 2, 0.96, 0.96, { p: [0, h / 2, 0], c: 0x8a8f93 });
  g.box(r * 2 - 0.3, 0.03, r * 2 - 0.3, { p: [0, h + 0.012, 0], c: 0x6f757b });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.box(0.22, h + 0.06, 0.22, { p: [sx * (r - 0.1), (h + 0.06) / 2, sz * (r - 0.1)], c: DARK });
}
function hazard(g, w, x, y, z, rotY = 0) {
  // fascia gialla e nera
  const n = Math.max(3, Math.round(w / 0.16));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    g.box(w / n, 0.09, 0.04, {
      p: [x + Math.cos(rotY) * t * w, y, z - Math.sin(rotY) * t * w],
      r: [0, rotY, 0],
      c: i % 2 ? BLACK : YELLOW,
    });
  }
}

export function buildingModels() {
  const M = {};
  {
    // ---- centro di comando (4x4)
    const g = new GB();
    slab(g, 4, 0.2);
    g.cyl(1.55, 1.75, 0.5, 8, { p: [0, 0.45, 0], r: [0, Math.PI / 8, 0], c: LIGHT });
    g.cyl(1.2, 1.45, 0.7, 8, { p: [0, 1.05, 0], r: [0, Math.PI / 8, 0], c: WHITE });
    g.cyl(1.22, 1.22, 0.1, 8, { p: [0, 1.42, 0], r: [0, Math.PI / 8, 0], team: 1 });
    g.cyl(0.7, 0.9, 0.4, 8, { p: [0, 1.62, 0], r: [0, Math.PI / 8, 0], c: LIGHT });
    g.cyl(0.42, 0.42, 0.12, 8, { p: [0, 1.86, 0], c: DARK });
    // finestre luminose
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.box(0.5, 0.14, 0.05, {
        p: [Math.sin(a) * 1.31, 1.12, Math.cos(a) * 1.31],
        r: [0, a, 0],
        team: 1,
        glow: 1,
      });
    }
    // ingresso frontale
    g.box(1.1, 0.6, 0.5, { p: [0, 0.48, 1.55], c: LIGHT });
    g.box(0.8, 0.44, 0.06, { p: [0, 0.44, 1.81], c: BLACK });
    hazard(g, 1.1, 0, 0.82, 1.81);
    g.tbox(1.0, 0.1, 0.5, 1, 1, { p: [0, 0.2, 1.9], r: [0.25, 0, 0], c: GREY });
    // quattro piloni con luce
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        g.tbox(0.5, 1.0, 0.5, 0.7, 0.7, { p: [sx * 1.45, 0.66, sz * 1.45], c: WHITE });
        g.box(0.38, 0.1, 0.38, { p: [sx * 1.45, 1.2, sz * 1.45], team: 1 });
        g.box(0.14, 0.12, 0.14, { p: [sx * 1.45, 1.3, sz * 1.45], team: 1, glow: 1 });
      }
    // torre radar sul retro
    g.box(0.34, 1.5, 0.34, { p: [-1.0, 1.4, -1.0], c: GREY });
    g.box(0.44, 0.1, 0.44, { p: [-1.0, 2.15, -1.0], c: DARK });
    g.cyl(0.015, 0.015, 0.9, 4, { p: [1.0, 2.0, -1.0], c: BLACK });
    g.box(0.07, 0.07, 0.07, { p: [1.0, 2.46, -1.0], c: 0xff4040, glow: 1 });
    g.box(0.24, 0.9, 0.24, { p: [1.0, 1.2, -1.0], c: LIGHT });
    const dish = new GB();
    dish.cyl(0.55, 0.16, 0.2, 8, { p: [0, 0.2, 0], r: [0.5, 0, 0], c: WHITE });
    dish.cyl(0.47, 0.1, 0.04, 8, { p: [0, 0.27, 0.035], r: [0.5, 0, 0], c: GREY });
    dish.cyl(0.02, 0.02, 0.34, 4, { p: [0, 0.38, 0.1], r: [0.5, 0, 0], c: BLACK });
    dish.box(0.08, 0.08, 0.08, { p: [0, 0.52, 0.18], team: 1, glow: 1 });
    dish.cyl(0.07, 0.09, 0.14, 6, { p: [0, 0.05, 0], c: DARK });
    const gun = new GB();
    gun.cyl(0.34, 0.4, 0.22, 8, { p: [0, 0.11, 0], c: DARK });
    gun.tbox(0.5, 0.26, 0.46, 0.8, 0.8, { p: [0.02, 0.33, 0], c: WHITE });
    gun.box(0.3, 0.06, 0.3, { p: [0, 0.48, 0], team: 1 });
    for (const z of [-0.12, 0.12]) {
      gun.tube(0.05, 0.6, 6, { p: [0.5, 0.33, z], c: BLACK });
      gun.tube(0.07, 0.1, 6, { p: [0.78, 0.33, z], c: DARK });
    }
    M.centro = {
      body: g.build(),
      height: 2.6,
      parts: [
        { geo: dish.build(), pivot: [-1.0, 2.2, -1.0], kind: 'spin', speed: 0.9 },
        { geo: gun.build(), pivot: [0, 1.9, 0], kind: 'aim', muzzle: 0.8, my: 0.33 },
      ],
    };
  }
  {
    // ---- raffineria (3x3)
    const g = new GB();
    slab(g, 3);
    // due silos
    for (const x of [-0.75, 0.2]) {
      g.cyl(0.5, 0.5, 1.2, 10, { p: [x, 0.78, -0.7], c: WHITE });
      g.cyl(0.52, 0.52, 0.16, 10, { p: [x, 1.0, -0.7], team: 1 });
      g.cyl(0.3, 0.5, 0.22, 10, { p: [x, 1.49, -0.7], c: LIGHT });
      g.cyl(0.1, 0.1, 0.12, 6, { p: [x, 1.64, -0.7], c: DARK });
    }
    // blocco di lavorazione
    g.box(1.3, 0.8, 1.1, { p: [-0.55, 0.58, 0.45], c: LIGHT });
    g.tbox(1.3, 0.24, 1.1, 0.8, 0.8, { p: [-0.55, 1.1, 0.45], c: WHITE });
    g.box(0.8, 0.05, 0.7, { p: [-0.55, 1.24, 0.45], team: 1 });
    g.box(0.9, 0.3, 0.05, { p: [-0.55, 0.6, 1.02], team: 1, glow: 1 });
    // tramoggia di scarico sul lato destro
    g.tbox(0.9, 0.5, 0.9, 1.3, 1.3, { p: [0.85, 0.42, 0.55], c: DARK });
    g.box(1.0, 0.07, 1.0, { p: [0.85, 0.7, 0.55], c: YELLOW });
    g.box(0.7, 0.05, 0.7, { p: [0.85, 0.66, 0.55], c: 0x6bff7a, glow: 0.8 });
    hazard(g, 0.9, 0.85, 0.3, 1.02);
    // ciminiera e tubi
    g.cyl(0.14, 0.2, 1.5, 8, { p: [1.05, 0.9, -0.85], c: GREY });
    g.cyl(0.17, 0.17, 0.12, 8, { p: [1.05, 1.62, -0.85], c: BLACK });
    g.cyl(0.165, 0.165, 0.08, 8, { p: [1.05, 1.3, -0.85], c: YELLOW });
    g.tube(0.07, 1.0, 6, { p: [0.55, 0.5, -0.2], r: [0, Math.PI / 2, 0], c: STEEL });
    g.box(0.12, 0.6, 0.12, { p: [0.2, 0.46, 0.1], c: STEEL });
    const fan = new GB();
    fan.cyl(0.36, 0.36, 0.08, 10, { p: [0, 0.04, 0], c: DARK });
    for (let i = 0; i < 4; i++)
      fan.box(0.3, 0.03, 0.1, {
        p: [Math.cos((i * Math.PI) / 2) * 0.17, 0.1, Math.sin((i * Math.PI) / 2) * 0.17],
        r: [0.3, (-i * Math.PI) / 2, 0],
        c: LIGHT,
      });
    fan.cyl(0.06, 0.06, 0.08, 6, { p: [0, 0.11, 0], c: YELLOW });
    M.raffineria = {
      body: g.build(),
      height: 1.8,
      smoke: [1.05, 1.75, -0.85],
      parts: [{ geo: fan.build(), pivot: [-0.55, 1.26, 0.45], kind: 'spin', speed: 5 }],
    };
  }
  {
    // ---- fabbrica (3x3)
    const g = new GB();
    slab(g, 3);
    g.box(2.3, 0.9, 1.9, { p: [0, 0.62, -0.15], c: WHITE });
    g.tbox(2.3, 0.32, 1.9, 0.86, 0.8, { p: [0, 1.23, -0.15], c: LIGHT });
    g.box(1.7, 0.05, 1.2, { p: [0, 1.4, -0.15], c: GREY });
    // portone
    g.box(1.25, 0.72, 0.08, { p: [0, 0.54, 0.82], c: BLACK });
    for (let i = 0; i < 4; i++) g.box(1.25, 0.03, 0.1, { p: [0, 0.28 + i * 0.16, 0.83], c: DARK });
    g.box(1.5, 0.1, 0.2, { p: [0, 0.98, 0.84], c: DARK });
    hazard(g, 1.5, 0, 0.98, 0.95);
    g.box(0.14, 0.9, 0.2, { p: [-0.72, 0.6, 0.86], c: GREY });
    g.box(0.14, 0.9, 0.2, { p: [0.72, 0.6, 0.86], c: GREY });
    g.tbox(1.3, 0.08, 0.6, 1, 1, { p: [0, 0.19, 1.15], r: [0.12, 0, 0], c: GREY });
    // fasce della squadra e luci
    g.box(0.5, 0.36, 1.92, { p: [-0.92, 1.0, -0.15], team: 1 });
    g.box(0.5, 0.36, 1.92, { p: [0.92, 1.0, -0.15], team: 1 });
    for (const x of [-0.92, 0.92]) g.box(0.2, 0.1, 0.05, { p: [x, 0.55, 0.81], team: 1, glow: 1 });
    // torretta gru e sfiati sul tetto
    g.box(0.4, 0.5, 0.4, { p: [-0.75, 1.62, -0.75], c: DARK });
    g.box(0.5, 0.08, 0.5, { p: [-0.75, 1.9, -0.75], c: YELLOW });
    for (const x of [0.2, 0.7]) {
      g.cyl(0.11, 0.13, 0.5, 6, { p: [x, 1.6, -0.8], c: GREY });
      g.cyl(0.13, 0.13, 0.06, 6, { p: [x, 1.86, -0.8], c: BLACK });
    }
    const fan = new GB();
    fan.cyl(0.42, 0.46, 0.1, 10, { p: [0, 0.05, 0], c: DARK });
    for (let i = 0; i < 3; i++)
      fan.box(0.36, 0.03, 0.12, {
        p: [Math.cos(i * 2.094) * 0.2, 0.12, Math.sin(i * 2.094) * 0.2],
        r: [0.3, -i * 2.094, 0],
        c: WHITE,
      });
    fan.cyl(0.07, 0.07, 0.1, 6, { p: [0, 0.12, 0], c: YELLOW });
    M.fabbrica = {
      body: g.build(),
      height: 2.0,
      smoke: [0.45, 1.95, -0.8],
      parts: [{ geo: fan.build(), pivot: [0.35, 1.42, 0.1], kind: 'spin', speed: 3 }],
    };
  }
  {
    // ---- laboratorio (3x3)
    const g = new GB();
    slab(g, 3);
    g.cyl(1.0, 1.15, 0.6, 6, { p: [0, 0.46, 0], c: WHITE });
    g.cyl(1.02, 1.02, 0.1, 6, { p: [0, 0.8, 0], team: 1 });
    g.cyl(0.7, 0.95, 0.3, 6, { p: [0, 0.96, 0], c: LIGHT });
    // cupola luminosa
    g.cyl(0.36, 0.62, 0.32, 8, { p: [0, 1.26, 0], team: 1, glow: 0.85 });
    g.cyl(0.12, 0.36, 0.14, 8, { p: [0, 1.49, 0], team: 1, glow: 1 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      g.box(0.4, 0.2, 0.05, {
        p: [Math.sin(a) * 0.93, 0.48, Math.cos(a) * 0.93],
        r: [0, a, 0],
        c: 0x9ff3ff,
        glow: 0.9,
      });
    }
    g.box(0.5, 0.5, 0.4, { p: [0, 0.4, 1.0], c: LIGHT });
    g.box(0.3, 0.34, 0.05, { p: [0, 0.36, 1.21], c: BLACK });
    for (const sx of [-1, 1]) {
      g.cyl(0.2, 0.24, 0.8, 6, { p: [sx * 1.08, 0.56, -0.7], c: GREY });
      g.cyl(0.21, 0.21, 0.08, 6, { p: [sx * 1.08, 0.8, -0.7], c: YELLOW });
      g.cyl(0.1, 0.2, 0.12, 6, { p: [sx * 1.08, 1.02, -0.7], c: DARK });
    }
    g.cyl(0.015, 0.015, 0.8, 4, { p: [-0.9, 1.0, 0.8], c: BLACK });
    g.box(0.07, 0.07, 0.07, { p: [-0.9, 1.42, 0.8], c: 0x9ff3ff, glow: 1 });
    const ring = new GB();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ring.box(0.42, 0.06, 0.1, {
        p: [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5],
        r: [0, -a + Math.PI / 2, 0],
        c: i % 2 ? WHITE : DARK,
      });
    }
    ring.cyl(0, 0.1, 0.22, 5, { p: [0, 0.14, 0], c: 0x9ff3ff, glow: 1 });
    ring.cyl(0.1, 0, 0.22, 5, { p: [0, -0.08, 0], c: 0x9ff3ff, glow: 1 });
    M.laboratorio = {
      body: g.build(),
      height: 2.0,
      parts: [{ geo: ring.build(), pivot: [0, 1.82, 0], kind: 'spin', speed: 1.6, tilt: 0.3 }],
    };
  }
  for (let lvl = 1; lvl <= 3; lvl++) M[lvl === 1 ? 'torretta' : 'torretta' + lvl] = turretModel(lvl);
  return M;
}

// ---- torretta (2x2): tre livelli, ogni volta più alta, più corazzata e con più canne
function turretModel(lvl) {
  const g = new GB(),
    n = lvl - 1,
    up = n * 0.18,
    k = 1 + n * 0.13,
    R8 = [0, Math.PI / 8, 0];
  g.cyl(0.82, 0.92, 0.2, 8, { p: [0, 0.1, 0], r: R8, c: 0x8a8f93 });
  g.cyl(0.55 + n * 0.05, 0.72 + n * 0.06, 0.5 + up, 8, { p: [0, 0.2 + (0.5 + up) / 2, 0], r: R8, c: WHITE });
  g.cyl(0.57 + n * 0.05, 0.57 + n * 0.05, 0.08, 8, { p: [0, 0.66 + up, 0], r: R8, team: 1 });
  if (lvl >= 2) g.cyl(0.7 + n * 0.05, 0.74 + n * 0.05, 0.1, 8, { p: [0, 0.3, 0], r: R8, c: YELLOW });
  if (lvl >= 3) g.cyl(0.66, 0.7, 0.12, 8, { p: [0, 0.52, 0], r: R8, c: DARK });
  const feet = lvl === 1 ? 4 : 8;
  for (let i = 0; i < feet; i++) {
    const a = (i * Math.PI * 2) / feet + Math.PI / 4;
    g.tbox(0.3, 0.4 + up * 0.6, 0.2, 0.8, 0.6, {
      p: [Math.sin(a) * 0.76, 0.3 + up * 0.3, Math.cos(a) * 0.76],
      r: [0, a, 0],
      c: DARK,
    });
  }
  const head = new GB(),
    hy = 0.14 + 0.18 * k;
  head.cyl(0.4 * k, 0.46 * k, 0.14, 8, { p: [0, 0.07, 0], c: DARK });
  head.tbox(0.74 * k, 0.36 * k, 0.66 * k, 0.74, 0.76, { p: [-0.02, hy, 0], c: WHITE }, 0.04);
  head.box(0.4 * k, 0.06, 0.4 * k, { p: [-0.04, hy + 0.18 * k + 0.03, 0], team: 1 });
  head.box(0.24, 0.3 * k, 0.5 * k, { p: [-0.4 * k, hy - 0.02, 0], c: DARK });
  head.box(0.05, 0.1, 0.36 * k, { p: [0.36 * k, hy + 0.06, 0], team: 1, glow: 1 });
  const rows = lvl === 3 ? [hy - 0.1, hy + 0.1] : [hy - 0.02];
  const len = 0.7 + n * 0.14,
    rad = lvl === 2 ? 0.085 : 0.065,
    bz = 0.17 * k;
  for (const y of rows) {
    for (const z of [-bz, bz]) {
      head.tube(rad, len, 6, { p: [0.27 * k + len / 2, y, z], c: BLACK });
      head.tube(rad + 0.025, 0.12, 6, { p: [0.27 * k + len, y, z], c: DARK });
      head.box(0.24, 0.16, 0.16, { p: [0.36 * k, y, z], c: STEEL });
    }
  }
  if (lvl >= 2) {
    // piastre laterali
    for (const z of [-1, 1]) head.box(0.5 * k, 0.3 * k, 0.07, { p: [-0.02, hy, z * 0.37 * k], team: 1 });
  }
  if (lvl >= 3) {
    // radar e antenna
    head.box(0.04, 0.5, 0.04, { p: [-0.3, hy + 0.5, 0.18], c: DARK });
    head.box(0.07, 0.07, 0.07, { p: [-0.3, hy + 0.78, 0.18], c: 0xff4030, glow: 1 });
    head.tbox(0.3, 0.12, 0.3, 0.5, 0.5, { p: [-0.22, hy + 0.3, -0.14], c: LIGHT });
  }
  return {
    body: g.build(),
    height: 1.3 + up * 2,
    parts: [
      { geo: head.build(), pivot: [0, 0.7 + up, 0], kind: 'aim', muzzle: 0.27 * k + len + 0.05, my: hy },
    ],
  };
}

// bandiera del punto di raccolta di una fabbrica
export function flagGeometry() {
  const g = new GB();
  g.cyl(0.16, 0.2, 0.06, 8, { p: [0, 0.03, 0], c: DARK });
  g.cyl(0.03, 0.03, 1.5, 6, { p: [0, 0.78, 0], c: LIGHT });
  g.box(0.56, 0.32, 0.03, { p: [0.3, 1.34, 0], team: 1, glow: 0.35 });
  g.box(0.14, 0.32, 0.035, { p: [0.09, 1.34, 0], c: WHITE });
  g.cyl(0.05, 0.05, 0.05, 6, { p: [0, 1.55, 0], c: YELLOW });
  return g.build();
}

// ---------------------------------------------------------------- rocce e cristalli
export function rockGeometry(rock) {
  const rng = makeRng(77),
    P = [],
    C = [];
  const side = new THREE.Color(0x3d3632),
    side2 = new THREE.Color(0x2b2624),
    top = new THREE.Color(0x6e6258),
    top2 = new THREE.Color(0x857768);
  const isRock = (x, y) => x >= 0 && y >= 0 && x < N && y < N && rock[y * N + x] === 1;
  const tri = (a, b, c, col) => {
    P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) C.push(col.r, col.g, col.b);
  };
  function chunk(cx, cz, R, H) {
    const n = 5 + Math.floor(rng() * 3),
      rot = rng() * 6.28,
      tr = 0.5 + rng() * 0.28;
    const ox = (rng() - 0.5) * R * 0.3,
      oz = (rng() - 0.5) * R * 0.3,
      slope = (rng() - 0.5) * 0.5 * H;
    const b = [],
      t = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * 6.283,
        rr = R * (0.8 + rng() * 0.4);
      b.push([cx + Math.cos(a) * rr, -0.1, cz + Math.sin(a) * rr]);
      t.push([
        cx + ox + Math.cos(a) * rr * tr,
        H + Math.cos(a) * slope * 0.5 + (rng() - 0.5) * 0.12,
        cz + oz + Math.sin(a) * rr * tr,
      ]);
    }
    const tc = [cx + ox, H + 0.05, cz + oz];
    const k = rng();
    const cs = side.clone().lerp(side2, rng()),
      ct = top.clone().lerp(top2, k);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const shade = cs.clone().multiplyScalar(0.85 + rng() * 0.3);
      tri(b[i], t[i], b[j], shade);
      tri(b[j], t[i], t[j], shade);
      tri(t[i], tc, t[j], ct);
    }
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!rock[y * N + x]) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isRock(x + dx, y + dy)) nb++;
      const inner = nb >= 9;
      chunk(
        x + 0.5 + (rng() - 0.5) * 0.3,
        y + 0.5 + (rng() - 0.5) * 0.3,
        inner ? 0.95 : 0.72,
        inner ? 1.1 + rng() * 1.1 : 0.5 + rng() * 0.7,
      );
    }
  // bordo dell'altopiano, fuori dalla zona giocabile
  for (let i = -2; i < N + 2; i += 1)
    for (let k = 0; k < 2; k++) {
      for (const s of [0, 1, 2, 3]) {
        if (rng() < 0.22) continue;
        const d = -0.9 - k * 1.5 - rng() * 0.7,
          t = i + rng();
        const x = s === 0 ? t : s === 1 ? t : s === 2 ? d : N - d,
          z = s === 0 ? d : s === 1 ? N - d : t;
        chunk(x, z, 0.75 + rng() * 0.6, 0.35 + rng() * 0.9 + k * 0.3);
      }
    }
  // sassi sparsi (solo decorativi, bassi)
  for (let i = 0; i < 260; i++) {
    const x = rng() * N,
      z = rng() * N;
    if (isRock(Math.floor(x), Math.floor(z))) continue;
    chunk(x, z, 0.1 + rng() * 0.16, 0.05 + rng() * 0.09);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.computeVertexNormals();
  return g;
}

export function crystalGeometry() {
  const g = new GB();
  // cobalto: colonna di roccia scura a sei lati, spezzata, con la vena blu accesa in cima
  g.cyl(0.21, 0.24, 0.42, 6, { p: [0, 0.21, 0], c: 0x27304a, glow: 0 });
  g.cyl(0.215, 0.215, 0.09, 6, { p: [0, 0.465, 0], c: 0x1f4dff, glow: 0.85 });
  g.cyl(0.15, 0.2, 0.05, 6, { p: [0, 0.535, 0], c: 0x6fb4ff, glow: 0.9 });
  return g.build();
}

export function projectileGeometry() {
  const g = new GB();
  g.cyl(0, 0.07, 0.16, 5, { p: [0.14, 0, 0], r: [0, 0, -Math.PI / 2], c: 0xffffff, glow: 1 });
  g.cyl(0.07, 0.06, 0.24, 5, { p: [-0.06, 0, 0], r: [0, 0, -Math.PI / 2], c: 0xdddddd, glow: 0.6 });
  g.box(0.08, 0.2, 0.02, { p: [-0.16, 0, 0], c: 0xff5030, glow: 0.6 });
  g.box(0.08, 0.02, 0.2, { p: [-0.16, 0, 0], c: 0xff5030, glow: 0.6 });
  return g.build();
}

// ---------------------------------------------------------------- immagini
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Trama del terreno ripetuta: sabbia calda con crepe, lastre e sassolini.
export function groundDetailTexture() {
  const S = 1024,
    c = canvas(S, S),
    x = c.getContext('2d'),
    rng = makeRng(31);
  x.fillStyle = '#d99f5c';
  x.fillRect(0, 0, S, S);
  const wrap = (fn) => {
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S]) {
        x.save();
        x.translate(ox, oy);
        fn();
        x.restore();
      }
  };
  // macchie morbide
  for (let i = 0; i < 90; i++) {
    const px = rng() * S,
      py = rng() * S,
      r = 40 + rng() * 120,
      light = rng() < 0.5;
    wrap(() => {
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, light ? 'rgba(244,196,128,0.22)' : 'rgba(170,104,50,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  // lastre poligonali appena più scure o più chiare
  for (let i = 0; i < 46; i++) {
    const px = rng() * S,
      py = rng() * S,
      r = 16 + rng() * 46,
      n = 5 + Math.floor(rng() * 3),
      rot = rng() * 6.28,
      light = rng() < 0.35;
    const pts = [];
    for (let k = 0; k < n; k++) {
      const a = rot + (k / n) * 6.283,
        rr = r * (0.7 + rng() * 0.5);
      pts.push([px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.9]);
    }
    wrap(() => {
      x.beginPath();
      pts.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
      x.closePath();
      x.fillStyle = light ? 'rgba(250,208,146,0.3)' : 'rgba(176,112,58,0.3)';
      x.fill();
      x.strokeStyle = light ? 'rgba(150,92,44,0.25)' : 'rgba(255,214,150,0.22)';
      x.lineWidth = 1.5;
      x.stroke();
    });
  }
  // crepe
  for (let i = 0; i < 26; i++) {
    let px = rng() * S,
      py = rng() * S,
      a = rng() * 6.28;
    const pts = [[px, py]];
    const len = 6 + Math.floor(rng() * 12);
    for (let k = 0; k < len; k++) {
      a += (rng() - 0.5) * 1.3;
      const st = 10 + rng() * 22;
      px += Math.cos(a) * st;
      py += Math.sin(a) * st;
      pts.push([px, py]);
    }
    wrap(() => {
      x.lineCap = 'round';
      x.lineJoin = 'round';
      x.beginPath();
      pts.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
      x.strokeStyle = 'rgba(110,62,30,0.5)';
      x.lineWidth = 2.2;
      x.stroke();
      x.beginPath();
      pts.forEach((p, k) => (k ? x.lineTo(p[0] + 1.5, p[1] + 1.5) : x.moveTo(p[0] + 1.5, p[1] + 1.5)));
      x.strokeStyle = 'rgba(255,220,160,0.28)';
      x.lineWidth = 1.2;
      x.stroke();
    });
  }
  // sassolini e granelli
  for (let i = 0; i < 1500; i++) {
    const px = rng() * S,
      py = rng() * S,
      r = 0.6 + rng() * 1.8,
      d = rng() < 0.5;
    x.fillStyle = d ? 'rgba(120,70,34,0.35)' : 'rgba(255,224,170,0.35)';
    x.beginPath();
    x.arc(px, py, r, 0, 6.283);
    x.fill();
  }
  for (let i = 0; i < 70; i++) {
    const px = 10 + rng() * (S - 20),
      py = 10 + rng() * (S - 20),
      r = 2.5 + rng() * 4;
    x.fillStyle = 'rgba(90,52,28,0.35)';
    x.beginPath();
    x.ellipse(px + 1.5, py + 1.5, r, r * 0.7, rng() * 3, 0, 6.283);
    x.fill();
    x.fillStyle = rng() < 0.5 ? '#b98552' : '#8f6a48';
    x.beginPath();
    x.ellipse(px, py, r, r * 0.7, rng() * 3, 0, 6.283);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Mappa grande del terreno: variazioni di colore, ombra ai piedi delle rocce, terra scura sotto i cristalli,
// piazzali chiari attorno alle basi. Valore 128 = neutro (viene moltiplicata per 2).
export const GROUND_MARGIN = 6;
export function groundMacroTexture(map) {
  const S = 512,
    G = N + GROUND_MARGIN * 2,
    k = S / G,
    rng = makeRng(99);
  const c = canvas(S, S),
    x = c.getContext('2d');
  x.fillStyle = 'rgb(128,128,128)';
  x.fillRect(0, 0, S, S);
  const W = (v) => (v + GROUND_MARGIN) * k;
  for (let i = 0; i < 60; i++) {
    const px = rng() * S,
      py = rng() * S,
      r = 30 + rng() * 90,
      t = rng();
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(
      0,
      t < 0.4 ? 'rgba(146,138,120,0.5)' : t < 0.75 ? 'rgba(118,116,122,0.3)' : 'rgba(140,124,108,0.45)',
    );
    g.addColorStop(1, 'rgba(128,128,128,0)');
    x.fillStyle = g;
    x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  // piazzali delle basi
  for (const b of map.bases) {
    const px = W(b.gx + 2),
      py = W(b.gy + 2),
      r = 11 * k;
    const g = x.createRadialGradient(px, py, r * 0.3, px, py, r);
    g.addColorStop(0, 'rgba(160,150,138,0.75)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    x.fillStyle = g;
    x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  // terra bruciata sotto i cristalli
  for (const f of map.fields)
    for (const i of f.cells) {
      const px = W((i % N) + 0.5),
        py = W(((i / N) | 0) + 0.5),
        r = 1.5 * k;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(34,40,58,0.9)');
      g.addColorStop(0.6, 'rgba(40,48,66,0.55)');
      g.addColorStop(1, 'rgba(56,62,76,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    }
  // ombra morbida ai piedi delle rocce: maschera sfocata a mano (ctx.filter non c'è ovunque)
  const img = x.getImageData(0, 0, S, S),
    d = img.data;
  let m = new Float32Array(S * S);
  for (let py = 0; py < S; py++)
    for (let px = 0; px < S; px++) {
      const wx = px / k - GROUND_MARGIN,
        wy = py / k - GROUND_MARGIN,
        cx = Math.floor(wx),
        cy = Math.floor(wy);
      const out = cx < 0 || cy < 0 || cx >= N || cy >= N;
      m[py * S + px] = out
        ? wx < -0.8 || wy < -0.8 || wx > N + 0.8 || wy > N + 0.8
          ? 1
          : 0
        : map.rock[cy * N + cx];
    }
  const blur = (src, R) => {
    const tmp = new Float32Array(S * S),
      out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      let acc = 0;
      for (let i = -R; i <= R; i++) acc += src[y * S + Math.min(S - 1, Math.max(0, i))];
      for (let px = 0; px < S; px++) {
        tmp[y * S + px] = acc / (2 * R + 1);
        acc += src[y * S + Math.min(S - 1, px + R + 1)] - src[y * S + Math.max(0, px - R)];
      }
    }
    for (let px = 0; px < S; px++) {
      let acc = 0;
      for (let i = -R; i <= R; i++) acc += tmp[Math.min(S - 1, Math.max(0, i)) * S + px];
      for (let y = 0; y < S; y++) {
        out[y * S + px] = acc / (2 * R + 1);
        acc += tmp[Math.min(S - 1, y + R + 1) * S + px] - tmp[Math.max(0, y - R) * S + px];
      }
    }
    return out;
  };
  m = blur(blur(m, 5), 4);
  for (let i = 0; i < S * S; i++) {
    const a = Math.min(1, m[i] * 1.5) * 0.5;
    d[i * 4] *= 1 - a;
    d[i * 4 + 1] *= 1 - a * 1.05;
    d[i * 4 + 2] *= 1 - a * 0.95;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Atlante dei segni sul terreno (4x2 caselle): anello di selezione, alone, segnale di movimento,
// mirino d'attacco, cerchio sottile, impronta quadrata, bruciatura, piazzola di cantiere.
export function decalAtlas() {
  const C = 128,
    c = canvas(C * 4, C * 2),
    x = c.getContext('2d');
  const cell = (i, fn) => {
    x.save();
    x.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2);
    fn();
    x.restore();
  };
  x.strokeStyle = '#fff';
  x.fillStyle = '#fff';
  x.lineCap = 'butt';
  cell(0, () => {
    x.lineWidth = 9;
    for (let i = 0; i < 4; i++) {
      x.beginPath();
      x.arc(0, 0, 52, i * 1.571 + 0.2, i * 1.571 + 1.37);
      x.stroke();
    }
    x.globalAlpha = 0.25;
    x.lineWidth = 3;
    x.beginPath();
    x.arc(0, 0, 44, 0, 6.283);
    x.stroke();
  });
  cell(1, () => {
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-64, -64, 128, 128);
  });
  cell(2, () => {
    x.lineWidth = 7;
    x.beginPath();
    x.arc(0, 0, 50, 0, 6.283);
    x.stroke();
    x.lineWidth = 6;
    x.beginPath();
    x.arc(0, 0, 26, 0, 6.283);
    x.stroke();
    x.beginPath();
    x.arc(0, 0, 7, 0, 6.283);
    x.fill();
  });
  cell(3, () => {
    x.lineWidth = 8;
    x.beginPath();
    x.arc(0, 0, 44, 0, 6.283);
    x.stroke();
    for (let i = 0; i < 4; i++) {
      x.save();
      x.rotate(i * 1.571);
      x.fillRect(-5, -62, 10, 30);
      x.restore();
    }
    x.beginPath();
    x.arc(0, 0, 8, 0, 6.283);
    x.fill();
  });
  cell(4, () => {
    // cerchio della gittata: bordo tratteggiato e interno appena velato
    x.globalAlpha = 0.09;
    x.beginPath();
    x.arc(0, 0, 61, 0, 6.283);
    x.fill();
    x.globalAlpha = 1;
    x.lineWidth = 3.2;
    x.setLineDash([9, 6]);
    x.beginPath();
    x.arc(0, 0, 61, 0, 6.283);
    x.stroke();
    x.setLineDash([]);
  });
  cell(5, () => {
    x.globalAlpha = 0.3;
    x.fillRect(-60, -60, 120, 120);
    x.globalAlpha = 1;
    x.lineWidth = 6;
    x.strokeRect(-58, -58, 116, 116);
    x.lineWidth = 10;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        x.beginPath();
        x.moveTo(sx * 58, sy * 30);
        x.lineTo(sx * 58, sy * 58);
        x.lineTo(sx * 30, sy * 58);
        x.stroke();
      }
  });
  cell(6, () => {
    const r = makeRng(3);
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.283,
        d = r() * 34,
        s = 10 + r() * 22;
      const g = x.createRadialGradient(
        Math.cos(a) * d,
        Math.sin(a) * d,
        0,
        Math.cos(a) * d,
        Math.sin(a) * d,
        s,
      );
      g.addColorStop(0, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(-64, -64, 128, 128);
    }
  });
  cell(7, () => {
    x.globalAlpha = 0.5;
    x.fillRect(-60, -60, 120, 120);
    x.globalAlpha = 1;
    x.save();
    x.beginPath();
    x.rect(-60, -60, 120, 120);
    x.clip();
    x.lineWidth = 9;
    for (let i = -8; i < 9; i++) {
      x.beginPath();
      x.moveTo(i * 26 - 70, 70);
      x.lineTo(i * 26 + 70, -70);
      x.stroke();
    }
    x.restore();
    x.clearRect(-48, -48, 96, 96);
    x.globalAlpha = 0.35;
    x.fillRect(-48, -48, 96, 96);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// Atlante delle particelle (4x1): sbuffo morbido, bagliore a stella, anello d'urto, scintilla.
export function particleAtlas() {
  const C = 128,
    c = canvas(C * 4, C),
    x = c.getContext('2d');
  const cell = (i, fn) => {
    x.save();
    x.translate(i * C + C / 2, C / 2);
    fn();
    x.restore();
  };
  cell(0, () => {
    const r = makeRng(11);
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.283,
        d = r() * 22,
        s = 22 + r() * 20;
      const px = Math.cos(a) * d,
        py = Math.sin(a) * d;
      const g = x.createRadialGradient(px, py, 0, px, py, s);
      g.addColorStop(0, 'rgba(255,255,255,0.42)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(-64, -64, 128, 128);
    }
  });
  cell(1, () => {
    let g = x.createRadialGradient(0, 0, 0, 0, 0, 60);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-64, -64, 128, 128);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      x.save();
      x.rotate(i * 0.785);
      g = x.createLinearGradient(-62, 0, 62, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.8)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(-62, 0);
      x.lineTo(0, i % 2 ? -3 : -6);
      x.lineTo(62, 0);
      x.lineTo(0, i % 2 ? 3 : 6);
      x.fill();
      x.restore();
    }
  });
  cell(2, () => {
    const g = x.createRadialGradient(0, 0, 36, 0, 0, 62);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-64, -64, 128, 128);
  });
  cell(3, () => {
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-64, -64, 128, 128);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
