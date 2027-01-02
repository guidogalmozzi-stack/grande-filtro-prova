// Progetto Mech - avversario controllato dal computer.
// Usa solo i comandi e le informazioni che ha anche un giocatore: vede soltanto ciò che è nel campo
// visivo delle sue unità, parte con le stesse risorse e paga gli stessi prezzi.
// La difficoltà è una sola misura continua, l'abilità (0..1), che decide quanto è svelto, attento e furbo.

import {
  N,
  CAP,
  CHASSIS,
  BUILDINGS,
  CH_KEYS,
  HARV,
  HARV_PER_REF,
  TURRET_LV,
  hqNext,
  RESEARCH,
  isTurret,
  turretStats,
  designCost,
  costOf,
  weaponOf,
  makeRng,
} from './sim.js';
import { TURRET_UP, HQ_UP, MAINS, tipsOf, backOf } from './albero.js';
import { tribeOf } from './tribes.js';
import { steps } from './passi.js';
import { handle, chase, kite, can } from './furbo.js';

// Dall'abilità ai comportamenti. Nessun vantaggio materiale: solo testa e mano.
export function skillParams(skill) {
  const s = Math.max(0, Math.min(1, skill));
  const L = (a, b) => a + (b - a) * s;
  // sotto 0,35 (primi livelli) l'avversario resta più lento e piccolo: si sta ancora imparando
  const k = Math.min(1, s / 0.35);
  const armyMax = Math.min(CAP, Math.round(3 + 20 * s + 3 * k)); // quanti mech sa tenere in campo
  return {
    think: L(2.4, 0.35), // secondi fra una decisione e l'altra (tempo di reazione)
    armyMax,
    wave0: Math.max(2, Math.round(armyMax * 0.55)), // mech della prima ondata
    waveInc: s < 0.3 ? 1 : 2, // crescita delle ondate
    waveMax: armyMax - 1,
    firstAttack: L(300, 130), // quando parte la prima ondata
    pause: L(80, 10), // riposo fra le ondate
    prodGap: (16 - 4 * k) * Math.pow(1 - s, 1.5), // secondi persi fra un mech e il successivo
    counter: Math.min(0.55, s), // quanto spesso sceglie il progetto adatto a ciò che ha visto
    retreat: s < 0.25 ? 0 : 0.5, // si ritira se le forze sono sotto questa frazione del nemico
    labT: L(330, 75), // il laboratorio serve presto: senza rami scelti i mech restano quelli di partenza
    expandT: 420 - 150 * k - (360 - 135 * k) * Math.pow(s, 0.8),
    maxRefs: s < 0.3 ? 2 : s < 0.55 ? 3 : s < 0.8 ? 4 : 5, // quante miniere sa gestire insieme
    expand: s >= 0.1, // apre una seconda miniera prima di restare senza cristalli
    turrets: s < 0.08 ? 0 : s < 0.4 ? 1 : s < 0.75 ? 2 : 3,
    turretLv: s < 0.15 ? 1 : s < 0.5 ? 2 : 3,
    factories: s < 0.3 ? 1 : s < 0.55 ? 2 : s < 0.9 ? 3 : 4,
    multi: s >= 0.35, // porta avanti più progetti insieme e non lascia cobalto fermo
    harv: s < 0.16 ? 1 : 2, // raccoglitori per raffineria (efficienza economica)
    harvT: s < 0.2 ? 220 : 0, // da quando pensa al secondo raccoglitore: il salto fra i primi livelli resta dolce
    scout: s >= 0.1, // usa l'esploratore
    fix: s >= 0.3, // manda in officina i mech malconci
    defend: s >= 0.08, // richiama l'esercito quando la base è attaccata
    focus: s >= 0.35, // concentra il fuoco sul bersaglio più debole
    smart: s < 0.3 ? 0 : L(0.6, 1.3), // confronta le forze con quelle viste prima di attaccare
    stage: s >= 0.45, // raduna l'ondata vicino al bersaglio prima di colpire
    prongs: s >= 0.6, // attacca da due parti
    turretT: 240, // ogni quanti secondi si concede una torre in più
    raiders: 0, // parte dell'ondata mandata contro le miniere lontane
    research: s < 0.12 ? 0 : s < 0.3 ? 2 : s < 0.5 ? 3 : 4, // quante scelte fa nei due alberi (al massimo quattro)
    tinyWave: 2, // ondate della guida del primo livello
  };
}

// abilità più stile della tribù
export function styleParams(skill, tribe) {
  const P = skillParams(skill),
    T = tribeOf(tribe);
  if (T.mod) T.mod(P, skill);
  return P;
}

export class AI {
  // opts.hold: l'avversario non attacca finché non viene liberato (guida del primo livello)
  constructor(sim, team, skill = 0.5, seed = 7, opts = {}) {
    this.sim = sim;
    this.team = team;
    this.skill = skill;
    this.tribe = opts.tribe || 'frontiera';
    this.keen = !!opts.keen; // sveglio: approfitta degli errori di chi ha davanti (dal livello 7 in poi)
    this.sly = opts.sly || 0; // dal livello 35: quante mosse conosce contro chi colpisce da lontano (furbo.js)
    this.wise = !!opts.wise; // dal livello 18: impara dagli attacchi falliti e non tiene fermo il cobalto
    this.plan = !!opts.plan; // dal livello 25: sceglie la strategia secondo le miniere che ha (wealth)
    this.fails = 0; // ondate finite male di fila
    this.P = this.params();
    this.rng = makeRng(seed * 7919 + team * 104729 + 13);
    if (opts.restore) {
      this._load(opts.restore);
      return;
    }
    this.hold = !!opts.hold;
    this.tiny = !!opts.tiny;
    this.keepTiny();
    this.acc = this.rng() * this.P.think;
    this.seen = new Map(); // unità nemiche viste: id -> {ch, wp, kind, x, y, t}
    this.state = 'gather';
    this.wave = this.P.wave0;
    this.nextAttackT = this.P.firstAttack;
    this.target = null;
    this.lastOrderT = -99;
    this.waveIds = new Set();
    this.raidIds = new Set();
    this.allIn = false;
    this.allInOnce = false;
    this.defKills = 0;
    this.scout = 0;
    this.scoutI = 0;
    this.scoutDeadT = -99;
    this.scoutGoal = null;
    this.needExplore = null;
    this.stateT = 0;
    this.fieldI = 0;
    this.engaged = false;
    this.staged = false;
    this.stagePt = null;
    this.lastFocusT = -99;
    this.prodT = {};
    this.raidGoal = null;
    this.wander = null;
    this.reserve = 0;
    const cc = sim.buildings.find((b) => b.team === team && b.type === 'centro');
    this.home = { x: cc.x, y: cc.y };
    this.profile = opts.profile || null; // come ha giocato l'avversario nelle partite precedenti
    this.mem = { n: 0, ch: {}, wp: {}, ids: [] }; // tutto ciò che ha visto in questa partita
    this.pickFoe();
    this.setRally();
  }

  // partita salvata prima di una versione nuova: le capacità sono quelle del livello di oggi
  tune(q) {
    this.sly = q.sly;
    if (!!this.wise === !!q.wise && !!this.plan === !!q.plan) return;
    this.wise = !!q.wise;
    this.plan = !!q.plan;
    this.fails = this.fails || 0;
    this.P = this.params();
    this.keepTiny();
    this.adapt();
  }
  params() {
    const P = styleParams(this.skill, this.tribe);
    // la seconda miniera si apre presto; le Vespe no: loro puntano tutto sull'attacco
    if (this.keen && this.tribe !== 'vespe') P.expandT *= 0.55;
    // ai primi livelli non tutto esiste ancora: vale anche per il computer
    const s = this.sim;
    P.research = Math.min(P.research, steps(s.stage));
    if (!s.can('raffineria')) P.maxRefs = 1;
    if (!s.can('torretta')) P.turrets = 0;
    if (!s.can('torri')) P.turretLv = 1;
    if (!s.can('officina')) P.fix = false;
    if (!s.can('laboratorio')) P.labT = 1e9;
    if (this.wise) {
      P.armyMax = Math.min(CAP, P.armyMax + 3);
      P.waveMax = P.armyMax - 1;
      P.research = Math.max(P.research, Math.min(4, steps(s.stage)));
      // il cobalto libero è di chi arriva prima
      P.maxRefs += this.tribe === 'vespe' ? 1 : 2;
      P.expandT *= 0.65;
      P.multi = true; // costruisce, studia e potenzia insieme
    }
    this.budget(P);
    if (P.fort && !s.can('albero')) P.armyMax = 13; // senza specializzazioni venti pesanti insieme non si fermerebbero
    return P;
  }
  // Quanto è ricco: 1 tante miniere e altre ancora libere, -1 poche e niente da occupare, 0 nella media.
  // Si guarda solo ciò che ha scoperto; il giudizio cambia al massimo ogni minuto e mezzo.
  wealth() {
    const s = this.sim,
      now = s.time;
    if (!this.plan || now < 150) return 0;
    if (this.wealthT && now - this.wealthT < 90) return this.wealthV;
    const refs = this.mine('raffineria');
    let mine = 0,
      left = 0,
      free = 0;
    for (const f of s.knownFields(this.team)) {
      if (f.total < 300 || this.unsafe(f)) continue;
      if (refs.some((r) => Math.hypot(f.x - r.x, f.y - r.y) < 11)) {
        mine++;
        left += f.total;
      } else free++;
    }
    this.wealthT = now;
    const bank = s.teams[this.team].money;
    return (this.wealthV = (mine >= 4 && left > 5000) || bank > 6000 ? 1 : mine <= 2 && !free && left < 3500 && bank < 1500 ? -1 : 0);
  }
  // Ricco: difese solide, ricerche fino in fondo, esercito al completo. Povero: niente ricerche care, subito all'attacco.
  budget(P) {
    const w = this.home ? this.wealth() : 0;
    if (w > 0) {
      P.turrets += 3;
      P.turretT = Math.min(P.turretT, 60);
      P.factories += 1;
      P.armyMax = CAP;
      P.waveMax = CAP - 1;
    } else if (w < 0 && !P.fort) {
      P.research = Math.min(P.research, 2);
      P.turrets = Math.min(P.turrets, 1);
      P.pause *= 0.5;
    }
  }
  // Ha esplorato, ha visto edifici nemici e nessun esercito: se con chi è pronto può prendersi qualcosa, parte subito.
  // Non lo fanno le tribù che si chiudono in difesa, pensano prima agli affari o si radunano per un solo grande assalto.
  chance(army, cx, cy) {
    const s = this.sim,
      P = this.P,
      now = s.time;
    if (!this.keen || P.fort || P.settle || P.mass || this.wantAir() || this.hold || this.tiny || now < 100 || now < (this.chanceT || 0)) return null;
    const near = army.filter((u) => Math.hypot(u.x - this.rally.x, u.y - this.rally.y) < 12);
    if (near.length < (P.airRaid ? 4 : 5) || !this.foeKnown().length) return null;
    let foes = 0;
    for (const e of this.seen.values()) if (e.kind === 'mech') foes++;
    if (foes > 2) return null;
    const t = this.pickTarget(cx, cy);
    if (!t) return null;
    const mine = near.reduce((n, u) => n + this.strengthOf(u), 0);
    // dopo un assalto finito contro le torri non si riprova con meno di prima
    return mine > Math.max(t.def * 1.5 + 200, Math.min(this.needV || 0, this.armyCap() * 0.85 * s.designNow(this.team).cost)) ? t : null;
  }

