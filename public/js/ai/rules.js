// IA a regole. Legge lo stato e restituisce comandi; non modifica mai lo stato.
// Fa il lavoro di fino (eserciti, reclute) per tutti, e le scelte strategiche quando Jev non c'è.
import { armiesOf, maxManpower, bordersNation, power, RIBELLI, provincesOf, neighborsOf } from '../sim/state.js';
import { checkSlider } from '../sim/government.js';
import { malcontent, checkColony, colonyCost } from '../sim/culture.js';
import { eventDef } from '../sim/events.js';
import { assaultChance, checkAssault } from '../sim/siege.js';

export { power };
import { atWar, inTruce, hasPretext, sideOf, enemiesOf, scoreFor, peaceCost, validTerms, claimsOn } from '../sim/war.js';
import { distancesFrom } from '../sim/armies.js';
import { relation, friendly, checkProposal, checkEmbassy, checkLeaveFoedus, forzaDifesa } from '../sim/diplomacy.js';
import { stabilityCost } from '../sim/economy.js';
import { isFirstOfMonth } from '../sim/calendar.js';
import { ambitionOf } from '../sim/ambitions.js';
import { hordeOrders } from './orda.js';

export function hashId(id) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function isReviewDay(game, id) {
  return game.day % 91 === hashId(id) % 91;
}

// Eventi in attesa: le regole prendono l'opzione indicata dall'evento.
export function eventAnswers(game, id) {
  return Object.values(game.eventi).filter(e => e.nazione === id).map(e =>
    ({ tipo: 'scegli', nazione: id, evento: e.id, opzione: eventDef(game, e.evento)?.regola })).filter(c => c.opzione);
}

export function isSliderDay(game, id) {
  return game.day % 365 === hashId(id) % 365;
}

// Riforme a regole: prima calmare le province scontente, poi la dottrina secondo i vicini, poi la società secondo i bisogni.
export function sliderDecision(game, id) {
  const n = game.nazioni[id], soglia = game.balance.cultura.sogliaRivolta;
  const mosse = [];
  if (provincesOf(game, id).some(p => malcontent(game, p.id) > soglia)) mosse.push(['governo', 1]);
  const confinanti = neighborsOf(game, id);
  const minaccia = game.ordine.some(o => o !== id && game.nazioni[o].vivo && confinanti.has(o) && power(game, o) > power(game, id));
  mosse.push(['guerra', minaccia ? -1 : 1]);
  mosse.push(['societa', n.uomini < maxManpower(game, id) / 2 ? 1 : -1]);
  const m = mosse.find(([q, v]) => !checkSlider(game, id, q, v));
  return m ? [{ tipo: 'slider', nazione: id, quale: m[0], verso: m[1] }] : [];
}

// Una colonia nella provincia straniera più ricca, in pace e con denaro e uomini che avanzano.
export function colonyDecision(game, id) {
  const n = game.nazioni[id], ia = game.balance.ia, c = game.balance.cultura;
  if (enemiesOfNation(game, id).length || n.uomini < c.coloniaUomini + ia.reclutaSoglia) return [];
  const p = provincesOf(game, id)
    .filter(p => !checkColony(game, id, p.id) && n.tesoro >= colonyCost(game, p.id) + ia.riservaColonia)
    .sort((a, b) => b.tasse - a.tasse || (a.id < b.id ? -1 : 1))[0];
  return p ? [{ tipo: 'colonia', nazione: id, provincia: p.id }] : [];
}

export function enemiesOfNation(game, id) {
  return game.ordine.filter(o => game.nazioni[o].vivo && atWar(game, id, o));
}

export function warCandidates(game, id) {
  const mine = power(game, id), confinanti = neighborsOf(game, id);
  // per riprendersi terre rivendicate si conta anche sugli alleati, che verranno chiamati
  const conAlleati = o => mine + game.nazioni[id].alleati
    .filter(x => game.nazioni[x]?.vivo && !friendly(game, x, o)).reduce((t, x) => t + power(game, x), 0);
  return game.ordine
    .filter(o => o !== id && game.nazioni[o].vivo && !inTruce(game, id, o) && !atWar(game, id, o) && !friendly(game, id, o) && confinanti.has(o))
    .map(o => ({ id: o, rapporto: (claimsOn(game, id, o).length ? conAlleati(o) : mine) / Math.max(1, power(game, o)) }))
    .sort((a, b) => b.rapporto - a.rapporto || a.id.localeCompare(b.id));
}

