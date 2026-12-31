// Progetto Mech - i terreni speciali delle mappe grandi: fango e boscaglia.
// Servono a non avere un robot migliore di tutti dappertutto: nel fango le ruote affondano (meglio zampe, cingoli e chi
// vola), nella boscaglia ci si nasconde e i colpi da lontano fanno poco (meglio chi combatte da vicino). In campo aperto
// e dalle alture resta avvantaggiato chi spara lontano.
// Attorno a ogni base i terreni si alternano nello stesso ordine: nessuno parte favorito.
export const MUD = 1,
  BUSH = 2;

export function spread(m, N) {
  const soil = new Uint8Array(N * N),
    A = m.areas;
  if (!A) return soil;
  const { homes, Z, zone } = A,
    T = homes.length,
    near = (z) => Math.min(...homes.map((h) => Math.hypot(h.x - z.x, h.y - z.y)));
  // ogni base ha attorno la stessa serie di terreni, dalla zona più vicina alla più lontana
  const list = Z.map((z, k) => ({ z, k, d: near(z), wet: 0, n: 0 })).filter((q) => q.d > 6);
  const by = Object.fromEntries(list.map((q) => [q.k, q]));
  for (let i = 0; i < N * N; i++) {
    const q = by[zone[i]];
    if (!q) continue;
    q.n++;
    if (m.rock[i]) q.wet++;
  }
  const ok = list.filter((q) => q.n && q.wet < q.n * 0.6).sort((a, b) => a.d - b.d || a.k - b.k),
    turn = [BUSH, MUD, 0];
  const rank = new Array(T).fill(0);
  for (const q of ok) {
    let h = 0;
    homes.forEach((g, k) => Math.hypot(g.x - q.z.x, g.y - q.z.y) < Math.hypot(homes[h].x - q.z.x, homes[h].y - q.z.y) - 0.01 && (h = k));
    q.kind = turn[rank[h]++ % 3];
  }
  // quanto è lontana ogni cella dal cobalto e dalle basi
  const clear = new Uint8Array(N * N),
    wipe = (x, y, r) => {
      for (let b = Math.max(0, Math.floor(y - r)); b <= Math.min(N - 1, y + r); b++)
        for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(N - 1, x + r); a++) if (Math.hypot(a + 0.5 - x, b + 0.5 - y) <= r) clear[b * N + a] = 1;
    };
  for (const f of m.fields) for (const i of f.cells) wipe((i % N) + 0.5, Math.floor(i / N) + 0.5, 2.2);
  for (const b of m.bases) wipe(b.gx + 2, b.gy + 2, 11);
  for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const i = y * N + x,
        q = by[zone[i]];
      if (!q || !q.kind || m.rock[i] || m.bridge[i] || clear[i] || m.hgt[i] > 0.05) continue;
      const dx = x + 0.5 - q.z.x,
        dy = y + 0.5 - q.z.y,
        a = Math.atan2(dy, dx),
        R = 9.2 + Math.sin(a * 3 + q.k) * 1.3 + Math.sin(a * 5 + q.k * 2) * 0.7;
      if (Math.hypot(dx, dy) < R) soil[i] = q.kind;
    }
  return soil;
}
