// Influenza: quanto una provincia di cultura diversa dal padrone sfugge al suo controllo (0 = nessun problema).
// Pesano i vicini della sua cultura in mano ad altri, i vicini del padrone, l'essere staccata dal territorio e la
// distanza dalla capitale.
const I = game => game.balance.influenza;

// Distanza in province (su tutta la mappa) dalla capitale; `soloSue` limita il percorso alle province del padrone.
function passi(game, owner, provId, soloSue) {
  const start = game.nazioni[owner].capitale;
  if (!start || !game.province[start]) return Infinity;
  const seen = new Set([start]);
  let frontier = [start], d = 0;
  while (frontier.length) {
    if (frontier.includes(provId)) return d;
    const next = [];
    for (const id of frontier) for (const v of game.province[id].vicini) {
      if (seen.has(v) || (soloSue && game.province[v].owner !== owner)) continue;
      seen.add(v);
      next.push(v);
    }
    frontier = next;
    d += 1;
  }
  return Infinity;
}

export function influence(game, provId) {
  const p = game.province[provId], owner = p.owner, n = game.nazioni[owner];
  // una provincia in integrazione (ancora del protettore) è straniera anche se della stessa cultura
  const da = p.integrazione && owner === (p.integrazione.a ?? owner) ? p.integrazione.da : null;
  if (!n || (p.cultura === n.cultura && !da)) return { valore: 0, cause: [] };
  const i = I(game), per = {};
  let stranieri = 0, tuoi = 0;
  for (const v of p.vicini) {
    const q = game.province[v];
    if (q.owner === owner) tuoi += 1;
    else if (q.cultura === p.cultura || q.owner === da) { stranieri += 1; per[q.owner] = (per[q.owner] ?? 0) + 1; }
  }
  const staccata = passi(game, owner, provId, true) === Infinity;
  const distanza = passi(game, owner, provId, false);
  const lontano = Number.isFinite(distanza) ? Math.max(0, distanza - i.distanzaSoglia) : 0;
  const grezzo = stranieri * i.vicinoStraniero - tuoi * i.vicinoTuo + (staccata ? i.staccata : 0) + lontano * i.perPasso;
  const valore = Math.round(Math.min(i.massimo, Math.max(0, grezzo)) * 10) / 10;
  const cause = [];
  if (staccata) cause.push('staccata dal tuo territorio');
  if (lontano > 0) cause.push(`lontana dalla capitale (${distanza} province)`);
  if (stranieri >= 2) {
    const chi = Object.keys(per).sort((a, b) => per[b] - per[a] || (a < b ? -1 : 1))[0];
    cause.push(`circondata da ${game.nazioni[chi]?.nome ?? chi}`);
  }
  return { valore, cause };
}