// Lavoro di fino, uguale per regole e Jev: eserciti ogni 7 giorni (sfalsati) e reclute il primo del mese.
// L'IA unisce i suoi eserciti fermi nella stessa provincia (in marcia o in battaglia restano fuori).
export function mergeIdle(game, id) {
  const per = {};
  for (const a of armiesOf(game, id)) if (!a.percorso.length && !a.inBattaglia) (per[a.prov] ??= []).push(a.id);
  return Object.keys(per).sort().filter(p => per[p].length >= 2).map(p => ({ tipo: 'unisci', nazione: id, eserciti: per[p] }));
}

export function routine(game, id) {
  const cmds = [];
  // in pace un obiettivo di guerra non vale più
  const inWar = Object.values(game.guerre).some(w => sideOf(w, id));
  if (!inWar && game.nazioni[id].obiettivo != null) cmds.push({ tipo: 'obiettivo', nazione: id, provincia: null });
  if ((game.day + hashId(id)) % 7 === 0) {
    const unioni = mergeIdle(game, id);
    // gli eserciti che si uniscono a un altro non ricevono ordini propri
    const assorbiti = new Set(unioni.flatMap(u => u.eserciti.slice(1)));
    cmds.push(...unioni, ...armyOrders(game, id).filter(c => !assorbiti.has(c.esercito)));
  }
  if (isFirstOfMonth(game.day)) cmds.push(...recruitment(game, id));
  return cmds;
}

export function rulesController(game, id) {
  const cmds = [...answerProposals(game, id), ...eventAnswers(game, id)];
  if (game.nazioni[id].orda) return [...cmds, ...hordeOrders(game, id)]; // un'orda marcia e assedia, nient'altro
  // le regole non usano obiettivi: uno rimasto da Jev (o da un salvataggio) si azzera; in pace lo fa la routine
  const inWar = Object.values(game.guerre).some(w => sideOf(w, id));
  if (inWar && game.nazioni[id].obiettivo != null) cmds.push({ tipo: 'obiettivo', nazione: id, provincia: null });
  if (isSliderDay(game, id)) cmds.push(...sliderDecision(game, id));
  if (isReviewDay(game, id)) cmds.push(...strategy(game, id), ...colonyDecision(game, id));
  cmds.push(...routine(game, id));
  return cmds;
}

export function strategy(game, id) {
  const inWar = Object.values(game.guerre).some(w => sideOf(w, id));
  if (inWar) return peaceProposals(game, id);
  const ult = ultimatumDecision(game, id);
  if (ult.length) return ult;
  const war = warDecision(game, id);
  return war.length ? war : diplomacyInitiatives(game, id);
}

// Contro un vicino molto più debole prima si chiede una provincia: se rifiuta, la guerra avrà un pretesto.
export function ultimatumDecision(game, id) {
  const d = game.balance.diplomazia;
  const best = legalWarTargets(game, id)[0];
  if (!best || best.rapporto < d.ultimatumRapporto || hasPretext(game, id, best.id)) return [];
  const prov = Object.values(game.province)
    .filter(p => !checkProposal(game, id, 'ultimatum', best.id, { provincia: p.id }))
    .sort((a, b) => b.tasse - a.tasse || (a.id < b.id ? -1 : 1))[0];
  return prov ? [{ tipo: 'proponi', nazione: id, genere: 'ultimatum', verso: best.id, provincia: prov.id }] : [];
}

// Un'alleanza si accetta con relazione sufficiente; con un nemico comune più forte si chiude un occhio.
export function acceptsAlliance(game, chi, da) {
  const comune = game.ordine.some(x => x !== chi && x !== da && game.nazioni[x].vivo &&
    relation(game, chi, x) < 0 && relation(game, da, x) < 0 && power(game, x) > power(game, chi));
  const sconto = comune ? game.balance.ambizioni?.alleanzaSconto ?? 0 : 0;
  return relation(game, chi, da) >= game.balance.diplomazia.alleanzaMinRelazione - sconto;
}

