// Cultura delle province: malcontento, assimilazione, colonie, fortificazioni; rivolte e indipendenze.
import { clamp, log, sliderOf, RIBELLI, createArmy, newId, bordersNation, provincesOf } from './state.js';
import { nextRandom } from './rng.js';
import { initDiplomacy } from './diplomacy.js';
import { initGovernment } from './government.js';
import { checkSurvival, sendStrandedHome, atWar, addClaims } from './war.js';
import { initAmbitions } from './ambitions.js';
import { influence } from './influence.js';

const C = game => game.balance.cultura;
const COLORI = ['#7a5c8e', '#4f7f6b', '#a0663a', '#5d6f9e', '#8e5a5a', '#6b8e3f', '#9e8a4f', '#4f8e8e'];

// Valori iniziali dei campi di provincia; non tocca quelli già presenti (salvataggi vecchi).
export function initCulture(game) {
  for (const p of Object.values(game.province)) {
    p.assimilazione ??= 0;
    p.assimilazioneDi ??= p.owner;
    p.colonia ??= null;
    p.coloniaProgresso ??= p.colonia ? 100 : null; // le colonie dei salvataggi vecchi sono già pronte
    p.integrazione ??= null; // { da: federato, fine: giorno } per le province di un federato integrato
    p.ribelliDal ??= null;
    p.assedio ??= null; // { nazione, punti } mentre qualcuno la assedia
  }
}

// Una provincia è in integrazione solo finché resta al protettore che l'ha integrata.
export function inIntegration(p) {
  return Boolean(p.integrazione) && p.owner === (p.integrazione.a ?? p.owner);
}

// Una colonia conta solo per chi l'ha fondata, possiede ancora la provincia e l'ha portata a termine.
export function hasColony(p) {
  return p.colonia !== null && p.colonia === p.owner && (p.coloniaProgresso ?? 100) >= 100;
}

const inFormazione = p => p.colonia !== null && p.colonia === p.owner && (p.coloniaProgresso ?? 100) < 100;

// Anni per formare una colonia: dal minimo dove l'influenza è tua al massimo dove è degli altri.
export function colonyYears(game, provId) {
  const k = game.balance.colonie, i = influence(game, provId).valore / game.balance.influenza.massimo;
  return k.anniMin + (k.anniMax - k.anniMin) * i;
}

// Guarnigione: un esercito del padrone, fermo nella provincia, abbastanza grande.
export function garrisoned(game, provId) {
  const p = game.province[provId];
  return Object.values(game.eserciti).some(a => a.owner === p.owner && a.prov === provId && !a.percorso.length &&
    a.fanteria + a.cavalleria >= game.balance.colonie.guarnigione);
}

// Ribelli battuti dal padrone dove una sua colonia si sta formando: la colonia perde parte del cammino.
export function colonySuppressed(game, provId, vincitore) {
  const p = game.province[provId];
  if (p.owner === vincitore && inFormazione(p)) p.coloniaProgresso = Math.max(0, p.coloniaProgresso - game.balance.colonie.perditaRivolta);
}

// Sovraestensione: oltre la soglia di province, ogni provincia in più aggiunge malcontento alle terre straniere.
export function overextension(game, owner, n = provincesOf(game, owner).length) {
  const s = game.balance.sovraestensione;
  return Math.round(Math.min(s.massimo, Math.max(0, n - s.soglia) * s.perProvincia) * 100) / 100;
}

// 0-10: cultura diversa dal padrone (più la sovraestensione), stabilità negativa, accentramento, colonia.
export function malcontent(game, provId) {
  const p = game.province[provId], n = game.nazioni[p.owner], c = C(game);
  let m = p.cultura !== n.cultura ? c.malcontentoCultura + overextension(game, p.owner) : 0;
  m += Math.max(0, -n.stabilita);
  m -= sliderOf(game, p.owner).governo * game.balance.slider.malcontentoAccentramento;
  if (hasColony(p)) m -= c.malcontentoColonia;
  if (inIntegration(p)) m += game.balance.foedus.malcontentoIntegrazione;
  m += influence(game, provId).valore;
  return clamp(Math.round(m * 10) / 10, 0, 10);
}

