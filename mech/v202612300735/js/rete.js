// Progetto Mech - tenere il passo fra due o più telefoni ("lockstep"), per le future partite in rete.
// Ogni telefono fa girare la stessa partita: stesso seme e stessi ordini, nello stesso istante, danno lo stesso risultato.
// In rete viaggiano solo gli ordini, pochi byte al secondo. Il tempo è diviso in turni da 5 passi (un quarto di secondo):
// un ordine dato nel turno T si esegue all'inizio del turno T + DELAY, quando ormai è arrivato a tutti.
// Se manca il pacchetto di qualcuno la partita aspetta; ogni pacchetto porta un'impronta della partita, per accorgersi
// subito se due telefoni non sono più d'accordo. Il trasporto (send) è da collegare: oggi lo usano solo le prove.
export const STEPS = 5, // passi di simulazione per turno
  DELAY = 2; // turni fra l'ordine e la sua esecuzione

// impronta della partita: cambia se cambia la posizione o la vita di una qualunque unità
export function print(sim) {
  let h = 2166136261;
  const mix = (v) => {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
  };
  for (const u of sim.units) mix(u.id), mix(u.x), mix(u.y), mix(u.hp);
  for (const b of sim.buildings) mix(b.id), mix(b.hp);
  for (const T of sim.teams) mix(T.money);
  return h >>> 0;
}

export class Lockstep {
  // people: le squadre mosse da persone (uguale per tutti); me: la mia; send(pacchetto): lo manda a tutti gli altri
  constructor(sim, { people, me, send }) {
    Object.assign(this, { sim, people, me, send, turn: 0, k: 0, mine: [], box: new Map(), prints: new Map(), waiting: false, broken: false });
    // i primi turni non hanno ordini: nessuno ha ancora potuto darne
    for (let t = 0; t < DELAY; t++) this.box.set(t, new Map(people.map((p) => [p, []])));
  }
  // un ordine del giocatore: parte con il prossimo pacchetto
  cmd(c) {
    this.mine.push(c);
  }
  // pacchetto di un altro giocatore: {team, turn, cmds, print}
  receive(p) {
    if (p.turn < this.turn || !this.people.includes(p.team)) return;
    this._put(p.turn, p.team, p.cmds);
    this._check(p.turn - DELAY, p.print);
  }
  _put(turn, team, cmds) {
    if (!this.box.has(turn)) this.box.set(turn, new Map());
    if (!this.box.get(turn).has(team)) this.box.get(turn).set(team, cmds);
  }
  // confronta l'impronta di uno stesso turno su telefoni diversi
  _check(turn, v) {
    const old = this.prints.get(turn);
    if (old === undefined) this.prints.set(turn, v);
    else if (old !== v) this.broken = true;
  }
  // un passo di simulazione; false se bisogna aspettare gli altri
  step() {
    const s = this.sim;
    if (this.k === 0) {
      if (!this.sent) {
        // inizio del turno: spedisco gli ordini raccolti finora, e lo stato in cui mi trovo
        const p = { team: this.me, turn: this.turn + DELAY, cmds: this.mine, print: print(s) };
        this.mine = [];
        this.sent = true;
        this._put(p.turn, p.team, p.cmds);
        this._check(this.turn, p.print);
        this.send(p);
      }
      const got = this.box.get(this.turn);
      this.waiting = !got || got.size < this.people.length;
      if (this.waiting || this.broken) return false;
      // ordini nello stesso ordine per tutti: per squadra, poi come sono stati dati
      for (const t of [...this.people].sort((a, b) => a - b)) for (const c of got.get(t)) s.cmd(t, c);
      this.box.delete(this.turn);
      this.prints.delete(this.turn - DELAY - 2);
    }
    s.step();
    if (++this.k === STEPS) {
      this.k = 0;
      this.turn++;
      this.sent = false;
    }
    return true;
  }
}
