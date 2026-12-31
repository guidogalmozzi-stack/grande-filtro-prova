// Progetto Mech - le novità arrivano una per livello: al livello 1 ci sono solo le basi, dal 10 in poi c'è tutto,
// tranne i gruppi di robot, che arrivano al 15.
// Vale per tutte le squadre, computer compreso. Partite libere e salvataggi di prima: tutto aperto (ALL).
export const ALL = 99;
// da quale livello esiste ogni cosa: edifici con il loro nome, poi le funzioni
export const NEED = {
  bandiera: 2,
  torretta: 2,
  raffineria: 3,
  laboratorio: 4,
  arma: 4,
  telaio: 5,
  torri: 6, // potenziare le torri
  officina: 7,
  lanciamissili: 8,
  sede: 9, // potenziare il quartier generale
  albero: 10, // specializzazioni ed evoluzioni
  gruppi: 15, // solo comodità di comando, per chi è già esperto
};
export const MULTI = 20; // il multigiocatore si apre arrivando a questo livello della campagna
export const allows = (stage, k) => stage >= (NEED[k] || 1);
// quante ricerche si possono fare in tutto
export const steps = (stage) => (stage < NEED.arma ? 0 : stage < NEED.telaio ? 1 : stage < NEED.albero ? 2 : 9);

// Che cosa c'è di nuovo: name e why nella presentazione del livello, how nel riquadro della guida durante la partita.
export const NEWS = {
  2: { name: 'la torretta', why: 'Spara da sola a chi si avvicina.', how: 'Novità: la <b>torretta</b> difende la base da sola. Tocca <b>Edifici</b> e mettila dalla parte del nemico.', btn: '#buildBtn', done: (s, t) => s.countBuildings(t, 'torretta', true) > 0 },
  3: { name: 'altre raffinerie', why: 'Più miniere, più cobalto.', how: 'Novità: puoi costruire altre <b>raffinerie</b>. Con l’esploratore trova altro cobalto, poi mettine una lì accanto.', btn: '#buildBtn', done: (s, t) => s.countBuildings(t, 'raffineria', true) > 1 },
  4: { name: 'le armi', why: 'Con il laboratorio scegli l’arma dei tuoi robot.', how: 'Novità: cinque <b>armi</b> al posto del mitra. Tocca <b>Potenzia</b>: serve un laboratorio, poi ne scegli una.', btn: '#treeBtn', done: (s, t) => Object.keys(s.techAll(t)).length > 0 },
  5: { name: 'i telai', why: 'Zampe, ruote, cingoli o ali.', how: 'Novità: con <b>Potenzia</b> scegli anche il <b>telaio</b>: più veloce, più robusto, a zampe o volante.', btn: '#treeBtn', done: (s, t) => !!s.modelOf(t).ch && s.modelOf(t).ch !== 'leggero' },
  6: { name: 'le torri potenziate', why: 'Più gittata, più colpi o più corazza.', how: 'Novità: toccando una tua <b>torretta</b> puoi <b>potenziarla</b>. Scegli tu se darle gittata, cadenza o corazza.', btn: '', done: (s, t) => s.buildings.some((b) => b.team === t && b.type !== 'centro' && (b.up || b.mods.length)) },
  7: { name: 'l’officina', why: 'Ripara i robot danneggiati.', how: 'Novità: l’<b>officina</b> ripara i robot. Costruiscila, scegli i robot danneggiati e toccala.', btn: '#buildBtn', done: (s, t) => s.countBuildings(t, 'officina', true) > 0 },
  8: { name: 'la torre missilistica', why: 'Tira più lontano di tutte.', how: 'Novità: la <b>torre missilistica</b> colpisce da molto lontano, ma spara piano. Serve un laboratorio.', btn: '#buildBtn', done: (s, t) => s.countBuildings(t, 'lanciamissili', true) > 0 },
  9: { name: 'il quartier generale', why: 'Ora si può potenziare.', how: 'Novità: tocca il tuo <b>quartier generale</b> per dargli più vita, corazza, fuoco e gittata, o renderlo invisibile.', btn: '', done: (s, t) => s.buildings.some((b) => b.team === t && b.type === 'centro' && (b.up || b.mods.length)) },
  10: { name: 'l’albero completo', why: 'Ogni arma e ogni telaio si specializza due volte.', how: 'Novità: in <b>Potenzia</b> ora c’è tutto l’albero. Dopo arma e telaio scegli una specializzazione, poi un’evoluzione.', btn: '#treeBtn', done: () => false },
  15: { name: 'i gruppi', why: 'Attacchi da due lati insieme.', how: 'Novità: i robot sono già divisi in due <b>gruppi</b>. Tocca <b>A</b> e mandalo da un lato, poi <b>B</b> dall’altro. <b>÷</b> ne fa tre o quattro.', btn: '#groups', done: () => false },
};