// Chi rivendica terre altrui cerca un alleato tra i nemici di chi le tiene: prima chi rivendica anche lui, poi chi
// lo odia di più.
function revengeAlly(game, id) {
  for (const x of game.ordine) {
    if (!game.nazioni[x].vivo || !claimsOn(game, id, x).length) continue;
    const ok = o => o !== id && o !== x && game.nazioni[o].vivo && game.ordine.includes(o) &&
      relation(game, o, x) < 0 && !checkProposal(game, id, 'alleanza', o) && acceptsAlliance(game, o, id); // solo chi direbbe sì
    const scelto = game.ordine.filter(ok).sort((a, b) =>
      Number(claimsOn(game, b, x).length > 0) - Number(claimsOn(game, a, x).length > 0) ||
      relation(game, a, x) - relation(game, b, x) || (a < b ? -1 : 1))[0];
    if (scelto) return scelto;
  }
  return null;
}

// Obiettivo di una guerra dell'IA: le province rivendicate, altrimenti le più ricche di confine.
export function warGoal(game, id, target) {
  const riv = claimsOn(game, id, target);
  if (riv.length) return riv;
  return Object.values(game.province)
    .filter(p => p.owner === target && p.vicini.some(v => game.province[v].owner === id))
    .sort((a, b) => b.tasse - a.tasse || (a.id < b.id ? -1 : 1))
    .slice(0, game.balance.ia.obiettivoProvince).map(p => p.id);
}

export function diplomacyInitiatives(game, id) {
  const n = game.nazioni[id], d = game.balance.diplomazia, mine = power(game, id);
  // un federato che è diventato più forte del suo protettore se ne va
  if (n.protettore) return mine > power(game, n.protettore) && !checkLeaveFoedus(game, id) ? [{ tipo: 'esci_foedus', nazione: id }] : [];
  const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const rivincita = revengeAlly(game, id);
  if (rivincita) return [{ tipo: 'proponi', nazione: id, genere: 'alleanza', verso: rivincita }];
  const confinanti = neighborsOf(game, id);
  const vicini = game.ordine.filter(o => o !== id && game.nazioni[o].vivo && confinanti.has(o) && !atWar(game, id, o));
  const foedus = vicini.filter(o => !checkProposal(game, id, 'foedus', o)).sort(byId)[0];
  if (foedus) return [{ tipo: 'proponi', nazione: id, genere: 'foedus', verso: foedus }];
  if (vicini.some(o => power(game, o) > mine * 1.2 && !friendly(game, id, o))) {
    const amico = vicini
      .filter(o => power(game, o) <= mine * 1.2 && relation(game, id, o) >= d.alleanzaMinRelazione && !checkProposal(game, id, 'alleanza', o))
      .sort((a, b) => power(game, b) - power(game, a) || byId(a, b))[0];
    if (amico) return [{ tipo: 'proponi', nazione: id, genere: 'alleanza', verso: amico }];
  }
  const forte = vicini.filter(o => relation(game, id, o) < 50).sort((a, b) => power(game, b) - power(game, a) || byId(a, b))[0];
  if (forte && !checkEmbassy(game, id, forte) && n.tesoro >= d.ambasceriaCosto + game.balance.ia.riservaTesoro) {
    return [{ tipo: 'ambasceria', nazione: id, verso: forte }];
  }
  return [];
}

// Vicini che il codice permette di attaccare: sotto la soglia d'infamia, e con pretesto o stabilità non negativa.
export function legalWarTargets(game, id) {
  const n = game.nazioni[id];
  if (n.protettore) return [];
  if (n.infamia >= game.balance.infamia.soglia) return [];
  if (game.day < (game.balance.ia.anniDiRespiro ?? 0) * 365) return []; // i primi anni l'IA non attacca
  return warCandidates(game, id).filter(c => hasPretext(game, id, c.id) || n.stabilita >= 0);
}

// I popoli che possiedono province della regione dell'ambizione (nessuno se l'ambizione è sopravvivere).
export function ambitionTargets(game, id) {
  const a = ambitionOf(game, id);
  if (a?.tipo !== 'regione') return [];
  return [...new Set(a.province.map(p => game.province[p]?.owner).filter(o => o && o !== id))].sort();
}

