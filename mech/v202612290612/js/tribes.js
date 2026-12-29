// Progetto Mech - le tribù avversarie: ognuna ha uno stile suo.
// Lo stile cambia che cosa fa l'avversario (quando attacca, che mech e che torri preferisce), mai le sue
// risorse, i prezzi o le regole: quelli sono uguali per tutti.
//   ch, wp: preferenze per struttura e arma (1 = neutro); tur: preferenze per le torri
//   mod(P, s): ritocca i parametri di abilità; air: vola prima di tutto il resto; tree: strada nell'albero dei potenziamenti; turUp: come migliora le torri; adapt: impara dallo stile del giocatore

const R = Math.round;
export const TRIBES = {
  frontiera: {
    name: 'Guardia di frontiera',
    tag: 'Senza uno stile preciso',
    text: 'Pattuglie senza un vero stile: un po’ di tutto, senza esagerare in niente.',
    color: 0xff5a48,
  },
  vespe: {
    name: 'Le Vespe',
    tag: 'Attaccano prestissimo',
    text: 'Piccole, veloci e impazienti. Chi le ha incontrate racconta di attacchi già nei primi minuti, e mai uno solo.',
    color: 0xffe02e,
    ch: { leggero: 3, medio: 0.8, pesante: 0.25 },
    wp: { mitra: 2, laser: 1.3, lame: 1 },
    sig: [['leggero', 'mitra'], ['leggero', 'laser'], ['leggero', 'lame']],
    tree: ['agile', 'sovra', 'motori', 'sovra2', 'motori2', 'raffica', 'raffica2'],
    turUp: ['cadenza'],
    mod(P) {
      P.firstAttack *= 0.5;
      P.wave0 = Math.max(2, R(P.wave0 * 0.8));
      P.pause *= 0.5;
      P.prodGap *= 0.55;
      P.labT *= 1.6;
            P.turrets = Math.min(P.turrets, 1);
      P.smart *= 0.7;
    },
  },
  testuggini: {
    name: 'Le Testuggini',
    tag: 'Difese formidabili',
    text: 'Si chiudono dietro le torri e aspettano. Quando escono sono lente, corazzate e tante.',
    color: 0xa8c42e,
    ch: { leggero: 0.25, medio: 1, pesante: 3 },
    wp: { cannone: 2, missili: 1.6, mitra: 0.6 },
    sig: [['pesante', 'cannone'], ['pesante', 'missili'], ['pesante', 'laser']],
    tree: ['pesante', 'esplosivo', 'corazza', 'missili', 'corazza2', 'esplosivo2', 'grappolo', 'grappolo2'],
    turUp: ['corazza', 'gittata', 'grappolo'],
    mod(P, s) {
      P.firstAttack *= 1.25;
      P.wave0 = Math.max(3, R(P.wave0 * 1.4));
      P.pause *= 1.4;
      P.labT *= 0.75;
      P.turrets += 2;
      P.turretT = 120;
      P.turretLv = Math.max(2, P.turretLv);
    },
  },
  lame: {
    name: 'Clan delle Lame',
    tag: 'Combattono corpo a corpo',
    text: 'Niente armi da fuoco: si radunano in tanti, poi corrono tutti insieme verso il cuore della base. Vanno fermati prima che arrivino.',
    color: 0xf0263c,
    ch: { leggero: 1.2, medio: 1.8, pesante: 1.2 },
    wp: { lame: 6, mitra: 0.7, laser: 0.7, cannone: 0.7, missili: 0.4 },
    sig: [['medio', 'lame'], ['medio', 'lame'], ['pesante', 'lame'], ['leggero', 'lame']],
    tree: ['scatto', 'agile', 'corazza', 'scatto2', 'corazza2'],
    mod(P, s) {
      P.mass = true; // un solo assalto enorme, dritto al centro di comando
      P.armyMax = Math.min(20, P.armyMax + 4);
      P.waveMax = P.armyMax - 1;
      P.wave0 = Math.min(P.waveMax, R(5 + 6 * s));
      P.waveInc = 4; // ogni assalto è più grande del precedente
      P.firstAttack *= 0.7;
      P.prodGap *= 0.5;
      P.factories += 1;
      P.stage = true;
    },
  },
  falchi: {
    name: 'I Falchi',
    tag: 'Volano sopra gli ostacoli',
    text: 'Fiumi e montagne non li fermano: le loro macchine volano, e arrivano da dove nessuno le aspetta.',
    color: 0xff8a1f,
    ch: { leggero: 0.9, medio: 0.7, pesante: 0.3, volante: 2.5 },
    wp: { laser: 1.4, missili: 1.6, lame: 0.2 },
    tur: { torretta: 1, lanciamissili: 1 },
    air: true,
    sig: [['volante', 'cannone'], ['volante', 'cannone'], ['volante', 'laser'], ['volante', 'missili']],
    tree: ['volante', 'corazza', 'esplosivo', 'esplosivo2', 'corazza2', 'missili', 'grappolo', 'sovra'],
    mod(P, s) {
      P.labT = Math.min(P.labT, 75);
      P.prodGap *= 0.7;
      P.airRaid = true; // piomba sulle miniere, saltando le difese
      if (P.retreat) P.retreat = 0.8; // colpisce e scappa
      P.wave0 = R(3 + 3 * s);
      P.pause *= 0.4;
      P.factories += 1;
      P.focus = true;
      P.prongs = true;
    },
  },
  occhi: {
    name: 'Occhi Lunghi',
    tag: 'Colpiscono da lontanissimo',
    text: 'Tiratori pazienti. Colpiscono da lontano e proteggono i loro missili: farsi trovare allo scoperto è un errore.',
    color: 0xff7ab8,
    ch: { leggero: 0.7, medio: 1.6, pesante: 1 },
    wp: { missili: 5, laser: 1.3, mitra: 0.5, lame: 0.1 },
    sig: [['medio', 'missili'], ['medio', 'missili'], ['pesante', 'missili']],
    tur: { torretta: 0.4, lanciamissili: 3 },
    tree: ['missili', 'lungo', 'agile', 'lungo2', 'corazza', 'corazza2'],
    turUp: ['gittata'],
    mod(P) {
      P.labT *= 0.6;
      P.turrets += 1;
    },
  },
  mercanti: {
    name: 'I Mercanti',
    tag: 'Si arricchiscono in fretta',
    text: 'Pensano prima agli affari: miniere ovunque e pochi soldati. Ma con il tempo la loro ricchezza diventa un esercito.',
    color: 0x2fd07a,
    ch: { medio: 1.8 },
    tree: ['agile', 'sovra', 'corazza', 'sovra2', 'corazza2', 'perforante', 'perforante2'],
    sig: [['medio', 'laser'], ['medio', 'laser'], ['medio', 'cannone']],
    mod(P) {
      P.expand = true;
      P.expandT *= 0.75;
      P.maxRefs += 1;
      P.harv = 2;
      P.firstAttack *= 1.35;
      P.factories += 1;
      P.pause *= 0.8;
    },
  },
  ombre: {
    name: 'Le Ombre',
    tag: 'Colpiscono alle spalle',
    text: 'Non cercano la battaglia: evitano i mech e colpiscono miniere e raccoglitori lontani dalla base.',
    color: 0x9a7bff,
    ch: { leggero: 2.4, medio: 1.2, pesante: 0.3, volante: 1.5 },
    wp: { laser: 1.6, mitra: 1.4, lame: 1.2 },
    sig: [['leggero', 'laser'], ['leggero', 'laser'], ['medio', 'laser'], ['leggero', 'mitra']],
    tree: ['agile', 'lente', 'corazza', 'lente2', 'corazza2', 'raffica', 'raffica2'],
    mod(P) {
      P.prongs = true;
      P.raiders = 0.5; // parte di ogni ondata mandata contro le miniere
      P.firstAttack *= 0.75;
      P.pause *= 0.7;
    },
  },
  specchio: {
    name: 'Lo Specchio',
    tag: 'Impara da te',
    text: 'Nessuno sa come combatta davvero: studia l’avversario e cambia. Fare sempre la stessa cosa è il modo migliore per perdere.',
    color: 0xf04bff,
    adapt: true,
    mod(P) {
      P.expand = true;
      P.expandT *= 0.7;
      P.maxRefs += 2;
      P.factories += 1;
      P.pause *= 0.4;
      P.raiders = 0.3;
    },
  },
};
export const tribeOf = (k) => TRIBES[k] || TRIBES.frontiera;
