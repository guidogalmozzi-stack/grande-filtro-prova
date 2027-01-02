// Progetto Mech - i livelli della campagna.
// Per aggiungere un livello basta una riga: nome, mappa (maps.js, mappe.js), abilità e tribù dell'avversario.
// L'abilità (0 = principiante, 1 = esperto) e lo stile della tribù (tribes.js) sono le UNICHE cose che cambiano:
// risorse, unità, costi, edifici e tecnologia sono identici per tutte le squadre in ogni livello.
// Le abilità sono tarate con "node test/livelli.js": a pari abilità alcune tribù sono più forti di altre.

const ALL = 'Tutti contro tutti: chi abbatte un quartier generale prende un bottino.',
  TWO = 'Due contro due: hai un alleato. Chi abbatte un quartier generale prende un bottino.';
const V = (name, map, skill, tribe, text, extra) => ({ name, map, skill, tribe, text, ...extra });
const W = (name, map, skill, tribes, text, extra) => ({ name, map, skill, tribes, rule: ALL, text, ...extra });
// due contro due: la prima tribù dell'elenco è l'alleata del giocatore (ally: quanto è abile lei)
const D = (name, map, skill, tribes, text, ally = 0.6) => ({ name, map, skill, tribes, ally, sides: [0, 0, 1, 1], rule: TWO, text });
const BOTH = { sides: [0, 1, 1], rule: 'Le due tribù sono alleate contro di te.' };
export const LEVELS = [
  V('Primo contatto', 'altopiano', 0.04, 'frontiera', 'Impara a comandare, su un altopiano aperto.', {
    tutorial: true,
  }),
  V('Il canyon', 'canyon', 0.145, 'frontiera', 'Un muro di roccia con tre passaggi stretti.'),
  V('Cuore di cobalto', 'cuore', 0.21, 'frontiera', 'Poco cobalto a casa, molto di più altrove: va cercato.'),
  V('Il fiume', 'fiume', 0.51, 'vespe', 'Due ponti, alle due estremità: difendine uno, attacca dall’altro.'),
  V('Boschi vecchi', 'boschi', 0.77, 'lame', 'Tre strade: quella in mezzo è la più corta, ricca e strettissima.'),
  V('La rocca', 'rocca', 0.16, 'testuggini', 'Un’altura al centro: da lassù si vede e si spara più lontano.'),
  V('Passo innevato', 'passo', 0.32, 'mercanti', 'Un giro di montagne, e gole strette per tagliare in mezzo.'),
  V('Laguna', 'laguna', 0.55, 'falchi', 'A piedi è un giro di ponti, in volo una linea dritta.'),
  V('Campi di cenere', 'cenere', 0.5, 'occhi', 'Un’isola ricca nella lava, con due soli ponti.'),
  V('Le due rive', 'rive', 0.52, 'vespe', 'Una strada sola, che passa da un isolotto: il collo di bottiglia perfetto.'),
  V('I gradini', 'gradini', 0.51, 'lame', 'Tre alture in fila: ognuna domina un passaggio.'),
  V('La palude', 'palude', 0.5, 'falchi', 'Canneti e passerelle: nessuna strada è dritta, ma ce n’è sempre un’altra.'),
  V('Arcipelago', 'arcipelago', 0.5, 'occhi', 'Isole e ponti: ogni miniera in più è un ponte in più da difendere.'),
  V('Muraglia di ghiaccio', 'ghiaccio', 0.42, 'testuggini', 'Un muro taglia la mappa: due porte strette, tutte e due ai lati.'),
  V('Il cratere', 'cratere', 0.57, 'mercanti', 'Due crateri ricchissimi, uniti da una crepa segreta.'),
  V('Foresta viola', 'viola', 0.97, 'ombre', 'Le miniere migliori sono in fondo a vicoli ciechi.'),
  V('Il delta', 'delta', 0.68, 'falchi', 'Quattro lingue di terra: si avanza a zigzag, un ponte alla volta.'),
  V('Altipiani gemelli', 'gemelli', 0.36, 'specchio', 'Ogni ponte è sotto il tiro di un’altura: prima si prende quella.'),
  V('Tempesta bianca', 'tempesta', 0.4, 'specchio', 'Due ponti lontanissimi: chi parte lascia la casa scoperta.'),
  V('Il cuore del pianeta', 'pianeta', 0.45, 'specchio', 'Un nucleo ricco con quattro porte da guardare.'),
  // ---- tre basi
  W('Tre fiumi', 'trefiumi', 0.9, ['vespe', 'mercanti'], 'Tre territori divisi dai fiumi, e un giro di isole nel mezzo.'),
  W('I tre valichi', 'valichi', 0.28, ['testuggini', 'lame'], 'Una gola fra ogni coppia di basi; l’altura al centro le vede tutte.'),
  W('La corona', 'corona', 0.71, ['falchi', 'ombre'], 'Tre alture a corona: ognuna sta fra due basi e serve a entrambe.'),
  W('Il lago ad anello', 'anello', 0.3, ['occhi', 'lame'], 'Un lago al centro: tutti girano sulle stesse due rive.'),
  W('Bosco fitto', 'fitta', 0.65, ['ombre', 'vespe'], 'Solo sentieri: si vede poco e ci si incontra all’improvviso.'),
  W('Le fucine', 'fucine', 1, ['mercanti', 'lame'], 'La lava isola ogni base; metà del cobalto è sulle alture al centro.'),
  W('Ghiacciai', 'ghiacciai', 0.26, ['falchi', 'testuggini'], 'Davanti a ogni base c’è un bastione: perderlo è averlo contro.'),
  W('Labirinto viola', 'labirinto', 0.3, ['occhi', 'specchio'], 'Due anelli che quasi non si toccano: verso un vicino si passa dentro, verso l’altro fuori.'),
  W('Le tre isole', 'isole', 0.36, ['specchio', 'mercanti'], 'Casa, una miniera, e poi solo ponti.'),
  W('L’ultima fortezza', 'ultimo', 0.25, ['specchio', 'falchi'], 'Due anelli di roccia: chiudi una porta alla volta.', BOTH),
  // ---- quattro basi, alleati e labirinti
  D('Fianco a fianco', 'fianco', 0.85, ['mercanti', 'vespe', 'lame'], 'La strada verso l’alleato è larga; il fronte è una striscia fra due fiumi.'),
  D('Le due gole', 'gole', 0.6, ['testuggini', 'occhi', 'ombre'], 'Una montagna divide le squadre: due gole, e basta.'),
  W('Quattro corni', 'corni', 1, ['lame', 'mercanti', 'falchi'], 'Attaccare un vicino vuol dire mostrare il fianco all’altro.'),
  V('Il dedalo', 'dedalo', 0.53, 'ombre', 'Labirinto a due: nelle svolte una torretta vale doppio.'),
  D('Canali incrociati', 'canali', 0.85, ['occhi', 'falchi', 'vespe'], 'Un ponte per ogni strada: aiutare l’alleato costa tempo.'),
  W('La ruota', 'ruota', 0.85, ['ombre', 'testuggini', 'vespe'], 'Il bordo è lungo e sicuro, i raggi corti e stretti.'),
  W('Dedalo di lava', 'lava', 0.33, ['lame', 'occhi'], 'Ponti e gole alternati, e un centro che unisce tutto.'),
  D('Le terrazze', 'terrazze', 0.67, ['frontiera', 'specchio', 'testuggini'], 'Cinque alture: la battaglia si vince salendo.'),
  W('Il mare dei quattro', 'quattroisole', 0.4, ['falchi', 'mercanti', 'occhi'], 'Venticinque isole: scegli quali ponti lasciare al nemico.'),
  D('Il grande dedalo', 'granlabirinto', 0.62, ['lame', 'ombre', 'specchio'], 'Ogni alleato ha il suo corridoio, verso un nemico diverso.'),
  // ---- le mappe grandi
  V('Gole di ghiaccio', 'gelo', 0.42, 'specchio', 'Quasi solo gole: gli eserciti non passano interi.'),
  W('Il crocevia', 'crocevia', 0.91, ['vespe', 'specchio', 'testuggini'], 'Due fiumi in croce: quattro quadranti, e le ricchezze sui ponti.'),
  D('Palude senza strade', 'acquitrino', 0.75, ['mercanti', 'falchi', 'ombre'], 'Tante passerelle: ogni alleato può essere tagliato fuori.', 0.45),
  W('Corridoi di basalto', 'basalto', 0.38, ['testuggini', 'specchio'], 'Per cambiare corridoio si passa sempre da una miniera.'),
  W('La spirale', 'spirale', 0.75, ['specchio', 'lame', 'falchi'], 'Una strada lunga fino al centro, e la porta sul retro del vicino.'),
  D('La doppia muraglia', 'muraglie', 0.82, ['vespe', 'testuggini', 'specchio'], 'Due muri e una terra di nessuno in mezzo.'),
  W('Il bosco eterno', 'boscoeterno', 0.93, ['specchio', 'falchi', 'ombre'], 'Chi esplora per primo sceglie dove combattere.'),
  D('Fiumi intrecciati', 'intreccio', 0.96, ['occhi', 'specchio', 'mercanti'], 'Ogni ponte ne protegge o ne scopre un altro.'),
  W('L’ultimo dedalo', 'ultimodedalo', 0.9, ['specchio', 'ombre', 'testuggini'], 'Vicoli ciechi ricchi, e un cuore da cui si arriva a tutti.'),
  W('Il cuore di tutto', 'cuoretutto', 0.95, ['specchio', 'falchi', 'mercanti'], 'La mappa più grande: scegli in che ordine batterli.'),
];
// avversari (e alleato) di un livello, nell'ordine delle squadre dalla 1 in poi: tribù, abilità e (dal livello 7) prontezza nel punire gli errori
export const rivals = (L) => (L.tribes || [L.tribe]).map((tribe, i) => ({ tribe, skill: L.sides && L.sides[i + 1] === L.sides[0] ? L.ally : L.skill, ally: !!L.sides && L.sides[i + 1] === L.sides[0], keen: LEVELS.includes(L) ? LEVELS.indexOf(L) >= 6 : L.skill >= 0.4, sly: Math.max(0, LEVELS.indexOf(L) - 33), wise: LEVELS.indexOf(L) >= 17, plan: LEVELS.indexOf(L) >= 24 }));
