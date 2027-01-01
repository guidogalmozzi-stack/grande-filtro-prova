// Progetto Mech - le mappe della campagna dal quarto livello in poi, disegnate una per una.
// Ogni mappa parte da un'idea di gioco (il commento sopra la riga) e la traduce in tre cose:
//   zone      dove stanno: una griglia di lettere (maiuscole: le basi) oppure anelli attorno al centro (ring)
//   passaggi  coppie di zone vicine:  ':' confine aperto  '+' porta larga  '-' passo  "'" gola stretta  '=' ponte
//             '#' montagna  '%' bosco  '~' acqua (chiuso); chi non è nominato è chiuso con il muro della mappa.
//             Lettera sola con # % ~: zona tutta piena (un lago, un massiccio)
//   cobalto   zona e migliaia di cobalto; con '?' la miniera (con le sue gemelle) c'è solo in metà delle partite
// giri: quante volte il disegno si ripete girando attorno al centro (2, 3 o 4): si scrive un settore solo e gli altri
// vengono da sé, così ogni base ha le stesse occasioni. Le zone poi si spostano un po' (mosso) e i confini sono
// ondulati: a occhio niente è simmetrico. Il disegno lo fa genera.js; node tools/mappe.mjs le controlla tutte.
const ROCK = 1,
  WOOD = 2,
  WATER = 3;

// ---------- paesaggi: colori del terreno, delle rocce, dell'acqua e della luce
const L = {
  prato: {
    style: 'erba',
    ground: 0xffffff,
    rock: 0xe6e2d8,
    cliff: 0x5a4a34,
    sea: 0x2f7fae,
    clear: 0x1f5a7d,
    water: 0x2f8fd0,
    tree: 0x3f8f3a,
    sun: 0xfff3d6,
    sunI: 3.7,
    sunDir: [-0.42, 1.0, -0.62],
    sky: 0xdcecff,
    bounce: 0x7f9a58,
    hemiI: 1.1,
    mini: [104, 158, 78],
    miniRock: [70, 72, 62],
  },
  neve: {
    style: 'neve',
    ground: 0xffffff,
    rock: 0xb9c6d8,
    cliff: 0x55677c,
    sea: 0x3a5f7e,
    clear: 0x2a475f,
    water: 0x4f93bd,
    tree: 0x3f6f5e,
    sun: 0xfff0dc,
    sunI: 3.0,
    sunDir: [-0.6, 0.85, -0.4],
    sky: 0xd4e4ff,
    bounce: 0x9fb2c8,
    hemiI: 1.05,
    mini: [196, 208, 222],
    miniRock: [84, 98, 116],
  },
  vulcano: {
    style: 'cenere',
    ground: 0xffffff,
    rock: 0x8f8286,
    cliff: 0x2c2224,
    sea: 0x5c1f10,
    clear: 0x2a1210,
    water: 0xff5a1c,
    lava: true,
    tree: 0x4a3a34,
    sun: 0xffc9a0,
    sunI: 3.6,
    sunDir: [-0.5, 0.9, -0.5],
    sky: 0xe0c8d0,
    bounce: 0x9a4a30,
    hemiI: 1.15,
    mini: [104, 92, 94],
    miniRock: [44, 36, 40],
  },
  sabbia: {
    style: 'sabbia',
    ground: 0xfff0cc,
    rock: 0xffe2b8,
    cliff: 0x7a5a38,
    sea: 0x2f9a9c,
    clear: 0x1f6d70,
    water: 0x35b3b8,
    tree: 0x6f9a3c,
    sun: 0xfff0cc,
    sunI: 4.0,
    sunDir: [-0.35, 1.0, -0.6],
    sky: 0xe6f0ff,
    bounce: 0xcfa468,
    hemiI: 1.0,
    mini: [220, 184, 120],
    miniRock: [112, 86, 58],
  },
  palude: {
    style: 'erba',
    ground: 0xb9c08a,
    rock: 0x9a9a84,
    cliff: 0x3f3d2a,
    sea: 0x33503e,
    clear: 0x24392e,
    water: 0x4a7a58,
    tree: 0x5d7a34,
    sun: 0xffe6b8,
    sunI: 3.3,
    sunDir: [-0.7, 0.75, -0.3],
    sky: 0xd2e2cc,
    bounce: 0x6f7a48,
    hemiI: 1.15,
    mini: [118, 132, 74],
    miniRock: [58, 62, 46],
  },
  viola: {
    style: 'cenere',
    ground: 0xc9a6ff,
    rock: 0xa88cd8,
    cliff: 0x33234f,
    sea: 0x1f3a5c,
    clear: 0x16243f,
    water: 0x28c8b8,
    tree: 0xd8569a,
    sun: 0xffd6ec,
    sunI: 3.7,
    sunDir: [-0.6, 0.8, -0.45],
    sky: 0xcfd0ff,
    bounce: 0x7a5aa8,
    hemiI: 1.25,
    mini: [138, 112, 170],
    miniRock: [58, 42, 84],
  },
  autunno: {
    style: 'erba',
    ground: 0xffd08a,
    rock: 0xd8c8b4,
    cliff: 0x5c4028,
    sea: 0x3a6f86,
    clear: 0x28505f,
    water: 0x3f8fae,
    tree: 0xd87a2c,
    sun: 0xffe0b0,
    sunI: 3.8,
    sunDir: [-0.65, 0.8, -0.35],
    sky: 0xe4e8f4,
    bounce: 0xa87a48,
    hemiI: 1.05,
    mini: [168, 146, 74],
    miniRock: [82, 66, 50],
  },
};

