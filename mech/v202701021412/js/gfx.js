// Progetto Mech - modelli e immagini generati dal codice (nessun file esterno).
import * as THREE from '../vendor/three.module.js';
import { N, makeRng } from './sim.js';
import { MARGIN as GROUND_MARGIN } from './terrain.js';

export const TEAM_COLORS = [0x1e8fff, 0xff4a2e, 0xffc02a, 0xc070ff];
export const TEAM_CSS = ['#3aa0ff', '#ff5a3c', '#ffc02a', '#c070ff'];
// il colore dell'avversario è quello della sua tribù
export function setTeamColor(t, hex) {
  TEAM_COLORS[t] = hex;
  TEAM_CSS[t] = '#' + hex.toString(16).padStart(6, '0');
}
export const WEAPON_COLORS = {
  mitra: 0xffd36b,
  supermitra: 0xffe24a,
  laser: 0xff58e6,
  cannone: 0xffa040,
  missili: 0xffb060,
  centro: 0xfff0a0,
  torretta: 0xfff0a0,
  lanciamissili: 0xffb060,
  lame: 0xffa040,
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
// wh: ruote [x, z, raggio] da un solo lato (l'altro è speculare)
export const MECH_DIM = {
  leggero: { s: 0.86, hipY: 0.34, legZ: 0.3, wz: 0.3, wy: 0.26, muzzle: 0.55, h: 1.0, wh: [[0.3, 0.34, 0.18], [-0.3, 0.34, 0.18]] },
  corsa: { s: 0.86, hipY: 0.28, legZ: 0.36, wz: 0.3, wy: 0.2, muzzle: 0.55, h: 0.85, wh: [[0.46, 0.36, 0.2], [-0.4, 0.4, 0.24]] },
  medio: { s: 1.0, hipY: 0.44, legZ: 0.44, wz: 0.43, wy: 0.3, muzzle: 0.68, h: 1.25, wh: [[0.48, 0.45, 0.22], [0, 0.47, 0.22], [-0.48, 0.45, 0.22]] },
  pesante: { s: 1.22, hipY: 0.5, legZ: 0.55, wz: 0.6, wy: 0.36, muzzle: 0.85, h: 1.55 },
  zampe: { s: 1.0, hipY: 0.52, legZ: 0.5, wz: 0.38, wy: 0.26, muzzle: 0.62, h: 1.3, legs: true },
  volante: { s: 0.9, hipY: 0.42, legZ: 0.24, wz: 0.34, wy: 0.24, muzzle: 0.6, h: 1.1 },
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
  const wheel = new GB(); // raggio 1, larghezza 0,8
  wheel.cyl(1, 1, 0.8, 12, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0], c: BLACK });
  wheel.cyl(0.6, 0.6, 0.88, 8, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0], c: LIGHT });
  for (const a of [0, Math.PI / 2]) wheel.box(1.1, 0.22, 0.94, { p: [0, 0, 0], r: [0, 0, a], c: DARK });
  return { thigh: thigh.build(), shin: shin.build(), wheel: wheel.build() };
}