// Si attacca solo con abbastanza vantaggio (di più se l'ambizione è sopravvivere); tra i bersagli possibili
// si preferisce chi sta nella regione dell'ambizione.
export function warDecision(game, id) {
  const amb = game.balance.ambizioni, a = ambitionOf(game, id);
  const soglia = game.balance.ia.rapportoGuerra * (a?.tipo === 'sopravvivere' ? amb?.prudenza ?? 1 : 1);
  const nella = new Set(ambitionTargets(game, id));
  const preferito = c => nella.has(c.id) || claimsOn(game, id, c.id).length > 0; // la sua regione o terre rivendicate
  const peso = c => c.rapporto * (preferito(c) ? amb?.preferenzaRegione ?? 1 : 1);
  const best = legalWarTargets(game, id).filter(c => c.rapporto >= soglia)
    .sort((x, y) => peso(y) - peso(x) || x.id.localeCompare(y.id))[0];
  return best ? [{ tipo: 'dichiara_guerra', nazione: id, contro: best.id, obiettivo: warGoal(game, id, best.id) }] : [];
}

// Guerra con un obiettivo: prese le province obiettivo si chiede la pace per quelle; senza risultati dopo qualche
// anno, o se l'obiettivo non è più del nemico, pace bianca.
function goalPeace(game, war, id, side, enemySide) {
  const ob = war.obiettivo.province.filter(p => war[enemySide].includes(game.province[p]?.owner));
  const bianca = { tipo: 'proponi_pace', nazione: id, guerra: war.id, termini: { ricevente: id, province: [] } };
  if (!ob.length) return bianca;
  const t = { ricevente: id, province: ob };
  if (ob.every(p => war[side].includes(game.province[p].controller)) && !validTerms(game, war, id, t)) {
    return { tipo: 'proponi_pace', nazione: id, guerra: war.id, termini: t };
  }
  return game.day - war.inizio >= game.balance.ia.obiettivoAnni * 365 ? bianca : null;
}

export function peaceProposals(game, id) {
  const ia = game.balance.ia;
  const cmds = [];
  for (const war of Object.values(game.guerre).filter(w => sideOf(w, id))) {
    const side = sideOf(war, id);
    if (war[side][0] !== id) continue; // decide il capofila
    if (Object.values(game.proposte).some(p => p.guerra === war.id && p.da === id)) continue;
    const enemySide = side === 'attaccanti' ? 'difensori' : 'attaccanti';
    const enemyLeader = enemiesOf(war, side)[0];
    const s = scoreFor(game, war, id);
    const byTax = (a, b) => b.tasse - a.tasse || a.id.localeCompare(b.id);
    if (war.obiettivo?.nazione === id && s > ia.resaPunteggio) {
      const pace = goalPeace(game, war, id, side, enemySide);
      if (pace) cmds.push(pace);
      continue;
    }
    if (s >= ia.pacePunteggio) {
      const occupied = Object.values(game.province)
        .filter(p => war[enemySide].includes(p.owner) && war[side].includes(p.controller)).sort(byTax);
      const scelte = [];
      for (const p of occupied) {
        const t = { province: [...scelte, p.id] };
        if (peaceCost(game, war, id, t) <= s && !validTerms(game, war, id, t)) scelte.push(p.id);
      }
      if (scelte.length) { cmds.push({ tipo: 'proponi_pace', nazione: id, guerra: war.id, termini: { ricevente: id, province: scelte } }); continue; }
      // vince ma non può prendere nulla (capitale salva, quota, costi): resta la pace bianca per stanchezza
    }
    if (s <= ia.resaPunteggio) {
      const lost = Object.values(game.province)
        .filter(p => war[side].includes(p.owner) && war[enemySide].includes(p.controller)).sort(byTax);
      const scelte = [];
      for (const p of lost) {
        const t = { province: [...scelte, p.id] };
        if (peaceCost(game, war, enemyLeader, t) <= -s && !validTerms(game, war, enemyLeader, t)) scelte.push(p.id);
      }
      cmds.push({ tipo: 'proponi_pace', nazione: id, guerra: war.id, termini: { ricevente: enemyLeader, province: scelte } });
    } else if (game.day - war.inizio >= ia.paceBiancaAnni * 365 &&
      (Math.abs(s) < 10 || game.day - war.inizio >= ia.stanchezzaAnni * 365)) { // dopo tanti anni la stanchezza vince
      cmds.push({ tipo: 'proponi_pace', nazione: id, guerra: war.id, termini: { ricevente: id, province: [] } });
    }
  }
  return cmds;
}