// Punti di assimilazione al mese; a 100 la provincia prende la cultura del padrone.
export function assimilationRate(game, provId) {
  const p = game.province[provId], n = game.nazioni[p.owner];
  const base = 100 / (C(game).anniAssimilazione * 12);
  const leva = Math.max(0, 1 - sliderOf(game, p.owner).governo * game.balance.slider.assimilazioneAccentramento);
  // l'influenza degli altri rallenta (al massimo ferma) l'assimilazione; una colonia pronta ne salva almeno metà
  const fattore = 1 - influence(game, provId).valore / game.balance.influenza.massimo;
  return base * (1 + (n.tratti.assimilazione || 0)) * leva * (hasColony(p) ? 2 * Math.max(0.5, fattore) : fattore);
}

export function colonyCost(game, provId) {
  const c = C(game);
  return c.coloniaCostoBase + c.coloniaCostoPerTassa * game.province[provId].tasse;
}

function ownProvince(game, id, provId) {
  const n = game.nazioni[id], p = game.province[provId];
  if (!n?.vivo || !game.ordine.includes(id)) return 'nazione inesistente';
  if (!p || p.owner !== id || p.controller !== id) return 'provincia non tua';
  return null;
}

export function checkColony(game, id, provId) {
  const err = ownProvince(game, id, provId);
  if (err) return err;
  const n = game.nazioni[id], p = game.province[provId];
  if (p.cultura === n.cultura) return 'è già della tua cultura';
  if (p.colonia === p.owner) return 'colonia già fondata';
  if (n.tesoro < colonyCost(game, provId)) return 'denaro insufficiente';
  if (n.uomini < C(game).coloniaUomini) return 'uomini insufficienti';
  return null;
}

export function foundColony(game, id, provId) {
  const err = checkColony(game, id, provId);
  if (err) return { ok: false, motivo: err };
  const n = game.nazioni[id];
  n.tesoro -= colonyCost(game, provId);
  n.uomini -= C(game).coloniaUomini;
  game.province[provId].colonia = id;
  game.province[provId].coloniaProgresso = 0;
  log(game, { tipo: 'colonia', prov: provId, nazione: id });
  return { ok: true };
}

export function fortCost(game, provId) {
  const c = C(game), f = game.province[provId].fort;
  return f >= c.fortMax ? null : c.fortificazioneCosti[f];
}

export function checkFortify(game, id, provId) {
  const err = ownProvince(game, id, provId);
  if (err) return err;
  const costo = fortCost(game, provId);
  if (costo === null) return 'fortificazione al massimo';
  if (game.nazioni[id].tesoro < costo) return 'denaro insufficiente';
  return null;
}

export function fortify(game, id, provId) {
  const err = checkFortify(game, id, provId);
  if (err) return { ok: false, motivo: err };
  game.nazioni[id].tesoro -= fortCost(game, provId);
  game.province[provId].fort += 1;
  return { ok: true };
}

// Il record dei ribelli nasce alla prima rivolta: ha i campi che la simulazione legge di ogni popolo.
export function ensureRebels(game) {
  game.nazioni[RIBELLI] ??= {
    id: RIBELLI, nome: 'Ribelli', colore: '#2b2b2b', cultura: '', governo: '', capitale: null,
    tesoro: 0, uomini: 0, stabilita: 0, infamia: 0, tratti: {}, vivo: true, tregue: {}, obiettivo: null,
    relazioni: {}, alleati: [], protettore: null, tributo: null, pretesti: {}, ambascerie: {}, ultimatumInviati: {}
  };
}

