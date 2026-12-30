// Progetto Mech - tocchi sui pulsanti.
// Il "click" del telefono si perde se il dito scivola di qualche punto, se un altro dito è appoggiato o se il pulsante
// viene ridisegnato fra quando il dito scende e quando si alza. Qui il tocco si riconosce da soli: conta dove il dito è
// sceso, e basta che si alzi lì vicino. I click del telefono che arrivano dopo un tocco si ignorano, per non contare due volte.
const SLIP = 30; // quanto può scivolare il dito restando un tocco
const down = new Map();
let lastTouch = -1e9;

const field = (el) => !el || !el.closest || el.closest('canvas'); // campo e mappa piccola hanno i loro comandi
const control = (el) => el.closest('[data-a], [data-k], [data-t], [data-b], [data-v], .btn, .pbtn, .bbtn, .chip, .lvl, [id]');
// che pulsante è, anche dopo che è stato ridisegnato
const name = (el) => {
  const c = control(el);
  return c ? c.id + '|' + JSON.stringify(c.dataset) + (c.id || Object.keys(c.dataset).length ? '' : c.textContent) : '';
};

window.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'mouse') return;
    if (e.isPrimary) down.clear(); // dita rimaste registrate per errore
    if (!field(e.target)) down.set(e.pointerId, { el: e.target, name: name(e.target), x: e.clientX, y: e.clientY });
  },
  true,
);
window.addEventListener('pointercancel', (e) => down.delete(e.pointerId), true);
window.addEventListener(
  'pointerup',
  (e) => {
    if (e.pointerType === 'mouse') return;
    lastTouch = performance.now();
    const d = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > SLIP) return;
    let el = d.el;
    if (!el.isConnected) {
      // ridisegnato nel frattempo: vale lo stesso pulsante, se è ancora lì
      el = document.elementFromPoint(d.x, d.y);
      if (field(el) || name(el) !== d.name) return;
    }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: d.x, clientY: d.y, view: window }));
  },
  true,
);
window.addEventListener(
  'click',
  (e) => {
    if (!e.isTrusted || performance.now() - lastTouch > 700) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  },
  true,
);
