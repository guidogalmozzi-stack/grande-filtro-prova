// Progetto Mech - simulazione.
// Nessuna dipendenza da grafica o pagina: gira uguale nel browser e in node.
// Deterministica: stesso seme e stessi comandi = stessa partita.

import { N, buildMap, setSize, WOOD } from './maps.js';
import { ALL, NEED, allows } from './passi.js';
import { RESEARCH, GONE, HQ_UP, HQ_CLOAK, TURRET_UP, TURRET_STEP, researchBlock, backOf, modelOf } from './albero.js';
export { N, buildMap, setSize, RESEARCH };
export const TICK = 0.05; // secondi per passo di simulazione
export const CAP = 20; // limite di mech per squadra, uguale per tutte le basi
export const HARV_PER_REF = 2; // raccoglitori per raffineria

// Dove passa una base oltre al terreno libero: codici di terreno (maps.js) -> velocità lì sopra
const ROCK = 1,
  WATER = 3,
  CLIFF = 4;
export const MOB = [
  {},
  { [ROCK]: 0.55, [CLIFF]: 0.55 }, // zampe
  { [ROCK]: 0.55, [CLIFF]: 0.55, [WATER]: 0.6 }, // anfibie
  { [ROCK]: 1, [CLIFF]: 1 }, // ragno
  { [ROCK]: 0.75, [CLIFF]: 0.75, [WATER]: 1 }, // abissale
];
// Classi di corazza: 0 leggera, 1 media, 2 pesante, 3 edificio, 4 volante
export const CHASSIS = {
  leggero: { name: 'Gomme leggere', short: 'Leggero', hp: 100, speed: 3.0, cost: 65, armor: 0, r: 0.42 },
  zampe: { name: 'Zampe', short: 'Zampe', hp: 185, speed: 2.1, cost: 110, armor: 1, r: 0.52, mob: 1 },
  corsa: { name: 'Da corsa', short: 'Da corsa', hp: 105, speed: 3.8, cost: 75, armor: 0, r: 0.42 },
  medio: { name: 'Gomme medie', short: 'Medio', hp: 190, speed: 2.4, cost: 100, armor: 1, r: 0.52 },
  pesante: { name: 'Cingoli pesanti', short: 'Pesante', hp: 400, speed: 1.5, cost: 160, armor: 2, r: 0.66 },
  volante: { name: 'Volante', short: 'Volante', hp: 210, speed: 3.2, cost: 142, armor: 4, r: 0.44, fly: true },
};
export const WEAPONS = {
  mitra: { name: 'Mitra', dmg: 4.4, cd: 0.2, range: 4.5, cost: 40, mult: [1.3, 1, 0.65, 0.65, 1], speed: 0 },
  // arma da contatto: devastante da vicino, ma bisogna arrivarci; chi vola si raggiunge a fatica
  lame: { name: 'Lame', dmg: 35, cd: 0.8, range: 1.5, cost: 55, mult: [1.3, 1.2, 1.1, 1.3, 0.45], speed: 0, run: 1.3 },
  supermitra: { name: 'Super mitra', dmg: 5.8, cd: 0.17, range: 3.9, cost: 60, mult: [1.5, 1, 0.6, 0.4, 1], speed: 0 },
  // raggio che non si ferma mai: tanti colpi piccoli uno dietro l'altro
  laser: { name: 'Laser', dmg: 4.6, cd: 0.2, range: 5.5, cost: 60, mult: [0.75, 1.5, 0.75, 0.6, 0.9], speed: 0 },
  cannone: { name: 'Cannone', dmg: 38, cd: 1.6, range: 5.5, cost: 70, mult: [0.6, 1.05, 1.5, 1.6, 0.7], speed: 18 },
  // near: sotto questa distanza i colpi fanno solo una parte del danno
  missili: { name: 'Missili', dmg: 44, cd: 2.1, range: 8, cost: 70, mult: [0.7, 1.1, 1.15, 1.2, 1.05], speed: 10, run: 0.95, near: [2.8, 0.45] },
};
// Terreni speciali (map.soil): nessun robot rende allo stesso modo dappertutto.
//   fango: le ruote affondano, i cingoli un po' meno, le zampe no; boscaglia: chi ci sta dentro si vede solo da vicino
export const MUD = 1,
  BUSH = 2;
export const MUD_PACE = { leggero: 0.55, corsa: 0.35, medio: 0.5, pesante: 0.85, zampe: 1.1, volante: 1 };
export const BUSH_SIGHT = 4.5; // da quanto vicino si scopre chi è nella boscaglia
export const BUSH_COVER = 0.55; // parte dei danni che passa se il colpo parte da più lontano
export const CH_KEYS = Object.keys(CHASSIS);
export const WP_KEYS = Object.keys(WEAPONS);

export const BUILDINGS = {
  centro: {
    name: 'Quartier generale',
    size: 4,
    hp: 3000,
    cost: 0,
    time: 0,
    sight: 11,
    gun: { dmg: 12, cd: 0.4, range: 7.5, mult: [1.2, 1, 0.8, 1, 1] },
  },
  raffineria: { name: 'Raffineria', size: 3, hp: 700, cost: 200, time: 14, sight: 8 },
  fabbrica: { name: 'Fabbrica', size: 3, hp: 700, cost: 150, time: 12, sight: 8 },
  laboratorio: { name: 'Laboratorio', size: 3, hp: 500, cost: 150, time: 18, sight: 8 },
  officina: { name: 'Officina', size: 3, hp: 600, cost: 150, time: 14, sight: 8 },
  torretta: {
    name: 'Torretta',
    size: 2,
    hp: 620,
    cost: 220,
    time: 12,
    sight: 10,
    turret: true,
    gun: { dmg: 20, cd: 0.5, range: 9, mult: [1.1, 1, 0.9, 1, 1] },
  },
  // colpisce da molto lontano, ma spara piano: i mech leggeri le arrivano sotto
  lanciamissili: {
    name: 'Torre missilistica',
    size: 2,
    hp: 480,
    cost: 260,
    time: 15,
    sight: 11,
    turret: true,
    lab: true,
    gun: { dmg: 60, cd: 2.4, range: 12, speed: 13, mult: [0.5, 1, 1.2, 1, 1.3] },
  },
};
export const isTurret = (type) => !!BUILDINGS[type].turret;
// Potenziamenti delle torri: due per ciascuna, scegliendo ogni volta che cosa migliorare (TURRET_UP in albero.js).
// TURRET_LV[tipo][livello]: prezzo e tempo per arrivarci dal precedente.
export const TURRET_LV = {
  torretta: [{ cost: 0, time: 0, lab: false }, { cost: 150, time: 12, lab: false }, { cost: 200, time: 16, lab: true }],
  lanciamissili: [{ cost: 0, time: 0, lab: false }, { cost: 170, time: 13, lab: true }, { cost: 220, time: 17, lab: true }],
};
const memoT = new Map();
export function turretStats(type, mods = []) {
  const key = type + '+' + mods.join('+');
  let r = memoT.get(key);
  if (r) return r;
  const g = { ...BUILDINGS[type].gun };
  let hp = BUILDINGS[type].hp;
  for (const m of mods) {
    const U = TURRET_UP[type][m];
    hp *= TURRET_STEP.hp * (U.hp || 1);
    g.dmg *= TURRET_STEP.dmg;
    g.cd *= U.cd || 1;
    g.range += U.range || 0;
    if (U.splash) g.splash = [(g.splash ? g.splash[0] : 0.6) + U.splash[0], (g.splash ? g.splash[1] : 0.2) + U.splash[1]];
  }
  g.dmg = Math.round(g.dmg);
  r = { hp: Math.round(hp / 10) * 10, gun: g };
  memoT.set(key, r);
  return r;
}
// quartier generale con i suoi potenziamenti: vita, arma, parte dei danni che passa, vita ripresa al secondo
export function hqStats(mods = []) {
  const key = 'centro+' + mods.join('+');
  let r = memoT.get(key);
  if (r) return r;
  const g = { ...BUILDINGS.centro.gun };
  r = { hp: 1, gun: g, arm: 1, heal: 0, cloak: false };
  for (const m of mods) {
    const U = HQ_UP[m];
    r.hp += U.hp || 0;
    r.arm *= U.arm || 1;
    r.heal += U.heal || 0;
    g.dmg *= U.dmg || 1;
    g.range += U.range || 0;
    if (m === 'invisibile') r.cloak = true;
  }
  r.hp *= BUILDINGS.centro.hp;
  g.dmg = Math.round(g.dmg);
  memoT.set(key, r);
  return r;
}
const SOFT_HQ = { hurt: 2.5, dmg: 0.4 };
let _soft = null;
const softGun = () => (_soft ||= { ...BUILDINGS.centro.gun, dmg: BUILDINGS.centro.gun.dmg * SOFT_HQ.dmg });
// prossimo passo di un potenziamento del quartier generale: prezzo, tempo, laboratorio (null: già al massimo)
export function hqNext(b, key) {
  const U = HQ_UP[key],
    n = (b.mods || []).filter((m) => m === key).length;
  return U && n < U.costs.length ? { cost: U.costs[n], time: U.time + n * 4, lab: n > 0, n } : null;
}
export function gunOf(b) {
  if (b.type === 'centro') return hqStats(b.mods).gun;
  if (isTurret(b.type)) return turretStats(b.type, b.mods).gun;
  return BUILDINGS[b.type].gun || null;
}
export function sightOf(b) {
  const g = gunOf(b);
  return g ? Math.max(BUILDINGS[b.type].sight, g.range + SEE_MORE) : BUILDINGS[b.type].sight;
}
export const SCOUT = { ch: 'leggero', wp: 'mitra' }; // il piccolo mech che ogni squadra ha dall'inizio
// Le torrette non si costruiscono a ridosso del nemico: la distanza è la gittata massima di quel tipo, con tutti i
// potenziamenti e dall'alto, così nessuna può arrivare a un edificio che c'era già.
export const turretDist = (type) =>
  Math.ceil(Math.max(...Object.keys(TURRET_UP[type]).map((k) => turretStats(type, [k, k]).gun.range)) + HIGH_RANGE - BUILDINGS[type].size / 2);
export const SAVE_VERSION = 6;
export const B_KEYS = ['raffineria', 'fabbrica', 'laboratorio', 'officina', 'torretta', 'lanciamissili'];
export const HARV = {
  name: 'Raccoglitore',
  hp: 180,
  speed: 2.3,
  cost: 80,
  armor: 1,
  r: 0.55,
  carry: 40,
  loadT: 4.0,
  unloadT: 1.2,
  time: 8,
  sight: 1.5, // guida e basta: vede solo dove passa, non esplora
};
// Officina: ripara i robot che le si fermano accanto, pochi alla volta. Rifare tutta la vita costa metà del prezzo
// del robot (quindi i pesanti di più) e meno del tempo che ci vuole a costruirlo; a metà vita costa la metà.
export const FIX = { share: 0.5, time: 0.7, slots: 3, reach: 3.2 };
export function fixCost(u) {
  const full = u.kind === 'harv' ? HARV.cost : design(u.ch, u.wp, u.mods).cost;
  return full * FIX.share * (1 - u.hp / u.maxHp);
}
export const BUILD_RADIUS = 8; // distanza massima da un proprio edificio
export const REF_FIELD_RADIUS = 6; // una raffineria si può mettere anche vicino ai cristalli
export const START_MONEY = 350;
export const MECH_SIGHT = 7; // vista minima, per chi combatte da vicino
export const SEE_MORE = 2; // si vede sempre un po' più in là di dove si spara
// la vista dipende dalla gittata: chi spara lontano esplora anche più lontano
export function mechSight(u) {
  return Math.max(MECH_SIGHT, design(u.ch, u.wp, u.mods).W.range + SEE_MORE);
}
export const HIGH_RANGE = 1.5; // gittata in più per chi spara dall'alto verso il basso
export const HIGH_SIGHT = 2; // vista in più dall'alto

// Com'è fatto un mech con certe specializzazioni (mods: chiavi di RESEARCH): prezzo, tempo, vita, velocità e arma.
const memoD = new Map();
export function design(ch, wp, mods = []) {
  const key = ch + ':' + wp + '+' + mods.join('+');
  let d = memoD.get(key);
  if (d) return d;
  const C = CHASSIS[ch],
    W = { ...WEAPONS[wp], mult: WEAPONS[wp].mult.slice() };
  let hp = C.hp,
    speed = C.speed * (W.run || 1),
    cost = C.cost + W.cost,
    mob = C.mob || 0,
    regen = 0,
    merge = false;
  // il lanciamissili pesa: su un telaio leggero toglie velocità e colpi
  if (wp === 'missili' && C.armor === 0) {
    speed *= 0.82;
    W.cd *= 1.18;
  }
  // in picchiata le lame colpiscono solo di striscio
  if (C.fly && wp === 'lame') W.dmg *= 0.72;
  for (const m of mods) {
    const f = RESEARCH[m].fx;
    hp *= f.hp || 1;
    speed *= f.speed || 1;
    cost += f.cost || 0;
    mob = f.mob || mob;
    W.dmg *= f.dmg || 1;
    W.cd *= f.cd || 1;
    W.range += f.range || 0;
    if (f.splash) W.splash = f.splash;
    if (f.chain) W.chain = f.chain;
    if (f.dash) W.dash = true;
    if (f.slow) W.slow = f.slow;
    if (f.mine) {
      // niente lame: le mine prendono tutti i telai a terra, mai chi vola
      if (!W.mine) {
        W.mult = MINE_MULT.slice();
        if (C.fly) W.dmg *= 0.42; // dall'alto si semina senza rischiare: cariche più leggere
      }
      W.mine = f.mine;
    }
    merge = merge || !!f.merge;
    regen = f.regen || regen;
    for (const a in f.vs || {}) W.mult[a] *= f.vs[a];
  }
  d = { cost, time: 3 + cost / 14, hp: Math.round(hp), speed, mob, regen, merge, W };
  memoD.set(key, d);
  return d;
}
// Mine: quanto fanno a leggeri, medi, pesanti, edifici e volanti; chi sta accanto a quella che scoppia prende MINE_NEAR
export const MINE_MULT = [1, 1.1, 1.1, 0.75, 0];
export const MINE_NEAR = 0.5;
// Componibili: quanto vale un robot fatto di n pezzi. Due valgono 1,5; ogni pezzo in più aggiunge un po' meno, fino a
// venti che valgono dieci. Un esercito di k robot rende come un robot solo con vita x attacco = k(k+1)/2 (i suoi robot
// cadono uno alla volta): da qui il moltiplicatore, uguale per vita e attacco.
export const strength = (n) => 1 + (n - 1) * 0.5 - ((n - 1) * (n - 2) * (0.5 / 9.5)) / 36;
export const mergeK = (n) => Math.sqrt((strength(n) * (strength(n) + 1)) / 2);
export const MERGE_R = 7; // fin dove arrivano i pezzi
export const designCost = (ch, wp, mods) => design(ch, wp, mods).cost;
// l'aspetto dell'arma: chi semina mine porta un cassone al posto delle lame
export const lookOf = (ch, wp, mods) => (design(ch, wp, mods).W.mine ? 'mine' : wp);
export const weaponOf = (u) => design(u.ch, u.wp, u.mods).W;
export const costOf = (u) => design(u.ch, u.wp, u.mods).cost;