  // Punto di raccolta e di guardia: poco fuori casa, sulla strada che porta al nemico (o al centro della mappa).
  setRally() {
    const g = this.enemyGuess || { x: N / 2, y: N / 2 },
      s = this.sim,
      p = s.findPath(...s.nearestFree(this.home.x + 3, this.home.y + 3), g.x, g.y);
    let x = this.home.x,
      y = this.home.y;
    for (let i = 0; i < p.length; i += 2) {
      x = p[i];
      y = p[i + 1];
      const d = Math.hypot(x - this.home.x, y - this.home.y);
      if (d < 8) continue;
      x = this.home.x + ((x - this.home.x) / d) * 8;
      y = this.home.y + ((y - this.home.y) / d) * 8;
      break;
    }
    const [rx, ry] = s.nearestFree(x, y);
    this.rally = { x: rx, y: ry };
  }

  // Sceglie contro chi giocare. Sulle mappe simmetriche si sa dove sono le basi; sulle altre vanno trovate
  // esplorando, come deve fare il giocatore (enemyGuess resta vuoto finché non si vede un suo edificio).
  pickFoe() {
    const s = this.sim;
    const c = s.teams.filter((T) => !T.out && s.foes(T.id, this.team));
    if (!c.length) return;
    this.foeT = c[c.length > 1 ? Math.floor(this.rng() * c.length) : 0].id;
    // chi ha un alleato colpisce lo stesso avversario: due contro uno rende di più
    const pal = s.ais.find((a, t) => a && a !== this && a.foeT !== undefined && !s.foes(t, this.team) && !s.teams[t].out && !s.teams[a.foeT].out);
    if (pal && this.skill > 0.3) this.foeT = pal.foeT;
    const b = s.map.bases[this.foeT];
    this.foeAt = s.time;
    this.enemyGuess = s.map.doors ? null : { x: b.gx + 2, y: b.gy + 2 };
    this.target = null;
    this.locate();
  }
  // appena si vede un edificio dell'avversario scelto si sa da che parte sta
  locate() {
    if (!this.sim.map.doors) return;
    const k = this.foeKnown().filter((e) => e.team === this.foeT),
      c = k.find((e) => e.type === 'centro') || k[0],
      g = this.enemyGuess;
    // lì non c'è più niente: si torna a cercare
    if (!k.length && g && this.sim.visible(this.team, g.x, g.y)) this.enemyGuess = null;
    if (!c || (g && g.x === c.x && g.y === c.y)) return;
    this.enemyGuess = { x: c.x, y: c.y };
    if (this.home) this.setRally();
  }
  // edifici nemici conosciuti (gli alleati non contano)
  foeKnown() {
    const s = this.sim,
      out = [];
    for (const k of s.teams[this.team].known.values()) if (s.foes(k.team, this.team)) out.push(k);
    return out;
  }

  // Tribù che impara: guarda che cosa ha fatto il giocatore, in questa partita e nelle precedenti, e si regola.
  adapt() {
    const T = tribeOf(this.tribe);
    if (!T.adapt) {
      if (this.plan) this.P = this.params();
      return;
    }
    const P = this.params(),
      F = this.profile || {},
      tur = Math.max(this.foeKnown().filter((k) => isTurret(k.type)).length, (F.turrets || 0) * 0.8),
      refs = Math.max(this.foeKnown().filter((k) => k.type === 'raffineria').length, F.refs || 0);
    const rush = this.earlyHit || (F.attack && F.attack < 210);
    if (rush) {
      // chi attacca subito trova le difese pronte, e il contrattacco
      P.turrets += 1;
      P.turretT = 90;
      P.earlyTurret = true;
    }
    if (tur >= 3) {
      // chi si chiude viene lasciato chiuso: più miniere, poi armi a lunga gittata in massa
      P.maxRefs += 1;
      P.expandT *= 0.7;
      P.wave0 = Math.min(P.waveMax, P.wave0 + 4);
      P.labT *= 0.7;
      P.longGun = true;
    }
    if (refs >= 3) {
      // chi si allarga troppo perde le miniere lontane
      P.prongs = true;
      P.raiders = 0.35;
      P.firstAttack *= 0.85;
    }
    this.P = P;
  }

  // la guida: pochi mech, pochi edifici da abbattere e niente telai pesanti
  keepTiny() {
    if (this.tiny) Object.assign(this.P, { armyMax: 3, maxRefs: 1, expand: false, labT: Infinity });
  }

  // ---------- salvataggio
  save() {
    const o = {};
    for (const k of Object.keys(this)) {
      const v = this[k];
      if (k === 'sim' || k === 'rng' || k === 'P') continue;
      if (v instanceof Map) o[k] = { $map: [...v] };
      else if (v instanceof Set) o[k] = { $set: [...v] };
      else o[k] = v;
    }
    o.$rng = this.rng.get();
    return o;
  }
  _load(data) {
    const d = JSON.parse(JSON.stringify(data));
    for (const k of Object.keys(d)) {
      const v = d[k];
      if (k === '$rng') this.rng.set(v);
      else if (v && v.$map) this[k] = new Map(v.$map);
      else if (v && v.$set) this[k] = new Set(v.$set);
      else this[k] = v;
    }
    this.tribe = this.tribe || 'frontiera';
    this.P = this.params();
    this.keepTiny();
    if (!this.mem) this.mem = { n: 0, ch: {}, wp: {}, ids: [] };
    if (this.foeT === undefined) this.pickFoe();
    this.adapt();
  }

  update(dt) {
    this.acc += dt;
    if (this.acc < this.P.think) return;
    this.acc = 0;
    // con più avversari ogni tanto cambia bersaglio: nessuno viene preso di mira per tutta la partita
    if (this.sim.teams[this.foeT].out || (this.sim.nt > 2 && this.sim.time - (this.foeAt || 0) > 240)) this.pickFoe();
    this.observe();
    this.locate();
    if (this.sim.time - (this.adaptT || 0) > 10) {
      this.adaptT = this.sim.time;
      this.adapt();
    }
    // nella guida chi perde il quartier generale è fuori
    if (!this.tiny || this.mine('centro').length) {
      this.economy();
      this.production();
    }
    this.military();
  }

  observe() {
    const s = this.sim,
      now = s.time;
    for (const u of s.units) {
      if (!s.foes(u.team, this.team) || !s._sees(this.team, u)) continue;
      if (u.kind === 'mech' && !this.seen.has(u.id) && !this.mem.ids.includes(u.id)) {
        const m = this.mem;
        m.n++;
        m.ch[u.ch] = (m.ch[u.ch] || 0) + 1;
        m.wp[u.wp] = (m.wp[u.wp] || 0) + 1;
        m.ids.push(u.id);
        if (m.ids.length > 60) m.ids.shift();
      }
      this.seen.set(u.id, { ch: u.ch, wp: u.wp, kind: u.kind, x: u.x, y: u.y, t: now });
      if (this.sly && u.kind === 'mech' && weaponOf(u).range >= 9 && u.speed > 3) (this.fastFar ||= {})[u.id] = 1;
      if (this.sly && u.kind === 'mech') Object.assign(this.seen.get(u.id), { r: weaponOf(u).range, v: u.speed, cost: this.strengthOf(u) });
    }
    // miniere guardate da poco: dove non si vede da un pezzo nel frattempo può essere spuntata una torretta
    this.fieldT ||= {};
    for (const f of s.knownFields(this.team)) if (s.visible(this.team, f.x, f.y)) this.fieldT[f.id] = now;
    for (const [id, e] of this.seen) if (now - e.t > 70) this.seen.delete(id);
  }

