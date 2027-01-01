// Progetto Mech - la schermata "Multigiocatore": si scelgono giocatori, grandezza e terreno, e il campo nasce ogni volta nuovo.
// Per adesso i posti degli altri giocatori li occupa il computer. Le partite in rete useranno lo stesso campo:
// il nome della mappa (mappe.js, freeMap) basta a rifarla identica su un altro telefono, e rete.js tiene il passo.
import { FREE } from './mappe.js';
import { TRIBES } from './tribes.js';

const pickOne = (a, rnd) => a[Math.floor(rnd() * a.length) % a.length];
// le scelte della schermata, riga per riga: [chiave, titolo, [[valore, nome], ...]]
export const ROWS = [
  ['players', 'Giocatori', [['2', '2'], ['3', '3'], ['4', '4'], ['2v2', '2 contro 2']]],
  ['size', 'Mappa', Object.entries(FREE.sizes).map(([k, s]) => [k, s.name])],
  ['land', 'Terreno', [['caso', 'A caso'], ...Object.entries(FREE.lands).map(([k, l]) => [k, l.name])]],
  ['look', 'Paesaggio', [['caso', 'A caso'], ...Object.entries(FREE.looks)]],
  ['bots', 'Computer', [['facile', 'Tranquillo'], ['medio', 'Abile'], ['forte', 'Esperto']]],
];
const SKILL = { facile: 0.25, medio: 0.6, forte: 1 };
export const DEFAULT = { players: '2', size: 'media', land: 'caso', look: 'caso', bots: 'medio' };
// scelte salvate da una versione diversa: quelle che non esistono più tornano al valore di partenza
export const clean = (o) =>
  Object.fromEntries(ROWS.map(([k, , vs]) => [k, o && vs.some(([v]) => v === o[k]) ? o[k] : DEFAULT[k]]));

// Dalle scelte a una partita, con la stessa forma di un livello (levels.js).
export function freeMatch(opts, rnd = Math.random) {
  const o = clean(opts),
    team = o.players === '2v2',
    n = team ? 4 : +o.players,
    land = o.land === 'caso' ? pickOne(Object.keys(FREE.lands), rnd) : o.land,
    look = o.look === 'caso' ? pickOne(Object.keys(FREE.looks), rnd) : o.look,
    seed = 1 + Math.floor(rnd() * 999999),
    // tribù tutte diverse fra loro, così si riconoscono dal colore
    bag = Object.keys(TRIBES).filter((t) => t !== 'specchio'),
    tribes = [];
  while (tribes.length < n - 1) tribes.push(...bag.splice(Math.floor(rnd() * bag.length) % bag.length, 1));
  return {
    free: o,
    name: FREE.lands[land].name + ' · ' + FREE.looks[look],
    map: ['libera', n, o.size, land, look, seed].join(':'),
    skill: SKILL[o.bots],
    ally: SKILL[o.bots],
    tribes,
    ...(team ? { sides: [0, 0, 1, 1] } : null),
    rule: team ? 'Due contro due: hai un alleato. Chi abbatte un quartier generale prende un bottino.' : n > 2 ? 'Tutti contro tutti: chi abbatte un quartier generale prende un bottino.' : '',
    text: FREE.lands[land].text + '.',
  };
}