export const LOOT = 0.5; // parte della spesa per la base che va a chi abbatte il quartier generale
// ---------- generatore casuale con seme ----------
export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  const f = function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.get = () => a; // lo stato si può salvare e ripristinare
  f.set = (v) => {
    a = v | 0;
  };
  return f;
}

// righe di 0 e 1 compresse come lunghezze di tratti uguali (si parte da 0)
function packBits(arr) {
  const out = [];
  let cur = 0,
    run = 0;
  for (let i = 0; i < arr.length; i++) {
    if ((arr[i] ? 1 : 0) === cur) run++;
    else {
      out.push(run);
      cur = 1 - cur;
      run = 1;
    }
  }
  out.push(run);
  return out.join(',');
}
function unpackBits(str, arr) {
  let i = 0,
    cur = 0;
  for (const part of String(str).split(',')) {
    const n = +part;
    if (cur) arr.fill(1, i, i + n);
    i += n;
    cur = 1 - cur;
  }
  if (i !== arr.length) throw new Error('salvataggio danneggiato');
}

const SQRT2 = Math.SQRT2;
const FORM = (() => {
  // posizioni di formazione a spirale
  const out = [[0, 0]];
  for (let ring = 1; ring < 5; ring++) {
    const n = ring * 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.5;
      out.push([Math.cos(a) * ring * 1.25, Math.sin(a) * ring * 1.25]);
    }
  }
  return out;
})();

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
function turnTo(cur, want, max) {
  const d = angDiff(want, cur);
  return Math.abs(d) <= max ? want : cur + Math.sign(d) * max;
}

export class Sim {
  constructor(opts = {}) {
    this.seed = opts.seed || (opts.restore && opts.restore.seed) || 1;
    this.rng = makeRng(this.seed);
    this.recordEvents = opts.recordEvents !== false;
    const m = buildMap(opts.map || (opts.restore && opts.restore.map), this.seed, !!opts.restore && !opts.restore.rich);
    this.map = m;
    this.n = N;
    this.hgt = m.hgt;
    this.mapId = m.id;
    this.noBuild = m.noBuild;
    this.rock = m.rock;
    // ciò che ferma colpi e vista: le montagne e, nei paesaggi viola, anche le guglie rosa (sono roccia, non alberi)
    this.wall = m.rock.map((k) => (k === ROCK || (k === WOOD && m.look.theme === 'viola') ? 1 : 0));
    this.crystal = m.crystal;
    this.soil = m.soil || new Uint8Array(N * N);
    this.poor = !!opts.restore && !opts.restore.rich; // partita cominciata con meno cobalto
    this.fieldOf = m.fieldOf;
    this.fields = m.fields;
    this.block = new Uint8Array(N * N); // 1 roccia, 2 cristalli, 3 edificio
    this.bAt = new Int32Array(N * N); // id dell'edificio che occupa la cella
    for (let i = 0; i < N * N; i++) this.block[i] = this.rock[i] ? 1 : this.crystal[i] > 0 ? 2 : 0;
    this.tick = 0;
    this.time = 0;
    this.units = [];
    this.buildings = [];
    this.projectiles = [];
    this.mines = []; // mine a terra: {id, team, src, x, y, dmg, mult, r}
    this.byId = new Map();
    this.nextId = 1;
    this.events = [];
    this.over = false;
    this.cobAt = -1;
    this.drawAt = 0; // quando scatta il pareggio, se nessuno si muove più
    this.winner = -1;
    this.nt = m.bases.length; // squadre in campo: da 2 a 4
    // schieramenti: squadre con lo stesso numero sono alleate
    this.sides = opts.sides || (opts.restore && opts.restore.sides) || m.bases.map((_, t) => t);
    // people: squadre comandate da persone. Con una sola la partita finisce quando lei cade; con più d'una continua
    // finché resta uno schieramento solo, e chi è caduto guarda gli altri
    // quante novità sono già arrivate (passi.js): 1 solo le basi, 99 tutto
    this.stage = opts.stage || (opts.restore && opts.restore.stage) || ALL;
    this.people = opts.people || (opts.restore && opts.restore.people) || [0];
    this.teams = m.bases.map((base, t) => ({
      id: t,
      out: false, // eliminata
      peak: { turrets: 0, refs: 0 }, // massimo di torri e raffinerie avute insieme
      firstHit: 0, // quando ha colpito la prima volta un edificio nemico
      tech: {}, // ricerche concluse
      face: base.gy + 2 < N / 2 ? 1 : -1,
      look: Math.atan2(N / 2 - base.gy - 2, N / 2 - base.gx - 2),
      money: START_MONEY,
      vis: new Uint8Array(N * N),
      explored: new Uint8Array(N * N),
      seenN: 0, // quanti ostacoli ha scoperto finora
      known: new Map(), // edifici nemici visti: id -> come erano l'ultima volta che si sono visti
      ghosts: new Map(), // edifici ricordati che nel frattempo non ci sono più
      ore: new Float32Array(N * N), // cobalto com'era l'ultima volta che si è visto
      lastHit: { t: -99, x: 0, y: 0 },
      // bandiera comune a tutte le fabbriche; set: messa dal giocatore, n: mech già mandati lì
      rally: null,
      stats: { built: 0, lost: 0, kills: 0, harvested: 0, bBuilt: 0, bLost: 0, bKills: 0, spent: 0, base: BUILDINGS.raffineria.cost, mix: {} },
    }));
    // ricerca dei percorsi
    this._g = new Float32Array(N * N);
    this._from = new Int32Array(N * N);
    this._stamp = new Uint32Array(N * N);
    this._closed = new Uint32Array(N * N);
    this._gen = 0;
    this._heap = new Int32Array(N * N * 4);
    this._heapF = new Float32Array(N * N * 4);
    this.harvStall = 0; // misura per i test: secondi in cui un raccoglitore è rimasto fermo senza motivo
    this.ais = m.bases.map(() => null);
    if (opts.restore) {
      this._restore(opts.restore);
      return;
    }
    for (let t = 0; t < this.nt; t++) {
      const b = m.bases[t],
        r = m.refs[t];
      const cc = this._addBuilding(t, 'centro', b.gx, b.gy, true);
      const ref = this._addBuilding(t, 'raffineria', r.gx, r.gy, true);
      this._spawnHarvester(ref);
      // un piccolo esploratore già pronto, uguale per le due squadre
      const a = Math.atan2(N / 2 - cc.y, N / 2 - cc.x) + (t ? 1 : -1) * 0.9;
      const [sx, sy] = this.nearestFree(cc.x + Math.cos(a) * 4.2, cc.y + Math.sin(a) * 4.2);
      this._spawnMech(t, SCOUT.ch, SCOUT.wp, sx, sy);
      this.teams[t].stats.built = 0;
    }
    this._updateVis();
  }

  // ---------- salvataggio: tutto lo stato della partita in un oggetto semplice
  serialize() {
    const crystal = [];
    for (const f of this.fields) for (const i of f.cells) crystal.push(this.crystal[i]);
    return {
      v: SAVE_VERSION,
      seed: this.seed,
      rich: !this.poor,
      map: this.mapId,
      rng: this.rng.get(),
      tick: this.tick,
      time: this.time,
      nextId: this.nextId,
      over: this.over,
      winner: this.winner,
      harvStall: this.harvStall,
      drawAt: this.drawAt,
      cobAt: this.cobAt,
      sides: this.sides,
      people: this.people,
      stage: this.stage,
      crystal,
      fieldTotals: this.fields.map((f) => f.total),
      teams: this.teams.map((T) => ({
        money: T.money,
        vis: packBits(T.vis),
        explored: packBits(T.explored),
        seenN: T.seenN,
        known: [...T.known.values()],
        ghosts: [...T.ghosts.values()],
        ore: this.fields.flatMap((f) => f.cells.map((i) => T.ore[i])),
        lastHit: T.lastHit,
        lastUnitHit: T.lastUnitHit,
        rally: T.rally,
        out: T.out,
        peak: T.peak,
        firstHit: T.firstHit,
        tech: T.tech,
        stats: T.stats,
      })),
      units: this.units,
      buildings: this.buildings,
      projectiles: this.projectiles,
      mines: this.mines,
      ais: this.ais.map((a) => (a && a.save ? a.save() : null)),
    };
  }
  _restore(d) {
    if (!d || d.v !== SAVE_VERSION || d.map !== this.mapId) throw new Error('salvataggio non compatibile');
    this.rng.set(d.rng);
    this.tick = d.tick;
    this.time = d.time;
    this.nextId = d.nextId;
    this.over = !!d.over;
    this.winner = d.winner;
    this.harvStall = d.harvStall || 0;
    this.drawAt = d.drawAt || 0;
    this.cobAt = d.cobAt ?? -1;
    let k = 0;
    for (const f of this.fields) for (const i of f.cells) this.crystal[i] = d.crystal[k++];
    if (k !== d.crystal.length) throw new Error('salvataggio danneggiato');
    this.fields.forEach((f, i) => {
      f.total = d.fieldTotals[i];
    });
    for (let i = 0; i < N * N; i++) this.block[i] = this.rock[i] ? 1 : this.crystal[i] > 0 ? 2 : 0;
    const copy = (o) => JSON.parse(JSON.stringify(o));
    this.teams.forEach((T, t) => {
      const s = d.teams[t];
      T.money = s.money;
      unpackBits(s.vis, T.vis);
      unpackBits(s.explored, T.explored);
      T.known = new Map(s.known.map((e) => [e.id, copy(e)]));
      T.ghosts = new Map((s.ghosts || []).map((e) => [e.id, copy(e)]));
      // salvataggi di prima: si parte da com'è adesso
      let o = 0;
      for (const f of this.fields) for (const i of f.cells) T.ore[i] = s.ore ? s.ore[o++] : T.explored[i] ? this.crystal[i] : 0;
      T.lastHit = copy(s.lastHit);
      T.lastUnitHit = s.lastUnitHit;
      T.stats = copy(s.stats);
      // salvataggi di prima: vale quello che c'è in piedi
      if (T.stats.base === undefined) T.stats.base = d.buildings.reduce((n, b) => n + (b.team === t ? b.spent || 0 : 0), 0);
      if (!T.stats.mix) T.stats.mix = {};
      T.out = !!s.out;
      T.seenN = s.seenN || 0;
      T.peak = copy(s.peak || { turrets: 0, refs: 0 });
      T.firstHit = s.firstHit || 0;
      T.tech = copy(s.tech || {});
    });
    this.units = copy(d.units);
    this.buildings = copy(d.buildings);
    // partite salvate quando il quartier generale aveva un'altra vita: stessa percentuale
    for (const b of this.buildings)
      if (b.type === 'centro') {
        const L = hqStats(b.mods);
        if (b.maxHp !== L.hp) [b.hp, b.maxHp] = [(b.hp / b.maxHp) * L.hp, L.hp];
      }
    this.projectiles = copy(d.projectiles);
    this.mines = copy(d.mines || []);
    // scelte dell'albero che non ci sono più
    const now = (L) => [...new Set(L.map((k) => GONE[k] || k))];
    for (const u of this.units)
      if (u.mods && u.mods.some((k) => GONE[k])) {
        u.mods = now(u.mods);
        const D = design(u.ch, u.wp, u.mods);
        [u.hp, u.maxHp, u.speed] = [(u.hp / u.maxHp) * D.hp, D.hp, D.speed];
      }
    for (const T of this.teams) for (const k of Object.keys(T.tech)) if (GONE[k]) { delete T.tech[k]; T.tech[GONE[k]] = true; }
    for (const b of this.buildings) {
      if (b.res && GONE[b.res.key]) b.res.key = GONE[b.res.key];
      for (const q of b.queue || []) if (q.mods) q.mods = now(q.mods);
    }
    for (const u of this.units) this.byId.set(u.id, u);
    for (const b of this.buildings) {
      this.byId.set(b.id, b);
      for (let y = b.gy; y < b.gy + b.size; y++) {
        for (let x = b.gx; x < b.gx + b.size; x++) {
          this.block[y * N + x] = 3;
          this.bAt[y * N + x] = b.id;
        }
      }
    }
    this.teams.forEach((T, t) => {
      T.rally = copy(d.teams[t].rally || null);
      if (T.rally) return;
      // partite salvate prima della bandiera comune: ogni bandiera resta dov'era
      const fs = this.buildings.filter((b) => b.team === t && b.type === 'fabbrica');
      fs.forEach((b, i) => {
        if (i === 0) T.rally = { x: b.rx, y: b.ry, set: true, n: 0 };
        else b.own = true;
      });
    });
  }

