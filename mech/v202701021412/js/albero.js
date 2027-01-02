// Progetto Mech - i due alberi dei potenziamenti: solo dati e conti, nessuna grafica.
// Un albero per l'arma, uno per il telaio. Tutti partono dal centro: mitra e gomme leggere.
// In ogni albero si prende un ramo (step 1), una sua specializzazione (step 2) e infine una delle due evoluzioni di
// quella (step 3): le altre strade si chiudono.
// Ogni squadra produce UN SOLO modello di mech, quello scelto nei due alberi; i mech già costruiti restano com'erano.
//   g: 'a' arma, 'v' telaio; up: ramo da cui parte una specializzazione
//   effetti (fx): hp, speed, dmg, cd (moltiplicatori), cost, range (in più), splash [raggio, quota], vs {classe: moltiplicatore},
//   regen (quota di vita al secondo quando non lo colpiscono), slow [velocità rimasta, secondi] a chi viene colpito,
//   mine {max, step, r} (niente lame: semina mine mentre si muove; vedi _mines in sim.js), merge (chi cade si monta sul compagno vicino: vedi strength),
//   chain [distanza, quota, rimbalzi], dash (scatto finale), mob (dove passa: vedi MOB in sim.js)

const main = (g, name, cost, time, pro, con) => ({ g, step: 1, up: '', name, cost, time, pro, con, fx: {} });
const tip = (up, name, cost, time, fx, pro, con) => ({ g: '', step: 2, up, name, cost, time, pro, con, fx });
// terzo passo: caro e lungo, ripaga nelle partite lunghe e ricche delle mappe grandi
const end = (up, name, fx, pro, con, cost = 380, time = 45) => ({ g: '', step: 3, up, name, cost, time, pro: [pro], con: [con], fx });
export const RESEARCH = {
  // ---- arma
  lame: main('a', 'Lame', 150, 22, ['Corpo a corpo: il danno più alto', 'Il mech corre di più'], ['Devono arrivare a contatto', 'Fanno poco a chi vola o da chi vola']),
  supermitra: main('a', 'Super mitra', 150, 22, ['Più colpi e più danno', 'Il migliore contro i telai leggeri'], ['Gittata corta', 'Debole contro gli edifici']),
  laser: main('a', 'Laser', 150, 22, ['Fuoco continuo, senza pause', 'Forte contro i telai medi'], ['Debole contro pesanti ed edifici']),
  cannone: main('a', 'Cannone', 150, 22, ['Molto più danno a edifici e pesanti'], ['Spara lento', 'Rende poco contro i leggeri']),
  missili: main('a', 'Missili', 150, 22, ['Colpiscono per primi, da lontano'], ['Da vicino fanno pochissimo danno', 'Pesano: telaio leggero e da corsa rallentano']),
  // il Balzo ha preso in parte anche il colpo largo della vecchia Falce: al suo posto ci sono le mine
  balzo: tip('lame', 'Balzo', 200, 28, { dash: true, splash: [1.2, 0.15], cost: 25 }, ['Scatta sul nemico e ferisce un po’ anche chi gli sta accanto'], ['Deve arrivare a contatto']),
  mine: tip('lame', 'Mine', 200, 28, { mine: { max: 8, step: 1.5, r: 1.5 }, dmg: 1.85, cost: 25 }, ['Semina mine invisibili mentre si muove', 'Contro gli edifici esplodono a contatto'], ['Non ha più lame: da fermo non fa niente', 'Inutile contro chi vola']),
  rotanti: tip('supermitra', 'Rotanti', 200, 28, { cd: 0.68, cost: 25 }, ['Frequenza di fuoco massima'], ['Gittata sempre corta']),
  canna: tip('supermitra', 'Canna lunga', 200, 28, { range: 1.8, dmg: 1.12, cost: 25 }, ['La raffica del mitra, ma da più lontano'], ['Meno danno delle rotanti']),
  raggio: tip('laser', 'Raggio lungo', 200, 28, { range: 1.8, dmg: 1.25, cost: 25 }, ['Colpisce da più lontano'], ['Un bersaglio alla volta']),
  elettrico: tip('laser', 'Elettrico', 200, 28, { chain: [3, 0.5, 2], cost: 30 }, ['Rimbalza su altri due nemici vicini', 'Danno a metà ogni salto: 100, 50, 25'], ['Contro un nemico solo è sprecato']),
  perforante: tip('cannone', 'Perforante', 200, 28, { dmg: 1.45, range: 0.8, vs: { 2: 1.1, 3: 1.1 }, cost: 30 }, ['Buca pesanti e torrette', 'Un po’ più gittata'], ['Un bersaglio alla volta']),
  esplosivo: tip('cannone', 'Esplosivo', 200, 28, { splash: [1.6, 0.36], cd: 1.12, cost: 35 }, ['Danni ad area: ferisce anche i vicini'], ['Ancora più lento a sparare']),
  assedio: tip('missili', 'Assedio', 200, 28, { range: 2, dmg: 1.72, speed: 0.9, cost: 35 }, ['Tira più lontano delle torrette base'], ['Ancora più pesante: il robot rallenta']),
  grappolo: tip('missili', 'Grappolo', 200, 28, { splash: [1.6, 0.36], dmg: 0.92, cost: 35 }, ['Pioggia ad area sui gruppi fitti'], ['Meno danno a un nemico solo']),
  // ---- telaio
  zampe: main('v', 'Zampe', 150, 22, ['Sale sulle pareti e taglia la strada', 'Nel fango non rallenta'], ['Lento in pianura', 'Meno corazza del medio']),
  corsa: main('v', 'Da corsa', 150, 22, ['Il più veloce a terra'], ['Corazza minima', 'Nel fango quasi si ferma']),
  medio: main('v', 'Gomme medie', 150, 22, ['Quasi il doppio della corazza', 'Buona velocità'], ['Nel fango va a metà velocità']),
  pesante: main('v', 'Cingoli pesanti', 180, 26, ['Moltissima corazza', 'Uno contro uno vince quasi sempre'], ['Molto lenti', 'Cari e lunghi da costruire']),
  volante: main('v', 'Volante', 180, 26, ['Passa sopra acqua, rocce e pareti'], ['Non regge gli scontri lunghi']),
  anfibie: tip('zampe', 'Anfibie', 200, 28, { hp: 1.35, mob: 2, cost: 25 }, ['Attraversa anche i fiumi', 'Un po’ di corazza in più'], ['Lento in acqua e sulle pareti']),
  ragno: tip('zampe', 'Ragno', 200, 28, { hp: 1.25, speed: 1.2, mob: 3, cost: 25 }, ['Scala le pareti senza rallentare', 'Più veloce ovunque'], ['Resta poco corazzato']),
  turbo: tip('corsa', 'Turbo', 200, 28, { speed: 1.25, hp: 1.15, cost: 15 }, ['Ancora più veloce'], ['Corazza sempre minima']),
  sciame: tip('corsa', 'Sciame', 200, 28, { hp: 0.9, cost: -20 }, ['Costa pochissimo e si produce a raffica'], ['Cade con pochi colpi']),
  assalto: tip('medio', 'Assalto', 200, 28, { speed: 1.3, hp: 1.25, cost: 25 }, ['Motori potenti: media, ma veloce'], ['Molta meno corazza del pesante']),
  blindata: tip('medio', 'Blindato', 200, 28, { hp: 1.45, speed: 0.88, cost: 35 }, ['Quasi pesante, a prezzo minore'], ['Perde velocità']),
  fortezza: tip('pesante', 'Fortezza', 240, 32, { hp: 1.18, speed: 0.92, cost: 70 }, ['La corazza più grossa del gioco'], ['Il più caro e il più lento']),
  motori: tip('pesante', 'Doppio motore', 200, 28, { speed: 1.4, cost: 45 }, ['Pesante che tiene il passo dei medi'], ['Nessuna corazza in più']),
  caccia: tip('volante', 'Caccia', 200, 28, { speed: 1.35, hp: 0.95, cost: 30 }, ['Il più veloce: colpisce e fugge'], ['Corazza sottile']),
  bombardiere: tip('volante', 'Bombardiere', 220, 30, { hp: 1.2, speed: 0.8, cost: 45 }, ['Volante corazzato'], ['Lento per un volante, molto caro']),
  // ---- arma, terzo passo
  uncini: end('balzo', 'Uncini', { dmg: 1.4, slow: [0.45, 1.6], cost: 35 }, 'Chi viene colpito quasi non riesce più a scappare', 'Il danno sale di poco'),
  dilania: end('balzo', 'Dilania', { dmg: 1.35, cost: 45 }, 'Il colpo più forte di tutti', 'Serve sempre il contatto'),
  campo: end('mine', 'Campo minato', { mine: { max: 14, step: 1, r: 1.5 }, cost: 45 }, 'Quasi il doppio delle mine, e più fitte', 'Ogni mina fa lo stesso danno'),
  cariche: end('mine', 'Cariche pesanti', { mine: { max: 8, step: 1.5, r: 2 }, dmg: 1.25, vs: { 3: 1.45 }, cost: 45 }, 'Esplosioni più larghe e più forti, soprattutto sugli edifici', 'Le mine restano otto'),
  tempesta: end('rotanti', 'Tempesta', { cd: 0.63, cost: 45 }, 'Un muro di proiettili', 'Bisogna restare vicini'),
  perforanti: end('rotanti', 'Nucleo duro', { dmg: 1.35, vs: { 2: 1.6, 3: 1.6 }, cost: 40 }, 'Buca finalmente pesanti ed edifici', 'Contro i leggeri cambia poco'),
  tiratore: end('canna', 'Tiratore', { range: 1.6, dmg: 1.08, speed: 0.9, cost: 45 }, 'La raffica più lunga del gioco', 'Danno modesto, robot più lento'),
  gemelle: end('canna', 'Canne gemelle', { cd: 0.74, cost: 45 }, 'Due canne: molti più colpi', 'La gittata non cambia'),
  prisma: end('raggio', 'Prisma', { range: 1.5, dmg: 1, speed: 0.88, cost: 45 }, 'Il raggio arriva lontanissimo', 'Rallenta il robot'),
  fusione: end('raggio', 'Fusione', { dmg: 1.12, vs: { 2: 1.35, 3: 1.35 }, cost: 45 }, 'Scioglie anche pesanti ed edifici', 'La gittata non cambia'),
  fulmine: end('elettrico', 'Fulmine', { chain: [3.6, 0.7, 3], dmg: 1.1, cost: 45 }, 'Un rimbalzo in più, e perde meno forza', 'Contro un nemico solo è sprecato'),
  scossa: end('elettrico', 'Scossa', { dmg: 1.3, slow: [0.6, 1], cost: 40 }, 'Chi viene colpito rallenta', 'I rimbalzi restano due'),
  uranio: end('perforante', 'Uranio', { dmg: 1.45, cost: 50 }, 'Un colpo che piega qualsiasi corazza', 'Spara sempre piano'),
  obice: end('perforante', 'Obice', { range: 1.8, dmg: 1.1, speed: 0.9, cost: 45 }, 'Colpisce le torrette restando lontano', 'Danno quasi uguale, robot più lento'),
  onda: end('esplosivo', 'Onda d’urto', { splash: [2, 0.38], cost: 50 }, 'L’esplosione prende un gruppo intero', 'Lento a ricaricare'),
  automatico: end('esplosivo', 'Automatico', { cd: 0.76, cost: 50 }, 'Ricarica molto più in fretta', 'L’area non cambia'),
  balistico: end('assedio', 'Balistico', { range: 1.6, speed: 0.82, cost: 45 }, 'La gittata più lunga del gioco', 'Lento: se lo raggiungono è perduto'),
  bunker: end('assedio', 'Spacca bunker', { vs: { 2: 1.25, 3: 1.5 }, cost: 45 }, 'Demolisce torrette e quartier generali', 'Contro i leggeri cambia poco'),
  tappeto: end('grappolo', 'A tappeto', { splash: [1.9, 0.36], dmg: 0.88, cost: 50 }, 'Copre una zona molto più larga', 'Poco danno a un nemico solo'),
  salva: end('grappolo', 'Salva', { cd: 0.87, cost: 50 }, 'Una raffica dietro l’altra', 'L’area non cambia'),
  // ---- telaio, terzo passo
  granchio: end('anfibie', 'Granchio', { hp: 1.45, cost: 45 }, 'Guscio robusto', 'Sempre lento in acqua e sulle pareti'),
  abissale: end('anfibie', 'Abissale', { hp: 1.4, speed: 1.12, mob: 4, cost: 40 }, 'In acqua corre come a terra', 'Corazza quasi uguale'),
  tarantola: end('ragno', 'Tarantola', { hp: 1.45, cost: 45 }, 'Molta più corazza', 'Non diventa più veloce'),
  saltatore: end('ragno', 'Saltatore', { speed: 1.25, hp: 1.2, cost: 40 }, 'Arriva ovunque per primo', 'Resta fragile'),
  razzo: end('turbo', 'Razzo', { speed: 1.18, hp: 1.05, cost: 30 }, 'Il più veloce del gioco', 'Corazza sempre minima'),
  composito: end('turbo', 'Composito', { hp: 1.22, cost: 35 }, 'Corre e regge qualche colpo in più', 'Non diventa più veloce'),
  locuste: end('sciame', 'Locuste', { cost: -25, speed: 1.12, hp: 1.1 }, 'Costano ancora meno', 'Cadono con pochi colpi'),
  alveare: end('sciame', 'Alveare', { hp: 1.3, regen: 0.02, cost: 20 }, 'Si riparano da soli lontano dagli spari', 'Un po’ più cari'),
  incursore: end('assalto', 'Incursore', { speed: 1.2, hp: 1.15, cost: 40 }, 'Colpisce e se ne va prima della risposta', 'Corazza media'),
  ariete: end('assalto', 'Ariete', { hp: 1.28, cost: 45 }, 'Sfonda le difese restando veloce', 'Non diventa più veloce'),
  bastione: end('blindata', 'Bastione', { hp: 1.48, speed: 0.95, regen: 0.01, cost: 50 }, 'Un muro che cammina, e si ripara piano lontano dagli spari', 'Ancora un po’ più lento'),
  componibile: end('blindata', 'Componibile', { hp: 0.98, merge: true, cost: 55 }, 'Chi cade si monta sul compagno vicino e lo rende più forte', 'Chi cade da solo, senza compagni vicini, è perso'),
  colosso: end('fortezza', 'Colosso', { hp: 1.5, speed: 0.92, cost: 85 }, 'Nessuno regge più colpi', 'Il più caro e il più lento', 420, 50),
  reattore: end('fortezza', 'Reattore', { hp: 1.25, speed: 1.18, regen: 0.015, cost: 70 }, 'Si ripara da solo e cammina di più', 'Molto caro', 420, 50),
  panzer: end('motori', 'Panzer', { hp: 1.38, cost: 65 }, 'Corazza enorme al passo dei medi', 'Molto caro'),
  turbina: end('motori', 'Turbina', { speed: 1.22, hp: 1.12, cost: 55 }, 'Un pesante veloce come un medio leggero', 'Corazza quasi uguale'),
  fantasma: end('caccia', 'Saetta', { speed: 1.2, hp: 1.14, cost: 45 }, 'Ancora più veloce: colpisce e scappa', 'Corazza sottile'),
  intercettore: end('caccia', 'Intercettore', { hp: 1.18, cost: 50 }, 'Regge il fuoco un po’ più a lungo', 'Non diventa più veloce'),
  incrociatore: end('bombardiere', 'Incrociatore', { hp: 1.24, cost: 65 }, 'Il volante più resistente', 'Lento e carissimo'),
  vento: end('bombardiere', 'Vento di coda', { speed: 1.3, hp: 1.12, cost: 50 }, 'Bombardiere che tiene il passo', 'Corazza quasi uguale'),
};
// scelte che non ci sono più: nelle partite salvate diventano la più simile
export const GONE = { falce: 'balzo', vortice: 'dilania', seghe: 'dilania', meccanico: 'bastione' };
export const RKEYS = Object.keys(RESEARCH);
for (const k of RKEYS) if (RESEARCH[k].up) RESEARCH[k].g = RESEARCH[RESEARCH[k].up].g;
export const ROOT = { a: 'mitra', v: 'leggero' }; // il centro dei due alberi
export const MAINS = { a: RKEYS.filter((k) => RESEARCH[k].g === 'a' && RESEARCH[k].step === 1), v: RKEYS.filter((k) => RESEARCH[k].g === 'v' && RESEARCH[k].step === 1) };
// tutte le strade complete di un albero: [ramo, specializzazione, evoluzione]
export const roads = (g) => MAINS[g].flatMap((a) => tipsOf(a).flatMap((b) => tipsOf(b).map((c) => [a, b, c])));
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

