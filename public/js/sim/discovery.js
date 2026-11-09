// Nebbia: i popoli che il giocatore ha scoperto (game.scoperti, assente = si vede tutto). La simulazione e l'IA non
// leggono mai questo elenco: serve solo a decidere cosa mostrare.
import { neighborsOf } from './state.js';

const vero = (game, id) => typeof id === 'string' && game.ordine.includes(id);

export function known(game, id) {
  return !game.scoperti || !vero(game, id) || game.scoperti.includes(id);
}

// Una provincia è nella nebbia se non conosci il suo padrone.
export function fogged(game, provId) {
  return !known(game, game.province[provId].owner);
}

// I tuoi eserciti si vedono sempre; gli altri solo se conosci il popolo e non stanno dentro la nebbia.
export function armyVisible(game, g, army) {
  return army.owner === g || (known(game, army.owner) && !fogged(game, army.prov));
}

const CAMPI = ['nazione', 'attaccante', 'difensore', 'da', 'a', 'contro', 'federato', 'alleato', 'protettore', 'vincitore', 'sconfitto', 'pagatore', 'ricevente'];
const ELENCHI = ['membri', 'parti', 'padroni'];

// Una voce del registro si vede solo se non nomina popoli ignoti.
export function entryVisible(game, e) {
  if (!game.scoperti) return true;
  return CAMPI.every(k => known(game, e[k])) && ELENCHI.every(k => (e[k] ?? []).every(id => known(game, id)));
}

// Aggiunge i popoli che il giocatore incontra; restituisce i nuovi, in ordine.
export function updateDiscovery(game, g) {
  if (!game.scoperti || !game.nazioni[g]) return [];
  const visti = new Set(game.scoperti), n = game.nazioni[g];
  const amici = [g, ...(n.alleati ?? []), ...(n.protettore ? [n.protettore] : []), ...game.ordine.filter(o => game.nazioni[o].protettore === g)];
  for (const a of amici) {
    if (!game.nazioni[a]?.vivo) continue;
    visti.add(a);
    for (const v of neighborsOf(game, a)) visti.add(v);
  }
  for (const p of Object.values(game.proposte)) {
    if (p.a === g) visti.add(p.da);
    if (p.da === g) visti.add(p.a);
  }
  for (const w of Object.values(game.guerre)) {
    const tutti = [...w.attaccanti, ...w.difensori];
    if (tutti.includes(g)) for (const x of tutti) visti.add(x);
  }
  for (const m of game.coalizioni?.[g]?.membri ?? []) visti.add(m);
  for (const id of game.ordine) {
    const o = game.nazioni[id].orda;
    if (!o || !game.nazioni[id].vivo) continue;
    const conf = game.ambizioni?.orde?.[id];
    const terre = [...(game.ambizioni?.regioni?.[o.regione]?.province ?? []), ...(conf?.ingresso ? [conf.ingresso] : [])];
    if (o.bersaglio === g || terre.some(p => game.province[p]?.owner === g)) visti.add(id); // scende su di te
  }
  for (const a of Object.values(game.eserciti)) {
    const p = game.province[a.prov], intorno = [p, ...p.vicini.map(v => game.province[v])];
    if (a.owner === g) for (const q of intorno) { visti.add(q.owner); visti.add(q.controller); }
    else if (intorno.some(q => q.owner === g)) visti.add(a.owner);
  }
  const nuovi = [...visti].filter(id => vero(game, id) && !game.scoperti.includes(id)).sort();
  if (nuovi.length) game.scoperti = [...game.scoperti, ...nuovi].sort();
  return nuovi;
}

// Inizio partita (o salvataggio vecchio): te stesso, i confinanti e i confinanti dei confinanti.
export function initDiscovery(game, g) {
  const visti = new Set([g]);
  for (const v of neighborsOf(game, g)) {
    visti.add(v);
    if (vero(game, v)) for (const w of neighborsOf(game, v)) visti.add(w);
  }
  game.scoperti = [...visti].filter(id => vero(game, id)).sort();
  updateDiscovery(game, g);
}