  // ---------- utilità di griglia ----------
  inMap(cx, cy) {
    return cx >= 0 && cy >= 0 && cx < N && cy < N;
  }
  // _fog: mentre si calcola un percorso, ciò che la squadra ha esplorato; dove non è mai stata si suppone libero
  blockedCell(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return true;
    const i = cy * N + cx;
    return this.block[i] !== 0 && (!this._fog || this._fog[i] === 1);
  }
  blockedAt(x, y) {
    return this.blockedCell(Math.floor(x), Math.floor(y));
  }
  // questa unità può stare in questa cella? Chi ha le zampe sale su rocce e pareti, chi è anfibio entra in acqua.
  // Restituisce la velocità lì sopra (1 = normale, 0 = non passa).
  _pace(mob, cx, cy) {
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return 0;
    const i = cy * N + cx,
      b = this.block[i];
    if (this._fog && !this._fog[i]) return 1;
    return b === 0 ? 1 : mob && b === 1 ? MOB[mob][this.rock[i]] || 0 : 0;
  }
  paceAt(u, x, y) {
    return this._pace(u.mob || 0, Math.floor(x), Math.floor(y));
  }
  // quanto rallenta il fango chi ci passa
  soilPace(u) {
    return !u.fly && this.soil[Math.floor(u.y) * N + Math.floor(u.x)] === MUD ? MUD_PACE[u.ch] || 0.8 : 1;
  }
  visible(team, x, y) {
    const cx = Math.floor(x),
      cy = Math.floor(y);
    return this.inMap(cx, cy) && this.teams[team].vis[cy * N + cx] === 1;
  }
  explored(team, x, y) {
    const cx = Math.floor(x),
      cy = Math.floor(y);
    return this.inMap(cx, cy) && this.teams[team].explored[cy * N + cx] === 1;
  }
  // campi di cobalto che la squadra ha già visto, almeno in parte
  knownFields(team) {
    const T = this.teams[team];
    if (T.fields === undefined) T.fields = [];
    for (const f of this.fields)
      if (!T.fields[f.id] && f.cells.some((i) => T.explored[i])) T.fields[f.id] = true;
    return this.fields.filter((f) => T.fields[f.id]);
  }
  foes(a, b) {
    return this.sides[a] !== this.sides[b];
  }
  high(x, y) {
    const cx = Math.floor(x),
      cy = Math.floor(y);
    return this.inMap(cx, cy) && this.hgt[cy * N + cx] >= 1;
  }
  // gittata in più di chi sta in alto contro chi sta in basso
  // Le montagne fermano i colpi (gli alberi no). Restituisce fin dove arriva un colpo lungo il segmento, da 0 a 1.
  // Chi sta in cima a una roccia non è coperto da quella su cui sta; uno spigolo appena sfiorato non conta.
  // seen: per disegnare il cerchio della gittata, le montagne mai viste non si anticipano
  shotReach(x0, y0, x1, y1, seen) {
    const wall = this.wall,
      d = Math.hypot(x1 - x0, y1 - y0),
      n = Math.ceil(d / 0.25),
      on = (x, y) => (this.inMap(Math.floor(x), Math.floor(y)) && wall[Math.floor(y) * N + Math.floor(x)] ? 1.5 : 0),
      a = on(x0, y0),
      b = seen ? 0 : on(x1, y1);
    let hit = 0;
    for (let i = 1; i < n; i++) {
      const q = (d * i) / n;
      if (q < a || d - q < b) continue;
      const cx = Math.floor(x0 + ((x1 - x0) * i) / n),
        cy = Math.floor(y0 + ((y1 - y0) * i) / n);
      if (!this.inMap(cx, cy) || !wall[cy * N + cx] || (seen && !seen[cy * N + cx])) hit = 0;
      else if (++hit > 2) return (i - 2) / n;
    }
    return 1;
  }
  canShoot(s, t) {
    if (s.fly || t.fly) return true;
    // di un edificio basta vederne il lato più vicino
    const x = t.isB ? Math.min(t.gx + t.size, Math.max(t.gx, s.x)) : t.x,
      y = t.isB ? Math.min(t.gy + t.size, Math.max(t.gy, s.y)) : t.y;
    return this.shotReach(s.x, s.y, x, y) === 1;
  }
  _rangeBonus(s, t) {
    return !s.fly && this.high(s.x, s.y) && (t.fly || !this.high(t.x, t.y)) ? HIGH_RANGE : 0;
  }
  ev(e) {
    if (this.recordEvents) this.events.push(e);
  }