function maybeRevolt(game, provId, ribelliIn) {
  const p = game.province[provId], c = C(game);
  if (p.controller !== p.owner || ribelliIn.has(provId)) return;
  const m = malcontent(game, provId);
  if (m <= c.sogliaRivolta) return;
  if (nextRandom(game) >= (m - c.sogliaRivolta) * c.rivoltaPerPunto) return;
  ensureRebels(game);
  createArmy(game, RIBELLI, provId, p.uomini * c.ribelliPerUomo, 0);
  log(game, { tipo: 'rivolta', prov: provId, nazione: p.owner });
}

// Un popolo appena nato ha qualche anno di tregua con i confinanti con cui non è già in guerra.
export function protectNewborn(game, id) {
  const fine = game.day + game.balance.nuoviPopoli.tregua;
  for (const o of game.ordine) {
    if (o === id || !game.nazioni[o].vivo || atWar(game, id, o) || !bordersNation(game, id, o)) continue;
    game.nazioni[id].tregue[o] = Math.max(game.nazioni[id].tregue[o] ?? -1, fine);
    game.nazioni[o].tregue[id] = Math.max(game.nazioni[o].tregue[id] ?? -1, fine);
  }
}

// Popolo nuovo nato da una provincia indipendente: cultura della provincia, capitale lì, tribù.
export function spawnNation(game, provId) {
  const p = game.province[provId], b = game.balance;
  const id = newId(game, `liberi_${provId}_`);
  game.nazioni[id] = {
    id, nome: `Liberi di ${p.nome}`, colore: COLORI[game.ordine.length % COLORI.length],
    cultura: p.cultura, governo: 'tribù', capitale: provId,
    tesoro: p.tasse * b.economia.tasseMese * b.inizio.tesoroMesi, uomini: 0, stabilita: 0, infamia: 0,
    tratti: {}, vivo: true, tregue: {}, obiettivo: null, difficolta: 'normale'
  };
  game.ordine.push(id);
  initDiplomacy(game);
  initGovernment(game);
  initAmbitions(game);
  return id;
}

// Un anno in mano ai ribelli: la provincia va al popolo vivo della sua cultura che vi confina, o a un popolo nuovo.
// Un popolo sparito torna in vita in una provincia (federato integrato che si ribella; Cartagine con i Fenici).
export function revivePeople(game, id, provId, vecchio = game.province[provId].owner) {
  const n = game.nazioni[id], p = game.province[provId], b = game.balance;
  Object.assign(n, { vivo: true, capitale: provId, alleati: [], protettore: null, tributo: null, obiettivo: null,
    tesoro: p.tasse * b.economia.tasseMese * b.inizio.tesoroMesi, uomini: 0, stabilita: 0 });
  initDiplomacy(game);
  initGovernment(game);
  initAmbitions(game);
  log(game, { tipo: 'rinascita', nazione: id, prov: provId, da: vecchio });
}