// Pace: accetta ciò che riceve, cede solo se il costo non supera di 10 il vantaggio del nemico.
// Altri tipi: relazioni e rapporti di forze.
export function answerProposals(game, id) {
  const ia = game.balance.ia;
  const d = game.balance.diplomazia;
  const cmds = [];
  for (const p of Object.values(game.proposte)) {
    if (p.a !== id) continue;
    let accetta;
    switch (p.tipo) {
      case 'pace': {
        const war = game.guerre[p.guerra];
        accetta = p.termini.ricevente === id ||
          peaceCost(game, war, p.termini.ricevente, p.termini) <= -scoreFor(game, war, id) + 10 ||
          (p.termini.province.length === 0 && !p.termini.denari && game.day - war.inizio >= ia.stanchezzaAnni * 365); // stanchezza: solo la pace bianca
        break;
      }
      case 'alleanza': accetta = acceptsAlliance(game, id, p.da); break;
      case 'foedus': accetta = relation(game, id, p.da) >= d.foedusMinRelazione; break;
      case 'tributo': accetta = power(game, p.da) >= 2 * power(game, id); break;
      case 'ultimatum': accetta = power(game, p.da) >= d.ultimatumRapporto * forzaDifesa(game, id); break; // con i suoi alleati
      case 'chiamata': accetta = relation(game, id, p.da) >= d.chiamataMinRelazione; break;
      default: accetta = false;
    }
    cmds.push({ tipo: 'rispondi', nazione: id, proposta: p.id, accetta });
  }
  return cmds;
}

// Colonie in formazione → esercito (fermo, abbastanza grande) che le presidia: prima chi è già lì, poi il più grande.
function garrisonPlan(game, id, armies) {
  const min = game.balance.colonie?.guarnigione ?? Infinity, plan = new Map();
  const colonie = Object.values(game.province)
    .filter(p => p.owner === id && p.colonia === id && (p.coloniaProgresso ?? 100) < 100).map(p => p.id).sort();
  const liberi = armies.filter(a => !a.inBattaglia && !a.percorso.length && a.fanteria + a.cavalleria >= min);
  for (const c of colonie) {
    const usati = new Set(plan.keys());
    const qui = liberi.find(a => a.prov === c && !usati.has(a.id));
    const grande = [...liberi].filter(a => !usati.has(a.id))
      .sort((x, y) => (y.fanteria + y.cavalleria) - (x.fanteria + x.cavalleria) || (x.id < y.id ? -1 : 1))[0];
    const scelto = qui ?? grande;
    if (scelto) plan.set(scelto.id, c);
  }
  return plan;
}

