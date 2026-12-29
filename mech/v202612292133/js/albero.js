// Progetto Mech - i due alberi dei potenziamenti: solo dati e conti, nessuna grafica.
// Un albero per l'arma, uno per il telaio. Tutti partono dal centro: mitra e gomme leggere.
// In ogni albero si prende un ramo (step 1) e poi una sua specializzazione (step 2): le altre strade si chiudono.
// Ogni squadra produce UN SOLO modello di mech, quello scelto nei due alberi; i mech già costruiti restano com'erano.
//   g: 'a' arma, 'v' telaio; up: ramo da cui parte una specializzazione
//   effetti (fx): hp, speed, dmg, cd (moltiplicatori), cost, range (in più), splash [raggio, quota], vs {classe: moltiplicatore},
//   chain [distanza, quota, rimbalzi], dash (scatto finale), mob (dove passa: vedi MOB in sim.js)

const main = (g, name, cost, time, pro, con) => ({ g, step: 1, up: '', name, cost, time, pro, con, fx: {} });
const tip = (up, name, cost, time, fx, pro, con) => ({ g: '', step: 2, up, name, cost, time, pro, con, fx });
export const RESEARCH = {
  // ---- arma
  lame: main('a', 'Lame', 150, 22, ['Corpo a corpo: il danno più alto', 'Il mech corre di più'], ['Devono arrivare a contatto', 'Fanno poco a chi vola']),
  supermitra: main('a', 'Super mitra', 150, 22, ['Più colpi e più danno', 'Il migliore contro i telai leggeri'], ['Gittata corta', 'Debole contro gli edifici']),
  laser: main('a', 'Laser', 150, 22, ['Fuoco continuo, senza pause', 'Forte contro i telai medi'], ['Debole contro pesanti ed edifici']),
  cannone: main('a', 'Cannone', 150, 22, ['Molto più danno a edifici e pesanti'], ['Spara lento', 'Rende poco contro i leggeri']),
  missili: main('a', 'Missili', 150, 22, ['Colpiscono per primi, da lontano'], ['Ricarica lunga', 'Deboli contro i telai leggeri']),
  balzo: tip('lame', 'Balzo', 200, 28, { dash: true, cost: 25 }, ['Copre l’ultimo tratto con uno scatto'], ['Un bersaglio alla volta']),
  falce: tip('lame', 'Falce', 200, 28, { splash: [1.3, 0.28], cd: 1.18, cost: 25 }, ['Ogni colpo prende tutti i vicini'], ['Colpisce più piano']),
  rotanti: tip('supermitra', 'Rotanti', 200, 28, { cd: 0.68, cost: 25 }, ['Frequenza di fuoco massima'], ['Gittata sempre corta']),
  canna: tip('supermitra', 'Canna lunga', 200, 28, { range: 1.8, dmg: 1.12, cost: 25 }, ['La raffica del mitra, ma da più lontano'], ['Meno danno delle rotanti']),
  raggio: tip('laser', 'Raggio lungo', 200, 28, { range: 1.8, dmg: 1.25, cost: 25 }, ['Colpisce da più lontano'], ['Un bersaglio alla volta']),
  elettrico: tip('laser', 'Elettrico', 200, 28, { chain: [3, 0.5, 2], cost: 30 }, ['Rimbalza su altri due nemici vicini', 'Danno a metà ogni salto: 100, 50, 25'], ['Contro un nemico solo è sprecato']),
  perforante: tip('cannone', 'Perforante', 200, 28, { dmg: 1.45, range: 0.8, vs: { 2: 1.1, 3: 1.1 }, cost: 30 }, ['Buca pesanti e torrette', 'Un po’ più gittata'], ['Un bersaglio alla volta']),
  esplosivo: tip('cannone', 'Esplosivo', 200, 28, { splash: [1.6, 0.36], cd: 1.12, cost: 35 }, ['Danni ad area: ferisce anche i vicini'], ['Ancora più lento a sparare']),
  assedio: tip('missili', 'Assedio', 200, 28, { range: 2.2, dmg: 1.5, cost: 35 }, ['Tira più lontano delle torrette base'], ['Resta debole contro i leggeri']),
  grappolo: tip('missili', 'Grappolo', 200, 28, { splash: [1.6, 0.33], dmg: 0.8, cost: 35 }, ['Pioggia ad area sui gruppi fitti'], ['Meno danno a un nemico solo']),
  // ---- telaio
  zampe: main('v', 'Zampe', 150, 22, ['Sale sulle pareti e taglia la strada'], ['Lento in pianura', 'Meno corazza del medio']),
  corsa: main('v', 'Da corsa', 150, 22, ['Il più veloce a terra'], ['Corazza minima', 'Non passa acqua né pareti']),
  medio: main('v', 'Gomme medie', 150, 22, ['Quasi il doppio della corazza', 'Buona velocità'], ['Non passa acqua né pareti']),
  pesante: main('v', 'Cingoli pesanti', 180, 26, ['Moltissima corazza', 'Uno contro uno vince quasi sempre'], ['Molto lenti', 'Cari e lunghi da costruire']),
  volante: main('v', 'Volante', 180, 26, ['Passa sopra acqua, rocce e pareti'], ['Non regge gli scontri lunghi']),
  anfibie: tip('zampe', 'Anfibie', 200, 28, { hp: 1.35, mob: 2, cost: 25 }, ['Attraversa anche i fiumi', 'Un po’ di corazza in più'], ['Lento in acqua e sulle pareti']),
  ragno: tip('zampe', 'Ragno', 200, 28, { hp: 1.25, speed: 1.2, mob: 3, cost: 25 }, ['Scala le pareti senza rallentare', 'Più veloce ovunque'], ['Resta poco corazzato']),
  turbo: tip('corsa', 'Turbo', 200, 28, { speed: 1.25, hp: 1.15, cost: 15 }, ['Ancora più veloce'], ['Corazza sempre minima']),
  sciame: tip('corsa', 'Sciame', 200, 28, { hp: 0.9, cost: -20 }, ['Costa pochissimo e si produce a raffica'], ['Cade con pochi colpi']),
  assalto: tip('medio', 'Assalto', 200, 28, { speed: 1.3, hp: 1.25, cost: 25 }, ['Motori potenti: media, ma veloce'], ['Molta meno corazza del pesante']),
  blindata: tip('medio', 'Blindato', 200, 28, { hp: 1.45, speed: 0.88, cost: 35 }, ['Quasi pesante, a prezzo minore'], ['Perde velocità']),
  fortezza: tip('pesante', 'Fortezza', 240, 32, { hp: 1.35, speed: 0.9, cost: 65 }, ['La corazza più grossa del gioco'], ['Il più caro e il più lento']),
  motori: tip('pesante', 'Doppio motore', 200, 28, { speed: 1.4, cost: 45 }, ['Pesante che tiene il passo dei medi'], ['Nessuna corazza in più']),
  caccia: tip('volante', 'Caccia', 200, 28, { speed: 1.35, hp: 0.95, cost: 30 }, ['Il più veloce: colpisce e fugge'], ['Corazza sottile']),
  bombardiere: tip('volante', 'Bombardiere', 220, 30, { hp: 1.2, speed: 0.8, cost: 45 }, ['Volante corazzato'], ['Lento per un volante, molto caro']),
};
export const RKEYS = Object.keys(RESEARCH);
for (const k of RKEYS) if (RESEARCH[k].up) RESEARCH[k].g = RESEARCH[RESEARCH[k].up].g;
export const ROOT = { a: 'mitra', v: 'leggero' }; // il centro dei due alberi
export const MAINS = { a: RKEYS.filter((k) => RESEARCH[k].g === 'a' && RESEARCH[k].step === 1), v: RKEYS.filter((k) => RESEARCH[k].g === 'v' && RESEARCH[k].step === 1) };
export const tipsOf = (k) => RKEYS.filter((t) => RESEARCH[t].up === k);

