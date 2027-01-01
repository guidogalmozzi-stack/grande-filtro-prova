// Progetto Mech - la guida del primo livello.
// Un passo alla volta: ogni passo aspetta che il giocatore faccia l'azione, e indica dove toccare.
// Ogni passo ha: text (testo o funzione), done (quando è compiuto), e a scelta
//   btn   = selettore del pulsante da far lampeggiare
//   world = funzione che dà il punto della mappa da cerchiare {x, y, size}
//   enter = cosa fare quando il passo comincia
//   ok    = true se il passo si chiude con il pulsante Ok
// c è il contesto dato da main.js: { G, sim, ME, base (contatori all'inizio del passo), api }.

import { NEWS } from './passi.js';

const mechs = (c) => c.sim.units.filter((u) => u.team === c.ME && u.kind === 'mech');
const mine = (c, type, all) =>
  c.sim.buildings.filter((b) => b.team === c.ME && b.type === type && (all || b.done));
const ring = (e, size) => (e ? { x: e.x, y: e.y, size } : null);

// passo "costruisci un edificio": il testo segue ciò che il giocatore sta facendo
function buildStep(type, name, why, cost) {
  return {
    text: (c) => {
      if (c.G.placing && c.G.placing.type === type) {
        return "Trascina l'edificio dentro la <b>zona verde</b>, poi tocca <b>Costruisci</b>.";
      }
      if (c.sim.teams[c.ME].money < cost)
        return why + ' Servono ' + cost + ' di cobalto: aspetta i raccoglitori.';
      if (c.api.menuOpen()) return 'Scegli <b>' + name + "</b> dall'elenco.";
      return why + ' Tocca <b>Edifici</b>, in basso a destra.';
    },
    btn: (c) => (c.G.placing ? '#placeOk' : c.api.menuOpen() ? '.bbtn[data-t=' + type + ']' : '#buildBtn'),
    done: (c) => c.sim.countBuildings(c.ME, type, true) > 0,
  };
}

export const STEPS = [
  {
    text: 'Benvenuto, comandante. <b>Trascina un dito</b> sul terreno per spostare la visuale; con due dita fai lo zoom.',
    done: (c) => c.G.stats.panned - c.base.panned > 120,
  },
  {
    text: 'Questo è il tuo esploratore, un mech piccolo e veloce. <b>Toccalo</b> per selezionarlo.',
    enter: (c) => {
      const u = mechs(c)[0];
      if (u) c.api.jump(u.x, u.y);
    },
    world: (c) => ring(mechs(c)[0], 2.6),
    done: (c) => !mechs(c).length || mechs(c).some((u) => c.G.sel.has(u.id)),
  },
  {
    text: 'Ora <b>tocca un punto del terreno</b>: ci va subito. Usalo per scoprire la mappa.',
    done: (c) => !mechs(c).length || c.G.stats.orders > c.base.orders,
  },
  {
    enter: (c) => {
      const b = mine(c, 'raffineria')[0];
      if (b) c.api.jump(b.x, b.y);
    },
    text: 'Il cobalto, le colonne blu, è la tua ricchezza. Tocca <b>Raccoglitore</b>, in basso: con due incassi il doppio.',
    btn: () => '.pbtn[data-k=harv]',
    done: (c) => c.sim.harvCount(c.ME) >= 2 || !mine(c, 'raffineria').length,
  },
  buildStep('fabbrica', 'Fabbrica', 'Per costruire i mech serve una fabbrica.', 150),
  {
    text: (c) =>
      mine(c, 'fabbrica').length
        ? 'La fabbrica è pronta. In basso c’è il tuo mech: <b>toccalo</b> per costruirne uno.'
        : 'La fabbrica è in costruzione. Intanto guardati attorno: il pulsante <b>Base</b> ti riporta a casa.',
    btn: (c) => (mine(c, 'fabbrica').length ? '.pbtn[data-k=mech]' : null),
    done: (c) => c.sim.teams[c.ME].stats.built > 0 || c.sim.capUsed(c.ME) > mechs(c).length,
  },
  {
    text: (c) =>
      'Costruisci altri mech fino ad averne <b>almeno 3</b> (ne hai ' +
      mechs(c).length +
      '). Il contatore in alto dice quanti ne hai su 20.' +
      (c.api.prodHidden() ? ' Chiudi il riquadro con la <b>X</b> per rivedere i pulsanti.' : ''),
    btn: (c) => (c.api.prodHidden() ? '#selinfo .close' : '.pbtn[data-k=mech]'),
    done: (c) => mechs(c).length >= 3,
  },
  {
    text: 'Tocca <b>Tutti</b> per selezionare tutti i tuoi mech, ovunque siano.',
    btn: () => '#allBtn',
    done: (c) => c.G.stats.selAll > c.base.selAll,
  },
  {
    text: (c) =>
      c.api.probeVisible()
        ? 'Un esploratore nemico! Con i mech selezionati <b>tocca il nemico</b>: tutti attaccano proprio lui.'
        : 'Un esploratore nemico si sta avvicinando alla tua base: fra poco lo vedrai.',
    enter: (c) => c.api.probe(),
    world: (c) => c.api.probeRing(),
    done: (c) => c.G.stats.attacks > c.base.attacks || c.api.probeGone(),
  },
  {
    text: "Ora tocca a te: distruggi il <b>quartier generale</b> nemico, dall'altra parte della mappa. Costruisci <b>10 mech</b>, tocca <b>Tutti</b> e mandali all'attacco.",
    enter: (c) => {
      c.api.showEnemySide();
      c.api.releaseIn(100);
    },
    ok: true,
    done: () => false,
  },
];

// Dal livello 2 al 10: un solo riquadro, con la novità del livello
export const newsSteps = (n) => {
  const W = NEWS[n];
  return [{ text: W.how, btn: () => W.btn, ok: true, done: (c) => W.done(c.sim, c.ME) }];
};
