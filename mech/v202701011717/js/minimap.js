// Progetto Mech - minimappa (ruotata come la visuale) e miniature delle mappe per la scelta del livello.
import { N, buildMap, setSize, mapDef, WATER, WOOD } from './maps.js';
import { TEAM_CSS } from './gfx.js';

const MW = 136,
  MH = 104;
// per ogni punto della minimappa, la cella di mappa che rappresenta (-1 = fuori); una tabella per grandezza
const cells = {};
function cellTable() {
  if (cells[N]) return cells[N];
  const t = (cells[N] = new Int32Array(MW * MH));
  for (let py = 0; py < MH; py++)
    for (let px = 0; px < MW; px++) {
      const a = ((px + 0.5) / MW) * 2 * N,
        b = ((MH / 2 - py - 0.5) / MH) * 2 * N;
      const x = Math.floor((a + b) / 2),
        y = Math.floor((a - b) / 2);
      t[py * MW + px] = x >= 0 && y >= 0 && x < N && y < N ? y * N + x : -1;
    }
  return t;
}
// da coordinate di mappa a punti del disegno (che è grande il doppio)
function pos(x, y) {
  return [((x + y) / (2 * N)) * MW * 2, (MH / 2 - ((x - y) / (2 * N)) * MH) * 2];
}
const tmp = document.createElement('canvas');
tmp.width = MW;
tmp.height = MH;
const tctx = tmp.getContext('2d');
const img = tctx.createImageData(MW, MH);

// colora il terreno; vis/explored a null = tutto visibile
function terrain(ctx, m, look, vis, explored, ore) {
  const d = img.data,
    g = look.mini,
    rk = look.miniRock,
    cellOf = cellTable(),
    hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255],
    wa = hex(look.water || 0),
    tr = hex(look.tree || 0);
  for (let i = 0; i < MW * MH; i++) {
    const c = cellOf[i];
    let r = 0,
      gg = 0,
      b = 0,
      a = 0;
    if (c >= 0) {
      a = 255;
      if (m.rock[c]) {
        [r, gg, b] = m.rock[c] === WATER ? wa : m.rock[c] === WOOD ? tr : rk;
      } else if ((ore || m.crystal)[c] > 0) {
        r = 60;
        gg = 110;
        b = 255;
      } else {
        r = g[0];
        gg = g[1];
        b = g[2];
        const so = m.soil[c];
        if (so) [r, gg, b] = so === 1 ? [r * 0.45 + 28, gg * 0.42 + 18, b * 0.4 + 10] : [r * 0.45 + 18, gg * 0.6 + 42, b * 0.4 + 14];
        if (m.hgt[c] >= 1) {
          r = r * 1.18 + 14;
          gg = gg * 1.18 + 14;
          b = b * 1.18 + 14;
        }
      }
      if (explored && !explored[c]) r = gg = b = 0;
      else {
        const k = !vis || vis[c] ? 1 : 0.6;
        r = r * k + (1 - k) * 16;
        gg = gg * k + (1 - k) * 24;
        b = b * k + (1 - k) * 34;
      }
    }
    d[i * 4] = r;
    d[i * 4 + 1] = gg;
    d[i * 4 + 2] = b;
    d[i * 4 + 3] = a;
  }
  tctx.putImageData(img, 0, 0);
  ctx.clearRect(0, 0, MW * 2, MH * 2);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tmp, 0, 0, MW * 2, MH * 2);
}

function square(ctx, x, y, s, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(x - s / 2, y - s / 2, s, s);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - s / 2, y - s / 2, s, s);
}

// il rombo della mappa: tutto ciò che è fuori resta trasparente
function diamond(ctx, inset) {
  const w = MW * 2,
    h = MH * 2,
    k = (inset * h) / w;
  ctx.beginPath();
  ctx.moveTo(w / 2, k);
  ctx.lineTo(w - inset, h / 2);
  ctx.lineTo(w / 2, h - k);
  ctx.lineTo(inset, h / 2);
  ctx.closePath();
}

