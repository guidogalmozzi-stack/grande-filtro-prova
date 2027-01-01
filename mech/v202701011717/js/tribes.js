// Progetto Mech - le tribù avversarie: ognuna ha uno stile suo.
// Lo stile cambia che cosa fa l'avversario (quando attacca, che mech e che torri preferisce), mai le sue
// risorse, i prezzi o le regole: quelli sono uguali per tutti.
//   tree: le quattro scelte nei due alberi (arma e base), nell'ordine in cui le fa; ends: le evoluzioni finali; tur: preferenze per le torri
//   mod(P, s): ritocca i parametri di abilità; air: vola prima di tutto il resto; turUp: come migliora le torri; adapt: impara dallo stile del giocatore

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
    tree: ['corsa', 'cannone', 'turbo', 'perforante'],
    ends: ['composito', 'uranio'],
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
    text: 'Occupano le miniere, piantano una torre accanto a ognuna e aspettano. Escono solo quando sono pronte: lente, corazzate e in venti.',
    color: 0xa8c42e,
    tree: ['pesante', 'cannone', 'fortezza', 'esplosivo'],
    ends: ['colosso', 'onda'],
    turUp: ['corazza', 'gittata', 'grappolo'],
    mod(P, s) {
      // prima si allarga, poi finisce i potenziamenti, poi fa i mech: attacca solo con l'esercito al completo
      P.settle = P.fort = true;
      P.maxRefs = R(2 + 4 * s);
      P.expand = P.scout = true;
      P.harv = 2;
      P.armyMax = 20;
      P.research = 4;
      P.factories = s < 0.6 ? 2 : s < 0.9 ? 3 : 4;
      P.firstAttack = P.pause = 0;
      P.labT = 90;
      P.turrets = P.maxRefs + 2;
      P.turretT = 60;
      P.turretLv = Math.max(2, P.turretLv);
    },
  },
  lame: {
    name: 'Clan delle Lame',
    tag: 'Combattono corpo a corpo',
    text: 'Niente armi da fuoco: si radunano in tanti, poi corrono tutti insieme verso il cuore della base. Vanno fermati prima che arrivino.',
    color: 0xf0263c,
    tree: ['lame', 'medio', 'balzo', 'assalto'],
    ends: ['dilania', 'ariete'],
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
    tur: { torretta: 1, lanciamissili: 1 },
    air: true,
    tree: ['volante', 'cannone', 'bombardiere', 'esplosivo'],
    ends: ['incrociatore', 'automatico'],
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
    tur: { torretta: 0.4, lanciamissili: 3 },
    tree: ['missili', 'medio', 'assedio', 'blindata'],
    ends: ['balistico', 'meccanico'],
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
    tree: ['laser', 'medio', 'elettrico', 'blindata'],
    ends: ['fulmine', 'bastione'],
    mod(P) {
      P.expand = true;
      P.settle = P.scout = true;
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
    text: 'Non cercano la battaglia: le loro macchine a zampe scavalcano le pareti e colpiscono miniere e raccoglitori lontani dalla base.',
    color: 0x9a7bff,
    tree: ['zampe', 'laser', 'ragno', 'raggio'],
    ends: ['tarantola', 'fusione'],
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
