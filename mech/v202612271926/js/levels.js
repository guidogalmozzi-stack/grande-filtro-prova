// Progetto Mech - i livelli della campagna.
// Per aggiungere un livello basta una riga: nome, mappa (vedi maps.js) e abilità dell'avversario.
// L'abilità (0 = principiante, 1 = esperto) è l'UNICA cosa che cambia la difficoltà:
// risorse, unità, costi, edifici e tecnologia sono identici per le due squadre in ogni livello.
// La scala è pensata per una ventina di livelli: circa 0,045 in più a ogni livello.

export const LEVELS = [
  {
    name: 'Primo contatto',
    map: 'altopiano',
    skill: 0.04,
    tutorial: true,
    text: 'Impara a comandare: un avversario alle prime armi su un altopiano aperto.',
  },
  {
    name: 'Il canyon',
    map: 'canyon',
    skill: 0.12,
    text: 'Un muro di roccia con tre passaggi stretti: le torrette contano.',
  },
  {
    name: 'Cuore di cristallo',
    map: 'cuore',
    skill: 0.2,
    text: 'Poche risorse a casa, un campo ricchissimo al centro: chi lo tiene vince.',
  },
];