export class Minimap {
  // opts: { canvas, box, G, R, ME, root, toLocal }
  constructor(o) {
    Object.assign(this, o);
    this.ctx = this.canvas.getContext('2d');
    let down = false;
    const jump = (e) => this.jump(e);
    this.canvas.addEventListener('pointerdown', (e) => {
      down = true;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (x) {
        /* non importa */
      }
      jump(e);
      e.preventDefault();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (down) jump(e);
    });
    this.canvas.addEventListener('pointerup', () => {
      down = false;
    });
    this.canvas.addEventListener('pointercancel', () => {
      down = false;
    });
  }
  // sposta la visuale sul punto toccato (vale anche con il gioco ruotato)
  jump(e) {
    const p = this.toLocal(e),
      box = this.box;
    let ox = 0,
      oy = 0,
      n = box;
    while (n && n !== this.root) {
      ox += n.offsetLeft;
      oy += n.offsetTop;
      n = n.offsetParent;
    }
    const px = ((p.x - ox) / box.offsetWidth) * MW,
      py = ((p.y - oy) / box.offsetHeight) * MH;
    const a = (px / MW) * 2 * N,
      b = ((MH / 2 - py) / MH) * 2 * N;
    this.R.cam.x = Math.max(1, Math.min(N - 1, (a + b) / 2));
    this.R.cam.z = Math.max(1, Math.min(N - 1, (a - b) / 2));
    this.G.stats.panned += 40;
  }
  draw() {
    const { G, R, ME, ctx } = this,
      sim = G.sim,
      T = sim.teams[ME],
      fog = R.fogEnabled;
    terrain(ctx, sim, mapDef(sim.mapId).look, fog ? T.vis : null, fog ? T.explored : null, fog ? T.ore : null);
    for (const b of sim.buildings) {
      if (b.team !== ME && fog && !T.known.has(b.id)) continue;
      const [x, y] = pos(b.x, b.y);
      square(ctx, x, y, b.size * 2.2, TEAM_CSS[b.team]);
    }
    if (fog)
      for (const g of T.ghosts.values()) {
        const [x, y] = pos(g.x, g.y);
        square(ctx, x, y, g.size * 2.2, TEAM_CSS[g.team]);
      }
    for (const u of sim.units) {
      if (u.team !== ME && fog && !sim._sees(ME, u)) continue;
      const [x, y] = pos(u.x, u.y);
      ctx.fillStyle = u.team === ME ? (G.sel.has(u.id) ? '#ffffff' : '#7cc4ff') : TEAM_CSS[u.team];
      ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
    }
    // bandiera della fabbrica selezionata
    for (const id of G.sel) {
      const b = sim.byId.get(id);
      if (!b || !b.isB || b.type !== 'fabbrica') continue;
      const [x, y] = pos(b.rx, b.ry);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 5);
      ctx.lineTo(x, y - 9);
      ctx.stroke();
      ctx.fillStyle = '#ffc94a';
      ctx.beginPath();
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x + 9, y - 5.5);
      ctx.lineTo(x, y - 2);
      ctx.fill();
    }
    // riquadro della visuale, solo dentro il rombo
    ctx.save();
    diamond(ctx, 0);
    ctx.clip();
    const c = R.viewCorners();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const [x, y] = pos(c[i].x, c[i].y);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    // bordo della mappa: chiaro, con un filo scuro fuori, così si legge su ogni terreno e sul nero
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(6,12,20,0.9)';
    ctx.lineWidth = 10;
    diamond(ctx, 5);
    ctx.stroke();
    ctx.strokeStyle = '#a9d8ff';
    ctx.lineWidth = 5;
    ctx.stroke();
    // richiami: cerchi che si allargano
    for (const p of G.pings) {
      const [x, y] = pos(p.x, p.y),
        r = 5 + (p.t % 0.8) * 24;
      ctx.strokeStyle = p.col;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.283);
      ctx.stroke();
    }
  }
}

// miniatura di una mappa per la scelta del livello: il terreno si vede solo dopo aver vinto, prima è un'incognita
const thumbMaps = {};
export function drawMapThumb(canvas, mapId, hidden) {
  if (hidden) {
    canvas.width = MW * 2;
    canvas.height = 153;
    const c = canvas.getContext('2d');
    c.fillStyle = '#000';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = '#5d7690';
    c.font = '700 76px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('?', canvas.width / 2, 80);
    return;
  }
  const size = N,
    m = thumbMaps[mapId] || (thumbMaps[mapId] = buildMap(mapId));
  setSize(m.n);
  canvas.width = MW * 2;
  canvas.height = 153; // 16:9, la mappa sta al centro
  const ctx = canvas.getContext('2d');
  const sea = mapDef(mapId).look.sea;
  ctx.fillStyle = '#' + sea.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const off = document.createElement('canvas');
  off.width = MW * 2;
  off.height = MH * 2;
  const octx = off.getContext('2d');
  // la miniatura mostra il terreno, non dove sta il cobalto
  terrain(octx, { ...m, crystal: [] }, mapDef(mapId).look, null, null);
  // dove le basi cambiano a ogni partita non si anticipa niente
  if (!mapDef(mapId).gen) m.bases.forEach((b, t) => {
    const [x, y] = pos(b.gx + 2, b.gy + 2);
    square(octx, x, y, 11, TEAM_CSS[t]);
  });
  const k = 153 / (MH * 2);
  ctx.drawImage(off, (canvas.width - MW * 2 * k) / 2, 0, MW * 2 * k, 153);
  setSize(size); // la partita in corso può avere un'altra grandezza
}
