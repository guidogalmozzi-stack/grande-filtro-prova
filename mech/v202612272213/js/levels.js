// Progetto Mech - i livelli della campagna.
// Per aggiungere un livello basta una riga: nome, mappa (maps.js, mappe.js), abilità e tribù dell'avversario.
// L'abilità (0 = principiante, 1 = esperto) e lo stile della tribù (tribes.js) sono le UNICHE cose che cambiano:
// risorse, unità, costi, edifici e tecnologia sono identici per tutte le squadre in ogni livello.
// Le abilità sono tarate con "node test/livelli.js": a pari abilità alcune tribù sono più forti di altre.

const ALL = 'Tutti contro tutti: anche loro due sono nemici.';
const W = (name, map, skill, tribes, text, extra) => ({ name, map, skill, tribes, rule: ALL, text, ...extra });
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
  // da qui due tribù insieme, su mappe a tre basi
  W('Tre fiumi', 'trefiumi', 0.7, ['vespe', 'mercanti'], 'Tre territori divisi dai fiumi, il tesoro è in mezzo.'),
  W('I tre valichi', 'valichi', 0.63, ['testuggini', 'lame'], 'Creste rosse d’autunno e tre varchi contesi.'),
  W('La corona', 'corona', 0.85, ['falchi', 'ombre'], 'Una sola altura al centro, una rampa per ciascuno.'),
  W('Il lago ad anello', 'anello', 0.8, ['occhi', 'lame'], 'Un grande lago al centro: tutti passano dalle rive.'),
  W('Bosco fitto', 'fitta', 0.95, ['ombre', 'vespe'], 'Alberi ovunque: si vede poco e si sente tardi.'),
  W('Le fucine', 'fucine', 0.85, ['mercanti', 'lame'], 'Fiumi di lava, ponti e un’altura per ciascuno.'),
  W('Ghiacciai', 'ghiacciai', 1, ['falchi', 'testuggini'], 'Le alture stanno sui confini: chi le prende comanda.'),
  W('Labirinto viola', 'labirinto', 0.95, ['occhi', 'specchio'], 'Muri di roccia e giungla aliena, strade tortuose.'),
  W('Le tre isole', 'isole', 1, ['specchio', 'mercanti'], 'Tre isole, sei ponti e nessun posto sicuro.'),
  W('L’ultima fortezza', 'ultimo', 0.66, ['specchio', 'falchi'], 'La battaglia finale.', {
    sides: [0, 1, 1],
    rule: 'Le due tribù sono alleate contro di te.',
  }),
];