// Tornare indietro: si paga metà di ciò che si toglie, senza rimborso. Togliendo un ramo cade tutto ciò che ne è venuto dopo.
export const BACK = 0.5;
export function backOf(tech, key) {
  if (!tech[key]) return null;
  const keys = [key];
  for (let i = 0; i < keys.length; i++) keys.push(...tipsOf(keys[i]).filter((t) => tech[t]));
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
// Potenziamenti del quartier generale: si parte da un edificio debole e, pagando, diventa una fortezza. Uno alla volta.
// costs: prezzo di ogni livello; dal secondo in poi serve il laboratorio.
const FIVE = [200, 300, 400, 500, 650];
export const HQ_UP = {
  vita: { name: 'Struttura', short: 'vita +1500', costs: FIVE, time: 12, hp: 0.5 },
  corazza: { name: 'Corazza', short: 'danni −15%', costs: FIVE, time: 12, arm: 0.85 },
  fuoco: { name: 'Fuoco', short: 'danni +35%', costs: FIVE, time: 12, dmg: 1.35 },
  gittata: { name: 'Gittata', short: '+1,5', costs: FIVE, time: 12, range: 1.5 },
  ripara: { name: 'Riparazione', short: '+10 vita/s', costs: FIVE, time: 12, heal: 10 },
  invisibile: { name: 'Invisibilità', short: 'da lontano', costs: [500], time: 16 },
};
export const HQ_CLOAK = 6.5; // invisibile: lo si scopre solo da così vicino (dal suo centro), o mentre spara
// in più, a ogni potenziamento qualunque sia
export const TURRET_STEP = { dmg: 1.2, hp: 1.2 };