export function mechHip(ch) {
  const g = new GB(),
    d = MECH_DIM[ch],
    s = d.s;
  if (ch === 'volante') {
    // telaio a croce con quattro motori: niente gambe
    g.tbox(0.62, 0.16, 0.42, 0.85, 0.8, { p: [0, -0.02, 0], c: LIGHT });
    g.box(0.5, 0.06, 0.46, { p: [0, 0.05, 0], team: 1 });
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        g.box(0.46, 0.07, 0.1, { p: [x * 0.3, 0, z * 0.32], r: [0, x * z * -0.7, 0], c: DARK });
        g.cyl(0.25, 0.22, 0.14, 8, { p: [x * 0.5, 0.02, z * 0.52], c: WHITE });
        g.cyl(0.2, 0.2, 0.02, 8, { p: [x * 0.5, 0.1, z * 0.52], c: BLACK });
        g.box(0.36, 0.02, 0.05, { p: [x * 0.5, 0.12, z * 0.52], r: [0, x + z, 0], c: STEEL });
        g.cyl(0.13, 0.19, 0.08, 8, { p: [x * 0.5, -0.09, z * 0.52], c: 0x8ff0ff, glow: 1 });
        g.cyl(0.255, 0.255, 0.04, 8, { p: [x * 0.5, 0.05, z * 0.52], team: 1 });
      }
    g.box(0.1, 0.1, 0.2, { p: [0.34, -0.02, 0], team: 1, glow: 1 });
    for (const z of [-1, 1]) g.box(0.4, 0.04, 0.04, { p: [0, -0.2, z * 0.18], c: DARK });
    return g.build();
  }
  // sotto il busto: telaio delle ruote, cingoli oppure corpo delle zampe (origine all'altezza hipY)
  if (ch === 'pesante') {
    g.tbox(1.0, 0.3, 0.66, 0.9, 0.9, { p: [0, -0.06, 0], c: LIGHT });
    for (const z of [-1, 1]) {
      const zz = z * 0.52;
      g.box(1.02, 0.4, 0.3, { p: [0, -0.24, zz], c: BLACK });
      for (const x of [-0.5, 0.5]) g.cyl(0.2, 0.2, 0.3, 10, { p: [x, -0.24, zz], r: [Math.PI / 2, 0, 0], c: BLACK });
      for (const x of [-0.42, -0.14, 0.14, 0.42]) g.cyl(0.12, 0.12, 0.33, 8, { p: [x, -0.28, zz], r: [Math.PI / 2, 0, 0], c: GREY });
      for (let i = 0; i < 6; i++) g.box(0.07, 0.43, 0.31, { p: [-0.5 + i * 0.2, -0.24, zz], c: DARK });
      g.box(1.1, 0.07, 0.36, { p: [0, 0.01, zz], team: 1 });
    }
  } else if (d.legs) {
    g.cyl(0.3, 0.36, 0.18, 8, { p: [0, 0, 0], c: LIGHT });
    g.cyl(0.38, 0.38, 0.06, 8, { p: [0, -0.03, 0], team: 1 });
    g.cyl(0.16, 0.24, 0.12, 8, { p: [0, -0.13, 0], c: DARK });
  } else {
    const [fx, fz] = d.wh[0],
      L = fx - d.wh[d.wh.length - 1][0];
    if (ch === 'corsa') {
      // muso basso e affilato, alettone dietro
      g.tbox(1.15, 0.14, 0.42, 0.7, 0.8, { p: [0.05, 0, 0], c: LIGHT });
      g.tbox(0.34, 0.1, 0.5, 0.4, 0.7, { p: [0.6, -0.05, 0], team: 1 });
      g.box(0.14, 0.04, 0.72, { p: [-0.62, 0.28, 0], team: 1 });
      for (const z of [-0.26, 0.26]) g.box(0.06, 0.24, 0.05, { p: [-0.6, 0.15, z], c: DARK });
    } else {
      g.tbox(L + 0.42, 0.2 * s, fz * 1.5, 0.9, 0.9, { p: [0, -0.02, 0], c: LIGHT });
      g.box(L + 0.5, 0.05, fz * 1.56, { p: [0, 0.08 * s, 0], team: 1 });
      g.box(0.1, 0.12, fz * 1.3, { p: [L / 2 + 0.24, -0.04, 0], c: DARK });
    }
    for (const [x, z, r] of d.wh) g.box(0.08, 0.07, z * 2, { p: [x, r - d.hipY, 0], c: DARK });
  }
  g.cyl(0.13 * s, 0.17 * s, 0.1 * s, 8, { p: [0, 0.12 * s, 0], c: STEEL });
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
    } else if (wp === 'supermitra') {
      // tre canne rotanti per braccio
      g.box(0.36 * s, 0.26 * s, 0.22 * s, { p: [-0.02, y, z], c: YELLOW });
      g.box(0.14 * s, 0.28 * s, 0.24 * s, { p: [-0.12 * s, y, z], c: DARK });
      for (let i = 0; i < 3; i++)
        g.tube(0.035 * s, 0.5 * s, 6, { p: [0.4 * s, y + Math.sin(i * 2.09) * 0.065 * s, z + Math.cos(i * 2.09) * 0.065 * s], c: BLACK });
      for (const k of [0.3, 0.58]) g.tube(0.11 * s, 0.05 * s, 8, { p: [k * s, y, z], c: STEEL });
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
    } else if (wp === 'mine') {
      // cassone con le mine in fila e lo scivolo che le lascia cadere dietro
      g.box(0.5 * s, 0.26 * s, 0.24 * s, { p: [-0.1 * s, y, z], c: DARK });
      g.box(0.52 * s, 0.05 * s, 0.26 * s, { p: [-0.1 * s, y + 0.14 * s, z], team: 1 });
      for (const k of [-0.26, -0.08, 0.1]) g.cyl(0.07 * s, 0.07 * s, 0.05 * s, 8, { p: [k * s, y + 0.19 * s, z], c: 0xffa040, glow: 0.7 });
      g.box(0.3 * s, 0.05 * s, 0.2 * s, { p: [-0.44 * s, y - 0.16 * s, z], r: [0, 0, 0.5], c: STEEL });
    } else if (wp === 'lame') {
      // braccio con una lunga lama incandescente
      g.box(0.3 * s, 0.13 * s, 0.13 * s, { p: [0.06 * s, y, z], c: DARK });
      g.cyl(0.1 * s, 0.1 * s, 0.16 * s, 8, { p: [0.2 * s, y, z], r: [Math.PI / 2, 0, 0], c: STEEL });
      g.box(0.62 * s, 0.17 * s, 0.05 * s, { p: [0.54 * s, y - 0.02 * s, z], r: [0, 0, -0.12], c: LIGHT });
      g.box(0.66 * s, 0.045 * s, 0.06 * s, {
        p: [0.55 * s, y - 0.11 * s, z],
        r: [0, 0, -0.12],
        c: 0xff8a2a,
        glow: 1,
      });
      g.tbox(0.05 * s, 0.2 * s, 0.17 * s, 0.05, 0.3, {
        p: [0.92 * s, y - 0.07 * s, z],
        r: [0, 0, -Math.PI / 2],
        c: 0xffb060,
        glow: 0.6,
      });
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
  if (ch === 'volante') {
    g.tbox(0.6, 0.26, 0.4, 0.7, 0.7, { p: [0.03, 0.2, 0], c: WHITE }, 0.04);
    g.box(0.07, 0.1, 0.26, { p: [0.29, 0.21, 0], team: 1, glow: 1 });
    g.box(0.26, 0.05, 0.26, { p: [-0.02, 0.35, 0], team: 1 });
    g.box(0.24, 0.14, 0.3, { p: [-0.32, 0.2, 0], c: DARK });
    g.tbox(0.18, 0.26, 0.04, 0.5, 1, { p: [-0.38, 0.4, 0], team: 1 });
  } else if (ch === 'leggero' || ch === 'corsa') {
    g.tbox(0.56, 0.34, 0.44, 0.72, 0.8, { p: [0.02, 0.24, 0], c: WHITE }, 0.04);
    g.box(0.3, 0.06, 0.3, { p: [0, 0.44, 0], team: 1 });
    g.box(0.06, 0.13, 0.3, { p: [0.29, 0.27, 0], team: 1, glow: 1 });
    g.box(0.2, 0.22, 0.36, { p: [-0.3, 0.22, 0], c: DARK });
    g.box(0.14, 0.05, 0.46, { p: [0.05, 0.1, 0], c: GREY });
    g.cyl(0.012, 0.012, 0.34, 4, { p: [-0.25, 0.55, 0.12], c: BLACK });
  } else if (ch === 'medio' || ch === 'zampe') {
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
  for (const kind of ['', 'G', 'A', 'GA']) {
    const big = kind.includes('G'); // G: fuoco o gittata, A: vita o corazza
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
    if (kind.includes('A')) {
      // piastre tutto attorno e spigoli rinforzati
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        if (i === 7 || i === 0) continue; // davanti c'è l'ingresso
        g.box(0.95, 0.75, 0.16, { p: [Math.sin(a) * 1.72, 0.62, Math.cos(a) * 1.72], r: [0, a, 0], c: GREY });
        g.box(0.7, 0.1, 0.2, { p: [Math.sin(a) * 1.72, 0.9, Math.cos(a) * 1.72], r: [0, a, 0], team: 1 });
      }
      g.cyl(1.42, 1.5, 0.22, 8, { p: [0, 1.28, 0], r: [0, Math.PI / 8, 0], c: GREY });
    }
    const dish = new GB();
    dish.cyl(0.55, 0.16, 0.2, 8, { p: [0, 0.2, 0], r: [0.5, 0, 0], c: WHITE });
    dish.cyl(0.47, 0.1, 0.04, 8, { p: [0, 0.27, 0.035], r: [0.5, 0, 0], c: GREY });
    dish.cyl(0.02, 0.02, 0.34, 4, { p: [0, 0.38, 0.1], r: [0.5, 0, 0], c: BLACK });
    dish.box(0.08, 0.08, 0.08, { p: [0, 0.52, 0.18], team: 1, glow: 1 });
    dish.cyl(0.07, 0.09, 0.14, 6, { p: [0, 0.05, 0], c: DARK });
    const gun = new GB(),
      q = big ? 1.75 : 1; // potenziato: una torre vera
    gun.cyl(0.34 * q, 0.4 * q, 0.22, 8, { p: [0, 0.11, 0], c: DARK });
    gun.tbox(0.5 * q, 0.26 * q, 0.46 * q, 0.8, 0.8, { p: [0.02, 0.2 + 0.13 * q, 0], c: WHITE });
    gun.box(0.3 * q, 0.06, 0.3 * q, { p: [0, 0.22 + 0.26 * q, 0], team: 1 });
    for (const z of big ? [-0.27, 0, 0.27] : [-0.12, 0.12]) {
      gun.tube(0.05 * q, 0.6 * q, 6, { p: [0.5 * q, 0.2 + 0.13 * q, z], c: BLACK });
      gun.tube(0.07 * q, 0.1 * q, 6, { p: [0.78 * q, 0.2 + 0.13 * q, z], c: DARK });
    }
    M['centro' + kind] = {
      body: g.build(),
      height: 2.6,
      parts: [
        { geo: dish.build(), pivot: [-1.0, 2.2, -1.0], kind: 'spin', speed: 0.9 },
        { geo: gun.build(), pivot: [0, 1.9, 0], kind: 'aim', muzzle: 0.8 * q, my: 0.2 + 0.13 * q },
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
    // ---- officina (3x3): una tettoia aperta con il banco, un braccio che gira e una chiave inglese sul tetto
    const o = new GB();
    slab(o, 3);
    o.box(2.1, 0.05, 1.5, { p: [0, 0.2, 0.42], c: DARK });
    hazard(o, 2.0, 0, 0.24, 1.2);
    for (const sx of [-1, 1]) {
      o.box(0.26, 1.15, 0.26, { p: [sx * 1.08, 0.74, 0.55], c: WHITE });
      o.box(0.28, 0.16, 0.28, { p: [sx * 1.08, 1.06, 0.55], c: YELLOW });
      o.box(0.26, 1.15, 1.0, { p: [sx * 1.08, 0.74, -0.6], c: WHITE });
      o.cyl(0.13, 0.13, 0.5, 8, { p: [sx * 0.72, 0.42, -0.35], c: YELLOW });
    }
    o.box(2.0, 1.15, 0.24, { p: [0, 0.74, -1.0], c: LIGHT });
    o.box(1.5, 0.3, 0.05, { p: [0, 0.95, -0.86], c: 0xffd27a, glow: 0.9 });
    o.tbox(2.5, 0.2, 2.0, 0.94, 0.9, { p: [0, 1.4, -0.2], team: 1 });
    // la chiave inglese, coricata sul tetto
    const K = [0, 0.7, 0];
    o.box(1.05, 0.09, 0.2, { p: [0, 1.55, -0.2], r: K, c: WHITE });
    const at = (d, e) => [Math.cos(0.7) * d + Math.sin(0.7) * e, 1.55, -0.2 - Math.sin(0.7) * d + Math.cos(0.7) * e];
    for (const s of [-1, 1]) {
      o.box(0.18, 0.1, 0.46, { p: at(s * 0.56, 0), r: K, c: WHITE });
      for (const e of [-1, 1]) o.box(0.28, 0.1, 0.14, { p: at(s * 0.74, e * 0.17), r: K, c: WHITE });
    }
    const arm = new GB();
    arm.cyl(0.13, 0.17, 0.3, 8, { p: [0, 0.1, 0], c: DARK });
    arm.box(0.7, 0.1, 0.12, { p: [0.32, 0.25, 0], c: YELLOW });
    arm.box(0.08, 0.3, 0.08, { p: [0.64, 0.12, 0], c: DARK });
    arm.box(0.09, 0.07, 0.09, { p: [0.64, -0.06, 0], c: 0x9ff3ff, glow: 1 });
    M.officina = {
      body: o.build(),
      height: 1.7,
      parts: [{ geo: arm.build(), pivot: [1.08, 1.6, 0.5], kind: 'spin', speed: 0.9 }],
    };
    M.laboratorio = {
      body: g.build(),
      height: 2.0,
      parts: [{ geo: ring.build(), pivot: [0, 1.82, 0], kind: 'spin', speed: 1.6, tilt: 0.3 }],
    };
  }
  for (let lvl = 1; lvl <= 3; lvl++) {
    M['torretta' + (lvl > 1 ? lvl : '')] = turretModel(lvl);
    M['lanciamissili' + (lvl > 1 ? lvl : '')] = rocketModel(lvl);
  }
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

// ---- torre missilistica (2x2): traliccio alto con due cassoni di missili puntati verso il cielo
function rocketModel(lvl) {
  const g = new GB(),
    n = lvl - 1,
    H = 1.0 + n * 0.16;
  g.tbox(1.7, 0.2, 1.7, 0.94, 0.94, { p: [0, 0.1, 0], c: 0x8a8f93 });
  hazard(g, 1.3, 0, 0.2, 0.8);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      g.box(0.13, H, 0.13, { p: [x * 0.42, 0.2 + H / 2, z * 0.42], r: [z * -0.14, 0, x * 0.14], c: STEEL });
  g.box(0.9, 0.08, 0.9, { p: [0, 0.2 + H * 0.5, 0], c: DARK });
  g.tbox(0.7, 0.34, 0.7, 0.8, 0.8, { p: [0, 0.38, 0], c: WHITE });
  g.cyl(0.46, 0.5, 0.12, 8, { p: [0, 0.22 + H, 0], team: 1 });
  if (lvl >= 2) for (const z of [-1, 1]) g.box(1.3, 0.5, 0.08, { p: [0, 0.42, z * 0.72], c: YELLOW });
  const head = new GB(),
    a = 0.42,
    k = 1 + n * 0.1;
  head.cyl(0.3, 0.36, 0.16, 8, { p: [0, 0.08, 0], c: DARK });
  head.box(0.3, 0.3, 0.24, { p: [-0.05, 0.26, 0], c: LIGHT });
  head.box(0.06, 0.08, 0.16, { p: [0.12, 0.3, 0], team: 1, glow: 1 });
  for (const z of [-1, 1]) {
    head.box(0.86 * k, 0.4 * k, 0.4 * k, { p: [0, 0.42, z * 0.36 * k], r: [0, 0, a], c: WHITE });
    head.box(0.5 * k, 0.42 * k, 0.42 * k, { p: [-0.05, 0.4, z * 0.36 * k], r: [0, 0, a], team: 1 });
    const fx = Math.cos(a) * 0.44 * k,
      fy = Math.sin(a) * 0.44 * k;
    for (const u of [-1, 1])
      for (const v of [-1, 1])
        head.box(0.05, 0.13, 0.13, {
          p: [fx - v * 0.04, 0.42 + fy + v * 0.09 * k, (z * 0.36 + u * 0.09) * k],
          r: [0, 0, a],
          c: 0xff5030,
          glow: 0.7,
        });
  }
  if (lvl >= 3) {
    head.box(0.04, 0.5, 0.04, { p: [-0.34, 0.7, 0], c: DARK });
    head.box(0.08, 0.08, 0.08, { p: [-0.34, 0.98, 0], c: 0xff4030, glow: 1 });
  }
  return {
    body: g.build(),
    height: 1.9 + n * 0.2,
    parts: [{ geo: head.build(), pivot: [0, 0.26 + H, 0], kind: 'aim', muzzle: 0.5, my: 0.7 }],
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

// ---------------------------------------------------------------- cobalto
export function crystalGeometry() {
  const g = new GB();
  g.cyl(0.62, 0.62, 0.01, 8, { p: [0, 0.045, 0], c: 0x232b40 }); // terra scura attorno
  // cobalto: colonna di roccia scura a sei lati, spezzata, con la vena blu accesa in cima
  g.cyl(0.21, 0.24, 0.42, 6, { p: [0, 0.21, 0], c: 0x27304a, glow: 0 });
  g.cyl(0.215, 0.215, 0.09, 6, { p: [0, 0.465, 0], c: 0x1f4dff, glow: 0.85 });
  g.cyl(0.15, 0.2, 0.05, 6, { p: [0, 0.535, 0], c: 0x6fb4ff, glow: 0.9 });
  return g.build();
}

export function mineGeometry() {
  const g = new GB();
  g.cyl(0.17, 0.23, 0.09, 8, { p: [0, 0.05, 0], team: 1 });
  g.cyl(0.07, 0.07, 0.05, 8, { p: [0, 0.12, 0], c: 0xffb040, glow: 1 });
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
const detailCache = {};
export function groundDetailTexture(style = 'sabbia') {
  if (!detailCache[style]) detailCache[style] = PAINT[style] ? paintGround(PAINT[style]) : sandTexture();
  return detailCache[style];
}
// Terreni dipinti: colore di fondo, macchie, fili d'erba o venature, dettagli sparsi.
const PAINT = {
  erba: {
    base: '#7fb052',
    spots: ['rgba(150,196,92,0.35)', 'rgba(70,122,48,0.3)', 'rgba(176,186,96,0.22)'],
    blades: ['rgba(58,112,40,0.5)', 'rgba(168,214,108,0.5)', 'rgba(96,150,58,0.5)'],
    dots: ['#fff6d8', '#ffe27a', '#f4b8d8', '#8a7a58'],
    n: 90,
  },
  neve: {
    base: '#e3ebf4',
    spots: ['rgba(255,255,255,0.6)', 'rgba(168,190,216,0.35)', 'rgba(196,212,232,0.4)'],
    waves: 'rgba(150,176,206,0.35)',
    dots: ['#8f9aa8', '#ffffff', '#b4c2d2'],
    n: 60,
  },
  cenere: {
    base: '#8a7d82',
    spots: ['rgba(56,48,54,0.35)', 'rgba(164,150,152,0.25)', 'rgba(96,80,84,0.35)'],
    cracks: ['rgba(38,30,34,0.7)', 'rgba(255,150,70,0.35)'],
    dots: ['#3c3438', '#aca0a2', '#584c50'],
    n: 160,
  },
};
function paintGround(T) {
  const S = 1024,
    c = canvas(S, S),
    x = c.getContext('2d'),
    rng = makeRng(31);
  x.fillStyle = T.base;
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
  for (let i = 0; i < 110; i++) {
    const px = rng() * S,
      py = rng() * S,
      r = 30 + rng() * 110,
      col = T.spots[Math.floor(rng() * T.spots.length)];
    wrap(() => {
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(128,128,128,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  if (T.blades)
    for (let i = 0; i < 5200; i++) {
      // ciuffi d'erba
      const px = rng() * S,
        py = rng() * S,
        h = 5 + rng() * 9;
      x.strokeStyle = T.blades[Math.floor(rng() * T.blades.length)];
      x.lineWidth = 1.2 + rng();
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + (rng() - 0.5) * 7, py - h);
      x.stroke();
    }
  if (T.waves)
    for (let i = 0; i < 70; i++) {
      // neve increspata dal vento
      const px = rng() * S,
        py = rng() * S,
        w = 40 + rng() * 120;
      wrap(() => {
        x.strokeStyle = T.waves;
        x.lineWidth = 2 + (i % 3);
        x.lineCap = 'round';
        x.beginPath();
        x.moveTo(px, py);
        x.quadraticCurveTo(px + w / 2, py - 10 - (i % 5) * 3, px + w, py + 4);
        x.stroke();
      });
    }
  if (T.cracks)
    for (let i = 0; i < 34; i++) {
      let px = rng() * S,
        py = rng() * S,
        a = rng() * 6.28;
      const pts = [[px, py]];
      for (let k = 0; k < 12; k++) {
        a += (rng() - 0.5) * 1.4;
        px += Math.cos(a) * 18;
        py += Math.sin(a) * 18;
        pts.push([px, py]);
      }
      wrap(() => {
        for (const [col, w] of [
          [T.cracks[0], 3.5],
          [T.cracks[1], i % 4 ? 0 : 1.6],
        ]) {
          if (!w) continue;
          x.strokeStyle = col;
          x.lineWidth = w;
          x.beginPath();
          pts.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
          x.stroke();
        }
      });
    }
  for (let i = 0; i < T.n; i++) {
    const px = 8 + rng() * (S - 16),
      py = 8 + rng() * (S - 16),
      r = 1.6 + rng() * 2.6;
    x.fillStyle = T.dots[Math.floor(rng() * T.dots.length)];
    x.beginPath();
    x.arc(px, py, r, 0, 6.283);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function sandTexture() {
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
  // ombra morbida ai piedi delle rocce: maschera sfocata a mano (ctx.filter non c'è ovunque)
  const img = x.getImageData(0, 0, S, S),
    d = img.data;
  let m = new Float32Array(S * S),
    wet = new Float32Array(S * S); // rive: terra chiara attorno all'acqua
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
        : map.rock[cy * N + cx] && map.rock[cy * N + cx] !== 3
          ? 1
          : 0;
      const q = Math.max(0, Math.min(N - 1, cy)) * N + Math.max(0, Math.min(N - 1, cx));
      if (map.rock[q] === 3) wet[py * S + px] = 1;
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
  wet = blur(blur(wet, 4), 3);
  const lava = map.look && map.look.lava;
  // cima degli altipiani più chiara, così si capisce a colpo d'occhio che sta in alto
  let up = new Float32Array(S * S);
  for (let py = 0; py < S; py++)
    for (let px = 0; px < S; px++) {
      const cx = Math.floor(px / k - GROUND_MARGIN),
        cy = Math.floor(py / k - GROUND_MARGIN);
      if (cx >= 0 && cy >= 0 && cx < N && cy < N) up[py * S + px] = Math.min(1, map.hgt[cy * N + cx] / 2);
    }
  up = blur(up, 3);
  // fango scuro e boscaglia verde (zone.js)
  let mud = new Float32Array(S * S),
    bush = new Float32Array(S * S);
  const soils = map.soil && map.soil.some((q) => q);
  if (soils) {
    for (let py = 0; py < S; py++)
      for (let px = 0; px < S; px++) {
        const cx = Math.floor(px / k - GROUND_MARGIN),
          cy = Math.floor(py / k - GROUND_MARGIN);
        if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
        const q = map.soil[cy * N + cx];
        if (q === 1) mud[py * S + px] = 1;
        else if (q === 2) bush[py * S + px] = 1;
      }
    mud = blur(mud, 2);
    bush = blur(bush, 2);
  }
  for (let i = 0; i < S * S; i++) {
    const a = Math.min(1, m[i] * 1.5) * 0.5;
    d[i * 4] *= 1 - a;
    d[i * 4 + 1] *= 1 - a * 1.05;
    d[i * 4 + 2] *= 1 - a * 0.95;
    for (let c = 0; c < 3; c++) d[i * 4 + c] += (210 - c * 6 - d[i * 4 + c]) * up[i] * 0.6;
    const w = Math.min(1, wet[i] * 2);
    d[i * 4] += ((lava ? 70 : 205) - d[i * 4]) * w * 0.7;
    d[i * 4 + 1] += ((lava ? 40 : 176) - d[i * 4 + 1]) * w * 0.7;
    d[i * 4 + 2] += ((lava ? 36 : 140) - d[i * 4 + 2]) * w * 0.7;
    if (!soils) continue;
    const f = mud[i] * 0.88,
      v = bush[i] * 0.7;
    for (let c = 0; c < 3; c++) d[i * 4 + c] += ([62, 46, 34][c] - d[i * 4 + c]) * f + ([66, 96, 48][c] - d[i * 4 + c]) * v;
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