// il modello che esce dalle fabbriche con queste ricerche
export function modelOf(tech) {
  const m = { ch: ROOT.v, wp: ROOT.a, mods: [] };
  for (const k of RKEYS) {
    if (!tech[k]) continue;
    const r = RESEARCH[k];
    if (r.up) m.mods.push(k);
    else m[r.g === 'a' ? 'wp' : 'ch'] = k;
  }
  return m;
}
// perché una ricerca non si può fare ('' se si può); tech: quelle fatte o in corso
export function researchBlock(tech, key) {
  const r = RESEARCH[key];
  if (!r) return 'tipo';
  if (tech[key]) return 'Già ricercato';
  for (const k of RKEYS) {
    const o = RESEARCH[k];
    if (tech[k] && o.g === r.g && o.step === r.step) return 'Hai già scelto ' + o.name;
  }
  if (r.up && !tech[r.up]) return 'Prima serve ' + RESEARCH[r.up].name;
  return '';
}

// Tornare indietro: si paga metà di ciò che si toglie, senza rimborso. Togliendo un ramo cade anche la sua specializzazione.
export const BACK = 0.5;
export function backOf(tech, key) {
  if (!tech[key]) return null;
  const keys = [key, ...tipsOf(key).filter((t) => tech[t])];
  return { keys, cost: Math.round(keys.reduce((n, k) => n + RESEARCH[k].cost, 0) * BACK) };
}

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