export function armyOrders(game, id) {
  const cmds = [];
  const armies = armiesOf(game, id);
  if (!armies.length) return cmds;
  const enemies = enemiesOfNation(game, id);
  const capital = game.nazioni[id].capitale;
  // province proprie tenute o invase dai ribelli: si reprimono anche in pace
  const ribelliIn = new Set(Object.values(game.eserciti).filter(e => e.owner === RIBELLI).map(e => e.prov));
  const rivolte = Object.values(game.province).filter(p => p.owner === id && (p.controller === RIBELLI || ribelliIn.has(p.id)));
  const pronti = [], assalti = new Set();
  // in pace: un esercito abbastanza grande di guarnigione in ogni colonia in formazione, gli altri a casa
  const presidi = !enemies.length && !rivolte.length ? garrisonPlan(game, id, armies) : new Map();
  for (const a of armies) {
    if (a.inBattaglia || a.percorso.length) continue;
    if (!enemies.length && !rivolte.length) {
      const dove = presidi.get(a.id) ?? capital;
      if (a.prov !== dove) cmds.push({ tipo: 'muovi', nazione: id, esercito: a.id, verso: dove });
      continue;
    }
    const here = game.province[a.prov];
    if (here.controller !== id && (enemies.includes(here.controller) || (here.controller === RIBELLI && here.owner === id))) {
      // sta assediando: all'assalto solo con buone probabilità, una volta per provincia
      if (!assalti.has(here.id) && !checkAssault(game, id, here.id) && assaultChance(game, id, here) >= game.balance.ia.assaltoSoglia) {
        assalti.add(here.id);
        cmds.push({ tipo: 'assalto', nazione: id, provincia: here.id });
      }
      continue;
    }
    if (a.morale < game.balance.combattimento.moraleMax / 2) continue; // si riprende
    pronti.push({ a, dist: distancesFrom(game, id, a.prov).dist });
  }
  if (!pronti.length) return cmds;
  // contro ogni rivolta va l'esercito più vicino, anche se il consiglio ha scelto un obiettivo
  const assegnati = new Map();
  for (const p of [...rivolte].sort((x, y) => (x.id < y.id ? -1 : 1))) {
    let scelto = null;
    for (const x of pronti) {
      if (assegnati.has(x.a.id) || x.dist[p.id] === undefined) continue;
      if (!scelto || x.dist[p.id] < scelto.dist[p.id] || (x.dist[p.id] === scelto.dist[p.id] && x.a.id < scelto.a.id)) scelto = x;
    }
    if (scelto) assegnati.set(scelto.a.id, p.id);
  }
  // solo province tenute da un nemico: quelle occupate da un terzo non si possono assediare
  // nelle guerre con un obiettivo si va solo sulle province obiettivo (le proprie si difendono sempre)
  const limiti = Object.values(game.guerre).filter(w => w.obiettivo?.nazione === id);
  const fuoriObiettivo = p => limiti.some(w => enemiesOf(w, sideOf(w, id)).includes(p.owner) && !w.obiettivo.province.includes(p.id));
  const nemiche = Object.values(game.province).filter(p =>
    enemies.includes(p.controller) && (p.owner === id || enemies.includes(p.owner)) && !(p.owner !== id && fuoriObiettivo(p)));
  const targets = [...nemiche, ...rivolte.filter(p => !nemiche.includes(p))];
  const ob = game.nazioni[id].obiettivo;
  for (const { a, dist } of pronti) {
    // obiettivo deciso dal consiglio: un bersaglio nemico, oppure la capitale da presidiare
    const obValido = ob && dist[ob] !== undefined && (targets.some(p => p.id === ob) ||
      (ob === capital && game.province[ob].owner === id && game.province[ob].controller === id));
    let best = assegnati.get(a.id) ?? (obValido ? ob : null);
    if (!best) {
      for (const p of targets) {
        if (dist[p.id] === undefined) continue;
        if (best === null || dist[p.id] < dist[best] || (dist[p.id] === dist[best] && p.id < best)) best = p.id;
      }
    }
    if (best && best !== a.prov) cmds.push({ tipo: 'muovi', nazione: id, esercito: a.id, verso: best });
  }
  return cmds;
}

export function recruitment(game, id) {
  const n = game.nazioni[id], ia = game.balance.ia, c = game.balance.costi;
  const cmds = [];
  const men = armiesOf(game, id).reduce((s, a) => s + a.fanteria + a.cavalleria, 0);
  const deficit = Math.round(maxManpower(game, id) * ia.esercitoObiettivo) - men;
  const capital = game.province[n.capitale];
  if (deficit > 0 && n.uomini >= ia.reclutaSoglia && capital.controller === id) {
    const total = Math.floor(Math.min(n.uomini, deficit) / 100) * 100;
    const cavalleria = Math.round(total * 0.1), fanteria = total - cavalleria;
    const costo = fanteria / 1000 * c.fanteria1000 + cavalleria / 1000 * c.cavalleria1000;
    if (total > 0 && n.tesoro >= costo + ia.riservaTesoro) {
      cmds.push({ tipo: 'recluta', nazione: id, provincia: n.capitale, fanteria, cavalleria });
    }
  }
  if (!cmds.length && n.stabilita < 1 && !enemiesOfNation(game, id).length &&
      n.tesoro >= stabilityCost(game, id) + ia.riservaTesoro) {
    cmds.push({ tipo: 'alza_stabilita', nazione: id });
  }
  return cmds;
}