  mine(type, all) {
    return this.sim.buildings.filter((b) => b.team === this.team && b.type === type && (all || b.done));
  }

  findSpot(type, ax, ay, rMin, rMax, tx, ty) {
    const s = this.sim,
      size = BUILDINGS[type].size;
    let best = null,
      bs = 1e9;
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const d = Math.hypot(dx, dy);
        if (d < rMin || d > rMax) continue;
        const gx = Math.round(ax + dx - size / 2),
          gy = Math.round(ay + dy - size / 2);
        if (!s.canPlace(this.team, type, gx, gy).ok) continue;
        // punteggio: vicino al punto voluto, con un pizzico di caso
        let sc = d + this.rng() * 1.5;
        if (tx !== undefined) sc += Math.hypot(gx + size / 2 - tx, gy + size / 2 - ty) * 0.8;
        if (sc < bs) {
          bs = sc;
          best = { x: gx, y: gy };
        }
      }
    }
    return best;
  }

  economy() {
    const s = this.sim,
      T = s.teams[this.team],
      P = this.P,
      now = s.time;
    this.reserve = 0;
    const refs = this.mine('raffineria'),
      refsAll = this.mine('raffineria', true);
    // raccoglitori
    const wantH = refs.length * Math.min(HARV_PER_REF, now < P.harvT ? 1 : P.harv);
    const safeMine = this.skill < 0.2 || s.knownFields(this.team).some((f) => f.total > 0 && !this.unsafe(f));
    if (safeMine && refs.length && s.harvCount(this.team) < wantH && T.money >= HARV.cost)
      s.cmd(this.team, { c: 'harvester' });
    if (safeMine && refs.length && !s.harvCount(this.team) && T.money < HARV.cost) {
      // senza raccoglitori e senza cobalto: si vende qualcosa per ripartire
      const b = this.mine('laboratorio')[0] || s.buildings.find((q) => q.team === this.team && isTurret(q.type) && q.done) || refs[1];
      if (b) s.cmd(this.team, { c: 'sell', bid: b.id });
    }
    // senza mech e senza entrate da un po': si vende ciò che non serve a combattere, per tornare in campo
    if (T.stats.harvested !== this.lastCob || s.mechCount(this.team)) {
      this.lastCob = T.stats.harvested;
      this.dryAt = now;
    } else if (P.smart && now - (this.dryAt || 0) > 30 && T.money < s.designNow(this.team).cost && this.mine('fabbrica').length) {
      const own = (t) => this.mine(t),
        b = own('officina')[0] || own('laboratorio')[0] || own('raffineria')[1] || own('fabbrica')[1] || own('lanciamissili')[0] || own('torretta')[0];
      if (b) s.cmd(this.team, { c: 'sell', bid: b.id });
    }
    if (this.sly && chase(this)) return;
    // prossimo edificio
    const fabs = this.mine('fabbrica', true),
      tors = s.buildings.filter((b) => b.team === this.team && isTurret(b.type)),
      fields = s.knownFields(this.team),
      labs = this.mine('laboratorio', true);
    const wantTurrets = now < (P.earlyTurret ? 45 : 70) ? 0 : Math.min(P.turrets, 1 + Math.floor(now / P.turretT)) + (now > 240 ? this.idle() : 0),
      wantFabs = P.factories + Math.min(3, this.idle());
    // campi con cristalli vicino a una mia raffineria
    let activeRefs = 0;
    for (const r of refsAll) {
      for (const f of fields) {
        if (f.total > 300 && Math.hypot(f.x - r.x, f.y - r.y) < 11) {
          activeRefs++;
          break;
        }
      }
    }
    this.settled = activeRefs >= P.maxRefs;
    const nMech = s.mechCount(this.team),
      // una miniera scoperta e senza padrone si occupa subito, se il cobalto c'è
      grab = this.wise && T.money > 320 && fields.some((f) => f.total > 600 && !this.unsafe(f) && !refsAll.some((r) => Math.hypot(f.x - r.x, f.y - r.y) < 11)) ? activeRefs + 1 : 0,
      wantRefs = P.settle ? P.maxRefs : P.expand ? Math.min(P.maxRefs, Math.max(grab, 1 + Math.floor(now / P.expandT))) : 1;
    const
      safe = this.state !== 'defend' && nMech >= 3;
    // elenco di ciò che serve, dal più urgente; chi è abile passa al successivo se il primo non si può fare
    const wants = [],
      rich = P.multi && T.money > 480,
      calm = safe || rich;
    if (P.settle && this.state !== 'defend' && now < 1200 && refsAll.length && (!fabs.length || activeRefs < wantRefs || P.fort)) {
      // chi si allarga: miniere dappertutto appena si scoprono, chi si difende con una torre accanto a ognuna
      const bare = P.fort && refsAll.some((r) => Math.hypot(r.x - this.home.x, r.y - this.home.y) > 12 && !tors.some((t) => Math.hypot(t.x - r.x, t.y - r.y) < 8));
      if (activeRefs < 2 && now < 75) wants.push('raffineria');
      else {
        if (!fabs.length) wants.push('fabbrica');
        if (bare) wants.push('torretta');
        if (activeRefs < wantRefs) wants.push('raffineria');
        if (!labs.length && (now > P.labT || (this.skill >= 0.3 && now > 75 && T.money > 700))) wants.push('laboratorio'); // con il cobalto fermo si studia subito
        if (tors.length < wantTurrets) wants.push('torretta');
        if (fabs.length && fabs.length < wantFabs && Object.keys(T.tech).length > 1 && T.money > 300) wants.push('fabbrica');
      }
    } else if (!fabs.length) wants.push('fabbrica');
    else if (!refsAll.length) wants.push('raffineria');
    else {
      if (rich && fabs.length < wantFabs) wants.push('fabbrica');
      if (activeRefs < wantRefs && (calm || (!activeRefs && this.skill >= 0.2))) wants.push('raffineria');
      if (tors.length < wantTurrets) wants.push('torretta');
      if (!labs.length && now > P.labT) {
        // chi vive di volo apre il laboratorio prima di tutto il resto
        if (tribeOf(this.tribe).air) wants.unshift('laboratorio');
        else if (calm) wants.push('laboratorio');
      }
      if (
        !rich &&
        fabs.length < wantFabs &&
        now > (P.smart ? 180 : 260) &&
        T.money > 330 + fabs.length * 120 &&
        safe
      )
        wants.push('fabbrica');
    }
    // ha buttato la vecchia arma: senza quella nuova i robot sono solo carne da cannone, quindi viene prima di tutto
    if (this.rearming() && this.research(labs, nMech, safe)) return;
    if (P.fix && !P.mass && fabs.length && refsAll.length && Object.keys(T.tech).length && nMech >= 4 && this.state !== 'defend' && !this.mine('officina', true).length && this.worn(0.6).length > 1) wants.unshift('officina');
    const income = s.harvCount(this.team) > 0 && fields.some((f) => f.total > 0 && !this.unsafe(f));
    // nessuna miniera sicura da sfruttare: la prima cosa è cercarne altre
    if (!income && this.skill >= 0.2) this.needExplore = now;
    // chi è abile non rimanda all'infinito i potenziamenti per avere un'altra miniera
    if ((P.multi || this.wise) && fabs.length && activeRefs > 1 && Object.keys(T.tech).length < now / 110 && this.research(labs, nMech, safe)) return;
    for (let i = wants.length - 1; i >= 0; i--) if (!s.can(wants[i])) wants.splice(i, 1);
    for (let want of P.multi || P.settle ? wants : wants.slice(0, 1)) {
      if (want === 'torretta') want = this.turretType();
      const cost = BUILDINGS[want].cost;
      const spot = T.money >= cost ? this.spotFor(want, fields, refsAll, tors) : null;
      if (spot) {
        s.cmd(this.team, { c: 'build', type: want, x: spot.x, y: spot.y });
        return;
      }
      // si mette da parte il prezzo dell'edificio solo se arriva ancora cobalto
      if (want === 'raffineria' && P.settle && activeRefs < 2 && T.money < cost) {
        // miniere quasi finite: prima dei mech viene la prossima, anche vendendo una raffineria rimasta senza cobalto
        const free = fields.some((f) => f.total >= 400 && !refsAll.some((r) => Math.hypot(f.x - r.x, f.y - r.y) < 11)),
          old = refs.find((r) => !fields.some((f) => f.total > 0 && Math.hypot(f.x - r.x, f.y - r.y) < 11));
        if (!free) continue;
        if (!income || !activeRefs) old && refs.length > 1 && s.cmd(this.team, { c: 'sell', bid: old.id });
        this.reserve = cost;
        return;
      }
      if ((nMech >= 3 || want === 'fabbrica') && (income || want === 'fabbrica') && (!(P.multi || P.settle) || T.money < cost)) {
        this.reserve = cost;
        return;
      }
    }
    if (wants.length && !P.multi && !P.settle) return;
    if (this.research(labs, nMech, safe)) return;
    this.upgradeTurrets(tors);
    this.upgradeHQ(nMech);
  }

  // miniera (o strada per arrivarci) sotto tiro: per un po' i raccoglitori non ci tornano, tranne che in quella di
  // casa; ogni perdita allunga l'attesa e chi era in viaggio torna indietro
  lostHarvester(u) {
    const s = this.sim,
      f = s.fields[u.field];
    if (!f || this.skill < 0.2 || Math.hypot(f.x - this.home.x, f.y - this.home.y) < 14) return;
    const n = ((this.lostAt ||= {})[f.id] = (this.lostAt[f.id] || 0) + 1);
    (this.badMine ||= {})[f.id] = s.time + 90 + 60 * Math.min(n, 5);
    this.needExplore = s.time;
    for (const h of s.units)
      if (h.team === this.team && h.kind === 'harv' && h !== u && h.field === f.id && h.hs === 'toField') {
        h.hs = 'seek';
        h.path = null;
        h.moving = false;
      }
  }
  // non ci si manda nessuno a raccogliere: ci si sono appena persi raccoglitori, oppure è sotto le torri o la base
  // di un nemico. I principianti dei primi livelli non ci badano.
  // Se non resta altro si torna dove si erano persi raccoglitori (mai sotto le torri): meglio rischiare che restare fermi.
  unsafe(f) {
    if (this.underGuns(f)) return true;
    const s = this.sim,
      bad = (g) => !!this.badMine && this.badMine[g.id] > s.time;
    if (!bad(f)) return false;
    if (this.calmT !== s.tick) {
      this.calmT = s.tick;
      this.calmMine = s.knownFields(this.team).some((g) => g.total > 0 && !bad(g) && !this.underGuns(g));
    }
    return this.calmMine;
  }
  underGuns(f) {
    if (this.skill < 0.2 || Math.hypot(f.x - this.home.x, f.y - this.home.y) < 14) return false;
    const h = this.home,
      vx = f.x - h.x,
      vy = f.y - h.y,
      L = vx * vx + vy * vy;
    return this.foeKnown().some((k) => {
      // contano solo gli edifici che sparano: una raffineria nemica accanto non è un pericolo, la miniera si contende
      if (Math.hypot(k.x - f.x, k.y - f.y) < (isTurret(k.type) ? 12 : k.type === 'centro' ? 13 : 0)) return true;
      // una torre sulla strada fra casa e la miniera
      const q = Math.max(0, Math.min(1, ((k.x - h.x) * vx + (k.y - h.y) * vy) / L));
      return isTurret(k.type) && Math.hypot(k.x - h.x - vx * q, k.y - h.y - vy * q) < 9;
    });
  }
  // mech sotto una certa quota di vita
  worn(q) {
    return this.sim.units.filter((u) => u.team === this.team && u.kind === 'mech' && u.hp < u.maxHp * q);
  }
  // fuori dagli scontri i malconci vanno in officina e tornano nell'esercito quando sono a posto
  mend() {
    const s = this.sim,
      b = this.P.fix && this.mine('officina')[0];
    if (!b || this.state === 'defend' || s.teams[this.team].money < 60) return;
    // chi è in un'ondata si ritira da solo soltanto se sta per cadere, e solo se l'avversario è abile
    const busy = (u) => this.state === 'attack' && this.waveIds.has(u.id);
    const ids = this.worn(0.6)
      .filter((u) => u.id !== this.scout && u.id !== this.scout2 && u.order.type !== 'fix' && Math.hypot(u.x - b.x, u.y - b.y) < 55 && (busy(u) ? this.skill >= 0.6 && !this.allIn && u.hp < u.maxHp * 0.35 : !u.target))
      .map((u) => u.id);
    for (const id of ids) this.waveIds.delete(id);
    if (ids.length) s.cmd(this.team, { c: 'fix', ids, bid: b.id });
  }

  // dove mettere un edificio nuovo (null se non c'è un posto adatto)
  spotFor(want, fields, refsAll, tors) {
    const now = this.sim.time,
      P = this.P;
    let spot = null;
    if (want === 'raffineria') {
      // il campo non esaurito più vicino a casa che non ho già; se il nemico è già lì si prova
      // lo stesso, purché resti un posto lontano dai suoi edifici (un campo grande si può contendere)
      const cand = [];
      for (const f of fields) {
        if (f.total < 400 || this.unsafe(f)) continue;
        if (refsAll.some((r) => Math.hypot(f.x - r.x, f.y - r.y) < 11)) continue;
        cand.push({ f, d: Math.hypot(f.x - this.home.x, f.y - this.home.y) + this.rng() * 3 });
      }
      cand.sort((p, q) => p.d - q.d);
      for (const c of cand) {
        const bf = c.f;
        // prima di costruire lontano si va a vedere: una raffineria sotto una torretta è persa
        if (this.P.scout && this.skill >= 0.2 && c.d > 20 && now - ((this.fieldT || {})[bf.id] ?? -99) > 45) {
          this.look = this.look || { x: bf.x, y: bf.y, id: bf.id, t: now };
          continue;
        }
        const p = this.findSpot('raffineria', bf.x, bf.y, 3, 9, this.home.x, this.home.y);
        if (!p) continue;
        let enemyNear = false;
        for (const k of this.foeKnown()) {
          const d = Math.hypot(k.x - (p.x + 1.5), k.y - (p.y + 1.5));
          if (d < (isTurret(k.type) ? Math.max(12, turretStats(k.type, k.mods || []).gun.range + 3) : k.type === 'centro' ? 12 : 7)) enemyNear = true;
        }
        if (!enemyNear) {
          spot = p;
          break;
        }
      }
      if (!spot) {
        // nessun campo conosciuto va bene: bisogna esplorare
        this.needExplore = now;
        if (!P.scout) this.sendExplorer();
        return null;
      }
      this.needExplore = null;
    } else if (isTurret(want)) {
      // a difesa di una raffineria lontana oppure davanti alla base
      const far = refsAll.filter(
        (r) =>
          Math.hypot(r.x - this.home.x, r.y - this.home.y) > 12 &&
          !tors.some((t) => Math.hypot(t.x - r.x, t.y - r.y) < 8),
      );
      if (far.length)
        spot = this.findSpot(want, far[0].x, far[0].y, 3, 6, (this.enemyGuess || this.rally).x, (this.enemyGuess || this.rally).y);
      // se accanto alla miniera non c'è posto non se ne accumulano altre in casa
      if (!spot && tors.length < P.turrets + this.idle()) {
        const side = tors.length ? (tors.length % 2 ? 0.7 : -0.7) : 0;
        const a = Math.atan2(this.rally.y - this.home.y, this.rally.x - this.home.x) + side;
        spot = this.findSpot(want, this.home.x + Math.cos(a) * 7, this.home.y + Math.sin(a) * 7, 0, 5);
      }
    } else {
      spot = this.findSpot(want, this.home.x, this.home.y, 4, 10, this.rally.x, this.rally.y);
    }
    return spot;
  }

  // ---------- i due alberi: ogni tribù ha la sua strada, chi è abile la percorre fino in fondo
  tree() {
    if (this.path) return this.path;
    const T = tribeOf(this.tribe);
    const one = (a) => a[Math.floor(this.rng() * a.length)];
    if (T.tree) return (this.path = T.tree);
    if (T.adapt) {
      // la tribù che impara risponde alla base che ha visto di più, in questa partita o nelle precedenti
      const m = this.mem,
        F = this.profile || { ch: {} },
        see = (c) => (m.n > 3 ? m.ch[c] || 0 : (F.ch && F.ch[c]) || 0);
      // tutti cominciano con le gomme leggere: da sole non dicono ancora niente dello stile di chi gioca
      if (can(this, 'copy')) {
        // negli ultimi livelli ha imparato la lezione: tiratori lontani e velocissimi
        this.turnAt = 1e9;
        this.ends = { assedio: 'balistico', turbo: 'razzo' };
        return (this.path = ['missili', 'corsa', 'assedio', 'turbo']);
      }
      const top = CH_KEYS.filter((c) => c !== 'leggero').sort((a, b) => see(b) - see(a))[0];
      if (see(top)) {
        this.turnAt = this.sim.time;
        return (this.path = this.suit(this.answer(top)));
      }
      if (this.sim.time < 200) return []; // prima vuole vedere chi ha davanti
      this.turnAt = this.sim.time;
      return (this.path = this.suit(['missili', 'medio', 'assedio', 'blindata'])); // non ha capito: una via di mezzo, poi si corregge
    }
    const base = one(MAINS.v),
      gun = one(MAINS.a);
    return (this.path = [gun, base, one(tipsOf(gun)), one(tipsOf(base))]);
  }
  // Terzo passo: costa molto e nelle partite corte non ripaga. Lo fa solo chi ha già un esercito e cobalto che avanza;
  // la tribù sceglie la sua evoluzione (ends), le altre una a caso.
  lastStep(tech) {
    const s = this.sim,
      T = s.teams[this.team];
    if (this.P.research < 4 || (this.skill < 0.4 && !this.wise) || s.mechCount(this.team) < Math.min(10, this.armyCap() - 2)) return '';
    const tips = this.tree().filter((k) => RESEARCH[k].step === 2 && tech[k]);
    this.ends = this.ends || {};
    for (const k of tips) {
      const own = tribeOf(this.tribe).ends || [],
        o = tipsOf(k);
      const e = (this.ends[k] = this.ends[k] || o.find((q) => own.includes(q)) || o[Math.floor(this.rng() * o.length)]);
      if (!s.noResearch(tech, e) && T.money >= RESEARCH[e].cost + 150) return e;
    }
    return '';
  }
  // risposta della tribù che impara alla base nemica che vede di più adesso
  answer(top) {
    return {
      leggero: ['supermitra', 'volante', 'rotanti', 'caccia'],
      corsa: ['supermitra', 'volante', 'rotanti', 'caccia'],
      medio: ['laser', 'pesante', 'raggio', 'fortezza'],
      zampe: ['laser', 'medio', 'raggio', 'blindata'],
      pesante: ['cannone', 'volante', 'perforante', 'bombardiere'],
      volante: ['supermitra', 'pesante', 'canna', 'fortezza'],
    }[top];
  }
  // l'arma risponde al nemico, la base al portafoglio: pesante per chi è ricco, a poco prezzo per chi ha poche miniere
  suit(path) {
    const w = this.wealth();
    return !w ? path : [path[0], w > 0 ? 'pesante' : 'corsa', path[2], w > 0 ? 'fortezza' : 'sciame'];
  }
  // quanto cobalto è rimasto fermo, oltre a ciò che serve: 0 niente, poi 1, 2, 3…
  idle() {
    return this.wise ? Math.max(0, Math.min(5, Math.floor((this.sim.teams[this.team].money - 600) / 400))) : 0;
  }
  // solo la tribù che impara torna sui suoi passi, pagando come il giocatore: le altre restano fedeli al loro stile
  rethink() {
    const s = this.sim,
      T = s.teams[this.team];
    if (!tribeOf(this.tribe).adapt || !this.path || !this.path.length || (this.turns || 0) >= 2 + (this.wise ? 1 : 0) || s.time - (this.turnAt || 0) < 150) return false;
    if (this.plan && !s.techAll(this.team)[this.path[1]]) this.path = this.suit(this.path);
    // due ondate infrante contro le torrette: armi che le colpiscono da fuori tiro
    const siege = this.wise && this.fails >= 2 && !this.sieged && this.path[0] !== 'missili';
    const n = {};
    let all = 0;
    for (const e of this.seen.values())
      if (CHASSIS[e.ch]) {
        n[e.ch] = (n[e.ch] || 0) + 1;
        all++;
      }
    const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    if (!siege && (all < 5 || n[top] < all * 0.7)) return false;
    const want = siege ? ['missili', '', 'assedio'] : this.answer(top),
      gun = want[0];
    if (this.path[0] === gun) return false;
    // cambia solo l'arma: rifare anche la base costerebbe troppo
    const B = backOf(T.tech, this.path[0]);
    if (B && (T.money < B.cost + RESEARCH[gun].cost || !s.cmd(this.team, { c: 'back', key: this.path[0] }).ok)) return false;
    this.path = [gun, this.path[1], want[2], this.path[3]];
    if (siege) this.sieged = true;
    this.ends = {};
    this.turns = (this.turns || 0) + 1;
    this.turnAt = s.time;
    return true;
  }
  nextResearch() {
    const s = this.sim,
      tech = s.techAll(this.team);
    if (this.chased) {
      const k = this.path.find((q) => !tech[q] && !s.noResearch(tech, q));
      if (k) return k;
    }
    if (this.rearming()) return [this.path[0], this.path[2]].find((k) => k && !tech[k] && !s.noResearch(tech, k));
    if (Object.keys(tech).length >= this.P.research) return this.lastStep(tech);
    return this.tree().find((k) => !tech[k] && !s.noResearch(tech, k)) || '';
  }
  // ha cambiato arma e non ha ancora finito di svilupparla (l'arma e la sua prima evoluzione)
  rearming() {
    if (!this.turns || !this.path) return false;
    const tech = this.sim.techAll(this.team);
    return [this.path[0], this.path[2]].some((k) => k && !tech[k] && !this.sim.noResearch(tech, k));
  }
  // compra la prossima ricerca; restituisce true se sta mettendo da parte il cobalto
  research(labs, nMech, safe) {
    const s = this.sim,
      T = s.teams[this.team],
      P = this.P,
      lab = labs.find((b) => b.done && !b.res);
    if (!lab || labs.some((b) => b.res)) return false;
    this.rethink();
    const key = this.nextResearch();
    if (!key) return false;
    const first = this.wantAir() || P.fort || this.rearming(),
      cost = RESEARCH[key].cost;
    if (!first && (!safe || nMech < Math.min(3 + 2 * Object.keys(T.tech).length, this.armyCap() - 2))) return false;
    if (T.money >= cost) s.cmd(this.team, { c: 'research', bid: lab.id, key });
    else this.reserve = cost;
    return true;
  }
  // potenziamenti finiti
  ready() {
    return Object.keys(this.sim.teams[this.team].tech).length >= this.P.research;
  }
  // mech che sa tenere in campo
  armyCap() {
    return Math.min(CAP, this.P.armyMax);
  }
  wantAir() {
    return this.P.research > 0 && !!tribeOf(this.tribe).air && !this.sim.teams[this.team].tech.volante;
  }
  turretType() {
    const s = this.sim;
    if (!s.hasBuilding(this.team, 'laboratorio') || !s.can('lanciamissili')) return 'torretta';
    const w = tribeOf(this.tribe).tur || { torretta: 1, lanciamissili: 0.35 };
    let air = 0;
    for (const e of this.seen.values()) if (e.ch === 'volante') air++;
    const a = w.lanciamissili + (this.skill > 0.3 ? air * 0.6 : 0);
    return this.rng() * (w.torretta + a) < a ? 'lanciamissili' : 'torretta';
  }

  // Quartier generale: chi è ricco lo rinforza. Sui campi a caso (partite libere) per prima cosa chi è abile si nasconde;
  // poi secondo lo stile della tribù. Prima vengono sempre esercito, miniere e ricerche.
  upgradeHQ(nMech) {
    const s = this.sim,
      T = s.teams[this.team],
      b = this.mine('centro')[0];
    if (!b || b.up || !s.can('sede') || this.skill < 0.25 || this.state === 'defend' || nMech < 6 || b.mods.length >= Math.floor(this.skill * 10) + 2 * this.idle()) return;
    const n = (k) => b.mods.filter((m) => m === k).length,
      has = n,
      hide = String(s.mapId).startsWith('libera:') && this.skill >= 0.5 && !has('invisibile') && s.time < 480,
      like = { gittata: 'gittata', cadenza: 'fuoco', corazza: 'corazza' },
      want = hide
        ? ['invisibile']
        : [...new Set([...(tribeOf(this.tribe).turUp || []).map((k) => like[k]).filter(Boolean), 'vita', 'fuoco', 'corazza', 'gittata', 'ripara'])].filter((k) => hqNext(b, k)),
      lab = s.hasBuilding(this.team, 'laboratorio'),
      k = want.sort((p, q) => n(p) - n(q))[0], // prima ciò che è più indietro
      nx = k && hqNext(b, k);
    if (nx && (lab || !nx.lab) && T.money >= nx.cost + (hide ? 100 : 500)) s.cmd(this.team, { c: 'upgrade', bid: b.id, key: k });
  }

  // Ha visto tutta la mappa ma non il quartier generale: può essere invisibile. Si passa di persona in ogni riquadro
  // dove non si è ancora stati, cominciando da vicino a ciò che si conosce del nemico.
  hunt(from) {
    const s = this.sim,
      Q = 9,
      reach = s.map.reach,
      near = this.enemyGuess || from;
    if (!this.been) this.been = {};
    let best = null,
      bs = 1e9;
    for (let y = Math.floor(Q / 2); y < N; y += Q)
      for (let x = Math.floor(Q / 2); x < N; x += Q) {
        const [px, py] = s.nearestFree(x + 0.5, y + 0.5);
        if (this.been[x + ',' + y] || Math.hypot(px - x, py - y) > 5 || (reach && !reach[Math.floor(py) * N + Math.floor(px)])) continue;
        const v = Math.hypot(px - near.x, py - near.y) + Math.hypot(px - from.x, py - from.y) * 0.7 - Math.hypot(px - this.home.x, py - this.home.y) * 0.3;
        if (v < bs) {
          bs = v;
          best = { x: px, y: py, k: x + ',' + y };
        }
      }
    if (best) this.been[best.k] = 1;
    else this.been = {};
    return best;
  }

  upgradeTurrets(tors) {
    const s = this.sim,
      T = s.teams[this.team],
      P = this.P;
    if (P.turretLv < 2 || this.state === 'defend' || (s.mechCount(this.team) < 4 && !P.fort)) return;
    for (const t of tors) {
      if (!t.done || t.up || t.lvl >= P.turretLv) continue;
      const L = TURRET_LV[t.type][t.lvl];
      if (L.lab && !s.hasBuilding(this.team, 'laboratorio')) continue;
      if (T.money >= L.cost + 150) {
        const w = tribeOf(this.tribe).turUp || Object.keys(TURRET_UP[t.type]),
          ok = w.filter((k) => TURRET_UP[t.type][k]);
        s.cmd(this.team, { c: 'upgrade', bid: t.id, key: ok[Math.floor(this.rng() * ok.length)] || 'gittata' });
      }
      return;
    }
  }

  // Punto non ancora esplorato dove mandare qualcuno. La mappa è divisa in riquadri, angoli e bordi compresi: conta
  // quanto terreno raggiungibile resta da vedere in ognuno, non un punto solo (che poteva cadere su una roccia e far
  // saltare tutta la zona). I campi di cobalto non si conoscono finché non si vedono.
  // far: comincia dai posti lontani da casa (per cercare la base nemica); from: chi ci va (prima ciò che ha vicino)
  unexplored(far, from, avoid) {
    const s = this.sim,
      Q = 10,
      ex = s.teams[this.team].explored,
      reach = s.map.reach,
      guns = this.foeKnown().filter((k) => isTurret(k.type) || k.type === 'centro');
    let best = null,
      bs = 1e9;
    for (let gy = 0; gy < N; gy += Q)
      for (let gx = 0; gx < N; gx += Q) {
        let n = 0,
          sx = 0,
          sy = 0;
        const cells = [];
        for (let y = Math.max(1, gy); y < Math.min(N - 1, gy + Q); y++)
          for (let x = Math.max(1, gx); x < Math.min(N - 1, gx + Q); x++) {
            const i = y * N + x;
            if (ex[i] || s.rock[i] || (reach && !reach[i])) continue;
            n++;
            sx += x;
            sy += y;
            cells.push([x, y]);
          }
        if (n < 9) continue;
        sx /= n;
        sy /= n;
        // la cella da vedere più vicina al centro della parte ignota
        const [x, y] = cells.reduce((a, b) => (Math.hypot(b[0] - sx, b[1] - sy) < Math.hypot(a[0] - sx, a[1] - sy) ? b : a));
        const dh = Math.hypot(x - this.home.x, y - this.home.y);
        let v = from && !far ? Math.hypot(x - from.x, y - from.y) + dh * 0.45 : dh;
        v *= 0.85 + 0.3 * this.rng();
        if (far) v = Math.abs(v - N * 0.6);
        if (n < 30) v += N * 0.6; // ritagli: dopo le zone intere
        // sotto le torri nemiche si guarda per ultimo
        if (guns.some((k) => Math.hypot(k.x - x, k.y - y) < 13)) v += N;
        if (avoid && Math.hypot(avoid.x - x, avoid.y - y) < 28) v += N; // là ci va già un compagno
        if (v < bs) {
          bs = v;
          best = { x: x + 0.5, y: y + 0.5 };
        }
      }
    return best;
  }
  sendExplorer() {
    const f = this.unexplored();
    if (!f || this.sim.time - (this.explT || -99) < 25) return;
    this.explT = this.sim.time;
    // senza esploratore dedicato: manda un mech qualsiasi
    const u = this.sim.units.find((m) => m.team === this.team && m.kind === 'mech');
    if (u && this.state === 'gather')
      this.sim.cmd(this.team, { c: 'amove', ids: [u.id], x: f.x, y: f.y });
  }

  production() {
    const s = this.sim,
      T = s.teams[this.team];
    for (const f of this.mine('fabbrica')) {
      if (f.queue.length >= (this.P.multi && T.money > 600 ? 2 : 1)) continue;
      if (!f.queue.length && s.time - (this.prodT[f.id] || -99) < this.P.prodGap) continue;
      if (s.capUsed(this.team) >= this.armyCap()) return;
      // chi punta sull'esercito finito fa i mech solo a potenziamenti conclusi; prima, giusto quelli per difendersi
      if (this.P.fort && !this.ready() && s.capUsed(this.team) >= (this.state === 'defend' || this.seen.size > 3 ? 6 : 2)) return;
      // chi punta sul volo non spende tutto in mech a terra prima di averlo
      if (this.wantAir() && s.time < 330 && s.mechCount(this.team) >= 4) return;
      const cost = s.designNow(this.team).cost;
      if (T.money - this.reserve < cost) return;
      if (s.cmd(this.team, { c: 'produce', bid: f.id }).ok) {
        this.prodT[f.id] = s.time + cost / 14 + 3; // quando sarà pronto
      }
    }
  }

  strengthOf(u) {
    return costOf(u) * (0.4 + (0.6 * u.hp) / u.maxHp);
  }

  scouting(mechs) {
    const s = this.sim,
      now = s.time,
      team = this.team;
    let scout = this.scout ? s.byId.get(this.scout) : null;
    if (this.scout && !scout) {
      this.scout = 0;
      this.scoutDeadT = now;
    }
    if (!this.P.scout || this.hold) return;
    if (this.wise) this.second(mechs);
    // chi prepara un solo grande assalto a un certo punto smette di perdere esploratori: servono tutti
    if (this.P.fort && mechs.length >= 12 && now > 300) {
      this.scout = 0;
      return;
    }
    // all'inizio si esplora subito, anche con il solo robot di partenza: chi non trova le miniere perde la partita
    const early = (this.P.settle && !this.settled) || (this.skill >= 0.2 && now < 720);
    if (!scout && mechs.length >= (early ? 1 : 2) && now - this.scoutDeadT > (early ? 25 : 60) && now > (early ? 1 : 25)) {
      scout = mechs.slice().sort((a, b) => b.speed - a.speed || a.id - b.id)[0];
      this.scout = scout.id;
      this.scoutGoal = null;
    }
    if (!scout) return;
    // una miniera da ricontrollare prima di costruirci passa davanti al resto
    const q = this.look;
    if (q && (s.time - q.t > 45 || (this.fieldT || {})[q.id] > q.t)) this.look = null;
    else if (q && !(this.scoutGoal && this.scoutGoal.look)) {
      this.scoutGoal = { x: q.x, y: q.y, t: now, look: true };
      const [lx, ly] = s.nearestFree(q.x, q.y);
      s.cmd(team, { c: 'move', ids: [scout.id], x: lx, y: ly });
      return;
    } else if (q) return;
    const g = this.scoutGoal;
    if (g && Math.hypot(scout.x - g.x, scout.y - g.y) >= 5 && now - g.t <= 60 && !(now - g.t > 2 && scout.order.type === 'idle')) return;
    // un giro alla base nemica, poi le zone ancora ignote (subito, se manca un campo da sfruttare)
    const look = this.needExplore && now - this.needExplore < 90;
    const goal =
      (early ? this.unexplored(false, scout, this.scout2 && this.scoutGoal2) : null) ||
      (this.enemyGuess
        ? (this.scoutI++ % 4 || look) && this.unexplored(false, scout)
        : this.unexplored(this.scoutI++ % 3 > 0 && !look, scout)) || this.enemyGuess;
    if (!goal) return;
    this.scoutGoal = { x: goal.x, y: goal.y, t: now };
    s.cmd(team, { c: 'move', ids: [scout.id], x: goal.x, y: goal.y });
  }

  // nei primi minuti un secondo esploratore va da un'altra parte: chi trova prima le miniere parte avvantaggiato
  second(mechs) {
    const s = this.sim,
      now = s.time;
    let u = this.scout2 ? s.byId.get(this.scout2) : null;
    if (this.scout2 && !u) {
      this.scout2 = 0;
      this.scout2T = now + 60;
    }
    if (now > 480 || this.state === 'defend') {
      this.scout2 = 0;
      return;
    }
    if (!u) {
      if (!this.scout || mechs.length < 3 || now < (this.scout2T || 0)) return;
      u = mechs.filter((m) => m.id !== this.scout && m.order.type !== 'fix').sort((a, b) => b.speed - a.speed || a.id - b.id)[0];
      if (!u) return;
      this.scout2 = u.id;
      this.scoutGoal2 = null;
    }
    const g = this.scoutGoal2;
    if (g && Math.hypot(u.x - g.x, u.y - g.y) >= 5 && now - g.t <= 60 && !(now - g.t > 2 && u.order.type === 'idle')) return;
    const goal = this.unexplored(false, u, this.scoutGoal);
    if (!goal) {
      this.scout2 = 0;
      this.scout2T = 1e9;
      return;
    }
    this.scoutGoal2 = { x: goal.x, y: goal.y, t: now };
    s.cmd(this.team, { c: 'move', ids: [u.id], x: goal.x, y: goal.y });
  }

  // concentra il fuoco: chi è a tiro spara tutti sullo stesso nemico, il più malconcio
  focusFire(army, cx, cy) {
    const s = this.sim,
      now = s.time;
    if (!this.P.focus || now - this.lastFocusT < 1.5) return;
    let best = null,
      bs = 1e9;
    for (const e of s.units) {
      if (!s.foes(e.team, this.team) || !s._sees(this.team, e)) continue;
      // chi piomba sulle miniere abbatte prima di tutto i raccoglitori
      if (e.kind !== 'mech' && !this.P.airRaid) continue;
      if (Math.hypot(e.x - cx, e.y - cy) > 12) continue;
      const hp = e.kind === 'mech' ? e.hp : e.hp - 400;
      if (hp < bs) {
        bs = hp;
        best = e;
      }
    }
    if (!best) {
      this.siege(army, cx, cy);
      return;
    }
    const ids = [];
    for (const u of army) {
      if (u.order.type === 'attack' && u.order.tid === best.id) continue;
      if (Math.hypot(u.x - best.x, u.y - best.y) <= weaponOf(u).range + (best.kind === 'mech' ? 1 : 7)) ids.push(u.id);
    }
    if (ids.length) {
      this.lastFocusT = now;
      s.cmd(this.team, { c: 'attack', ids, tid: best.id });
    }
  }

  // assedio: una torretta nemica a portata si abbatte tutti insieme, prima di ogni altro edificio
  // ondata finita male: se non ha abbattuto quasi niente la prossima dovrà valere di più
  lostWave() {
    if (!this.P.smart || !this.waveV) return;
    this.needV = this.sim.teams[this.team].stats.bKills - this.waveK >= 2 ? 0 : this.waveV * 1.5;
    this.fails = this.needV ? this.fails + 1 : 0;
    // solo i più intelligenti, dopo un attacco fallito, la volta dopo provano da un'altra parte
    if (this.needV && (this.skill >= 0.8 || this.wise) && !this.P.mass && this.target) this.bad = { x: this.target.x, y: this.target.y, t: this.sim.time };
    this.waveV = 0;
  }
  siege(army, cx, cy) {
    const s = this.sim;
    let tur = null,
      td = 14;
    for (const k of this.foeKnown()) {
      if (!isTurret(k.type)) continue;
      const d = Math.hypot(k.x - cx, k.y - cy);
      if (d < td) {
        td = d;
        tur = k;
      }
    }
    if (!tur) return;
    const ids = army.filter((u) => !(u.order.type === 'attack' && u.order.tid === tur.id)).map((u) => u.id);
    if (ids.length) {
      this.lastFocusT = s.time;
      s.cmd(this.team, { c: 'attack', ids, tid: tur.id });
    }
  }

  military() {
    const s = this.sim,
      P = this.P,
      now = s.time,
      team = this.team;
    const mechs = s.units.filter((u) => u.team === team && u.kind === 'mech');
    this.scouting(mechs);
    this.mend();
    const all = mechs.filter((u) => u.id !== this.scout && u.id !== this.scout2 && (u.order.type !== 'fix' || this.state === 'defend'));
    let army = all,
      reserve = [];
    if (this.state === 'attack' || this.state === 'retreat') {
      // i rinforzi non partono alla spicciolata: aspettano al punto di raccolta finché sono almeno 3
      reserve = all.filter((u) => !this.waveIds.has(u.id));
      // chi ha un po' di esperienza non li manda a rincorrere un'ondata già in battaglia: saranno la prossima
      const late = P.smart && !P.mass && (this.engaged || now - this.stateT > 25);
      if ((reserve.length >= 3 && !late) || reserve.length >= Math.max(6, this.waveIds.size) || this.allIn) {
        for (const u of reserve) this.waveIds.add(u.id);
        reserve = [];
      }
      army = all.filter((u) => this.waveIds.has(u.id));
    }
    if (!army.length) {
      if (this.state !== 'gather') {
        if (this.state === 'attack') this.lostWave();
        this.state = 'gather';
        this.wave = Math.min(P.waveMax, this.wave + P.waveInc);
        this.nextAttackT = now + P.pause;
      }
      return;
    }
    let cx = 0,
      cy = 0,
      own = 0;
    for (const u of army) {
      cx += u.x;
      cy += u.y;
    }
    cx /= army.length;
    cy /= army.length;
    for (const u of army) if (Math.hypot(u.x - cx, u.y - cy) < 12) own += this.strengthOf(u);
    // nemici visibili vicino all'esercito e vicino a casa
    let foe = 0,
      threat = null,
      threatD = 1e9;
    // con abbastanza mech si corre in aiuto anche dell'alleato
    const help = P.smart > 0 && army.length >= 5 && this.state !== 'attack' && this.state !== 'retreat',
      myB = s.buildings.filter((b) => b.team === team || (help && !s.foes(b.team, team)));
    for (const e of s.units) {
      if (!s.foes(e.team, team) || !s._sees(team, e) || e.kind !== 'mech') continue;
      if (Math.hypot(e.x - cx, e.y - cy) < 13) foe += this.strengthOf(e);
      for (const b of myB) {
        // il quartier generale prima di tutto: caduto quello, la partita è persa
        const hq = b.type === 'centro' && b.team === team && this.skill >= 0.2,
          d = Math.hypot(e.x - b.x, e.y - b.y) - (hq ? 7 : 0);
        if (d < 12 && d < threatD) {
          threatD = d;
          threat = { x: e.x, y: e.y };
        }
      }
    }
    // quartier generale bombardato da lontano: si va dove partono i colpi, anche se da casa non si vede chi spara
    const hq = this.skill >= 0.2 && s.buildings.find((b) => b.team === team && b.type === 'centro');
    if (hq && hq.aggro && s.tick - (hq.hurtT || -999) < 80) {
      const e = s.byId.get(hq.aggro);
      if (e && !e.dead && !e.isB) {
        threat = { x: e.x, y: e.y };
        threatD = 0;
      }
    }
    const known = this.foeKnown();
    for (const k of known) {
      if (!isTurret(k.type) && k.type !== 'centro') continue;
      if (Math.hypot(k.x - cx, k.y - cy) < 11) foe += k.type === 'centro' ? 220 + 70 * (k.mods || []).length : 300;
    }
    const ids = army.map((u) => u.id);
    const order = (c, x, y, force) => {
      if (!force && now - this.lastOrderT < 4) return;
      this.lastOrderT = now;
      let who = ids;
      if (c === 'amove') {
        who = army
          .filter(
            (u) =>
              !this.raidIds.has(u.id) &&
              !(u.order.type === 'amove' && Math.hypot(u.order.x - x, u.order.y - y) < 6) &&
              !(u.target && Math.hypot(u.x - x, u.y - y) < 12),
          )
          .map((u) => u.id);
      }
      if (who.length) s.cmd(team, { c, ids: who, x, y });
    };
    const toDefend = () => {
      this.state = 'defend';
      this.stateT = now;
      this.defKills = s.teams[team].stats.kills;
      if (now < 220) this.earlyHit = true;
      this.raidIds.clear();
      order('amove', threat.x, threat.y, true);
    };
    // chi colpisce da lontano e si ritira chiede una risposta diversa (dal livello 35)
    if (this.sly && !this.hold && (kite(this, army, cx, cy) || handle(this, army, cx, cy, own))) {
      if (this.state === 'attack') this.engaged = true;
      if (threat && s.time >= (this.backT || 0)) this.focusFire(army.filter((u) => u.target), cx, cy);
      return;
    }
    switch (this.state) {
      case 'gather': {
        if (threat && P.defend) {
          toDefend();
          break;
        }
        const ready = army.filter((u) => Math.hypot(u.x - this.rally.x, u.y - this.rally.y) < 9).length;
        // senza più entrate non ha senso aspettare: si attacca con quello che c'è
        const income = s.knownFields(team).some(
          (f) =>
            f.total > 0 &&
            !this.unsafe(f) &&
            s.buildings.some(
              (b) => b.team === team && b.type === 'raffineria' && Math.hypot(b.x - f.x, b.y - f.y) < 14,
            ),
        );
        if (income || !this.incT) this.incT = now;
        const broke = s.teams[team].money < Math.max(100, s.designNow(team).cost) && !income; // non può più comprare robot
        this.allIn = !this.hold && !this.tiny && (P.fort ? now - this.incT > 100 && s.teams[team].money < s.designNow(team).cost : (broke && (!P.smart || now - this.incT > 60)) || now - this.nextAttackT > (this.needV ? (this.wise ? 420 : 240) : 120));
        // chi è abile confronta le proprie forze con quelle che ha visto del nemico
        let strongEnough = true;
        if (P.smart && !this.allIn && !P.mass && !P.fort) {
          let est = P.airRaid ? 0 : 250,
            mine = 0;
          for (const e of this.seen.values()) if (e.kind === 'mech' && !P.airRaid) est += (e.c || designCost(e.ch, e.wp)) * 0.7;
          const t = this.pickTarget(cx, cy);
          if (t) est += t.def;
          for (const u of army) mine += this.strengthOf(u);
          strongEnough = mine >= est * P.smart || this.allInOnce;
          // un attacco respinto non si ripete uguale: il prossimo dev'essere più forte, fin dove si può arrivare
          if (this.needV && mine < Math.min(this.needV, this.armyCap() * 0.85 * s.designNow(team).cost)) strongEnough = false;
        }
        const full = s.capUsed(team) >= this.armyCap() - 1;
        const need = this.tiny ? P.tinyWave : this.wave;
        // l'esercito finito parte quando è tutto radunato; dopo un minuto, anche se qualcuno è rimasto indietro
        const whole = this.ready() && s.mechCount(team) >= this.armyCap() - 1;
        if (!whole || !this.wholeT) this.wholeT = whole ? now : 0;
        const again = this.wise && this.fails && !this.allIn && !this.allInOnce && !P.mass; // dopo un fallimento, solo con l'esercito quasi al completo
        const enough = again ? full || ready >= this.armyCap() - 3 : P.fort && !this.allIn ? whole && (ready >= army.length - 2 || now - this.wholeT > 60) : ready >= need || full || (this.allIn && ready >= Math.min(P.smart && now - this.incT < 60 ? 5 : 2, army.length) && (!P.smart || ready >= 3 || now - this.incT > 60));
        const open = now < this.nextAttackT || !strongEnough || !enough ? this.chance(army, cx, cy) : null;
        if (open) this.chanceT = now + 60;
        if (open || (!this.hold && now >= this.nextAttackT && strongEnough && enough)) {
          this.state = 'attack';
          this.stateT = now;
          this.engaged = false;
          this.target = null;
          this.tgtId = 0;
          this.staged = false;
          this.stagePt = null;
          this.allInOnce = false;
          let wave = army.filter(
            (u) => this.allIn || P.fort || Math.hypot(u.x - this.rally.x, u.y - this.rally.y) < 12,
          );
          if (this.tiny) wave = wave.slice(0, P.tinyWave); // la guida: solo attacchi minuscoli
          this.waveIds = new Set(wave.map((u) => u.id));
          this.waveN = wave.length;
          this.waveV = wave.reduce((n, u) => n + this.strengthOf(u), 0);
          this.waveK = s.teams[team].stats.bKills;
          this.planRaid(wave);
        } else {
          const stray = army
            .filter((u) => u.order.type === 'idle' && Math.hypot(u.x - this.rally.x, u.y - this.rally.y) > 9)
            .map((u) => u.id);
          if (stray.length) s.cmd(team, { c: 'amove', ids: stray, x: this.rally.x, y: this.rally.y });
        }
        break;
      }
      case 'defend': {
        if (threat) {
          this.stateT = now;
          order('amove', threat.x, threat.y);
          this.focusFire(army, cx, cy);
        } else if (now - this.stateT > 5) {
          this.state = 'gather';
          order('amove', this.rally.x, this.rally.y, true);
          // contrattacco: se la difesa ha distrutto diversi nemici, si parte subito
          if (P.smart && !P.fort && !this.hold && s.teams[team].stats.kills - this.defKills >= 3 && army.length >= Math.max(6, this.wave * 0.7)) {
            this.nextAttackT = Math.min(this.nextAttackT, now);
            this.wave = Math.min(this.wave, army.length);
            this.allInOnce = true;
          }
        }
        break;
      }
      case 'attack': {
        if (foe > 0) this.engaged = true;
        if (threat && reserve.length) {
          const idle = reserve.filter((u) => u.order.type === 'idle').map((u) => u.id);
          if (idle.length) s.cmd(team, { c: 'amove', ids: idle, x: threat.x, y: threat.y });
        }
        const nearHome = Math.hypot(cx - this.home.x, cy - this.home.y) < 30;
        if (threat && P.retreat > 0 && nearHome && threatD < 8) {
          toDefend();
          break;
        }
        // in due o tre contro le difese non si combina niente: si torna indietro e si rifà l'ondata
        const few = P.smart && this.waveN >= 5 && army.length < Math.max(3, this.waveN * 0.35);
        if (P.retreat > 0 && !P.mass && !this.allIn && this.engaged && ((foe > 0 && own < foe * P.retreat) || few)) {
          this.lostWave();
          this.state = 'retreat';
          this.stateT = now;
          this.raidIds.clear();
          this.wave = Math.min(P.waveMax, this.wave + P.waveInc);
          this.nextAttackT = now + P.pause;
          s.cmd(team, { c: 'move', ids, x: this.rally.x, y: this.rally.y });
          break;
        }
        // "arrivati" vuol dire che c'è una buona parte dell'ondata: chi è rimasto indietro non deve tenere fermi gli altri
        const at = (p, d) => army.filter((u) => Math.hypot(u.x - p.x, u.y - p.y) < d).length >= Math.max(1, army.length * 0.4);
        // bersaglio: si sceglie a inizio ondata e si tiene finché non è distrutto
        let tgt = known.find((k) => k.id === this.tgtId) || this.pickTarget(cx, cy);
        this.tgtId = tgt ? tgt.id : 0;
        if (!tgt) {
          tgt = this.enemyGuess;
          if (!tgt) {
            if (this.wander && at(this.wander, 7)) this.wander = null;
            if (!this.wander) this.wander = this.unexplored(true) || this.hunt({ x: cx, y: cy }) || { x: N / 2, y: N / 2 };
            tgt = this.wander;
          } else if (s.visible(team, tgt.x, tgt.y) && at(tgt, 7)) {
            const known = s.knownFields(this.team),
              f = this.unexplored() || this.hunt({ x: cx, y: cy }) || known[this.fieldI++ % known.length] || this.home;
            this.wander = { x: f.x, y: f.y };
          }
          if (this.wander) {
            tgt = this.wander;
            if (at(tgt, 6)) this.wander = null;
          }
        }
        if (P.stage && !this.staged && !this.engaged) {
          // prima ci si raduna a distanza di sicurezza, poi si colpisce tutti insieme
          if (!this.stagePt) this.stagePt = this.stagePoint(cx, cy, tgt.x, tgt.y, 16);
          const sp = this.stagePt;
          if (sp) {
            let there = 0;
            for (const u of army) if (Math.hypot(u.x - sp.x, u.y - sp.y) < 7) there++;
            if (there >= army.length * 0.8 || now - this.stateT > 50) this.staged = true;
            else {
              order('amove', sp.x, sp.y, false);
              break;
            }
          } else this.staged = true;
        }
        const changed = !this.target || Math.hypot(this.target.x - tgt.x, this.target.y - tgt.y) > 2;
        this.target = { x: tgt.x, y: tgt.y };
        order('amove', tgt.x, tgt.y, changed);
        this.raid();
        this.focusFire(army, cx, cy);
        break;
      }
      case 'retreat': {
        if (Math.hypot(cx - this.rally.x, cy - this.rally.y) < 8 || now - this.stateT > 30)
          this.state = 'gather';
        else if (threat && threatD < 7) toDefend();
        break;
      }
    }
  }

  // L'edificio nemico che conviene colpire (il quartier generale decide la partita, quindi vale più di tutti): chi è alle prime armi va sul più vicino, chi è abile cerca quello che
  // vale di più ed è meno difeso; le tribù da assalto in massa vanno dritte al quartier generale.
  pickTarget(cx, cy) {
    const P = this.P,
      known = this.foeKnown(),
      VAL = { centro: 1.9, raffineria: 1.3, fabbrica: 1.1, laboratorio: 0.8, officina: 0.7, torretta: 0.3, lanciamissili: 0.4 };
    const walls = known.filter((k) => isTurret(k.type)).length >= 3;
    let best = null,
      bs = -1e9;
    for (const k of known) {
      let def = 0,
        towers = 0;
      for (const o of known) {
        const d = Math.hypot(o.x - k.x, o.y - k.y);
        if (isTurret(o.type) && d < 10) {
          def += 280 + (this.keen ? 140 * ((o.lvl || 1) - 1) : 0);
          towers++;
        }
        else if (o.type === 'centro' && d < 7) def += 180 + 60 * (o.mods || []).length;
      }
      for (const e of this.seen.values())
        if (e.kind === 'mech' && Math.hypot(e.x - k.x, e.y - k.y) < 11) def += (e.c || designCost(e.ch, e.wp));
      const far = Math.hypot(k.x - cx, k.y - cy);
      let v = P.smart ? VAL[k.type] - def / 900 - (far / N) * 0.7 : -far;
      if (P.mass && k.type === 'centro') v += 9;
      if (P.airRaid && k.type === 'raffineria') v += 0.5;
      // davanti a tante torrette si va sulla miniera meno protetta
      if (this.keen && walls && k.type === 'raffineria' && towers < 2) v += 0.6;
      if (this.bad && this.sim.time - this.bad.t < 300 && Math.hypot(k.x - this.bad.x, k.y - this.bad.y) < 13) v -= 0.8;
      if (v > bs) {
        bs = v;
        best = { ...k, def };
      }
    }
    return best;
  }

  // punto lungo la strada verso il bersaglio, a una certa distanza da esso
  stagePoint(x0, y0, x1, y1, back) {
    const p = this.sim.findPath(x0, y0, x1, y1, 0, this.team);
    let px = x1,
      py = y1,
      left = back;
    for (let i = p.length - 2; i >= -2; i -= 2) {
      const qx = i >= 0 ? p[i] : x0,
        qy = i >= 0 ? p[i + 1] : y0;
      const d = Math.hypot(qx - px, qy - py);
      if (d >= left) {
        const k = left / (d || 1);
        const [fx, fy] = this.sim.nearestFree(px + (qx - px) * k, py + (qy - py) * k);
        return { x: fx, y: fy };
      }
      left -= d;
      px = qx;
      py = qy;
    }
    return null; // già vicini
  }

  // seconda punta: pochi mech veloci vanno a disturbare una raffineria lontana dal grosso dell'attacco
  planRaid(wave) {
    this.raidIds.clear();
    this.raidGoal = null;
    if (!this.P.prongs || wave.length < (this.P.raiders ? 6 : 8)) return; // mai uno da solo
    let far = null,
      fd = this.P.raiders ? 4 : 14;
    for (const k of this.foeKnown()) {
      if (k.type !== 'raffineria') continue;
      const g = this.enemyGuess || this.home,
        d = Math.hypot(k.x - g.x, k.y - g.y);
      if (d > fd) {
        fd = d;
        far = k;
      }
    }
    if (!far) return;
    const fast = wave
      .slice()
      .sort((a, b) => b.speed - a.speed || a.id - b.id)
      .slice(0, Math.max(3, Math.round(wave.length * this.P.raiders)));
    for (const u of fast) this.raidIds.add(u.id);
    this.raidGoal = { id: far.id, x: far.x, y: far.y };
  }
  raid() {
    if (!this.raidIds.size) return;
    const s = this.sim,
      g = this.raidGoal;
    const ids = [];
    for (const id of this.raidIds) {
      const u = s.byId.get(id);
      if (!u) {
        this.raidIds.delete(id);
        continue;
      }
      if (
        u.order.type === 'idle' ||
        (u.order.type === 'amove' && Math.hypot(u.order.x - g.x, u.order.y - g.y) > 6)
      )
        ids.push(id);
    }
    if (!s.teams[this.team].known.has(g.id)) {
      this.raidIds.clear();
      return;
    } // distrutta: tornano col grosso
    if (ids.length) s.cmd(this.team, { c: 'amove', ids, x: g.x, y: g.y });
  }
}