const GRID = {
  // 3 per 3, basi agli angoli
  tre: 'A a b/c m d/e f B',
  // 3 per 3, basi al centro dei lati
  croce: 'a A b/c m d/e B f',
  // 3 per 4
  alta: 'a A b/c k d/e l f/g B h',
  quattro: 'A a b c/d e f g/h i j k/l m n B',
  cinque: 'A a b c d/e f g h i/j k m n o/p q r s t/u v w x B',
  // quattro basi agli angoli
  cinque4: 'A a b c B/e f g h i/j k m n o/p q r s t/D v w x C',
  sei4: 'A a b c d B/e f g h i j/k l m n o p/q r s t u v/w x y z 0 1/D 2 3 4 5 C',
};
// anelli attorno al centro: [lettere, distanza dal centro]
const RING = {
  tris: [['m', 0], ['ghijkl', 0.25], ['AabBcdCef', 0.45]],
  triplo: [['m', 0], ['ghijklnop', 0.27], ['AabcBdefCqrs', 0.46]],
};
const KIND = { '#': ROCK, '%': WOOD, '~': WATER };
function plan(where, turns, links, ore, opts = {}) {
  const zones = [],
    id = {};
  const add = (c, u, v) => {
    id[c] = zones.length;
    zones.push({ c, u, v });
  };
  if (RING[where])
    for (const [cs, r] of RING[where])
      [...cs].forEach((c, i) => {
        const a = Math.PI / 2 + (i / cs.length) * Math.PI * 2;
        add(c, 0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a));
      });
  else
    (GRID[where] || where).split('/').forEach((row, y, rows) => {
      const n = row.length;
      [...row].forEach((c, x) => c !== ' ' && add(c, (x / 2 + 0.5) / ((n + 1) / 2), (y + 0.5) / rows.length));
    });
  // la zona che si trova dove finisce questa dopo un giro
  const turn = (k, n) => {
    const a = (n * 2 * Math.PI) / turns,
      x = zones[k].u - 0.5,
      y = zones[k].v - 0.5,
      u = 0.5 + x * Math.cos(a) - y * Math.sin(a),
      v = 0.5 + x * Math.sin(a) + y * Math.cos(a);
    return zones.reduce((b, z, i) => (Math.hypot(z.u - u, z.v - v) < Math.hypot(zones[b].u - u, zones[b].v - v) ? i : b), 0);
  };
  const L = {},
    full = {},
    ores = [],
    at = (c) => {
      if (id[c] === undefined) throw new Error('zona sconosciuta: ' + c);
      return id[c];
    };
  for (const w of links.split(/\s+/)) {
    if (w.length === 2) {
      for (let n = 0; n < turns; n++) full[turn(at(w[0]), n)] = KIND[w[1]];
      continue;
    }
    const s = w[1],
      q = { kind: s === '=' ? WATER : KIND[s], pass: !KIND[s], open: s === ':', w: { '+': 5, "'": 2.1 }[s], name: w };
    for (let n = 0; n < turns; n++) {
      const a = turn(at(w[0]), n),
        b = turn(at(w[2]), n);
      L[Math.min(a, b) * 100 + Math.max(a, b)] = { ...q };
    }
  }
  for (const w of ore.split(/\s+/)) {
    const seen = new Set();
    for (let n = 0; n < turns; n++) seen.add(turn(at(w[0]), n));
    for (const z of seen) ores.push({ z, g: w[0], amt: Math.round(parseFloat(w.slice(1)) * 1000), may: w.endsWith('?') });
  }
  // le zone si spostano un po', sempre nello stesso modo: il disegno resta leggibile ma non sembra una scacchiera
  let q = (opts.seme || 1) * 7919;
  const rnd = () => ((q = (q * 48271) % 2147483647) / 2147483647 - 0.5) * 2,
    k = (opts.mosso ?? (RING[where] ? 0.09 : 0.2)) / Math.sqrt(zones.length);
  for (const z of zones) {
    z.u += rnd() * k;
    z.v += rnd() * k;
  }
  return { ...opts, piano: { zones, homes: 'ABCD'.split('').filter((c) => id[c] !== undefined).map(at), links: L, ore: ores, full, wall: opts.muro || ROCK, high: turnAll(opts.alture || '', turns, turn, at) } };
}
const turnAll = (cs, turns, turn, at) => [...new Set([...cs].flatMap((c) => [...Array(turns).keys()].map((n) => turn(at(c), n))))];
const M = (name, size, look, gen) => ({ name, size, look: { ...L[look], theme: look }, gen });

