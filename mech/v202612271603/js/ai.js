// Progetto Mech - avversario controllato dal computer.
// Usa solo i comandi e le informazioni che ha anche un giocatore:
// vede soltanto ciò che è nel campo visivo delle sue unità e non riceve risorse extra.

import { N, CAP, CHASSIS, WEAPONS, BUILDINGS, CH_KEYS, WP_KEYS, HARV, HARV_PER_REF, designCost, makeRng } from './sim.js';

export const LEVELS = {
  facile:    { think: 1.6, wave0: 3, waveInc: 1, waveMax: 8,  counter: 0.0, retreat: 0.0,  labT: 330, expandT: 320, turrets: 1, factories: 1, firstAttack: 210, pause: 55, scout: false, queue: 1, harv: 1 },
  medio:     { think: 1.0, wave0: 5, waveInc: 2, waveMax: 13, counter: 0.5, retreat: 0.5,  labT: 190, expandT: 210, turrets: 2, factories: 2, firstAttack: 150, pause: 25, scout: true,  queue: 1, harv: 2, smart: 0 },
  difficile: { think: 0.4, wave0: 12, waveInc: 2, waveMax: 17, counter: 1.0, retreat: 0.5,  labT: 160, expandT: 120, turrets: 3, factories: 3, firstAttack: 200, pause: 12, scout: true,  queue: 1, harv: 2, smart: 1.2 },
};

export class AI {
  constructor(sim, team, level = 'medio', seed = 7) {
    this.sim = sim; this.team = team; this.L = LEVELS[level] || LEVELS.medio; this.level = level;
    this.rng = makeRng(seed * 7919 + team * 104729 + 13);
    this.acc = this.rng() * this.L.think;
    this.seen = new Map();          // unità nemiche viste: id -> {ch, wp, kind, x, y, t}
    this.state = 'gather'; this.wave = this.L.wave0; this.nextAttackT = this.L.firstAttack;
    this.target = null; this.lastOrderT = -99; this.waveIds = new Set(); this.allIn = false; this.defKills = 0; this.scout = 0; this.scoutI = 0; this.scoutDeadT = -99;
    this.needExplore = null; this.stateT = 0; this.fieldI = 0; this.engaged = false;
    const cc = sim.buildings.find(b => b.team === team && b.type === 'centro');
    this.home = { x: cc.x, y: cc.y };
    this.enemyGuess = { x: N - cc.x, y: N - cc.y };   // la mappa è simmetrica: la base nemica è probabilmente di fronte
    const a = Math.atan2(N / 2 - cc.y, N / 2 - cc.x);
    const [rx, ry] = sim.nearestFree(cc.x + Math.cos(a) * 8, cc.y + Math.sin(a) * 8);
    this.rally = { x: rx, y: ry };
  }

  update(dt) {
    this.acc += dt;
    if (this.acc < this.L.think) return;
    this.acc = 0;
    this.observe();
    this.economy();
    this.production();
    this.military();
  }

  observe() {
    const s = this.sim, now = s.time;
    for (const u of s.units) {
      if (u.team === this.team || !s.visible(this.team, u.x, u.y)) continue;
      this.seen.set(u.id, { ch: u.ch, wp: u.wp, kind: u.kind, x: u.x, y: u.y, t: now });
    }
    for (const [id, e] of this.seen) if (now - e.t > 70) this.seen.delete(id);
  }

  mine(type, all) { return this.sim.buildings.filter(b => b.team === this.team && b.type === type && (all || b.done)); }