export function independence(game, provId) {
  const p = game.province[provId], vecchio = p.owner;
  // una provincia in integrazione torna al suo federato, che rinasce se era sparito
  const federato = inIntegration(p) && game.nazioni[p.integrazione.da] && p.integrazione.da !== vecchio ? p.integrazione.da : null;
  const rinato = Boolean(federato) && !game.nazioni[federato].vivo;
  if (rinato) {
    revivePeople(game, federato, provId, vecchio);
    // se ne va arrabbiato: niente foedus di nuovo con chi l'aveva integrato
    for (const [a, b] of [[federato, vecchio], [vecchio, federato]]) {
      game.nazioni[a].relazioni[b] = Math.min(game.nazioni[a].relazioni[b] ?? 0, 0);
    }
  }
  const fratelli = federato ? [federato] : game.ordine.filter(id => id !== vecchio && game.nazioni[id].vivo &&
    game.nazioni[id].cultura === p.cultura && p.vicini.some(v => game.province[v].owner === id));
  const nuovo = fratelli[0] ?? spawnNation(game, provId);
  const popoloNuovo = !fratelli.length || rinato;
  p.integrazione = null;
  if (federato) {
    addClaims(game, federato, Object.values(game.province).filter(q => inIntegration(q) && q.integrazione.da === federato && q.owner !== federato).map(q => q.id));
  }
  p.owner = nuovo;
  p.controller = nuovo;
  p.ribelliDal = null;
  p.assimilazione = 0;
  p.assimilazioneDi = nuovo;
  p.colonia = null; // la città persa porta via la colonia
  p.coloniaProgresso = null;
  for (const a of Object.values(game.eserciti)) {
    if (a.prov === provId && a.owner === RIBELLI) {
      a.owner = nuovo;
      a.percorso = [];
      if (popoloNuovo) { // un popolo appena nato (o rinato) parte con un esercito più grande
        a.fanteria = Math.round(a.fanteria * game.balance.nuoviPopoli.esercito);
        a.cavalleria = Math.round(a.cavalleria * game.balance.nuoviPopoli.esercito);
      }
    }
  }
  if (popoloNuovo) protectNewborn(game, nuovo); // l'indipendenza è riconosciuta: qualche anno di tregua
  log(game, { tipo: 'indipendenza', prov: provId, da: vecchio, a: nuovo });
  checkSurvival(game);
  sendStrandedHome(game);
}

// Ogni mese, in ordine di id: assimilazione (solo se il padrone controlla la provincia), indipendenze, rivolte.
export function monthlyCulture(game) {
  const ribelliIn = new Set(Object.values(game.eserciti).filter(a => a.owner === RIBELLI).map(a => a.prov));
  for (const id of Object.keys(game.province).sort()) {
    const p = game.province[id], n = game.nazioni[p.owner];
    if (!n.vivo) continue;
    if (p.assimilazioneDi !== p.owner) { p.assimilazione = 0; p.assimilazioneDi = p.owner; }
    if (p.integrazione && !inIntegration(p)) p.integrazione = null; // ha cambiato padrone
    if (p.integrazione && game.day >= p.integrazione.fine) {
      p.integrazione = null;
      log(game, { tipo: 'integrata', prov: id, nazione: p.owner });
    }
    if (p.cultura !== n.cultura && p.controller === p.owner) {
      p.assimilazione = Math.min(100, p.assimilazione + assimilationRate(game, id));
      if (p.assimilazione >= 100 - 1e-9) {
        p.cultura = n.cultura;
        p.assimilazione = 0;
        log(game, { tipo: 'assimilata', prov: id, nazione: p.owner });
      }
    }
    if (p.controller === RIBELLI && p.ribelliDal !== null && game.day - p.ribelliDal >= C(game).anniIndipendenza * 365) {
      independence(game, id);
      continue;
    }
    maybeRevolt(game, id, ribelliIn);
    if (inFormazione(p) && p.controller === p.owner) growColony(game, id, ribelliIn);
  }
}

// Una colonia in formazione cresce ogni mese; senza guarnigione o con stabilità negativa può ribellarsi.
function growColony(game, provId, ribelliIn) {
  const p = game.province[provId], k = game.balance.colonie;
  p.coloniaProgresso = Math.min(100, p.coloniaProgresso + 100 / (colonyYears(game, provId) * 12));
  if (p.coloniaProgresso >= 100 - 1e-9) {
    p.coloniaProgresso = 100;
    log(game, { tipo: 'colonia_pronta', prov: provId, nazione: p.owner });
    return;
  }
  if (ribelliIn.has(provId) || (garrisoned(game, provId) && game.nazioni[p.owner].stabilita >= 0)) return;
  if (nextRandom(game) >= k.rivolta) return;
  ensureRebels(game);
  createArmy(game, RIBELLI, provId, p.uomini * C(game).ribelliPerUomo, 0);
  ribelliIn.add(provId);
  log(game, { tipo: 'rivolta', prov: provId, nazione: p.owner, colonia: true });
}