// mappe grandi: hanno anche fango e boscaglia (zone.js)
const G = (...a) => ({ ...M(...a), zone: true });

export const MORE_MAPS = {
  // ======================== 4-10: una lezione per mappa
  // Due ponti alle estremità: ognuno ha una testa di ponte vicina a casa e una lontana. Chi tiene il suo ponte può attaccare dall'altro.
  fiume: M('Il fiume', 76, 'prato', plan('A a b/ c d /e f B', 2, 'A:a A+c c-e a=b c~d a~d c~a', 'a2.2 e4 c1.6?', { seme: 4 })),
  // Tre strade parallele: ai lati larghe e lunghe, in mezzo corta, ricca e strettissima. La gola centrale si difende con poco.
  boschi: M('Boschi vecchi', 78, 'autunno', plan('a b c/A m B/d e f', 2, "A+a A+d a-b d-e A'm b'm", 'm4.5 b2.6 a2', { seme: 5, muro: WOOD })),
  // Un'altura al centro con la miniera più ricca: da lassù si vede e si spara lontano. Chi la prende per primo controlla le quattro strade.
  rocca: M('La rocca', 78, 'sabbia', plan('tre', 2, 'A:a A:c a-b c-e a+m c+m', 'm4.5 b3 a1.8', { seme: 6, alture: 'm' })),
  // Una strada ad anello fra le montagne: si può arrivare da due lati, e in mezzo c'è una scorciatoia di gole. Chi scala taglia tutto.
  passo: M('Passo innevato', 80, 'neve', plan('tre', 2, "A-a A-c a-b c'e a'm", 'b4 m3 a2', { seme: 7 })),
  // Acqua dappertutto: a piedi quattro ponti per lato, in volo una linea dritta. L'isola in mezzo è la più ricca e la più scoperta.
  laguna: M('Laguna', 82, 'sabbia', plan('croce', 2, 'A:a A:b a=c b=d c=m', 'm4.5 c2.8 a2 b1.8?', { seme: 8, muro: WATER, sassi: [WOOD, WATER] })),
  // Un'isola nella lava con due soli ponti, e due lunghi giri attorno. Tenere l'isola vuol dire chiudere la strada corta.
  cenere: M('Campi di cenere', 82, 'vulcano', plan('tre', 2, 'A+a A+c a-b c-e c=m a~m', 'm5 b3 a1.8', { seme: 9 })),
  // Una sola strada a serpentina con un isolotto in mezzo: il collo di bottiglia perfetto. Chi non vuole passarci deve volare o nuotare.
  rive: M('Le due rive', 84, 'prato', plan('croce', 2, 'A+a A+b a-c c=m c~e A~m', 'm3.5 b3.5 a1.8 c2?', { seme: 10, alture: 'm' })),
  // ======================== 11-20: più strade, più scelte
  // Tre alture in fila tagliano la mappa: ognuna domina un passaggio e ha la sua miniera.
  gradini: M('I gradini', 86, 'autunno', plan('tre', 2, 'A:a A:c a:b c:e a+m c+m', 'b4 m3.5 a1.8', { seme: 11, mosso: 0.1, alture: 'mb' })),
  // Tante passerelle fra canneti e stagni: nessuna strada è dritta, ma ce n'è sempre un'altra.
  palude: M('La palude', 88, 'palude', plan('A a b c/ d e f /g h i B', 2, "A+a A-d a-b b-c d-g b=e d'e e~a", 'c3 b2 e4 a1.6?', { seme: 12, muro: WOOD, sassi: [WATER, WOOD] })),
  // Isole unite da ponti: ogni miniera in più è un ponte in più da difendere.
  arcipelago: M('Arcipelago', 90, 'sabbia', plan('tre', 2, 'A=a A=c a=b c=e a=m', 'b3.5 m3 a2 c1.8', { seme: 13, muro: WATER })),
  // Un muro taglia in due la mappa: le porte sono solo ai lati, strette. Dietro il muro, al centro, le miniere sicure.
  ghiaccio: M('Muraglia di ghiaccio', 92, 'neve', plan('alta', 2, "A:a A:b a-c b-d c+k k+d c'e", 'k3.5 a2 b2 c1.8?', { seme: 14, spessore: 2.7 })),
  // Due crateri ricchissimi, con una bocca sola e una crepa che li unisce: miniera e passaggio segreto insieme.
  cratere: M('Il cratere', 94, 'vulcano', plan('alta', 2, "A+a A+b a-c b-d c-e c'k k'l d~k", 'k5 b2.4 d2? a1.8', { seme: 15 })),
  // Miniere nascoste in fondo a vicoli ciechi: facili da trovare tardi, difficili da difendere e da riprendere.
  viola: M('Foresta viola', 96, 'viola', plan('quattro', 2, "A+a A-d a-b b-f f-j d-h h-i b'c", 'c4 e3 f2 d1.6', { seme: 16, muro: WOOD })),
  // Quattro lingue di terra: si avanza a zigzag, da un ponte all'altro. Ogni lingua presa accorcia la strada del nemico.
  delta: M('Il delta', 98, 'palude', plan('quattro', 2, 'A+d d+h h-l a+e e-i i+m A=a l=m e=f', 'l3.5 m2.2 h2 e2.2?', { seme: 17, muro: WATER })),
  // Due ponti, ciascuno sotto il tiro di un altopiano. Prima si prende l'altura, poi si passa.
  gemelli: M('Altipiani gemelli', 100, 'prato', plan('quattro', 2, 'A+a A:d a-b b+c d:e e:f f:g a-e b:f c-g e=i d~h', 'f3.2 c3.5 d1.8 a1.6', { seme: 18, alture: 'f' })),
  // Montagne e due ponti agli estremi: ogni attacco è un viaggio, e chi parte lascia la casa scoperta.
  tempesta: M('Tempesta bianca', 102, 'neve', plan('quattro', 2, "A+d d-e e'a d'h h-i i'm h+l a=b e~f", 'l3.5 e2 a2.4 i2?', { seme: 19 })),
  // Un nucleo aperto e ricco chiuso in un anello di strade: chi sta dentro raggiunge tutto, ma ha quattro porte da guardare.
  pianeta: M('Il cuore del pianeta', 104, 'viola', plan('quattro', 2, "A+a A+d a-b b+c c-g d-h e:f f:j d-e b'f", 'f3.5 c4 a2 h2?', { seme: 20 })),
  // ======================== 21-30: tre basi
  // Tre territori divisi dai fiumi, e un giro di isole in mezzo: ogni vicino ha due ponti per arrivare.
  trefiumi: M('Tre fiumi', 104, 'prato', plan('tris', 3, 'A:a A:f A-g a=b g=h h=i g=m', 'h3 a2.2 f1.8 m4', { seme: 21, muro: WATER })),
  // Fra una base e l'altra c'è una gola sola; l'altura al centro vede tutte e tre.
  valichi: M('I tre valichi', 106, 'autunno', plan('tris', 3, "A:a A:f A+g a'b g-h h-i g'm", 'h3.4 a2 f1.8 m3', { seme: 22, alture: 'm' })),
  // Tre alture a corona attorno al centro: ognuna sta fra due basi e serve a entrambe.
  corona: M('La corona', 108, 'sabbia', plan('tris', 3, 'A+a A+f A-g a-b g:h h:i h+m', 'h3.2 m4 a2', { seme: 23, mosso: 0.04, alture: 'h' })),
  // Un lago al centro: tutti girano sulle stesse due rive, una esterna e una interna.
  anello: M('Il lago ad anello', 110, 'palude', plan('tris', 3, "m~ A+a A+f a-b A-g g-h h'i a'h", 'h3 a2 b2? f1.6', { seme: 24, muro: WOOD, sassi: [WATER, WOOD] })),
  // Bosco fitto: solo sentieri. Il centro si raggiunge da tre radure, mai direttamente da casa.
  fitta: M('Bosco fitto', 112, 'autunno', plan('tris', 3, "A-a A-f a'b A'g g-h h'm b-h", 'b2.4 h3 m4 a1.8', { seme: 25, muro: WOOD })),
  // La lava isola ogni base: si esce da un ponte o dal retro. Al centro, sulle alture, c'è metà del cobalto.
  fucine: M('Le fucine', 114, 'vulcano', plan('tris', 3, 'A+a A-f A=g g=h h=i h:m a=b', 'm5 h2.6 a2 f1.8', { seme: 26, alture: 'h', muro: WATER })),
  // Ogni base ha davanti un bastione naturale: perderlo vuol dire avere i cannoni sopra casa.
  ghiacciai: M('Ghiacciai', 116, 'neve', plan('tris', 3, "A:g A+a A+f a'b g+h h+i h'm", 'h3 m3.5 a2 g1.8', { seme: 27, mosso: 0.05, alture: 'g', spessore: 2.5 })),
  // Primo vero labirinto: due anelli che non si parlano quasi mai. Verso un vicino si passa dentro, verso l'altro fuori.
  labirinto: M('Labirinto viola', 118, 'viola', plan('triplo', 3, "A+a A-s a-h h-i i'b i-j A'g g'm", 'b3.5 m4.5 i2 s1.8 a1.6', { seme: 28 })),
  // Isole: casa e una miniera, poi solo ponti.
  isole: M('Le tre isole', 120, 'sabbia', plan('tris', 3, 'A:a A=f A=g g=m a=h h=b', 'f3 h2.6 m4 a2', { seme: 29, muro: WATER })),
  // Due anelli di roccia con un solo ponte per lato sulla lava: contro due alleati bisogna chiudere una porta alla volta.
  ultimo: M('L’ultima fortezza', 122, 'vulcano', plan('triplo', 3, "A+a A-s a-b b=c A-g g-h h-i g=m b'h", 'm5 b3 h2 a2 s1.6', { seme: 30 })),
  // ======================== 31-40: quattro basi, alleati, labirinti
  // La strada fra alleati è larga e coperta; il fronte è una striscia fra due fiumi, con la miniera più ricca in mezzo.
  fianco: M('Fianco a fianco', 122, 'prato', plan('cinque4', 2, 'A+a a:b b:c c+B A+e B+i a-f b-g c-h f:g g:h f=k h=n e=j i=o g~m k:m j-k', 'g2.4 m5 b2 j2.4 a1.6 c1.6', { seme: 31 })),
  // Una montagna divide le due squadre: due gole e basta. In quattro ci si può dividere una gola a testa, o sfondarne una insieme.
  gole: M('Le due gole', 124, 'neve', plan('cinque4', 2, "A+a a:b b:c c+B A-e e+f f:g g:h h+i i-B b-g f'k h'n k:m j-k n-o", 'b2.4 g2.4 m4 j3 a1.6 c1.6', { seme: 32, spessore: 2.5 })),
  // Quattro basi, un'altura al centro. Attaccare un vicino vuol dire mostrare il fianco all'altro.
  corni: M('Quattro corni', 124, 'sabbia', plan('cinque4', 4, 'A+a A+e a-b b-c a-f e-f f:g g:h b-g g+m', 'm5 f2.2 b2.6 a1.6', { seme: 33, alture: 'm' })),
  // Labirinto a due: vicoli lunghi, una gola al centro e una strada alternativa per ogni angolo. Le torrette nelle svolte valgono doppio.
  dedalo: M('Il dedalo', 126, 'viola', plan('cinque', 2, "A+e e-j j'k k-f f'a a-b b-g g'm j-p p-u u'v v-q q'k c-h", 'u4 a2.4 q3 m3.5 e1.8 b2?', { seme: 34 })),
  // Città d'acqua: canali incrociati e un ponte per ogni strada. Gli alleati sono vicini ma divisi: aiutarsi costa tempo.
  canali: G('Canali incrociati', 126, 'sabbia', plan('cinque4', 2, 'A:a a=b b=c c:B A=e e=j B=i i=o a=f b=g f=g g=h c=h f=k h=n k=m j=k', 'b2.4 g2.8 m4 j2.6 a1.8 c1.8', { seme: 35, mosso: 0.15, muro: WATER })),
  // Una ruota: il bordo è lungo e sicuro, i raggi corti e stretti. Dal mozzo si arriva ovunque in poco tempo.
  ruota: G('La ruota', 126, 'autunno', plan('cinque4', 4, "A+a a-b b-c b'g g-m a'f f:g g:h", 'm5 b3 f2.4 a1.6', { seme: 36, muro: WOOD })),
  // Labirinto di lava a tre: ponti e gole alternati, e il centro che unisce tutto.
  lava: G('Dedalo di lava', 126, 'vulcano', plan('triplo', 3, "A+a A-s a'b b=c a-h h=g g-m h'i i-b", 'm4.5 b3 i2.6 a1.8 s1.6', { seme: 37 })),
  // Cinque terrazze: la battaglia si vince salendo. Ogni squadra ne ha due vicine, la quinta è di chi arriva prima.
  terrazze: G('Le terrazze', 128, 'prato', plan('cinque4', 2, 'A:a a-b b-c c:B A:e B:i a-f c-h e:f h:i f+g g+h g-m e-j i-o j+k k:m b-g', 'f2.4 h2.4 m3.5 b2.6 j2.6 a1.6 c1.6', { seme: 38, mosso: 0.12, alture: 'fhm' })),
  // Venticinque isole. Chi vola e chi nuota è a casa; gli altri devono scegliere quali ponti lasciare al nemico.
  quattroisole: G('Il mare dei quattro', 130, 'sabbia', plan('cinque4', 4, 'A=a a=b b=c a=f f=g g=m', 'b3 f2.4 m4.5 a1.8', { seme: 39, muro: WATER })),
  // Labirinto a squadre: ogni alleato ha il suo corridoio verso un nemico diverso, e una sola stanza li unisce al centro.
  granlabirinto: G('Il grande dedalo', 130, 'viola', plan('cinque4', 2, "A+a a-b b-c c+B A-e e'f f-k k'j j-p B-i b'g g-h g'm k-m", 'j3 g3 m4 b2.4 a1.6 f1.8 h1.8? c1.6', { seme: 40 })),
  // ======================== 41-50: le mappe grandi
  // Quasi solo gole: gli eserciti non passano interi. Contano la gittata, le pareti e il momento giusto.
  gelo: G('Gole di ghiaccio', 131, 'neve', plan('cinque', 2, "A+a A+e a'b b-c c'd d-i i'h h-n a-f f'g g-m e'j j-p f-k j-k", 'd4 m4 g2.4 j2.4 a1.8 h2?', { seme: 41, spessore: 2.4 })),
  // Due fiumi in croce: quattro quadranti sicuri, e tutte le ricchezze sui ponti.
  crocevia: G('Il crocevia', 132, 'prato', plan('cinque4', 4, 'A:a A:e a:f e:f a=b b=c f=g g=h g=m', 'b3 g2.4 m4.5 f1.8 a1.6', { seme: 42, muro: WATER })),
  // Una palude senza strade maestre: tante passerelle, e ogni alleato può essere tagliato fuori.
  acquitrino: G('Palude senza strade', 134, 'palude', plan('cinque4', 2, "A+a a-b b-c c+B A-e B-i e%f f-g g-h h%i b'g a-f c-h f=k k%j h=n n%o k=m e=j i=o", 'b2.4 g2.8 m4 j3 a1.6 c1.6', { seme: 43, muro: WATER, sassi: [WATER, WOOD] })),
  // Corridoi di basalto a tre: l'anello interno è spezzato, per cambiare corridoio si passa sempre da una miniera.
  basalto: G('Corridoi di basalto', 134, 'vulcano', plan('triplo', 3, "A+a A+s a-b b'c A-g g'h h-i i'b g'm h=a", 'b3 i3 m5 h2 a1.6', { seme: 44 })),
  // Quattro bracci a spirale: da casa al centro c'è una strada lunga e tranquilla, ma ognuno ha la porta sul retro del vicino.
  spirale: G('La spirale', 136, 'viola', plan('cinque4', 4, "A+a a-b b-c c-h h-n n'm c'B b'g", 'c2.6 h3 m6 a1.8 b1.8?', { seme: 45 })),
  // Due muraglie e una terra di nessuno in mezzo: prima si apre la propria porta, poi si bussa a quella degli altri.
  muraglie: G('La doppia muraglia', 138, 'neve', plan('sei4', 2, "A+a a:b b:c c:d d+B A+e e:f f:g g:h h:i i:j j+B a-f d-i b-g c-h f'l i'o k:l l:m m:n n:o o:p k+q m+s", 'b2.2 g2.4 k3 m4 a1.6 d1.6 h2.4?', { seme: 46, spessore: 2.5 })),
  // Un bosco enorme fatto di radure e sentieri: chi esplora per primo sceglie dove combattere.
  boscoeterno: G('Il bosco eterno', 140, 'autunno', plan('sei4', 4, "A+a A'e a-b b-c c'd b-g g-m g'h h-n m:n a'f", 'f3 b2 h2.6 m3.2 d2.4? a1.6', { seme: 47, muro: WOOD })),
  // Fiumi che si intrecciano: il fronte non è una linea, e ogni ponte ne protegge o ne scopre un altro.
  intreccio: G('Fiumi intrecciati', 142, 'prato', plan('sei4', 2, 'A:a a+b b=c c+d d:B A+e e:f f+g g=h h+i i:j j+B f=l i=o k+l l=m m+n n=o o+p k=q m=s', 'b2.2 h2.2 l2.6 m4 o2.6 k2 a1.6 d1.6', { seme: 48, muro: WATER })),
  // L'ultimo labirinto: due ingressi per ogni base, vicoli ciechi ricchi e un cuore aperto da dove si arriva a tutti.
  ultimodedalo: G('L’ultimo dedalo', 144, 'vulcano', plan('sei4', 4, "A+a a-b b'c c-d c-h h'g g-m a-f f'g m:n", 'd3 f2.6 h2.4 m4 a1.6', { seme: 49 })),
  // La mappa più grande: tre basi nemiche, un anello di strade e un cuore ricchissimo. Si vince scegliendo l'ordine in cui batterle.
  cuoretutto: G('Il cuore di tutto', 148, 'viola', plan('sei4', 4, "A+a a-b b-c c-d a-f f-g g-h g'm m:n d-B", 'm4.5 b2.6 g2.4 f2 a1.6', { seme: 50 })),
};