  nearestFree(x, y) {
    let cx = Math.floor(x),
      cy = Math.floor(y);
    if (!this.blockedCell(cx, cy)) return [x, y];
    for (let r = 1; r < 12; r++) {
      let best = -1,
        bd = 1e9,
        bx = 0,
        by = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (this.blockedCell(cx + dx, cy + dy)) continue;
          const d = (cx + dx + 0.5 - x) ** 2 + (cy + dy + 0.5 - y) ** 2;
          if (d < bd) {
            bd = d;
            best = 1;
            bx = cx + dx + 0.5;
            by = cy + dy + 0.5;
          }
        }
      if (best > 0) return [bx, by];
    }
    return [x, y];
  }

  lineFree(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0),
      n = Math.ceil(d / 0.3),
      m = 0.32;
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        x = x0 + (x1 - x0) * t,
        y = y0 + (y1 - y0) * t;
      if (
        this.blockedAt(x - m, y - m) ||
        this.blockedAt(x + m, y - m) ||
        this.blockedAt(x - m, y + m) ||
        this.blockedAt(x + m, y + m)
      )
        return false;
    }
    return true;
  }

  // A* a 8 direzioni. Se la meta è bloccata o irraggiungibile porta al punto libero più vicino.
  // mob: dove passa in più chi si muove (MOB)
  // team: calcola solo con ciò che quella squadra ha esplorato (gli ostacoli mai visti si scoprono arrivandoci)
  findPath(sx, sy, tx, ty, mob = 0, team = -1) {
    this._fog = team >= 0 ? this.teams[team].explored : null;
    const p = this._findPath(sx, sy, tx, ty, mob);
    this._fog = null;
    return p;
  }
  _findPath(sx, sy, tx, ty, mob) {
    const fog = this._fog,
      blk = (i) => this.block[i] !== 0 && (!fog || fog[i] === 1);
    const scx = Math.min(N - 1, Math.max(0, Math.floor(sx))),
      scy = Math.min(N - 1, Math.max(0, Math.floor(sy)));
    let gcx = Math.min(N - 1, Math.max(0, Math.floor(tx))),
      gcy = Math.min(N - 1, Math.max(0, Math.floor(ty)));
    const goalBlocked = blk(gcy * N + gcx);
    if (!goalBlocked && this.lineFree(sx, sy, tx, ty)) return [tx, ty];
    const gen = ++this._gen,
      g = this._g,
      from = this._from,
      stamp = this._stamp,
      closed = this._closed;
    const heap = this._heap,
      heapF = this._heapF;
    let hn = 0;
    const push = (i, f) => {
      let k = hn++;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heapF[p] <= f) break;
        heap[k] = heap[p];
        heapF[k] = heapF[p];
        k = p;
      }
      heap[k] = i;
      heapF[k] = f;
    };
    const pop = () => {
      const top = heap[0];
      hn--;
      if (hn > 0) {
        const i = heap[hn],
          f = heapF[hn];
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= hn) break;
          if (c + 1 < hn && heapF[c + 1] < heapF[c]) c++;
          if (heapF[c] >= f) break;
          heap[k] = heap[c];
          heapF[k] = heapF[c];
          k = c;
        }
        heap[k] = i;
        heapF[k] = f;
      }
      return top;
    };
    const h = (x, y) => {
      const dx = Math.abs(x - gcx),
        dy = Math.abs(y - gcy);
      return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
    };
    const start = scy * N + scx;
    g[start] = 0;
    stamp[start] = gen;
    from[start] = -1;
    push(start, h(scx, scy));
    let best = start,
      bestH = h(scx, scy),
      found = -1;
    while (hn > 0) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      const cx = cur % N,
        cy = (cur / N) | 0;
      const hh = h(cx, cy);
      if (hh < bestH) {
        bestH = hh;
        best = cur;
      }
      if (cx === gcx && cy === gcy) {
        found = cur;
        break;
      }
      if (goalBlocked && hh <= 1.5) {
        found = cur;
        break;
      }
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx,
            ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
          const ni = ny * N + nx;
          if (closed[ni] === gen) continue;
          let k = 1;
          if (blk(ni)) {
            k = mob && this._pace(mob, nx, ny);
            if (!k) continue;
          }
          if (dx && dy && ((blk(cy * N + nx) && !(mob && this._pace(mob, nx, cy))) || (blk(ny * N + cx) && !(mob && this._pace(mob, cx, ny))))) continue;
          const ng = g[cur] + (dx && dy ? SQRT2 : 1) / k;
          if (stamp[ni] !== gen || ng < g[ni]) {
            g[ni] = ng;
            stamp[ni] = gen;
            from[ni] = cur;
            push(ni, ng + h(nx, ny));
          }
        }
    }
    const end = found >= 0 ? found : best;
    const cells = [];
    for (let c = end; c !== -1; c = from[c]) cells.push(c);
    cells.reverse();
    const pts = [];
    for (let i = 1; i < cells.length; i++) pts.push((cells[i] % N) + 0.5, ((cells[i] / N) | 0) + 0.5);
    if (found >= 0 && !goalBlocked && pts.length >= 2) {
      pts[pts.length - 2] = tx;
      pts[pts.length - 1] = ty;
    }
    // semplificazione: salta i punti intermedi quando la linea è libera
    const out = [];
    let ax = sx,
      ay = sy,
      i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 2, i + 40);
      while (j > i && !this.lineFree(ax, ay, pts[j], pts[j + 1])) j -= 2;
      out.push(pts[j], pts[j + 1]);
      ax = pts[j];
      ay = pts[j + 1];
      i = j + 2;
    }
    return out;
  }

  // ---------- edifici ----------
  // esiste già, a questo livello? (edifici e funzioni di passi.js)
  can(k) {
    return allows(this.stage, k);
  }
  hqGun(b) {
    return this.can('laboratorio') ? gunOf(b) : softGun();
  }
  // perché una ricerca non si può fare ('' se si può), contando anche il livello
  noResearch(tech, key) {
    const r = RESEARCH[key];
    if (r && !this.can(r.step > 1 ? 'albero' : r.g === 'a' ? 'arma' : 'telaio')) return 'Arriva al livello ' + NEED[r.step > 1 ? 'albero' : r.g === 'a' ? 'arma' : 'telaio'];
    return researchBlock(tech, key);
  }
  canPlace(team, type, gx, gy) {
    const def = BUILDINGS[type];
    if (!def) return { ok: false, reason: 'tipo' };
    if (!this.can(type)) return { ok: false, reason: 'Arriva al livello ' + NEED[type] };
    if (def.lab && !this.hasBuilding(team, 'laboratorio')) return { ok: false, reason: 'Serve il Laboratorio' };
    const s = def.size;
    if (gx < 1 || gy < 1 || gx + s > N - 1 || gy + s > N - 1)
      return { ok: false, reason: 'Fuori dalla mappa' };
    for (let y = gy - 1; y <= gy + s; y++)
      for (let x = gx - 1; x <= gx + s; x++) {
        const b = this.block[y * N + x];
        if (b !== 0)
          return {
            ok: false,
            // di una zona mai vista non si dice che cosa c'è
            reason: !this.teams[team].explored[y * N + x]
              ? 'Zona inesplorata'
              : b === 3
                ? 'Troppo vicino a un altro edificio'
                : b === 2
                  ? 'Troppo vicino al cobalto'
                  : ['Terreno roccioso', 'Qui ci sono gli alberi', 'Qui c’è acqua', 'Troppo vicino al dirupo'][
                      (this.rock[y * N + x] || 1) - 1
                    ],
          };
      }
    const T = this.teams[team];
    for (let y = gy; y < gy + s; y++) {
      for (let x = gx; x < gx + s; x++) {
        if (!T.explored[y * N + x]) return { ok: false, reason: 'Zona inesplorata' };
        if (this.noBuild[y * N + x]) return { ok: false, reason: 'Il passaggio deve restare libero' };
        // angoli chiusi fra l'acqua e le rocce: un edificio lì non servirebbe a nessuno
        if (this.map.reach && !this.map.reach[y * N + x]) return { ok: false, reason: 'Qui a piedi non si arriva' };
      }
    }
    let near = false;
    const foeDist = isTurret(type) ? turretDist(type) : 4;
    for (const b of this.buildings) {
      const dx = Math.max(b.gx - (gx + s), gx - (b.gx + b.size), 0),
        dy = Math.max(b.gy - (gy + s), gy - (b.gy + b.size), 0);
      // le torrette non allargano la zona edificabile: così non si avanza a colpi di torrette
      if (b.team === team) {
        if (!isTurret(b.type) && Math.max(dx, dy) <= BUILD_RADIUS) near = true;
      } else if (Math.max(dx, dy) < (this.foes(team, b.team) ? foeDist : 2) && T.known.has(b.id))
        return { ok: false, reason: 'Troppo vicino al nemico' };
    }
    if (!near && type === 'raffineria') {
      const R = REF_FIELD_RADIUS;
      for (let y = Math.max(0, gy - R); y < Math.min(N, gy + s + R) && !near; y++)
        for (let x = Math.max(0, gx - R); x < Math.min(N, gx + s + R); x++)
          if (this.crystal[y * N + x] > 0 && T.explored[y * N + x]) {
            near = true;
            break;
          }
    }
    // la torretta può stare anche da sola, lontano dalla base: basta avere lì qualcuno che vede il posto
    if (!near && isTurret(type)) {
      near = true;
      for (let y = gy; y < gy + s; y++) for (let x = gx; x < gx + s; x++) if (!T.vis[y * N + x]) near = false;
      if (!near) return { ok: false, reason: 'Manda prima un mech in questa zona' };
    }
    if (!near)
      return {
        ok: false,
        reason:
          type === 'raffineria'
            ? 'Vicino a un tuo edificio o al cobalto'
            : 'Troppo lontano dai tuoi edifici',
      };
    return { ok: true };
  }

  _addBuilding(team, type, gx, gy, done) {
    const def = BUILDINGS[type],
      s = def.size;
    const b = {
      id: this.nextId++,
      isB: true,
      team,
      type,
      gx,
      gy,
      size: s,
      x: gx + s / 2,
      y: gy + s / 2,
      hp: done ? def.hp : def.hp * 0.1,
      maxHp: def.hp,
      armor: 3,
      progress: done ? 1 : 0,
      done: !!done,
      lvl: 1,
      mods: [],
      up: null,
      spent: def.cost,
      queue: [],
      repair: false,
      aim: this.teams[team].look,
      cd: 0,
      target: 0,
      lastShot: -9,
      rx: 0,
      ry: 0,
      own: false, // fabbrica con una bandiera tutta sua, diversa da quella comune
      spawned: 0,
      r: s / 2,
      face: this.teams[team].face,
    };
    const toC = Math.atan2(N / 2 - b.y, N / 2 - b.x);
    b.rx = b.x + Math.cos(toC) * (s / 2 + 3);
    b.ry = b.y + Math.sin(toC) * (s / 2 + 3);
    [b.rx, b.ry] = this.nearestFree(b.rx, b.ry);
    if (type === 'fabbrica') {
      // le fabbriche nuove seguono la bandiera comune; la prima la pianta davanti a sé
      const T = this.teams[team],
        first = !this.buildings.some((o) => o.team === team && o.type === 'fabbrica');
      if (!T.rally || (first && !T.rally.set)) T.rally = { x: b.rx, y: b.ry, set: false, n: 0 };
      b.rx = T.rally.x;
      b.ry = T.rally.y;
    }
    for (let y = gy; y < gy + s; y++)
      for (let x = gx; x < gx + s; x++) {
        this.block[y * N + x] = 3;
        this.bAt[y * N + x] = b.id;
      }
    this.buildings.push(b);
    this.byId.set(b.id, b);
    return b;
  }

  _removeBuilding(b) {
    for (let y = b.gy; y < b.gy + b.size; y++)
      for (let x = b.gx; x < b.gx + b.size; x++) {
        this.block[y * N + x] = 0;
        this.bAt[y * N + x] = 0;
      }
    b.dead = true;
    this.byId.delete(b.id);
    for (const T of this.teams) {
      const k = T.known.get(b.id);
      // chi non lo ha visto cadere lo ricorda ancora in piedi, finché non torna a guardare
      if (k && !T.vis[Math.floor(b.y) * N + Math.floor(b.x)]) T.ghosts.set(b.id, k);
      T.known.delete(b.id);
    }
  }

  hasBuilding(team, type) {
    for (const b of this.buildings) if (b.team === team && b.type === type && b.done && !b.dead) return true;
    return false;
  }
  countBuildings(team, type, includeUnfinished) {
    let n = 0;
    for (const b of this.buildings)
      if (b.team === team && b.type === type && !b.dead && (b.done || includeUnfinished)) n++;
    return n;
  }
  mechCount(team) {
    let n = 0;
    for (const u of this.units) if (u.team === team && u.kind === 'mech') n++;
    return n;
  }
  capUsed(team) {
    let n = 0;
    for (const u of this.units) if (u.team === team && u.kind === 'mech') n += u.parts || 1; // i pezzi montati contano ancora
    for (const b of this.buildings) if (b.team === team) for (const q of b.queue) if (q.kind === 'mech') n++;
    return n;
  }
  // raccoglitori che lavorano per una raffineria, contando quelli in costruzione
  harvAt(ref) {
    let n = 0;
    for (const u of this.units) if (u.kind === 'harv' && u.home === ref.id && !u.dead) n++;
    for (const q of ref.queue) if (q.kind === 'harv') n++;
    return n;
  }
  // Quanto rende un edificio: metà di tutto ciò che è costato (costruzione e potenziamenti), in proporzione alla vita
  // rimasta. Ciò che è pagato ma non ancora finito (potenziamento, ricerca, mech in coda) torna per intero.
  sellValue(b) {
    let v = Math.round(((b.spent || BUILDINGS[b.type].cost) * 0.5 * b.hp) / b.maxHp);
    if (b.up) v += b.up.cost;
    if (b.res) v += b.res.cost;
    for (const q of b.queue) v += q.cost;
    return v;
  }
  // c'è ancora cobalto a portata della raffineria?
  oreNear(ref) {
    return this.fields.some((f) => f.total > 0 && Math.hypot(f.x - ref.x, f.y - ref.y) < 14);
  }
  // un raccoglitore che cambia campo passa alla raffineria più vicina a quel campo
  _rehome(u, f) {
    let bd = 1e9;
    for (const b of this.buildings) {
      if (b.team !== u.team || b.type !== 'raffineria' || !b.done || b.dead) continue;
      const d = Math.hypot(b.x - f.x, b.y - f.y);
      if (d < bd) {
        bd = d;
        u.home = b.id;
      }
    }
  }
  harvCount(team) {
    let n = 0;
    for (const u of this.units) if (u.team === team && u.kind === 'harv') n++;
    for (const b of this.buildings) if (b.team === team) for (const q of b.queue) if (q.kind === 'harv') n++;
    return n;
  }
  // il modello di mech che questa squadra produce adesso: uno solo, deciso dai due alberi
  modelOf(team) {
    return modelOf(this.teams[team].tech);
  }
  designNow(team) {
    const m = this.modelOf(team);
    return design(m.ch, m.wp, m.mods);
  }
  // ricerche fatte o in corso
  techAll(team) {
    const t = { ...this.teams[team].tech };
    for (const b of this.buildings) if (b.team === team && b.res) t[b.res.key] = 1;
    return t;
  }

  // ---------- comandi (gli stessi per giocatore e computer) ----------
  cmd(team, c) {
    if (this.over) return { ok: false, reason: 'Partita finita' };
    if (N !== this.n) setSize(this.n);
    const T = this.teams[team];
    if (T.out) return { ok: false, reason: 'Eliminato' };
    switch (c.c) {
      case 'build': {
        const def = BUILDINGS[c.type];
        if (!def || c.type === 'centro') return { ok: false, reason: 'tipo' };
        if (T.money < def.cost) return { ok: false, reason: 'Cobalto insufficiente' };
        const p = this.canPlace(team, c.type, c.x, c.y);
        if (!p.ok) return p;
        T.money -= def.cost;
        T.stats.spent += def.cost;
        T.stats.base += def.cost;
        const b = this._addBuilding(team, c.type, c.x, c.y, false);
        this.ev({ t: 'place', id: b.id, team, x: b.x, y: b.y });
        return { ok: true, id: b.id };
      }
      case 'produce': {
        const { ch, wp, mods } = this.modelOf(team),
          D = design(ch, wp, mods),
          cost = D.cost;
        if (T.money < cost) return { ok: false, reason: 'Cobalto insufficiente' };
        if (this.capUsed(team) >= CAP) return { ok: false, reason: 'Limite di mech raggiunto' };
        let best = null;
        for (const b of this.buildings)
          if (
            b.team === team &&
            b.type === 'fabbrica' &&
            b.done &&
            (c.bid ? b.id === c.bid : true) &&
            (!best || b.queue.length < best.queue.length)
          )
            best = b;
        if (!best) return { ok: false, reason: 'Serve una Fabbrica' };
        if (best.queue.length >= 6) return { ok: false, reason: 'Coda piena' };
        T.money -= cost;
        T.stats.spent += cost;
        best.queue.push({ kind: 'mech', ch, wp, mods, cost, time: D.time, t: 0 });
        return { ok: true, id: best.id };
      }
      case 'harvester': {
        if (T.money < HARV.cost) return { ok: false, reason: 'Cobalto insufficiente' };
        const nRef = this.countBuildings(team, 'raffineria');
        if (!nRef) return { ok: false, reason: 'Serve una Raffineria' };
        if (this.harvCount(team) >= nRef * HARV_PER_REF)
          return { ok: false, reason: 'Massimo ' + HARV_PER_REF + ' raccoglitori per raffineria' };
        // va alla raffineria che ne ha meno; per ultime quelle rimaste senza cobalto vicino
        let best = null,
          bs = 1e9;
        for (const b of this.buildings) {
          if (b.team !== team || b.type !== 'raffineria' || !b.done || (c.bid && b.id !== c.bid)) continue;
          const v = this.harvAt(b) + (this.oreNear(b) ? 0 : 100);
          if (v < bs) {
            bs = v;
            best = b;
          }
        }
        if (!best) return { ok: false, reason: 'Serve una Raffineria' };
        T.money -= HARV.cost;
        T.stats.spent += HARV.cost;
        best.queue.push({ kind: 'harv', cost: HARV.cost, time: HARV.time, t: 0 });
        return { ok: true, id: best.id };
      }
      case 'cancel': {
        const b = this.byId.get(c.bid);
        if (!b || b.team !== team || !b.queue.length) return { ok: false };
        let idx = -1;
        for (let i = b.queue.length - 1; i >= 0; i--) {
          const q = b.queue[i];
          if (
            !c.key ||
            (q.kind === 'mech' && (c.key === 'mech' || q.ch + ':' + q.wp === c.key)) ||
            (q.kind === 'harv' && c.key === 'harv')
          ) {
            idx = i;
            break;
          }
        }
        if (idx < 0) return { ok: false };
        const q = b.queue.splice(idx, 1)[0];
        T.money += q.cost;
        T.stats.spent -= q.cost;
        return { ok: true };
      }
      case 'move':
      case 'amove': {
        let k = 0;
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team) continue;
          const off = FORM[Math.min(k, FORM.length - 1)];
          k++;
          let tx = Math.min(N - 0.6, Math.max(0.6, c.x + off[0])),
            ty = Math.min(N - 0.6, Math.max(0.6, c.y + off[1]));
          // un punto mai esplorato si prende com'è: se sotto c'è un ostacolo lo si scoprirà
          if (!u.fly && this.explored(team, tx, ty)) [tx, ty] = this.nearestFree(tx, ty);
          if (u.kind === 'harv') {
            u.hs = 'manual';
            u.timer = 8;
            u.path = this._path(u, tx, ty);
            u.pi = 0;
            continue;
          }
          u.order = { type: c.c, x: tx, y: ty, tid: 0 };
          u.path = this._path(u, tx, ty);
          u.pi = 0;
          u.pathFor = 1;
          u.target = 0;
        }
        return { ok: true };
      }
      case 'attack': {
        const t = this.byId.get(c.tid);
        if (!t || !this.foes(t.team, team)) return { ok: false };
        let k = 0;
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team || u.kind !== 'mech') continue;
          if (!WEAPONS[u.wp].mult[t.armor]) {
            // le lame non arrivano a chi vola: si va lì sotto, colpendo ciò che si può
            u.order = { type: 'amove', x: t.x, y: t.y, tid: 0 };
            u.path = null;
            u.pathFor = 0;
            continue;
          }
          u.order = { type: 'attack', x: t.x, y: t.y, tid: t.id };
          if (c.then) u.order.then = k++; // il posto nel gruppo
          else if (c.near) {
            const off = FORM[Math.min(k++, FORM.length - 1)];
            const gx = Math.min(N - 0.6, Math.max(0.6, c.x + off[0])),
              gy = Math.min(N - 0.6, Math.max(0.6, c.y + off[1]));
            u.order.go = u.fly ? [gx, gy] : this.nearestFree(gx, gy);
          }
          u.target = t.id;
          u.path = null;
          u.pathFor = 0;
        }
        return { ok: true };
      }
      // in officina: ci si va come con un ordine di spostamento e si resta finché non si è riparati
      case 'fix': {
        const b = this.byId.get(c.bid);
        if (!b || b.team !== team || b.type !== 'officina' || !b.done || b.dead) return { ok: false };
        let k = 0;
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team || u.hp >= u.maxHp) continue;
          const a = Math.atan2(u.y - b.y, u.x - b.x) + [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8][k % 8],
            q = b.size / 2 + 1.3 + Math.floor(k / 8);
          k++;
          const [x, y] = this.nearestFree(b.x + Math.cos(a) * q, b.y + Math.sin(a) * q);
          u.path = this._path(u, x, y);
          u.pi = 0;
          if (u.kind === 'harv') {
            u.hs = 'fix';
            u.fixAt = b.id;
          } else {
            u.order = { type: 'fix', x, y, tid: 0, bid: b.id };
            u.pathFor = 1;
            u.target = 0;
          }
        }
        return k ? { ok: true, n: k } : { ok: false, reason: 'Nessun robot da riparare' };
      }
      case 'harvest': {
        const cx = Math.floor(c.x),
          cy = Math.floor(c.y);
        if (!this.inMap(cx, cy)) return { ok: false };
        const f = this.fieldOf[cy * N + cx];
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.team !== team || u.kind !== 'harv') continue;
          if (f >= 0 && T.explored[cy * N + cx]) {
            u.field = f;
            this._rehome(u, this.fields[f]);
            if (this.fields[f].total <= 0) {
              // lo si ricorda pieno ma nel frattempo è finito: ci va e lo scopre
              u.hs = 'manual';
              u.timer = 0;
              u.path = this._path(u, c.x, c.y);
              u.pi = 0;
              continue;
            }
          }
          u.hs = u.cargo >= HARV.carry ? 'toBase' : 'seek';
          u.path = null;
        }
        return { ok: true };
      }
      case 'stop': {
        for (const id of c.ids) {
          const u = this.byId.get(id);
          if (!u || u.isB || u.team !== team || u.kind !== 'mech') continue;
          u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 };
          u.path = null;
          u.pathFor = 0;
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
        const refund = this.sellValue(b);
        T.money += refund;
        T.stats.base = Math.max(0, T.stats.base - refund);
        this.ev({ t: 'sold', id: b.id, team, x: b.x, y: b.y, size: b.size, refund });
        this._removeBuilding(b);
        return { ok: true, refund };
      }
      case 'upgrade': {
        const b = this.byId.get(c.bid);
        const hq = b && b.type === 'centro';
        if (!b || !b.isB || b.team !== team || !(hq || isTurret(b.type)) || !b.done) return { ok: false };
        if (!this.can(hq ? 'sede' : 'torri')) return { ok: false, reason: 'Arriva al livello ' + NEED[hq ? 'sede' : 'torri'] };
        if (b.up) return { ok: false, reason: 'Potenziamento già in corso' };
        const L = hq ? hqNext(b, c.key) : TURRET_LV[b.type][b.lvl];
        if (!L) return { ok: false, reason: 'Livello massimo raggiunto' };
        if (!hq && !TURRET_UP[b.type][c.key]) return { ok: false, reason: 'Scegli che cosa potenziare' };
        if (L.lab && !this.hasBuilding(team, 'laboratorio'))
          return { ok: false, reason: 'Serve il Laboratorio' };
        if (T.money < L.cost) return { ok: false, reason: 'Cobalto insufficiente' };
        T.money -= L.cost;
        T.stats.spent += L.cost;
        T.stats.base += L.cost;
        b.up = { key: c.key, t: 0, time: L.time, cost: L.cost };
        return { ok: true };
      }
      case 'research': {
        const b = this.byId.get(c.bid),
          R = RESEARCH[c.key];
        if (!R || !b || b.team !== team || b.type !== 'laboratorio' || !b.done) return { ok: false };
        const no = this.noResearch(this.techAll(team), c.key);
        if (no) return { ok: false, reason: no };
        if (R.up && !T.tech[R.up]) return { ok: false, reason: 'La ricerca precedente non è finita' };
        if (b.res) return { ok: false, reason: 'Questo laboratorio è già al lavoro' };
        if (T.money < R.cost) return { ok: false, reason: 'Cobalto insufficiente' };
        T.money -= R.cost;
        T.stats.spent += R.cost;
        T.stats.base += R.cost;
        b.res = { key: c.key, t: 0, time: R.time, cost: R.cost };
        return { ok: true };
      }
      case 'back': {
        // un passo indietro nell'albero: subito, ma si paga; i mech già fatti e quelli in coda restano com'erano
        const B = backOf(T.tech, c.key);
        if (!B) return { ok: false };
        if (!this.buildings.some((b) => b.team === team && b.type === 'laboratorio' && b.done && !b.dead))
          return { ok: false, reason: 'Serve un laboratorio' };
        const g = RESEARCH[c.key].g;
        if (this.buildings.some((b) => b.team === team && b.res && RESEARCH[b.res.key].g === g))
          return { ok: false, reason: 'Aspetta che finisca la ricerca in corso' };
        if (T.money < B.cost) return { ok: false, reason: 'Cobalto insufficiente' };
        T.money -= B.cost;
        T.stats.spent += B.cost;
        for (const k of B.keys) delete T.tech[k];
        return { ok: true };
      }
      case 'rally': {
        const b = this.byId.get(c.bid);
        if (!b || !b.isB || b.team !== team || b.type !== 'fabbrica') return { ok: false };
        const [x, y] = this.nearestFree(c.x, c.y);
        if (b.own) {
          b.rx = x;
          b.ry = y;
          return { ok: true };
        }
        const R = this.teams[team].rally;
        R.x = x;
        R.y = y;
        R.set = true;
        R.n = 0;
        for (const o of this.buildings) {
          if (o.team !== team || o.type !== 'fabbrica' || o.own) continue;
          o.rx = x;
          o.ry = y;
        }
        return { ok: true };
      }
      // bandiera propria (own) oppure di nuovo quella comune
      case 'rallyMode': {
        const b = this.byId.get(c.bid);
        if (!b || !b.isB || b.team !== team || b.type !== 'fabbrica') return { ok: false };
        b.own = !!c.own;
        if (!b.own) {
          b.rx = this.teams[team].rally.x;
          b.ry = this.teams[team].rally.y;
        }
        return { ok: true };
      }
    }
    return { ok: false, reason: 'comando sconosciuto' };
  }

  // ---------- unità ----------
  _spawnMech(team, ch, wp, x, y, mods = []) {
    const C = CHASSIS[ch],
      D = design(ch, wp, mods);
    const u = {
      id: this.nextId++,
      isB: false,
      kind: 'mech',
      team,
      ch,
      wp,
      mods,
      key: ch + ':' + wp,
      x,
      y,
      px: x,
      py: y,
      dir: this.teams[team].look,
      aim: 0,
      hp: D.hp,
      maxHp: D.hp,
      speed: D.speed,
      fly: !!C.fly,
      mob: D.mob,
      r: C.r,
      armor: C.armor,
      order: { type: 'idle', x, y, tid: 0 },
      path: null,
      pi: 0,
      pathFor: 0,
      pathT: 0,
      target: 0,
      aggro: 0,
      cd: 0,
      moving: false,
      lastShot: -9,
      ckx: x,
      cky: y,
      stuck: 0,
    };
    u.aim = u.dir;
    this.units.push(u);
    this.byId.set(u.id, u);
    const S = this.teams[team].stats;
    S.built++;
    for (const k of [ch, wp]) S.mix[k] = (S.mix[k] || 0) + 1;
    return u;
  }
  _spawnHarvester(ref) {
    const x = ref.x,
      y = ref.face > 0 ? ref.gy + ref.size + 0.5 : ref.gy - 0.5;
    const u = {
      id: this.nextId++,
      isB: false,
      kind: 'harv',
      team: ref.team,
      key: 'harv',
      x,
      y,
      px: x,
      py: y,
      dir: 1.57 * ref.face,
      aim: 1.57 * ref.face,
      hp: HARV.hp,
      maxHp: HARV.hp,
      speed: HARV.speed,
      r: HARV.r,
      armor: HARV.armor,
      hs: 'seek',
      cargo: 0,
      field: -1,
      cell: -1,
      timer: 0,
      home: ref.id,
      path: null,
      pi: 0,
      moving: false,
      wait: 0,
      ckx: x,
      cky: y,
      stuck: 0,
    };
    // campo più vicino alla raffineria, fra quelli già scoperti
    let bd = 1e9;
    for (const f of this.knownFields(ref.team)) {
      const d = Math.hypot(f.x - ref.x, f.y - ref.y);
      if (d < bd && f.total > 0 && !this.ais[ref.team]?.unsafe?.(f)) {
        bd = d;
        u.field = f.id;
      }
    }
    this.units.push(u);
    this.byId.set(u.id, u);
    return u;
  }

  // Nuovo percorso passando prima dal centro della propria cella: chi è stato spinto contro uno spigolo
  // di roccia altrimenti ritroverebbe sempre lo stesso percorso e resterebbe lì.
  _path(u, tx, ty) {
    return u.fly ? [tx, ty] : this.findPath(u.x, u.y, tx, ty, u.mob, u.team);
  }
  _repath(u, gx, gy) {
    if (u.fly) {
      u.path = [gx, gy];
      u.pi = 0;
      return;
    }
    const cx = Math.floor(u.x) + 0.5,
      cy = Math.floor(u.y) + 0.5;
    const p = this.findPath(cx, cy, gx, gy, u.mob, u.team);
    u.path = !this.paceAt(u, cx, cy) ? p : [cx, cy, ...p];
    u.pi = 0;
  }
  // Se da poco si è scoperto un ostacolo sulla strada di chi sta viaggiando, la strada si rifà
  _lookAhead(u) {
    const T = this.teams[u.team];
    if (u.fly || u.seenN === T.seenN || (this.tick + u.id) % 4) return;
    u.seenN = T.seenN;
    const go = u.order;
    if (go && u.pathFor === 1 && this.blockedAt(go.x, go.y) && this.explored(u.team, go.x, go.y) && !this.paceAt(u, go.x, go.y)) {
      // il punto indicato al buio era dentro un ostacolo: si va nel posto libero più vicino
      [go.x, go.y] = this.nearestFree(go.x, go.y);
      u.path = this._path(u, go.x, go.y);
      u.pi = 0;
      return;
    }
    if (!u.path || u.pi >= u.path.length) return;
    this._fog = T.explored;
    let x = u.x,
      y = u.y,
      hit = false;
    for (let i = u.pi; i < u.path.length && !hit; i += 2) {
      const dx = u.path[i] - x,
        dy = u.path[i + 1] - y,
        n = Math.ceil(Math.hypot(dx, dy) / 0.4);
      for (let k = 1; k <= n && !hit; k++) hit = !this.paceAt(u, x + (dx * k) / n, y + (dy * k) / n);
      x += dx;
      y += dy;
    }
    this._fog = null;
    if (!hit) return;
    const o = u.kind === 'mech' && u.pathFor === 1 ? u.order : null;
    // si riparte dal punto esatto in cui si è, senza tornare al centro della cella: scoprendo il terreno si cambia
    // direzione camminando, mai un passo indietro
    u.path = this._path(u, o ? o.x : u.path[u.path.length - 2], o ? o.y : u.path[u.path.length - 1]);
    u.pi = 0;
  }
  // Un mech in viaggio che non avanza da un secondo: ricalcola, e se non basta passa fra i compagni.
  _unstick(u) {
    if ((this.tick + u.id) % 20) return;
    if (Math.hypot(u.x - u.ckx, u.y - u.cky) < 0.35) {
      u.stuck++;
      // non a ogni controllo: chi è lento sulle pareti tornerebbe sempre al punto di partenza
      if (u.stuck % 4 === 1) {
        this._repath(u, u.order.x, u.order.y);
        u.pathFor = 1;
      }
      if (u.stuck > 1) u.slip = this.tick + 40;
    } else u.stuck = 0;
    u.ckx = u.x;
    u.cky = u.y;
  }

  _moveAlong(u, dt) {
    if (!u.path || u.pi >= u.path.length) {
      u.moving = false;
      return false;
    }
    const tx = u.path[u.pi],
      ty = u.path[u.pi + 1];
    const dx = tx - u.x,
      dy = ty - u.y,
      d = Math.hypot(dx, dy),
      here = (u.mob ? this.paceAt(u, u.x, u.y) || 1 : 1) * this.soilPace(u),
      step = u.speed * here * (u.boost > this.tick ? 2.6 : 1) * (u.slowT > this.tick ? u.slowK : 1) * dt;
    if (d <= step) {
      u.x = tx;
      u.y = ty;
      u.pi += 2;
      u.moving = true;
      return u.pi < u.path.length;
    }
    const nx = u.x + (dx / d) * step,
      ny = u.y + (dy / d) * step;
    if (!u.fly && !this.paceAt(u, nx, ny) && this.paceAt(u, u.x, u.y)) {
      // il terreno è cambiato: ricalcola
      const gx = u.path[u.path.length - 2],
        gy = u.path[u.path.length - 1];
      this._repath(u, gx, gy);
      u.moving = false;
      return true;
    }
    u.x = nx;
    u.y = ny;
    u.moving = true;
    u.dir = turnTo(u.dir, Math.atan2(dy, dx), 7 * dt);
    return true;
  }

  _distTo(x, y, t) {
    if (t.isB) {
      const dx = Math.max(t.gx - x, 0, x - (t.gx + t.size)),
        dy = Math.max(t.gy - y, 0, y - (t.gy + t.size));
      return Math.hypot(dx, dy);
    }
    return Math.hypot(t.x - x, t.y - y) - t.r * 0.5;
  }

  // l'edificio nemico più vicino fra quelli costruiti dopo la torre, se è a tiro
  _intruder(b, reach) {
    let best = null,
      bd = 1e9;
    for (const e of this.buildings) {
      if (e.dead || e.id < b.id || !this.foes(e.team, b.team)) continue;
      const d = this._distTo(b.x, b.y, e);
      if (d < bd && d <= reach + this._rangeBonus(b, e) && this._sees(b.team, e) && this.canShoot(b, e)) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
  _findTarget(src, reach, mult, units) {
    const { team, x, y } = src,
      hi = !src.fly && this.high(x, y);
    let best = 0,
      bs = 1e9;
    for (const e of this.units) {
      if (!this.foes(e.team, team) || !mult[e.armor]) continue;
      const range = reach + (hi && (e.fly || !this.high(e.x, e.y)) ? HIGH_RANGE : 0),
        d = Math.hypot(e.x - x, e.y - y);
      if (d > range + 0.5 || !this._sees(team, e)) continue;
      const s = ((d + 1.5) / mult[e.armor]) * (e.kind === 'harv' ? 1.6 : 1) * (0.6 + (0.4 * e.hp) / e.maxHp); // meglio finire i feriti
      if (s < bs && this.canShoot(src, e)) {
        bs = s;
        best = e.id;
      }
    }
    if (units) return best;
    for (const e of this.buildings) {
      if (!this.foes(e.team, team)) continue;
      const range = reach + (hi && !this.high(e.x, e.y) ? HIGH_RANGE : 0),
        d = this._distTo(x, y, e);
      if (d > range || !this._sees(team, e)) continue;
      const s = ((d + 1.5) / mult[3]) * (BUILDINGS[e.type].gun && e.done ? 1.3 : 2.2);
      if (s < bs && this.canShoot(src, e)) {
        bs = s;
        best = e.id;
      }
    }
    return best;
  }

  // colpi arrivati da lontano su chi è nella boscaglia
  _shield(t, x, y) {
    return !t.isB && !t.fly && this.soil[Math.floor(t.y) * N + Math.floor(t.x)] === BUSH && Math.hypot(t.x - x, t.y - y) > BUSH_SIGHT + 1 ? BUSH_COVER : 1;
  }
  _damage(t, amount, srcTeam, src) {
    if (t.dead || t.hp <= 0) return;
    // nei primi livelli, con il solo mitra, il quartier generale è ancora fragile e spara meno: uguale per tutti
    if (t.type === 'centro') amount *= hqStats(t.mods).arm * (this.can('laboratorio') ? 1 : SOFT_HQ.hurt);
    if (t.type === 'centro') (t.by ||= {})[srcTeam] = (t.by[srcTeam] || 0) + Math.min(amount, t.hp); // chi lo sta abbattendo
    t.hp -= amount;
    t.hurtT = this.tick;
    if (!t.isB && t.kind === 'mech' && src) t.aggro = src; // chi mi spara: se non ho di meglio rispondo a lui
    if (t.type === 'centro' && src) t.aggro = src;
    if (t.isB && !this.teams[srcTeam].firstHit) this.teams[srcTeam].firstHit = this.time;
    if (t.isB || t.kind === 'harv') {
      const L = this.teams[t.team].lastHit;
      // k: che cosa è stato colpito, per l'avviso; un edificio conta più di un raccoglitore
      if (t.isB || L.k === 'harv' || !(this.time - L.t < 1)) {
        L.k = t.isB ? t.type : 'harv';
        L.x = t.x;
        L.y = t.y;
      }
      L.t = this.time;
    } else this.teams[t.team].lastUnitHit = this.time;
    if (t.hp <= 0) {
      t.hp = 0;
      t.dead = true;
      const S = this.teams[srcTeam].stats,
        V = this.teams[t.team].stats;
      if (t.isB) {
        S.bKills++;
        V.bLost++;
        this.ev({ t: 'die', b: true, type: t.type, id: t.id, team: t.team, x: t.x, y: t.y, size: t.size });
        this._removeBuilding(t);
        // caduto il quartier generale la squadra è fuori
        if (t.type === 'centro') this._eliminate(t.team, srcTeam, t);
      } else {
        if (t.kind === 'mech') {
          S.kills++;
          V.lost++;
          if (design(t.ch, t.wp, t.mods).merge) this._merge(t);
        } else if (this.ais[t.team]) this.ais[t.team].lostHarvester?.(t);
        this.ev({
          t: 'die',
          b: false,
          kind: t.kind,
          ch: t.ch,
          id: t.id,
          team: t.team,
          x: t.x,
          y: t.y,
          dir: t.dir,
        });
        this.byId.delete(t.id);
      }
    }
  }

  // I pezzi di chi cade si montano sul compagno componibile più vicino, che cresce; se era già un gigante passa tutto.
  _merge(t) {
    let best = null,
      bd = MERGE_R;
    for (const u of this.units) {
      if (u.dead || u.team !== t.team || u.kind !== 'mech' || !design(u.ch, u.wp, u.mods).merge) continue;
      const d = Math.hypot(u.x - t.x, u.y - t.y);
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    if (!best) return;
    best.parts = Math.min(CAP, (best.parts || 1) + (t.parts || 1));
    const D = design(best.ch, best.wp, best.mods),
      hp = Math.round(D.hp * mergeK(best.parts));
    best.hp += hp - best.maxHp;
    best.maxHp = hp;
    best.amp = mergeK(best.parts);
    best.r = CHASSIS[best.ch].r * Math.min(2.2, Math.sqrt(best.amp));
    this.ev({ t: 'merge', team: t.team, id: best.id, x: t.x, y: t.y, tx: best.x, ty: best.y, parts: best.parts });
  }
  // Mine: chi ne è armato ne lascia una a ogni tratto di strada, mai da fermo. Oltre il massimo sparisce la più vecchia;
  // caduto il robot si spengono. Il nemico non le vede; scoppiano quando un suo mezzo a terra ci passa sopra.
  _mines() {
    for (const u of this.units) {
      if (u.dead || u.kind !== 'mech' || !u.moving) continue;
      const W = weaponOf(u);
      if (!W.mine) continue;
      u.trail = (u.trail || 0) + Math.min(1, Math.hypot(u.x - u.px, u.y - u.py));
      if (u.trail < W.mine.step) continue;
      u.trail = 0;
      const own = this.mines.filter((m) => m.src === u.id);
      if (own.length >= W.mine.max) own[0].dead = true;
      this.mines.push({ id: this.nextId++, team: u.team, src: u.id, x: u.px, y: u.py, dmg: W.dmg * (u.amp || 1), mult: W.mult, r: W.mine.r });
    }
    for (const m of this.mines) {
      const s = this.byId.get(m.src);
      if (!s || s.dead) m.dead = true;
      if (m.dead) continue;
      const hit = this.units.find((e) => !e.dead && !e.fly && this.foes(e.team, m.team) && Math.hypot(e.x - m.x, e.y - m.y) < e.r + 0.3);
      if (!hit) continue;
      m.dead = true;
      this.ev({ t: 'mine', x: m.x, y: m.y, r: m.r, team: m.team });
      for (const e of this.units)
        if (!e.dead && !e.fly && this.foes(e.team, m.team) && Math.hypot(e.x - m.x, e.y - m.y) < m.r + e.r * 0.5)
          this._damage(e, m.dmg * m.mult[e.armor] * (e === hit ? 1 : MINE_NEAR), m.team, m.src);
    }
    if (this.mines.some((m) => m.dead)) this.mines = this.mines.filter((m) => !m.dead);
  }

  // Il bottino: metà di quanto lo sconfitto aveva speso per la base (edifici, potenziamenti, ricerche), diviso fra chi ha
  // abbattuto il quartier generale secondo i danni fatti. Conta solo se la partita continua.
  _loot(team, by, hq) {
    const pot = Math.round(this.teams[team].stats.base * LOOT),
      hits = Object.entries((hq && hq.by) || { [by]: 1 }).filter(([t]) => this.foes(+t, team) && !this.teams[t].out),
      all = hits.reduce((n, [, d]) => n + d, 0),
      loot = {};
    for (const [t, d] of hits) {
      const n = Math.round((pot * d) / all / 5) * 5;
      if (!n) continue;
      this.teams[t].money += n;
      loot[t] = n;
      this.ev({ t: 'loot', team: +t, x: hq ? hq.x : 0, y: hq ? hq.y : 0, amount: n });
    }
    return loot;
  }
  // Quartier generale distrutto: la squadra è fuori. Con più avversari la partita va avanti senza di lei.
  _eliminate(team, by, hq) {
    this.teams[team].out = true;
    const left = this.teams.filter((T) => !T.out);
    const alone = this.people.length === 1 && team === this.people[0];
    if (alone || left.every((T) => !this.foes(T.id, left[0].id))) {
      this.over = true;
      this.winner = alone ? by : left[0].id;
      this.ev({ t: 'over', winner: this.winner });
      return;
    }
    this.ev({ t: 'out', team, loot: this._loot(team, by, hq) });
    for (const b of this.buildings)
      if (b.team === team && !b.dead) {
        this.ev({ t: 'die', b: true, type: b.type, id: b.id, team, x: b.x, y: b.y, size: b.size });
        this._removeBuilding(b);
      }
    for (const u of this.units)
      if (u.team === team && !u.dead) {
        u.hp = 0;
        u.dead = true;
        this.ev({ t: 'die', b: false, kind: u.kind, ch: u.ch, id: u.id, team, x: u.x, y: u.y, dir: u.dir });
        this.byId.delete(u.id);
      }
  }

  _fire(src, t, W, wpKey, team) {
    src.cd = W.cd;
    src.lastShot = this.time;
    if (W.mine) {
      // contro un edificio la mina scoppia appena lasciata
      const x = Math.min(t.gx + t.size, Math.max(t.gx, src.x)),
        y = Math.min(t.gy + t.size, Math.max(t.gy, src.y));
      this.ev({ t: 'mine', x, y, r: W.mine.r, team });
      this._damage(t, W.dmg * W.mult[3], team, src.id);
      return;
    }
    const m = W.mult[t.armor],
      dmg = W.dmg * (W.near && !src.isB && this._distTo(src.x, src.y, t) < W.near[0] ? W.near[1] : 1) * this._shield(t, src.x, src.y);
    if (W.speed > 0) {
      this.projectiles.push({
        id: this.nextId++,
        wp: wpKey,
        team,
        src: src.id,
        x: src.x,
        y: src.y,
        px: src.x,
        py: src.y,
        tid: t.id,
        tx: t.x,
        ty: t.y,
        speed: W.speed,
        dmg,
        mult: W.mult,
        splash: W.splash || null,
        slow: W.slow || null,
        life: 0,
        dist0: Math.hypot(t.x - src.x, t.y - src.y),
      });
      this.ev({ t: 'launch', wp: wpKey, src: src.id, team, x: src.x, y: src.y, tx: t.x, ty: t.y });
    } else {
      this.ev({
        t: 'shot',
        wp: wpKey,
        src: src.id,
        tid: t.id,
        team,
        x: src.x,
        y: src.y,
        tx: t.x,
        ty: t.y,
        tb: t.isB,
      });
      this._damage(t, dmg * m, team, src.id);
      this._slow(t, W.slow);
      if (W.chain) this._chain(t, W, team, src.id);
      if (W.splash) {
        this._splash(t.x, t.y, t, W, team, src.id);
        this.ev({ t: 'blast', x: t.x, y: t.y, r: W.splash[0], team });
      }
    }
  }
  // colpo che rallenta: vale solo per chi si muove, e non si somma
  _slow(t, S) {
    if (!S || t.isB || t.dead) return;
    t.slowK = S[0];
    t.slowT = this.tick + Math.round(S[1] / TICK);
  }
  // fascio elettrico: dal bersaglio salta al nemico più vicino non ancora colpito, ogni volta con metà del danno
  _chain(from, W, team, src) {
    const [reach, k, jumps] = W.chain,
      hit = [from];
    let q = k;
    for (let i = 0; i < jumps; i++) {
      const a = hit[hit.length - 1];
      let best = null,
        bd = reach;
      for (const e of this.units) {
        if (e.dead || !this.foes(e.team, team) || hit.includes(e)) continue;
        const d = Math.hypot(e.x - a.x, e.y - a.y) - a.r;
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (!best) return;
      this.ev({ t: 'arc', team, x: a.x, y: a.y, fly: !!a.fly, tx: best.x, ty: best.y, tfly: !!best.fly, k: q });
      hit.push(best);
      this._damage(best, W.dmg * W.mult[best.armor] * q, team, src);
      q *= k;
    }
  }
  // danni ad area: i nemici vicini al punto colpito, alla stessa quota (chi vola con chi vola), mai i propri
  _splash(x, y, main, W, team, src) {
    const [rad, k] = W.splash,
      fly = !!(main && main.fly);
    for (const e of this.units) {
      if (e === main || e.dead || !this.foes(e.team, team) || !!e.fly !== fly) continue;
      if (Math.hypot(e.x - x, e.y - y) > rad + e.r * 0.5) continue;
      this._damage(e, W.dmg * W.mult[e.armor] * k, team, src);
    }
  }

  _tickMech(u, dt) {
    const D = design(u.ch, u.wp, u.mods),
      W = D.W,
      o = u.order;
    u.cd -= dt;
    // chi si ripara da solo lo fa solo se da un po' nessuno lo colpisce
    if (D.regen && u.hp < u.maxHp && this.tick - (u.hurtT || 0) > 100) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * D.regen * dt);
    u.moving = false;
    let t = u.target ? this.byId.get(u.target) : null;
    if (t && (t.dead || !this.foes(t.team, u.team))) {
      t = null;
      u.target = 0;
    }
    if ((this.tick + u.id) % 6 === 0 || !t) {
      if (o.type === 'attack') {
        const ot = this.byId.get(o.tid);
        if (!ot || ot.dead) {
          // tocco impreciso, sul terreno accanto al nemico: distrutto quello, si va comunque nel punto toccato
          // attacco scelto dal giocatore: si prosegue fin dove il bersaglio è caduto, combattendo chi si incontra
          const at = o.then >= 0 && this._placeIn(u, o.x, o.y, o.then);
          u.order = at
            ? { type: 'amove', x: at[0], y: at[1], tid: 0 }
            : o.go
            ? { type: 'move', x: o.go[0], y: o.go[1], tid: 0 }
            : { type: 'idle', x: u.x, y: u.y, tid: 0 };
          u.path = null;
          u.pathFor = 0;
          t = null;
          u.target = 0;
        } else {
          t = ot;
          u.target = ot.id;
          if (o.then >= 0 && this._sees(u.team, ot)) {
            o.x = ot.x;
            o.y = ot.y;
          }
        }
      }
      if (u.order.type !== 'attack') {
        const acq = u.order.type === 'move' || u.order.type === 'fix' ? W.range : Math.max(W.range + 1.5, 7);
        let id = this._findTarget(u, acq, W.mult);
        if (u.aggro && u.order.type !== 'move' && u.order.type !== 'fix') {
          // se sto sparando a un edificio inerme (o a niente) e qualcuno mi colpisce da più lontano, rispondo a lui
          const a = this.byId.get(u.aggro),
            cur = id ? this.byId.get(id) : null;
          const passive = !cur || (cur.isB && !(gunOf(cur) && cur.done));
          if (
            !a ||
            a.dead ||
            !W.mult[a.armor] ||
            !(a.isB || this._sees(u.team, a)) ||
            Math.hypot(a.x - u.x, a.y - u.y) > 13
          )
            u.aggro = 0;
          else if (passive) id = a.id;
        }
        u.target = id;
        t = id ? this.byId.get(id) : null;
      }
    }
    const ord = u.order;
    let inRange = false;
    if (t) {
      const d = this._distTo(u.x, u.y, t);
      const vis = this._sees(u.team, t);
      if ((!W.mine || t.isB) && d <= W.range + this._rangeBonus(u, t) && vis && this.canShoot(u, t)) {
        inRange = true;
        const want = Math.atan2(t.y - u.y, t.x - u.x);
        u.aim = turnTo(u.aim, want, 7 * dt);
        if (u.cd <= 0 && Math.abs(angDiff(want, u.aim)) < 0.25) this._fire(u, t, u.amp ? { ...W, dmg: W.dmg * u.amp } : W, u.wp, u.team);
      }
    }
    if (!inRange || !t) {
      if (!t) u.aim = turnTo(u.aim, u.dir, 4 * dt);
    }
    if (ord.type === 'move') {
      if (u.pathFor !== 1) {
        u.path = this._path(u, ord.x, ord.y);
        u.pi = 0;
        u.pathFor = 1;
      }
      this._unstick(u);
      if (!this._moveAlong(u, dt)) {
        u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 };
        u.pathFor = 0;
      }
      return;
    }
    if (ord.type === 'fix') {
      const b = this.byId.get(ord.bid);
      if (!b || b.dead || u.hp >= u.maxHp) {
        u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 };
        u.pathFor = 0;
      } else if (this._distTo(u.x, u.y, b) > FIX.reach || (u.path && u.pi < u.path.length)) {
        if (u.pathFor !== 1 || !u.path || u.pi >= u.path.length) {
          u.path = this._path(u, ord.x, ord.y);
          u.pi = 0;
          u.pathFor = 1;
        }
        // in coda accanto all'officina non serve spingere per arrivare al punto esatto
        if (this._distTo(u.x, u.y, b) > FIX.reach) this._unstick(u);
        this._moveAlong(u, dt);
      }
      return;
    }
    if (t) {
      if (inRange) {
        if (!u.moving) u.dir = turnTo(u.dir, u.aim, 2.5 * dt);
        return;
      }
      // insegui il bersaglio (da fermo solo entro un certo raggio dal posto assegnato)
      const leash = ord.type === 'idle' ? Math.hypot(u.x - ord.x, u.y - ord.y) < 9 : true;
      if (leash && W.mine && !t.isB) {
        // ci passa in mezzo e prosegue, poi torna indietro: le mine restano sotto il nemico
        if (u.pathFor !== 3 || !u.path || u.pi >= u.path.length || this.tick - u.pathT > 60) {
          const dx = t.x - u.x,
            dy = t.y - u.y,
            d = Math.hypot(dx, dy) || 1,
            to = [Math.min(N - 1, Math.max(1, t.x + (dx / d) * 3)), Math.min(N - 1, Math.max(1, t.y + (dy / d) * 3))],
            g = u.fly ? to : this.nearestFree(...to);
          u.path = this._path(u, g[0], g[1]);
          u.pi = 0;
          u.pathFor = 3;
          u.pathT = this.tick;
        }
        this._moveAlong(u, dt);
        return;
      }
      if (leash) {
        if (u.pathFor !== 2 || this.tick - u.pathT > 14 || !u.path || u.pi >= u.path.length) {
          let gx = t.x,
            gy = t.y;
          if (t.isB) {
            gx = Math.min(t.gx + t.size + 0.5, Math.max(t.gx - 0.5, u.x));
            gy = Math.min(t.gy + t.size + 0.5, Math.max(t.gy - 0.5, u.y));
          }
          u.path = this._path(u, gx, gy);
          u.pi = 0;
          u.pathFor = 2;
          u.pathT = this.tick;
        }
        // balzo: lo scatto finale, ogni sei secondi
        if (W.dash && !(u.dashT > this.tick) && this._distTo(u.x, u.y, t) < 5.5) {
          u.boost = this.tick + 14;
          u.dashT = this.tick + 120;
        }
        this._moveAlong(u, dt);
        return;
      }
      u.target = 0;
      u.aggro = 0;
    }
    if (ord.type === 'amove') {
      if (u.pathFor !== 1) {
        u.path = this._path(u, ord.x, ord.y);
        u.pi = 0;
        u.pathFor = 1;
      }
      this._unstick(u); // anche chi avanza combattendo: in una gola due colonne si bloccavano per sempre
      if (!this._moveAlong(u, dt)) {
        u.order = { type: 'idle', x: u.x, y: u.y, tid: 0 };
        u.pathFor = 0;
      }
    } else if (ord.type === 'idle') {
      if (Math.hypot(u.x - ord.x, u.y - ord.y) > 2.5) {
        if (u.pathFor !== 1) {
          u.path = this._path(u, ord.x, ord.y);
          u.pi = 0;
          u.pathFor = 1;
        }
        if (!this._moveAlong(u, dt)) u.pathFor = 0;
      } else u.pathFor = 0;
    }
  }

  _dropFor(u) {
    let best = null,
      bd = 1e9;
    for (const b of this.buildings) {
      if (b.team !== u.team || !b.done || (b.type !== 'raffineria' && b.type !== 'centro')) continue;
      const d = Math.hypot(b.x - u.x, b.y - u.y) + (b.type === 'centro' ? 6 : 0);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }
  // Dove scaricare: si sceglie una volta per viaggio, guardando la strada vera (fra muri e fiumi la più vicina in linea
  // d'aria può essere lontanissima), e non si cambia idea a metà strada.
  _dropTrip(u) {
    const old = u.drop && this.byId.get(u.drop);
    if (old && !old.dead && old.done && old.team === u.team) return old;
    const near = this.buildings
      .filter((b) => b.team === u.team && b.done && (b.type === 'raffineria' || b.type === 'centro'))
      .map((b) => ({ b, d: Math.hypot(b.x - u.x, b.y - u.y) + (b.type === 'centro' ? 6 : 0) }))
      .sort((p, q) => p.d - q.d || p.b.id - q.b.id)
      .slice(0, 3);
    let best = null,
      bd = 1e9;
    for (const { b, d } of near) {
      if (d >= bd) break; // più lontana in linea d'aria di una strada già trovata
      let way = d;
      if (near.length > 1 && d > 5) {
        const [tx, ty] = this._besideOf(b, u),
          p = this._path(u, tx, ty) || [];
        way = b.type === 'centro' ? 6 : 0;
        let x = u.x,
          y = u.y;
        for (let i = 0; i < p.length; i += 2) {
          way += Math.hypot(p[i] - x, p[i + 1] - y);
          x = p[i];
          y = p[i + 1];
        }
        way += Math.hypot(tx - x, ty - y) * 4; // non ci si arriva: vale solo se non c'è altro
      }
      if (way < bd) {
        bd = way;
        best = b;
      }
    }
    u.drop = best ? best.id : 0;
    return best;
  }
  _besideOf(b, u) {
    return [Math.min(b.gx + b.size + 0.5, Math.max(b.gx - 0.5, u.x)), Math.min(b.gy + b.size + 0.5, Math.max(b.gy - 0.5, u.y))];
  }
  _pickCrystal(u) {
    // campo preferito se ha ancora cristalli, altrimenti il più vicino non esaurito
    let f = u.field >= 0 ? this.fields[u.field] : null;
    const ai = this.ais[u.team];
    if (!f || f.total <= 0 || (ai && ai.unsafe?.(f))) {
      const home = this.byId.get(u.home) || this._dropFor(u) || u;
      let bd = 1e9;
      f = null;
      for (const g of this.knownFields(u.team)) {
        if (g.total <= 0 || (ai && ai.unsafe?.(g))) continue;
        const d = Math.hypot(g.x - home.x, g.y - home.y) + Math.hypot(g.x - u.x, g.y - u.y) * 0.3;
        if (d < bd) {
          bd = d;
          f = g;
        }
      }
      if (!f) return -1;
      u.field = f.id;
      this._rehome(u, f);
    }
    let best = -1,
      bs = 1e9;
    const ex = this.teams[u.team].explored; // di una miniera si raccoglie solo la parte già vista
    for (const i of f.cells) {
      if (this.crystal[i] <= 0 || !ex[i]) continue;
      const cx = i % N,
        cy = (i / N) | 0;
      let open = false;
      for (let k = 0; k < 4 && !open; k++) {
        const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0),
          ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (!this.blockedCell(nx, ny)) open = true;
      }
      if (!open) continue;
      let s = Math.hypot(cx + 0.5 - u.x, cy + 0.5 - u.y);
      for (const o of this.units) if (o !== u && o.kind === 'harv' && o.cell === i) s += 4;
      if (s < bs) {
        bs = s;
        best = i;
      }
    }
    if (best < 0) {
      // nessuna cella col bordo libero (non dovrebbe succedere): prendi la prima non vuota
      for (const i of f.cells)
        if (this.crystal[i] > 0 && ex[i]) {
          best = i;
          break;
        }
    }
    return best;
  }

  _tickHarv(u, dt) {
    u.moving = false;
    switch (u.hs) {
      case 'fix': {
        const b = this.byId.get(u.fixAt);
        if (!b || b.dead || u.hp >= u.maxHp) {
          u.hs = 'seek';
          u.path = null;
        } else if (!this._moveAlong(u, dt) && this._distTo(u.x, u.y, b) > FIX.reach) {
          u.path = this._path(u, b.x, b.gy + b.size + 1);
          u.pi = 0;
        }
        break;
      }
      case 'seek': {
        if (u.wait > 0) {
          u.wait -= dt;
          break;
        }
        if (u.cargo >= HARV.carry) {
          u.hs = 'toBase';
          u.path = null;
          break;
        }
        const c = this._pickCrystal(u);
        if (c < 0) {
          if (u.cargo > 0) {
            u.hs = 'toBase';
            u.path = null;
          } else u.wait = 1.5;
          break;
        }
        u.cell = c;
        u.path = this._path(u, (c % N) + 0.5, ((c / N) | 0) + 0.5);
        u.pi = 0;
        u.hs = 'toField';
        break;
      }
      case 'toField': {
        if (u.cell < 0 || this.crystal[u.cell] <= 0) {
          u.hs = 'seek';
          break;
        }
        if (!this._moveAlong(u, dt)) {
          const cx = (u.cell % N) + 0.5,
            cy = ((u.cell / N) | 0) + 0.5;
          if (Math.hypot(cx - u.x, cy - u.y) < 1.7) {
            u.hs = 'load';
            u.timer = HARV.loadT;
            u.dir = Math.atan2(cy - u.y, cx - u.x);
          } else {
            u.hs = 'seek';
            u.wait = 0.3;
          }
        }
        break;
      }
      case 'load': {
        if (u.cell < 0 || this.crystal[u.cell] <= 0) {
          u.hs = 'seek';
          break;
        }
        u.timer -= dt;
        if (u.timer <= 0) {
          const take = Math.min(HARV.carry - u.cargo, this.crystal[u.cell]);
          this.crystal[u.cell] -= take;
          u.cargo += take;
          const f = this.fields[this.fieldOf[u.cell]];
          f.total -= take;
          if (this.crystal[u.cell] <= 0) {
            this.block[u.cell] = 0;
            this.ev({ t: 'depleted', cell: u.cell });
          }
          u.cell = -1;
          u.hs = u.cargo >= HARV.carry ? 'toBase' : 'seek';
          u.path = null;
        }
        break;
      }
      case 'toBase': {
        const b = this._dropTrip(u);
        if (!b) {
          u.wait = 1;
          u.hs = 'waitBase';
          break;
        }
        if (!u.path || u.dropId !== b.id) {
          const [tx, ty] = this._besideOf(b, u);
          if (u.dropId !== b.id) u.trav = 0; // cambio di meta (per esempio una raffineria nuova): non è un blocco
          u.dropId = b.id;
          u.path = this._path(u, tx, ty);
          u.pi = 0;
        }
        if (!this._moveAlong(u, dt)) {
          if (this._distTo(u.x, u.y, b) < 1.3) {
            u.hs = 'unload';
            u.timer = HARV.unloadT;
          } else {
            // strada chiusa: si riprova fra un attimo, non a ogni passo
            u.path = null;
            u.drop = 0;
            u.wait = 0.5;
            u.hs = 'waitBase';
          }
        }
        break;
      }
      case 'waitBase': {
        u.wait -= dt;
        if (u.wait <= 0) u.hs = 'toBase';
        break;
      }
      case 'unload': {
        u.timer -= dt;
        if (u.timer <= 0) {
          const T = this.teams[u.team];
          T.money += u.cargo;
          T.stats.harvested += u.cargo;
          this.ev({ t: 'cash', team: u.team, x: u.x, y: u.y, amount: u.cargo });
          u.cargo = 0;
          u.drop = 0;
          u.hs = 'seek';
          u.path = null;
        }
        break;
      }
      case 'manual': {
        if (!this._moveAlong(u, dt)) {
          u.timer -= dt;
          if (u.timer <= 0) u.hs = u.cargo >= HARV.carry ? 'toBase' : 'seek';
        }
        break;
      }
    }
    // controllo per i test: un raccoglitore in viaggio da almeno un secondo che non avanza
    u.trav = u.hs === 'toField' || u.hs === 'toBase' ? (u.trav || 0) + 1 : 0;
    if ((this.tick + u.id) % 20 === 0) {
      const travelling = u.trav >= 20;
      if (travelling && Math.hypot(u.x - u.ckx, u.y - u.cky) < 0.3) {
        u.stuck++;
        // un secondo di coda davanti a un varco non è un blocco: lo è restare fermi per due controlli di fila
        if (u.stuck >= 2) this.harvStall += 1;
        u.path = null;
        if (u.hs === 'toField') u.hs = 'seek';
        if (u.stuck >= 3) {
          [u.x, u.y] = this.nearestFree(u.x, u.y);
        }
      } else u.stuck = 0;
      u.ckx = u.x;
      u.cky = u.y;
    }
  }

  _workshop(b, T, dt) {
    let n = 0;
    b.dry = false;
    for (const u of this.units) {
      if (n >= FIX.slots) break;
      if (u.team !== b.team || u.dead || u.hp >= u.maxHp) continue;
      if ((u.kind === 'harv' ? u.hs === 'fix' && u.fixAt : u.order.type === 'fix' && u.order.bid) !== b.id) continue;
      if (this._distTo(u.x, u.y, b) > FIX.reach) continue;
      n++;
      const all = u.kind === 'harv' ? HARV : design(u.ch, u.wp, u.mods),
        heal = Math.min(u.maxHp - u.hp, (u.maxHp * dt) / (all.time * FIX.time)),
        cost = (all.cost * FIX.share * heal) / u.maxHp;
      if (T.money < cost) {
        b.dry = true; // aspettano che arrivi altro cobalto
        continue;
      }
      T.money -= cost;
      T.stats.spent += cost;
      u.hp += heal;
      if (u.hp > u.maxHp - 0.01) {
        u.hp = u.maxHp;
        this.ev({ t: 'fixed', id: u.id, team: u.team, x: u.x, y: u.y, kind: u.kind });
      }
      u.fixT = this.tick;
    }
  }

  _tickBuilding(b, dt) {
    const def = BUILDINGS[b.type],
      T = this.teams[b.team];
    if (!b.done) {
      b.progress += dt / def.time;
      b.hp = Math.min(b.maxHp, b.hp + (b.maxHp * 0.9 * dt) / def.time);
      if (b.progress >= 1) {
        b.progress = 1;
        b.done = true;
        T.stats.bBuilt++;
        const near = this.buildings.filter((o) => o.team === b.team && o.done);
        T.peak.turrets = Math.max(T.peak.turrets, near.filter((o) => isTurret(o.type)).length);
        T.peak.refs = Math.max(T.peak.refs, near.filter((o) => o.type === 'raffineria').length);
        this.ev({ t: 'built', id: b.id, team: b.team, type: b.type, x: b.x, y: b.y });
        if (b.type === 'raffineria') this._spawnHarvester(b);
      }
      return;
    }
    if (b.repair) {
      if (b.hp >= b.maxHp) {
        b.repair = false;
        this.ev({ t: 'repaired', id: b.id, team: b.team, x: b.x, y: b.y });
      } else {
        const heal = Math.min(b.maxHp - b.hp, 25 * dt),
          cost = heal * 0.2;
        if (T.money >= cost) {
          T.money -= cost;
          b.hp += heal;
        } else {
          b.repair = false;
          this.ev({ t: 'repaired', id: b.id, team: b.team, x: b.x, y: b.y, dry: true });
        }
      }
    }
    if (b.type === 'officina') this._workshop(b, T, dt);
    if (b.queue.length) {
      const q = b.queue[0];
      q.t += dt;
      if (q.t >= q.time) {
        b.queue.shift();
        const n = b.spawned++;
        const ex = b.x + ((n % 3) - 1) * 0.9 * b.face,
          ey = b.face > 0 ? b.gy + b.size + 0.5 : b.gy - 0.5;
        if (q.kind === 'mech') {
          const u = this._spawnMech(b.team, q.ch, q.wp, ex, ey, q.mods);
          const off = FORM[(b.own ? n : this.teams[b.team].rally.n++) % 19];
          const [tx, ty] = u.fly ? [b.rx + off[0], b.ry + off[1]] : this.nearestFree(b.rx + off[0], b.ry + off[1]);
          u.order = { type: 'move', x: tx, y: ty, tid: 0 }; // dritto alla bandiera
          this.ev({
            t: 'unit',
            id: u.id,
            team: b.team,
            x: ex,
            y: ey,
            bid: b.id,
            kind: 'mech',
            ch: q.ch,
            wp: q.wp,
            mods: q.mods,
          });
        } else {
          const u = this._spawnHarvester(b);
          this.ev({ t: 'unit', id: u.id, team: b.team, x: u.x, y: u.y, bid: b.id, kind: 'harv' });
        }
      }
    }
    if (b.res) {
      b.res.t += dt;
      if (b.res.t >= b.res.time) {
        T.tech[b.res.key] = 1;
        this.ev({ t: 'researched', id: b.id, team: b.team, x: b.x, y: b.y, key: b.res.key });
        b.res = null;
      }
    }
    if (b.up) {
      // potenziamento della torretta: intanto continua a sparare
      b.up.t += dt;
      if (b.up.t >= b.up.time) {
        b.spent += b.up.cost;
        b.mods = [...(b.mods || []), b.up.key];
        b.up = null;
        b.lvl++;
        const L = b.type === 'centro' ? hqStats(b.mods) : turretStats(b.type, b.mods);
        b.hp += L.hp - b.maxHp;
        b.maxHp = L.hp;
        this.ev({ t: 'upgraded', id: b.id, team: b.team, x: b.x, y: b.y, lvl: b.lvl, key: b.mods[b.mods.length - 1], type: b.type });
      }
    }
    if (b.type === 'centro' && b.hp < b.maxHp && b.mods.length) b.hp = Math.min(b.maxHp, b.hp + hqStats(b.mods).heal * dt);
    const gun = b.type === 'centro' ? this.hqGun(b) : gunOf(b);
    if (gun) {
      b.cd -= dt;
      let t = b.target ? this.byId.get(b.target) : null;
      if (t && (t.dead || this._distTo(b.x, b.y, t) > gun.range + this._rangeBonus(b, t) || !this._sees(b.team, t) || !this.canShoot(b, t))) t = null;
      if (!t && (this.tick + b.id) % 5 === 0) {
        const id = this._findTarget(b, gun.range, gun.mult);
        t = id ? this.byId.get(id) : null;
        if (t && t.isB) t = null;
      }
      // prima i robot; se non ce ne sono, l'edificio che il nemico ha costruito qui DOPO di lei. Su quelli che c'erano
      // già non spara mai, nemmeno con più gittata: così una torretta non serve a demolire una base
      if ((!t || t.isB) && (this.tick + b.id) % 5 === 0) {
        const id = this._findTarget(b, gun.range, gun.mult, true),
          u = id ? this.byId.get(id) : null;
        t = u && !u.isB ? u : t || this._intruder(b, gun.range);
      }
      b.target = t ? t.id : 0;
      if (t) {
        const want = Math.atan2(t.y - b.y, t.x - b.x);
        b.aim = turnTo(b.aim, want, 5 * dt);
        if (b.cd <= 0 && Math.abs(angDiff(want, b.aim)) < 0.25) this._fire(b, t, gun, b.type, b.team);
      }
    }
  }

  // Le celle che si vedono da un punto. Il terreno non cambia mai, quindi ogni punto si calcola una volta sola.
  // Le montagne coprono ciò che hanno dietro (come per i colpi; il loro fianco si vede), gli alberi no; chi vola guarda
  // da sopra. Dal basso non si vede che cosa c'è su un altopiano, tranne il ciglio più vicino.
  _view(x, y, r, up, fly) {
    const X = Math.min(N - 1, Math.max(0, Math.floor(x))),
      Y = Math.min(N - 1, Math.max(0, Math.floor(y)));
    if (up) r += HIGH_SIGHT;
    const key = (Y * N + X) * 4 + (up ? 1 : 0) + (fly ? 2 : 0) + '/' + r.toFixed(2),
      memo = (this._views ||= new Map());
    let out = memo.get(key);
    if (out) return out;
    const { rock, hgt, wall } = this,
      px = X + 0.5,
      py = Y + 0.5,
      onRock = wall[Y * N + X] === 1,
      R = Math.ceil(r),
      list = [];
    const hidden = (cx, cy) => {
      const dx = cx + 0.5 - px,
        dy = cy + 0.5 - py,
        n = Math.ceil(Math.hypot(dx, dy) / 0.35);
      let deep = 0,
        above = 0,
        gone = false;
      for (let i = 1; i <= n; i++) {
        const qx = Math.floor(px + (dx * i) / n),
          qy = Math.floor(py + (dy * i) / n);
        if (!up && hgt[qy * N + qx] >= 1) above++;
        if (wall[qy * N + qx]) {
          if (gone) return true; // una seconda parete dietro la prima
          // chi sta arrampicato non è coperto dalla roccia su cui sta
          if (!(onRock && (i * Math.hypot(dx, dy)) / n < 1.5)) deep++;
        } else if (deep > 1) return true;
        else if (deep) gone = true;
      }
      // dietro un altopiano, dal basso, non si vede
      if (above > 1 && hgt[cy * N + cx] < 1) return true;
      return deep > 6; // della montagna si vede il fianco, non il cuore
    };
    for (let cy = Math.max(0, Y - R); cy <= Math.min(N - 1, Y + R); cy++)
      for (let cx = Math.max(0, X - R); cx <= Math.min(N - 1, X + R); cx++) {
        const d2 = (cx - X) ** 2 + (cy - Y) ** 2,
          i = cy * N + cx;
        if (d2 > r * r || !(up || hgt[i] < 1 || d2 < 5 || rock[i])) continue;
        if (fly || d2 < 3 || !hidden(cx, cy)) list.push(i);
      }
    if (memo.size > 4000) memo.clear();
    out = Int32Array.from(list);
    memo.set(key, out);
    return out;
  }
  // il posto del k-esimo di un gruppo attorno a un punto
  _placeIn(u, x, y, k) {
    const off = FORM[Math.min(k, FORM.length - 1)],
      gx = Math.min(N - 0.6, Math.max(0.6, x + off[0])),
      gy = Math.min(N - 0.6, Math.max(0.6, y + off[1]));
    return u.fly ? [gx, gy] : this.nearestFree(gx, gy);
  }
  // quartier generale con l'invisibilità: '' non ce l'ha, 'nascosto', oppure perché è scoperto ('spara' o 'vicino')
  hqCloak(b) {
    if (b.type !== 'centro' || !b.done || !hqStats(b.mods).cloak) return '';
    if (this.time - b.lastShot < 3) return 'spara';
    return this.teams.every((T) => T.out || !this.foes(T.id, b.team) || b.hid & (1 << T.id)) ? 'nascosto' : 'vicino';
  }
  // un nemico si vede davvero adesso: di un edificio basta vederne un pezzo
  _sees(team, t) {
    if (!t.isB && t.bush & (1 << team)) return false; // nascosto nella boscaglia
    if (!t.isB) return this.visible(team, t.x, t.y) || !!(t.fly && t.seenBy & (1 << team));
    if (t.hid !== undefined && t.hid & (1 << team)) return false; // quartier generale invisibile
    const vis = this.teams[team].vis;
    for (let y = t.gy; y < t.gy + t.size; y++) for (let x = t.gx; x < t.gx + t.size; x++) if (vis[y * N + x]) return true;
    return false;
  }
  _updateVis() {
    for (const T of this.teams) T.vis.fill(0);
    const block = this.block;
    const stamp = (T, x, y, r, up, fly) => {
      const vis = T.vis,
        ex = T.explored;
      for (const i of this._view(x, y, r, up, fly)) {
        vis[i] = 1;
        if (!ex[i]) {
          ex[i] = 1;
          if (block[i]) T.seenN++; // ostacolo nuovo: chi è in viaggio controlla la strada
        }
      }
    };
    // gli alleati si passano ciò che vedono
    const all = (team, ...a) => {
      for (const T of this.teams) if (!this.foes(T.id, team) && !(T.out && T.id !== team)) stamp(T, ...a);
    };
    for (const u of this.units)
      all(
        u.team,
        u.x,
        u.y,
        u.kind === 'mech' ? mechSight(u) - (u.fly ? HIGH_SIGHT : 0) : HARV.sight,
        u.kind === 'mech' && (u.fly || this.high(u.x, u.y)),
        u.fly,
      );
    for (const b of this.buildings) all(b.team, b.x, b.y, b.done ? sightOf(b) : 5, this.high(b.x, b.y));
    // chi vola sporge sopra le montagne: lo vede chiunque sia abbastanza vicino, anche se il terreno sotto è coperto
    for (const e of this.units) {
      if (!e.fly) continue;
      e.seenBy = 0;
      for (const T of this.teams) {
        const near = (o, r) => !this.foes(o.team, T.id) && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < r * r;
        if (this.units.some((u) => u.kind === 'mech' && near(u, mechSight(u))) || this.buildings.some((b) => b.done && near(b, sightOf(b)))) e.seenBy |= 1 << T.id;
      }
    }
    // nella boscaglia: lo scopre solo chi gli arriva vicino, o chi lo guarda mentre spara
    for (const e of this.units) {
      e.bush = 0;
      if (e.fly || this.soil[Math.floor(e.y) * N + Math.floor(e.x)] !== BUSH || (e.lastShot && this.time - e.lastShot < 1.5)) continue;
      for (const T of this.teams) {
        if (!this.foes(T.id, e.team)) continue;
        const near = (o) => !this.foes(o.team, T.id) && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < BUSH_SIGHT ** 2;
        if (!this.units.some((u) => u.kind === 'mech' && near(u)) && !this.buildings.some(near)) e.bush |= 1 << T.id;
      }
    }
    // quartier generale invisibile: lo scopre solo chi gli arriva vicino, o chi lo guarda mentre spara
    for (const b of this.buildings) {
      if (b.type !== 'centro') continue;
      b.hid = 0;
      if (!hqStats(b.mods).cloak || this.time - b.lastShot < 3) continue;
      for (const T of this.teams) {
        if (!this.foes(T.id, b.team)) continue;
        const near = (o) => !this.foes(o.team, T.id) && Math.hypot(o.x - b.x, o.y - b.y) < HQ_CLOAK;
        if (!this.units.some((u) => u.kind === 'mech' && near(u)) && !this.buildings.some(near)) b.hid |= 1 << T.id;
      }
    }
    for (const b of this.buildings) {
      for (const T of this.teams) {
        if (T.id === b.team || !this._sees(T.id, b)) continue;
        // visto un angolo si vede tutto: non si spara mai a un edificio che resta al buio
        for (let y = b.gy; y < b.gy + b.size; y++) for (let x = b.gx; x < b.gx + b.size; x++) T.vis[y * N + x] = T.explored[y * N + x] = 1;
        let k = T.known.get(b.id);
        if (!k) {
          k = { id: b.id, team: b.team, type: b.type, x: b.x, y: b.y, gx: b.gx, gy: b.gy, size: b.size };
          T.known.set(b.id, k);
        }
        // com'è adesso: fuori vista si continuerà a ricordarlo così
        k.lvl = b.lvl;
        k.mods = b.mods;
        k.done = b.done;
        k.progress = b.progress;
        k.face = b.face;
        k.aim = b.aim;
      }
    }
    for (const f of this.fields)
      for (const i of f.cells) for (const T of this.teams) if (T.vis[i]) T.ore[i] = this.crystal[i];
    for (const T of this.teams)
      for (const g of T.ghosts.values())
        if (T.vis[Math.floor(g.y) * N + Math.floor(g.x)]) T.ghosts.delete(g.id);
  }

  // Una squadra è ferma se non ha mech, non può farne e non può più raccogliere cobalto
  stuck(t) {
    const T = this.teams[t],
      own = this.buildings.filter((b) => b.team === t && !b.dead),
      us = this.units.filter((u) => u.team === t && !u.dead),
      ref = own.some((b) => b.type === 'raffineria'),
      harv = us.filter((u) => u.kind === 'harv'),
      ore = this.fields.some((f) => f.total > 0);
    if (us.some((u) => u.kind === 'mech') || own.some((b) => b.queue.length)) return false;
    if (T.money >= this.designNow(t).cost + (own.some((b) => b.type === 'fabbrica') ? 0 : BUILDINGS.fabbrica.cost)) return false;
    if (ref && (harv.some((u) => ore || u.cargo > 0) || (ore && T.money >= HARV.cost))) return false;
    return !(ore && T.money >= BUILDINGS.raffineria.cost);
  }
  // Pareggio: nessuno può più vincere. Trenta secondi di attesa, per chi può ancora vendere qualcosa;
  // tre minuti se è fermo solo il giocatore e nessuno viene a finirlo.
  _checkDraw() {
    // partite salvate con la vecchia regola: chi non ha già più il quartier generale è fuori
    for (const T of this.teams)
      if (!T.out && !this.over && !this.buildings.some((b) => b.team === T.id && b.type === 'centro' && !b.dead))
        this._eliminate(T.id, this.teams.find((o) => !o.out && this.foes(o.id, T.id)).id);
    if (this.over) return;
    const alive = this.teams.filter((T) => !T.out),
      still = alive.filter((T) => this.stuck(T.id)),
      all = still.length === alive.length && !this.projectiles.length,
      cob = this.teams.reduce((n, T) => n + T.stats.harvested, 0),
      // nessun mech in campo e cobalto che non arriva più a nessuno: anche questo è uno stallo
      dry = !this.units.some((u) => u.kind === 'mech' && !u.dead) && !this.buildings.some((b) => b.queue.length) && cob === this.cobAt && alive.every((T) => T.money < this.designNow(T.id).cost),
      alone = !all && !dry && this.people.length === 1 && still.some((T) => T.id === this.people[0]) && this.time - Math.max(this.teams[this.people[0]].lastHit.t, this.teams[this.people[0]].lastUnitHit || 0) > 5;
    this.cobAt = cob;
    if (!all && !alone && !dry) {
      this.drawAt = 0;
      return;
    }
    const wait = all ? 30 : 180;
    if (!this.drawAt || this.drawAt > this.time + wait) {
      this.drawAt = this.time + wait;
      this.drawTold = false;
    }
    // l'avviso non arriva subito: fra una consegna di cobalto e l'altra non vuol dire niente
    const left = this.drawAt - this.time;
    if (!this.drawTold && left < 121) {
      this.drawTold = true;
      this.ev({ t: 'still', left: all ? 30 : 120, alone });
    }
    if (left <= 0) {
      this.over = true;
      this.winner = -1;
      this.stalemate = true;
      this.ev({ t: 'over', winner: -1, stalemate: true });
    }
  }

  // ---------- un passo di simulazione ----------
  step() {
    if (this.over) return;
    if (N !== this.n) setSize(this.n);
    const dt = TICK;
    this.tick++;
    this.time += dt;
    for (const u of this.units) {
      u.px = u.x;
      u.py = u.y;
    }
    for (const p of this.projectiles) {
      p.px = p.x;
      p.py = p.y;
    }
    for (let t = 0; t < this.nt; t++) if (this.ais[t] && !this.teams[t].out) this.ais[t].update(dt);
    for (const b of this.buildings) if (!b.dead) this._tickBuilding(b, dt);
    for (const u of this.units) {
      if (u.dead) continue;
      if (!u.fly && !this.paceAt(u, u.x, u.y)) {
        // finito dentro un ostacolo (per esempio un edificio appena piazzato): esci
        const [fx, fy] = this.nearestFree(u.x, u.y),
          d = Math.hypot(fx - u.x, fy - u.y) || 1,
          st = Math.min(d, 4 * dt);
        u.x += ((fx - u.x) / d) * st;
        u.y += ((fy - u.y) / d) * st;
        u.path = null;
        u.pathFor = 0;
        u.moving = true;
        continue;
      }
      this._lookAhead(u);
      if (u.kind === 'mech') this._tickMech(u, dt);
      else this._tickHarv(u, dt);
    }
    this._mines();
    // i mech si spingono leggermente per non sovrapporsi (i raccoglitori no: così non si incastrano mai)
    const us = this.units;
    for (let i = 0; i < us.length; i++) {
      const a = us[i];
      if (a.dead || a.kind !== 'mech' || a.slip > this.tick) continue;
      for (let j = i + 1; j < us.length; j++) {
        const b = us[j];
        if (b.dead || b.kind !== 'mech' || b.slip > this.tick || !a.fly !== !b.fly) continue;
        const dx = b.x - a.x,
          dy = b.y - a.y,
          rr = a.r + b.r + 0.12;
        if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
        let d = Math.hypot(dx, dy);
        if (d >= rr) continue;
        let nx, ny;
        if (d < 0.001) {
          const an = (((a.id * 7 + b.id * 13) % 16) / 16) * 6.283;
          nx = Math.cos(an);
          ny = Math.sin(an);
          d = 0;
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        const push = (rr - d) * 0.25;
        const wa = a.moving ? 0.6 : 1,
          wb = b.moving ? 0.6 : 1;
        let ax = a.x - nx * push * wa,
          ay = a.y - ny * push * wa,
          bx = b.x + nx * push * wb,
          by = b.y + ny * push * wb;
        if (a.fly ? this.inMap(Math.floor(ax), Math.floor(ay)) : this.paceAt(a, ax, ay)) {
          a.x = ax;
          a.y = ay;
        }
        if (b.fly ? this.inMap(Math.floor(bx), Math.floor(by)) : this.paceAt(b, bx, by)) {
          b.x = bx;
          b.y = by;
        }
      }
    }
    // proiettili
    for (const p of this.projectiles) {
      const t = this.byId.get(p.tid);
      if (t && !t.dead) {
        p.tx = t.x;
        p.ty = t.y;
      }
      const dx = p.tx - p.x,
        dy = p.ty - p.y,
        d = Math.hypot(dx, dy),
        st = p.speed * dt;
      p.life += dt;
      if (d <= st + 0.2) {
        p.dead = true;
        this.ev({ t: 'impact', wp: p.wp, x: p.tx, y: p.ty, tid: p.tid, team: p.team, tb: !!(t && t.isB) });
        if (p.splash) this.ev({ t: 'blast', x: p.tx, y: p.ty, r: p.splash[0], team: p.team });
        if (t && !t.dead) this._damage(t, p.dmg * p.mult[t.armor], p.team, p.src);
        if (t) this._slow(t, p.slow);
        if (p.splash) this._splash(p.tx, p.ty, t, p, p.team, p.src);
      } else {
        p.x += (dx / d) * st;
        p.y += (dy / d) * st;
      }
    }
    if (this.projectiles.some((p) => p.dead)) this.projectiles = this.projectiles.filter((p) => !p.dead);
    if (this.units.some((u) => u.dead)) this.units = this.units.filter((u) => !u.dead);
    if (this.buildings.some((b) => b.dead)) this.buildings = this.buildings.filter((b) => !b.dead);
    if (this.tick % 4 === 0) this._updateVis();
    if (this.tick % 100 === 0) this._checkDraw();
  }
}
