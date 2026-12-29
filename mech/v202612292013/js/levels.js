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
  V('Il canyon', 'canyon', .145, 'frontiera', 'Un muro di roccia con tre passaggi stretti.'),
  V('Cuore di cobalto', 'cuore', .195, 'frontiera', 'Poco cobalto a casa, molto di più altrove: va cercato.'),
  V('Il fiume', 'fiume', .7, 'vespe', 'Un fiume taglia la mappa: a piedi si passa solo dai ponti.'),
  V('Boschi vecchi', 'boschi', .88, 'lame', 'Muri d’alberi e pochi sentieri: la strada dritta non c’è.'),
  V('La rocca', 'rocca', .8, 'testuggini', 'Creste e alture: da lassù si vede e si spara più lontano.'),
  V('Passo innevato', 'passo', .85, 'mercanti', 'Montagne dappertutto e pochi valichi stretti.'),
  V('Laguna', 'laguna', .97, 'falchi', 'Canali e lagune: a piedi il giro è lunghissimo, in volo no.'),
  V('Campi di cenere', 'cenere', .43, 'occhi', 'Un fiume di lava e due soli ponti.'),
  V('Le due rive', 'rive', .92, 'vespe', 'Due sponde e un ponte solo.'),
  V('I gradini', 'gradini', .95, 'lame', 'Cinque alture con le rampe: chi sta sopra è in vantaggio.'),
  V('La palude', 'palude', .96, 'falchi', 'Stagni e canneti: nessuna strada è dritta.'),
  V('Arcipelago', 'arcipelago', .6, 'occhi', 'Isole unite da ponti lunghi e scoperti.'),
  V('Muraglia di ghiaccio', 'ghiaccio', .95, 'testuggini', 'Pareti di ghiaccio e pochissimi varchi.'),
  V('Il cratere', 'cratere', 1, 'mercanti', 'Crateri e colate di lava tagliano ogni strada.'),
  V('Foresta viola', 'viola', 1, 'ombre', 'Vegetazione aliena, sentieri nascosti e miniere isolate.'),
  V('Il delta', 'delta', 1, 'falchi', 'Bracci di fiume in ogni direzione.'),
  V('Altipiani gemelli', 'gemelli', .94, 'specchio', 'Alture ai due lati del fiume: chi le prende comanda.'),
  V('Tempesta bianca', 'tempesta', 1, 'specchio', 'Neve, un fiume gelido e un solo ponte.'),
  V('Il cuore del pianeta', 'pianeta', 1, 'specchio', 'La mappa più grande, contro l’avversario più forte.'),
  // da qui due tribù insieme, su mappe a tre basi
  W('Tre fiumi', 'trefiumi', .97, ['vespe', 'mercanti'], 'Tre territori divisi dai fiumi.'),
  W('I tre valichi', 'valichi', 0.57, ['testuggini', 'lame'], 'Creste rosse d’autunno e tre varchi contesi.'),
  W('La corona', 'corona', .43, ['falchi', 'ombre'], 'Un anello di alture domina il centro.'),
  W('Il lago ad anello', 'anello', .92, ['occhi', 'lame'], 'Laghi e stagni: tutti passano dalle stesse rive.'),
  W('Bosco fitto', 'fitta', .75, ['ombre', 'vespe'], 'Alberi ovunque: si vede poco e si sente tardi.'),
  W('Le fucine', 'fucine', .97, ['mercanti', 'lame'], 'Fiumi di lava, pochi ponti e alture da tenere.'),
  W('Ghiacciai', 'ghiacciai', .63, ['falchi', 'testuggini'], 'Creste di ghiaccio e alture contese.'),
  W('Labirinto viola', 'labirinto', .5, ['occhi', 'specchio'], 'Muri di roccia e giungla aliena, strade tortuose.'),
  W('Le tre isole', 'isole', 1, ['specchio', 'mercanti'], 'Isole, ponti e nessun posto sicuro.'),
  W('L’ultima fortezza', 'ultimo', .45, ['specchio', 'falchi'], 'La battaglia finale.', {
    sides: [0, 1, 1],
    rule: 'Le due tribù sono alleate contro di te.',
  }),
];