// ---------------------------------------------------------------- campo libero: ogni partita un terreno nuovo
// Il nome della mappa dice tutto: 'libera:<basi>:<grandezza>:<terreno>:<paesaggio>:<seme>'. Così basta quello per
// salvarla, riprenderla o farla uguale su un altro telefono.
export const FREE = {
  sizes: { piccola: { name: 'Piccola', n: [80, 96, 110] }, media: { name: 'Media', n: [96, 114, 128] }, grande: { name: 'Grande', n: [114, 130, 146] } },
  lands: {
    pianura: { name: 'Pianura', text: 'Pochi ostacoli e strade larghe', d: 24, def: { varchi: 0.6, aperto: 0.6, muro: [ROCK, WOOD], alture: 1 } },
    fiumi: { name: 'Fiumi', text: 'Rive, ponti e poche strade asciutte', d: 22, def: { acqua: 1, varchi: 0.35, aperto: 0.4, muro: [ROCK, WOOD] } },
    montagne: { name: 'Montagne', text: 'Creste, valichi stretti e alture', d: 21, def: { varchi: 0.25, aperto: 0.1, muro: [ROCK], alture: 3 } },
    isole: { name: 'Isole', text: 'Quasi solo ponti', d: 24, def: { acqua: 2, varchi: 0.3, aperto: 0.5, muro: [ROCK] } },
    labirinto: { name: 'Labirinto', text: 'Corridoi, vicoli ciechi e svolte', d: 20.5, def: { varchi: 0.14, aperto: 0, muro: [ROCK, ROCK, WOOD, WATER] } },
  },
  looks: { prato: 'Prato', sabbia: 'Deserto', neve: 'Neve', autunno: 'Autunno', palude: 'Palude', vulcano: 'Vulcano', viola: 'Alieno' },
};
export function freeMap(id) {
  const [, t, size, land, look, seed] = id.split(':'),
    T = Math.min(4, Math.max(2, +t | 0)),
    S = FREE.sizes[size] || FREE.sizes.media,
    F = FREE.lands[land] || FREE.lands.pianura,
    n = S.n[T - 2],
    zone = Math.max(T * 3, Math.round(((n - 10) / F.d) ** 2)),
    w = F.def.acqua || 0;
  return M('Campo libero', n, L[look] ? look : 'prato', {
    ...F.def,
    libera: true,
    seme: (+seed | 0) % 1000003,
    basi: T,
    zone,
    gruppi: w === 2 ? Math.min(zone, T * 2) : w ? T : 1,
    ponti: w === 2 ? T * 2 + 1 : w ? T + 1 : 0,
    miniere: Math.round(zone * 0.62),
    giro: 1.1,
    lontane: T > 3 ? 0.4 : T > 2 ? 0.45 : 0.5,
  });
}
