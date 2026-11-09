// Orde galliche: popoli senza province che arrivano con eserciti numerosi, saccheggiano le province che prendono
// e, quando ne tengono abbastanza nella loro regione, si stabiliscono lì e diventano un popolo normale.
import { createArmy, log, isHorde } from './state.js';
import { initDiplomacy } from './diplomacy.js';
import { initGovernment } from './government.js';
import { initAmbitions } from './ambitions.js';
import { checkSurvival } from './war.js';

export { isHorde };

export function activateHorde(game, popolo, bersaglio = null) {
  const d = game.dormienti?.[popolo], conf = game.ambizioni?.orde?.[popolo];
  if (!d || !conf) return null;
  delete game.dormienti[popolo];
  game.nazioni[popolo] = {
    id: popolo, nome: d.nome, colore: d.colore, cultura: d.cultura, governo: d.governo, capitale: d.capitale,
    tesoro: 0, uomini: 0, stabilita: 0, infamia: 0, tratti: { ...d.tratti }, vivo: true, tregue: {}, obiettivo: null,
    difficolta: d.difficolta ?? 'normale', orda: { regione: conf.regione, prima: null, ...(bersaglio ? { bersaglio } : {}) }
  };
  game.ordine.push(popolo);
  initDiplomacy(game);
  initGovernment(game);
  initAmbitions(game);
  const o = game.balance.orde;
  for (let i = 0; i < o.eserciti; i++) createArmy(game, popolo, conf.ingresso, o.fanteria, o.cavalleria);
  log(game, { tipo: 'orda', nazione: popolo, prov: conf.ingresso });
  return popolo;
}

// Una provincia appena presa dall'orda: saccheggio, prima presa nella regione, e forse l'insediamento.
export function hordeTook(game, id, prov) {
  const n = game.nazioni[id];
  n.tesoro += prov.tasse * game.balance.economia.tasseMese * game.balance.orde.saccheggio;
  const regione = game.ambizioni.regioni[n.orda.regione].province;
  if (n.orda.bersaglio && prov.owner === n.orda.bersaglio) delete n.orda.bersaglio; // colpito chi l'ha chiamata: ora a casa
  if (regione.includes(prov.id) && n.orda.prima === null) n.orda.prima = prov.id;
  checkSettle(game, id);
}

export function checkSettle(game, id) {
  const n = game.nazioni[id];
  if (!n?.orda) return;
  const prese = game.ambizioni.regioni[n.orda.regione].province.map(p => game.province[p]).filter(p => p.controller === id);
  if (prese.length < game.balance.orde.insediamento) return;
  for (const p of prese) {
    p.owner = id;
    p.assimilazione = 0;
    p.assimilazioneDi = id;
    p.colonia = null;
  p.coloniaProgresso = null;
    p.ribelliDal = null;
  }
  n.capitale = n.orda.prima ?? prese[0].id;
  n.orda = null;
  log(game, { tipo: 'insediamento', nazione: id, prov: n.capitale });
  checkSurvival(game); // chi ha perso le sue ultime province sparisce
}

const ORDINE_ORDE = ['insubri', 'boi', 'senoni'];

// Il primo del mese: un'orda scende quando un popolo ha troppe tasse nella sua zona padana, o in tutta Italia
// (allora la prima ancora dormiente). Al più una per mese; punta prima sulle terre di quel popolo.
export function hordeTriggers(game) {
  const o = game.balance.orde, conf = game.ambizioni?.orde;
  if (!conf || o.quotaZona === undefined) return null;
  const restano = ORDINE_ORDE.filter(k => game.dormienti?.[k] && conf[k]);
  if (!restano.length) return null;
  const forte = province => {
    const tot = province.reduce((s, p) => s + p.tasse, 0), per = {};
    for (const p of province) per[p.owner] = (per[p.owner] ?? 0) + p.tasse;
    const chi = Object.keys(per).filter(id => game.nazioni[id]?.vivo && !game.nazioni[id].orda && game.ordine.includes(id))
      .sort((a, b) => per[b] - per[a] || (a < b ? -1 : 1))[0];
    return chi && tot > 0 ? { chi, quota: per[chi] / tot } : null;
  };
  // la zona conta solo per chi è forte anche in Italia: dominare il proprio angolo del nord non basta
  const tutte = Object.values(game.province), totale = tutte.reduce((s, p) => s + p.tasse, 0);
  const inItalia = id => tutte.filter(p => p.owner === id).reduce((s, p) => s + p.tasse, 0) / totale;
  for (const k of restano) {
    const zona = (conf[k].zona ?? [conf[k].regione]).flatMap(r => game.ambizioni.regioni[r]?.province ?? []).map(id => game.province[id]);
    const f = forte(zona);
    if (f && f.quota >= o.quotaZona && inItalia(f.chi) >= (o.quotaItaliaZona ?? 0)) return activateHorde(game, k, f.chi);
  }
  const f = forte(tutte);
  if (f && f.quota >= o.quotaItalia) return activateHorde(game, restano[0], f.chi);
  return null;
}
