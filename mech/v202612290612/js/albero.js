// Progetto Mech - l'albero dei potenziamenti: solo dati e conti, nessuna grafica.
// Ogni ricerca si compra in un laboratorio e vale per tutta la partita: non si torna indietro.
// I mech già costruiti restano com'erano; quelli costruiti dopo seguono l'albero.
//   g: ramo (telaio oppure un'arma); step: gradino; line: strada a cui appartiene
//   Sullo stesso gradino si prende una strada sola. need: ricerche da avere prima.
//   effetti sul mech: hp, speed (moltiplicatori), cost (in più), costK (moltiplicatore)
//   effetti sull'arma: dmg, cd (moltiplicatori), range (in più), splash [raggio, quota del danno], vs {classe: moltiplicatore}, run

const R = (g, step, line, name, cost, time, pro, con, fx, need) => ({ g, step, line, name, cost, time, pro, con, fx: fx || {}, need: need || [] });
export const RESEARCH = {
  // telaio: la prima scelta decide che cosa esce dalle fabbriche da lì in poi
  agile: R('telaio', 1, 'agile', 'Branco', 150, 25, 'Leggeri e medi: più veloci, costano il 15% in meno', 'Mai più pesanti né volanti. Limite 24 mech', { costK: 0.85, speed: 1.1 }),
  pesante: R('telaio', 1, 'pesante', 'Colossi', 200, 30, 'Tutti pesanti: tantissima corazza', 'Lenti, solo a terra. Limite 15 mech'),
  volante: R('telaio', 1, 'volante', 'Stormo', 200, 30, 'Tutti volanti: passano sopra a tutto', 'Non portano lame, poca corazza. Limite 20 mech'),
  corazza: R('telaio', 2, 'corazza', 'Corazza', 150, 25, 'Corazza +25%', 'Velocità -12%, +20 a mech', { hp: 1.25, speed: 0.88, cost: 20 }, ['telaio1']),
  motori: R('telaio', 2, 'motori', 'Motori', 150, 25, 'Velocità +25%', 'Corazza -4%, +10 a mech', { hp: 0.96, speed: 1.25, cost: 10 }, ['telaio1']),
  corazza2: R('telaio', 3, 'corazza', 'Corazza II', 220, 30, 'Corazza ancora +15%', 'Velocità -8%, +20 a mech', { hp: 1.15, speed: 0.92, cost: 20 }, ['corazza']),
  motori2: R('telaio', 3, 'motori', 'Motori II', 220, 30, 'Velocità +12%, corazza +12%', '+15 a mech', { hp: 1.12, speed: 1.12, cost: 15 }, ['motori']),
  // mitragliatrice
  canna: R('mitra', 1, 'canna', 'Canna lunga', 100, 20, 'Gittata +1,5, danni +12%', '+15 a mech', { range: 1.5, dmg: 1.12, cost: 15 }),
  raffica: R('mitra', 1, 'raffica', 'Raffica', 100, 20, 'Spara il 43% più in fretta', 'Gittata -0,3, +15 a mech', { cd: 0.7, range: -0.3, cost: 15 }),
  canna2: R('mitra', 2, 'canna', 'Canna lunga II', 150, 28, 'Gittata +1, danni +10%', '+15 a mech', { range: 1, dmg: 1.1, cost: 15 }, ['canna']),
  raffica2: R('mitra', 2, 'raffica', 'Raffica II', 150, 28, 'Spara il 28% più in fretta, danni +10%', '+15 a mech', { cd: 0.78, dmg: 1.1, cost: 15 }, ['raffica']),
  // laser
  lente: R('laser', 1, 'lente', 'Lente', 100, 20, 'Gittata +1,3', '+15 a mech', { range: 1.3, cost: 15 }),
  sovra: R('laser', 1, 'sovra', 'Sovraccarico', 100, 20, 'Danni +55%', 'Spara il 17% più piano, +15 a mech', { dmg: 1.55, cd: 1.2, cost: 15 }),
  lente2: R('laser', 2, 'lente', 'Lente II', 150, 28, 'Gittata +1, danni +20%', '+15 a mech', { range: 1, dmg: 1.2, cost: 15 }, ['lente']),
  sovra2: R('laser', 2, 'sovra', 'Sovraccarico II', 150, 28, 'Danni ancora +30%', 'Spara il 9% più piano, +15 a mech', { dmg: 1.3, cd: 1.1, cost: 15 }, ['sovra']),
  // cannone
  esplosivo: R('cannone', 1, 'esplosivo', 'Esplosivo', 100, 20, 'Danni ad area: colpisce anche i vicini', 'Spara il 23% più piano, +20 a mech', { splash: [1.4, 0.35], cd: 1.3, cost: 20 }),
  perforante: R('cannone', 1, 'perforante', 'Perforante', 100, 20, 'Danni +20%, +40% a pesanti ed edifici', '+15 a mech', { dmg: 1.2, vs: { 2: 1.17, 3: 1.17 }, cost: 15 }),
  esplosivo2: R('cannone', 2, 'esplosivo', 'Esplosivo II', 150, 28, 'Area più larga e più forte', '+15 a mech', { splash: [1.8, 0.42], cost: 15 }, ['esplosivo']),
  perforante2: R('cannone', 2, 'perforante', 'Perforante II', 150, 28, 'Danni ancora +25%, gittata +0,7', '+15 a mech', { dmg: 1.25, range: 0.7, cost: 15 }, ['perforante']),
  // missili: prima vanno sbloccati
  missili: R('missili', 1, 'missili', 'Missili', 100, 20, 'Sblocca i missili, che colpiscono da lontano', 'Deboli contro i leggeri, sparano piano'),
  grappolo: R('missili', 2, 'grappolo', 'Grappolo', 100, 20, 'Danni ad area: colpisce anche i vicini', 'Danno del colpo -32%, +20 a mech', { splash: [1.4, 0.28], dmg: 0.68, cost: 20 }, ['missili']),
  lungo: R('missili', 2, 'lungo', 'Lungo raggio', 100, 20, 'Gittata +1,5, danni +25%', 'Spara l’11% più piano, +15 a mech', { range: 1.5, cd: 1.12, dmg: 1.25, cost: 15 }, ['missili']),
  grappolo2: R('missili', 3, 'grappolo', 'Grappolo II', 150, 28, 'Area più larga e più forte', '+15 a mech', { splash: [1.7, 0.36], cost: 15 }, ['grappolo']),
  lungo2: R('missili', 3, 'lungo', 'Lungo raggio II', 150, 28, 'Gittata +1, danni +25%', '+15 a mech', { range: 1, dmg: 1.25, cost: 15 }, ['lungo']),
  // lame
  falce: R('lame', 1, 'falce', 'Falce', 100, 20, 'Ogni colpo prende anche i vicini', 'Colpisce il 13% più piano, +15 a mech', { splash: [1.2, 0.25], cd: 1.15, cost: 15 }),
  scatto: R('lame', 1, 'scatto', 'Scatto', 100, 20, 'Velocità +20%', '+10 a mech', { run: 1.2, cost: 10 }),
  falce2: R('lame', 2, 'falce', 'Falce II', 150, 28, 'Area più larga e più forte', '+15 a mech', { splash: [1.5, 0.35], cost: 15 }, ['falce']),
  scatto2: R('lame', 2, 'scatto', 'Scatto II', 150, 28, 'Velocità +10%, danni +20%', '+15 a mech', { run: 1.1, dmg: 1.2, cost: 15 }, ['scatto']),
};
export const SHORT = { agile: 'Tanti e veloci', pesante: 'Pochi e resistenti', volante: 'Passano ovunque' };
export const RKEYS = Object.keys(RESEARCH);
export const BRANCHES = ['telaio', 'mitra', 'laser', 'cannone', 'missili', 'lame'];
export const CHASSIS_LINES = ['agile', 'pesante', 'volante'];
// quanti mech si possono avere: pochi colossi o tanti mech piccoli
export const CAPS = { agile: 24, pesante: 15, volante: 20 };
export const chassisLine = (tech) => CHASSIS_LINES.find((k) => tech[k]) || '';