  findSpot(type, ax, ay, rMin, rMax, tx, ty) {
    const s = this.sim, size = BUILDINGS[type].size;
    let best = null, bs = 1e9;
    for (let dy = -rMax; dy <= rMax; dy++) for (let dx = -rMax; dx <= rMax; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < rMin || d > rMax) continue;
      const gx = Math.round(ax + dx - size / 2), gy = Math.round(ay + dy - size / 2);
      if (!s.canPlace(this.team, type, gx, gy).ok) continue;
      // punteggio: vicino al punto voluto, con un po' di spazio attorno e un pizzico di caso
      let sc = d + this.rng() * 1.5;
      if (tx !== undefined) sc += Math.hypot(gx + size / 2 - tx, gy + size / 2 - ty) * 0.8;
      if (sc < bs) { bs = sc; best = { x: gx, y: gy }; }
    }
    return best;
  }

  economy() {
    const s = this.sim, T = s.teams[this.team], L = this.L, now = s.time;
    this.reserve = 0;
    const refs = this.mine('raffineria'), refsAll = this.mine('raffineria', true);
    // raccoglitori
    const wantH = Math.min(refs.length * HARV_PER_REF, L.harv + Math.max(0, refs.length - 1) * L.harv);
    if (refs.length && s.harvCount(this.team) < wantH && T.money >= HARV.cost) s.cmd(this.team, { c: 'harvester' });
    // prossimo edificio
    const fabs = this.mine('fabbrica', true), tors = this.mine('torretta', true), labs = this.mine('laboratorio', true);
    let want = null, anchor = this.home, toward = this.enemyGuess, rMin = 4, rMax = 9;
    const wantTurrets = now < 70 ? 0 : Math.min(L.turrets, 1 + Math.floor(now / 240));
    // campi con cristalli vicino a una mia raffineria
    let activeRefs = 0;
    for (const r of refsAll) for (const f of s.fields) if (f.total > 300 && Math.hypot(f.x - r.x, f.y - r.y) < 11) { activeRefs++; break; }
    const wantRefs = now > L.expandT ? 2 : 1;
    const nMech = s.mechCount(this.team), safe = this.state !== 'defend' && nMech >= 3;
    if (!fabs.length) want = 'fabbrica';
    else if (!refsAll.length) want = 'raffineria';
    else if (activeRefs < wantRefs && safe) want = 'raffineria';
    else if (tors.length < wantTurrets) want = 'torretta';
    else if (!labs.length && now > L.labT && safe) want = 'laboratorio';
    else if (fabs.length < L.factories && now > (L.smart ? 180 : 260) && T.money > 330 + fabs.length * 120 && safe) want = 'fabbrica';
    if (!want) return;
    const cost = BUILDINGS[want].cost;
    if (s.mechCount(this.team) >= 3 || want === 'fabbrica') this.reserve = cost;
    if (T.money < cost) return;
    let spot = null;
    if (want === 'raffineria') {
      // il campo non esaurito più vicino a casa che non ho già e che il nemico non occupa
      let bf = null, bd = 1e9;
      for (const f of s.fields) {
        if (f.total < 400) continue;
        if (refsAll.some(r => Math.hypot(f.x - r.x, f.y - r.y) < 11)) continue;
        let enemyNear = false;
        for (const k of T.known.values()) if (Math.hypot(k.x - f.x, k.y - f.y) < 10) enemyNear = true;
        if (enemyNear) continue;
        const d = Math.hypot(f.x - this.home.x, f.y - this.home.y) + this.rng() * 3;
        if (d < bd) { bd = d; bf = f; }
      }
      if (!bf) return;
      spot = this.findSpot('raffineria', bf.x, bf.y, 3, 7, this.home.x, this.home.y);
      if (!spot) { this.needExplore = { x: bf.x, y: bf.y, t: now }; if (!L.scout) this.sendExplorer(bf); return; }
      this.needExplore = null;
    } else if (want === 'torretta') {
      // a difesa dell'ultima raffineria oppure davanti alla base
      const exp = refsAll.filter(r => Math.hypot(r.x - this.home.x, r.y - this.home.y) > 12 && !tors.some(t => Math.hypot(t.x - r.x, t.y - r.y) < 7));
      if (exp.length) spot = this.findSpot('torretta', exp[0].x, exp[0].y, 3, 6, this.enemyGuess.x, this.enemyGuess.y);
      else {
        const a = Math.atan2(N / 2 - this.home.y, N / 2 - this.home.x) + (tors.length % 2 ? 0.7 : -0.7) * (tors.length ? 1 : 0);
        spot = this.findSpot('torretta', this.home.x + Math.cos(a) * 6, this.home.y + Math.sin(a) * 6, 0, 5);
      }
    } else {
      spot = this.findSpot(want, this.home.x, this.home.y, 4, 10, this.rally.x, this.rally.y);
    }
    if (spot) s.cmd(this.team, { c: 'build', type: want, x: spot.x, y: spot.y });
  }

  sendExplorer(f) { // senza esploratore dedicato: manda un mech qualsiasi a scoprire il campo
    const u = this.sim.units.find(m => m.team === this.team && m.kind === 'mech');
    if (u && this.state === 'gather') this.sim.cmd(this.team, { c: 'amove', ids: [u.id], x: f.x, y: f.y + 4 });
  }

  chooseDesign() {
    const s = this.sim, L = this.L, r = this.rng;
    const chOk = CH_KEYS.filter(c => s.designAllowed(this.team, c, 'mitra'));
    const wpOk = WP_KEYS.filter(w => s.designAllowed(this.team, 'leggero', w));
    const aw = [0.3, 0.3, 0.3, 0.35], ww = { mitra: 0.25, laser: 0.25, cannone: 0.25, missili: 0.25 };
    let nSeen = 0;
    for (const e of this.seen.values()) {
      if (e.kind !== 'mech') { aw[1] += 0.3; continue; }
      const c = designCost(e.ch, e.wp) / 100;
      aw[CHASSIS[e.ch].armor] += c; ww[e.wp] += c; nSeen++;
    }
    let wp, ch;
    const pick = (items) => { let tot = 0; for (const it of items) tot += it.v; let x = r() * tot; for (const it of items) { x -= it.v; if (x <= 0) return it.k; } return items[0].k; };
    if (r() < L.counter && nSeen > 0) {
      // arma: quella che fa più danni ai telai visti; telaio: quello che soffre meno le armi viste.
      // La scelta resta in parte casuale, così l'esercito è misto e più difficile da contrastare.
      const base = { leggero: 0.8, medio: 1, pesante: 1.1 };
      wp = pick(wpOk.map(w => { let v = 0, tot = 0; for (let a = 0; a < 4; a++) { v += aw[a] * WEAPONS[w].mult[a]; tot += aw[a]; } return { k: w, v: Math.pow(v / tot, 4) }; }));
      ch = pick(chOk.map(c => { let v = 0, tot = 0; for (const w of WP_KEYS) { v += ww[w] * WEAPONS[w].mult[CHASSIS[c].armor]; tot += ww[w]; } return { k: c, v: base[c] / Math.pow(v / tot, 3) }; }));
    } else {
      wp = wpOk[Math.floor(r() * wpOk.length)];
      const x = r();
      ch = chOk.length > 2 ? (x < 0.3 ? 'leggero' : x < 0.7 ? 'medio' : 'pesante') : (x < 0.45 ? 'leggero' : 'medio');
    }
    return { ch, wp };
  }

  production() {
    const s = this.sim, T = s.teams[this.team];
    for (const f of this.mine('fabbrica')) {
      if (f.queue.length >= this.L.queue) continue;
      if (s.capUsed(this.team) >= CAP) return;
      if (!this.nextDesign) this.nextDesign = this.chooseDesign();
      const d = this.nextDesign, cost = designCost(d.ch, d.wp);
      if (T.money - this.reserve < cost) return;
      if (s.cmd(this.team, { c: 'produce', ch: d.ch, wp: d.wp, bid: f.id }).ok) this.nextDesign = null;
    }
  }

  strengthOf(u) { return designCost(u.ch, u.wp) * (0.4 + 0.6 * u.hp / u.maxHp); }

  military() {
    const s = this.sim, L = this.L, now = s.time, team = this.team;
    const mechs = s.units.filter(u => u.team === team && u.kind === 'mech');
    // esploratore
    let scout = this.scout ? s.byId.get(this.scout) : null;
    if (this.scout && !scout) { this.scout = 0; this.scoutDeadT = now; }
    if (L.scout && !scout && mechs.length >= 2 && now - this.scoutDeadT > 80 && now > 45) {
      scout = mechs.slice().sort((a, b) => b.speed - a.speed)[0];
      this.scout = scout.id; this.scoutGoal = null;
    }
    if (scout) {
      const g = this.scoutGoal;
      if (!g || Math.hypot(scout.x - g.x, scout.y - g.y) < 5 || now - g.t > 60) {
        const spots = [this.enemyGuess];
        for (const f of s.fields) if (Math.hypot(f.x - this.home.x, f.y - this.home.y) > 14) spots.push({ x: f.x, y: f.y + 4 });
        let goal = this.needExplore && !s.explored(team, this.needExplore.x, this.needExplore.y) ? { x: this.needExplore.x, y: this.needExplore.y + 4 } : spots[(this.scoutI++) % spots.length];
        this.scoutGoal = { x: goal.x, y: goal.y, t: now };
        s.cmd(team, { c: 'move', ids: [scout.id], x: goal.x, y: goal.y });
      }
    }
    const all = mechs.filter(u => u.id !== this.scout);
    let army = all, reserve = [];
    if (this.state === 'attack' || this.state === 'retreat') {
      // i rinforzi non partono alla spicciolata: aspettano al punto di raccolta finché sono almeno 3
      reserve = all.filter(u => !this.waveIds.has(u.id));
      if (reserve.length >= 3 || this.allIn) { for (const u of reserve) this.waveIds.add(u.id); reserve = []; }
      army = all.filter(u => this.waveIds.has(u.id));
    }
    if (!army.length) { if (this.state !== 'gather') { this.state = 'gather'; this.wave = Math.min(L.waveMax, this.wave + L.waveInc); this.nextAttackT = now + L.pause; } return; }
    let cx = 0, cy = 0, own = 0;
    for (const u of army) { cx += u.x; cy += u.y; }
    cx /= army.length; cy /= army.length;
    for (const u of army) if (Math.hypot(u.x - cx, u.y - cy) < 12) own += this.strengthOf(u);
    // nemici visibili vicino all'esercito e vicino a casa
    let foe = 0, threat = null, threatD = 1e9;
    const myB = s.buildings.filter(b => b.team === team);
    for (const e of s.units) {
      if (e.team === team || !s.visible(team, e.x, e.y)) continue;
      if (e.kind === 'mech' && Math.hypot(e.x - cx, e.y - cy) < 13) foe += this.strengthOf(e);
      if (e.kind !== 'mech') continue;
      for (const b of myB) { const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < 12 && d < threatD) { threatD = d; threat = { x: e.x, y: e.y }; } }
    }
    for (const b of s.buildings) {
      if (b.team === team || !BUILDINGS[b.type].gun || !b.done) continue;
      if (s.teams[team].known.has(b.id) && Math.hypot(b.x - cx, b.y - cy) < 10) foe += b.type === 'centro' ? 220 : 260;
    }
    const ids = army.map(u => u.id);
    const order = (c, x, y, force) => {
      if (!force && now - this.lastOrderT < 4) return;
      this.lastOrderT = now;
      const who = c === 'amove' ? army.filter(u => !(u.order.type === 'amove' && Math.hypot(u.order.x - x, u.order.y - y) < 6) && !(u.target && Math.hypot(u.x - x, u.y - y) < 12)).map(u => u.id) : ids;
      if (who.length) s.cmd(team, { c, ids: who, x, y });
    };
    switch (this.state) {
      case 'gather': {
        if (threat) { this.state = 'defend'; this.stateT = now; this.defKills = s.teams[team].stats.kills; order('amove', threat.x, threat.y, true); break; }
        const ready = army.filter(u => Math.hypot(u.x - this.rally.x, u.y - this.rally.y) < 9).length;
        // senza più entrate non ha senso aspettare: si attacca con quello che c'è
        const broke = s.teams[team].money < 100 && !s.fields.some(f => f.total > 0 && s.buildings.some(b => b.team === team && b.type === 'raffineria' && Math.hypot(b.x - f.x, b.y - f.y) < 14));
        this.allIn = broke || now - this.nextAttackT > 120;
        // il livello difficile confronta le proprie forze con quelle che ha visto del nemico
        let strongEnough = true;
        if (L.smart && !this.allIn) {
          let est = 400, mine = 0;
          for (const e of this.seen.values()) if (e.kind === 'mech') est += designCost(e.ch, e.wp);
          for (const k of s.teams[team].known.values()) if (k.type === 'torretta') est += 200;
          for (const u of army) mine += this.strengthOf(u);
          strongEnough = mine >= est * L.smart || this.allInOnce;
        }
        if (now >= this.nextAttackT && strongEnough && (ready >= this.wave || s.capUsed(team) >= CAP - 1 || (this.allIn && ready >= Math.min(2, army.length)))) {
          this.state = 'attack'; this.stateT = now; this.engaged = false; this.target = null;
          this.allInOnce = false;
          this.waveIds = new Set(army.filter(u => this.allIn || Math.hypot(u.x - this.rally.x, u.y - this.rally.y) < 12).map(u => u.id));
        } else {
          const stray = army.filter(u => u.order.type === 'idle' && Math.hypot(u.x - this.rally.x, u.y - this.rally.y) > 9).map(u => u.id);
          if (stray.length) s.cmd(team, { c: 'amove', ids: stray, x: this.rally.x, y: this.rally.y });
        }
        break;
      }
      case 'defend': {
        if (threat) { this.stateT = now; order('amove', threat.x, threat.y); }
        else if (now - this.stateT > 5) {
          this.state = 'gather'; order('amove', this.rally.x, this.rally.y, true);
          // contrattacco: se la difesa ha distrutto diversi nemici, si parte subito
          if (L.smart && s.teams[team].stats.kills - this.defKills >= 3 && army.length >= 4) { this.nextAttackT = Math.min(this.nextAttackT, now); this.wave = Math.min(this.wave, army.length); this.allInOnce = true; }
        }
        break;
      }
      case 'attack': {
        if (foe > 0) this.engaged = true;
        if (threat && reserve.length) s.cmd(team, { c: 'amove', ids: reserve.filter(u => u.order.type === 'idle').map(u => u.id), x: threat.x, y: threat.y });
        if (threat && L.retreat > 0 && Math.hypot(cx - this.home.x, cy - this.home.y) < 30 && threatD < 8) { this.state = 'defend'; this.stateT = now; this.defKills = s.teams[team].stats.kills; order('amove', threat.x, threat.y, true); break; }
        if (L.retreat > 0 && !this.allIn && this.engaged && foe > 0 && own < foe * L.retreat) {
          this.state = 'retreat'; this.stateT = now;
          this.wave = Math.min(L.waveMax, this.wave + L.waveInc); this.nextAttackT = now + L.pause;
          s.cmd(team, { c: 'move', ids, x: this.rally.x, y: this.rally.y });
          break;
        }
        // bersaglio: l'edificio nemico conosciuto più vicino, altrimenti la posizione probabile della base
        let tgt = null, bd = 1e9;
        for (const k of s.teams[team].known.values()) { const d = Math.hypot(k.x - cx, k.y - cy) - (k.type === 'centro' ? 4 : 0); if (d < bd) { bd = d; tgt = k; } }
        if (!tgt) {
          tgt = this.enemyGuess;
          if (s.visible(team, tgt.x, tgt.y) && Math.hypot(cx - tgt.x, cy - tgt.y) < 7) { const f = s.fields[(this.fieldI++) % s.fields.length]; this.wander = { x: f.x, y: f.y + 4 }; }
          if (this.wander) { tgt = this.wander; if (Math.hypot(cx - tgt.x, cy - tgt.y) < 6) this.wander = null; }
        }
        const changed = !this.target || Math.hypot(this.target.x - tgt.x, this.target.y - tgt.y) > 2;
        this.target = { x: tgt.x, y: tgt.y };
        order('amove', tgt.x, tgt.y, changed);
        break;
      }
      case 'retreat': {
        if (Math.hypot(cx - this.rally.x, cy - this.rally.y) < 8 || now - this.stateT > 30) this.state = 'gather';
        else if (threat && threatD < 7) { this.state = 'defend'; this.stateT = now; this.defKills = s.teams[team].stats.kills; order('amove', threat.x, threat.y, true); }
        break;
      }
    }
  }
}
