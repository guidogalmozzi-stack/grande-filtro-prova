// Progetto Mech - i livelli della campagna.
// Per aggiungere un livello basta una riga: nome, mappa (maps.js, mappe.js), abilità e tribù dell'avversario.
// L'abilità (0 = principiante, 1 = esperto) e lo stile della tribù (tribes.js) sono le UNICHE cose che cambiano:
// risorse, unità, costi, edifici e tecnologia sono identici per tutte le squadre in ogni livello.
// Le abilità sono tarate con "node test/sim.js scala": a pari abilità alcune tribù sono più forti di altre.

const V = (name, map, skill, tribe, text, extra) => ({ name, map, skill, tribe, text, ...extra });
export const LEVELS = [
  V('Primo contatto', 'altopiano', 0.04, 'frontiera', 'Impara a comandare, su un altopiano aperto.', {
    tutorial: true,
  }),
  V('Il canyon', 'canyon', 0.12, 'frontiera', 'Un muro di roccia con tre passaggi stretti.'),
  V('Cuore di cobalto', 'cuore', 0.2, 'frontiera', 'Poco cobalto a casa, molto di più altrove: va cercato.'),
  V('Il fiume', 'fiume', 0.29, 'vespe', 'Prati verdi tagliati da un fiume: si passa solo dai ponti.'),
  V('Boschi vecchi', 'boschi', 0.28, 'lame', 'Macchie d’alberi fitte: dietro ognuna può esserci qualcuno.'),
  V('La rocca', 'rocca', 0.26, 'testuggini', 'Un altopiano al centro: da lassù si vede e si spara più lontano.'),
  V('Passo innevato', 'passo', 0.26, 'mercanti', 'Una catena di monti con pochi valichi.'),
  V('Laguna', 'laguna', 0.33, 'falchi', 'Specchi d’acqua ovunque: a terra si fa il giro, in volo no.'),
  V('Campi di cenere', 'cenere', 0.33, 'occhi', 'Un fiume di lava e tre ponti da tenere.'),
  V('Le due rive', 'rive', 0.38, 'vespe', 'Due sponde, un’altura per parte e due soli ponti.'),
  V('I gradini', 'gradini', 0.345, 'lame', 'Tre alture con le rampe: chi sta sopra è in vantaggio.'),
  V('La palude', 'palude', 0.46, 'falchi', 'Stagni e canneti: nessuna strada è dritta.'),
  V('Arcipelago', 'arcipelago', 0.51, 'occhi', 'Quattro isole unite da ponti lunghi e scoperti.'),
  V('Muraglia di ghiaccio', 'ghiaccio', 0.68, 'testuggini', 'Una parete di roccia ghiacciata con due varchi.'),
  V('Il cratere', 'cratere', 0.6, 'mercanti', 'Un vulcano spento con quattro rampe domina la mappa.'),
  V('Foresta viola', 'viola', 0.68, 'ombre', 'Vegetazione aliena, sentieri nascosti e miniere isolate.'),
  V('Il delta', 'delta', 0.82, 'falchi', 'Bracci di fiume in ogni direzione.'),
  V('Altipiani gemelli', 'gemelli', 0.86, 'specchio', 'Due grandi alture gemelle: ognuno vorrà anche l’altra.'),
  V('Tempesta bianca', 'tempesta', 0.89, 'specchio', 'Neve, un fiume gelido e alture difficili da prendere.'),
  V('Il cuore del pianeta', 'pianeta', 1, 'specchio', 'La mappa più grande, contro l’avversario più forte.'),
];