// perché una ricerca non si può fare ('' se si può); tech: quelle fatte o in corso
export function researchBlock(tech, key) {
  const r = RESEARCH[key];
  if (!r) return 'tipo';
  if (tech[key]) return 'Già ricercato';
  for (const k of RKEYS) {
    const o = RESEARCH[k];
    if (tech[k] && o.g === r.g && o.step === r.step) return 'Hai già scelto ' + o.name;
  }
  for (const n of r.need) {
    if (n === 'telaio1' ? !chassisLine(tech) : !tech[n])
      return n === 'telaio1' ? 'Prima scegli il telaio' : 'Prima serve ' + RESEARCH[n].name;
  }
  return '';
}
// ricerche che toccano un mech con questa arma
export const modsFor = (tech, wp) => RKEYS.filter((k) => tech[k] && (RESEARCH[k].g === 'telaio' || RESEARCH[k].g === wp));

// ---------------------------------------------------------------- torri: ogni torre si potenzia per conto suo, due volte
export const TURRET_UP = {
  torretta: {
    gittata: { name: 'Gittata', pro: 'Gittata +2', short: '+2', range: 2 },
    cadenza: { name: 'Cadenza', pro: 'Spara il 40% più in fretta', short: '+40%', cd: 0.71 },
    corazza: { name: 'Corazza', pro: 'Corazza +60%', short: '+60%', hp: 1.6 },
  },
  lanciamissili: {
    gittata: { name: 'Gittata', pro: 'Gittata +2', short: '+2', range: 2 },
    cadenza: { name: 'Cadenza', pro: 'Spara il 40% più in fretta', short: '+40%', cd: 0.71 },
    grappolo: { name: 'Grappolo', pro: 'Danni ad area', short: 'Area', splash: [1.2, 0.3] }, // si somma: la seconda volta l'area cresce
  },
};
// in più, a ogni potenziamento qualunque sia
export const TURRET_STEP = { dmg: 1.2, hp: 1.2 };
