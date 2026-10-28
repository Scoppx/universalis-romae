// Battaglie giornaliere: ogni giorno un dado 0-9 per parte più i modificatori.
import { rollD10 } from './rng.js';
import { armyStrength, clamp, log, sliderOf, RIBELLI, difficultyOf } from './state.js';
import { atWar, warBetween, sideOf } from './war.js';
import { orderMove, distancesFrom } from './armies.js';
import { friendly } from './diplomacy.js';
import { colonySuppressed } from './culture.js';

export function resolveBattles(game) {
  for (const a of Object.values(game.eserciti)) a.inBattaglia = false;
  const byProv = {};
  for (const a of Object.values(game.eserciti)) (byProv[a.prov] ??= []).push(a);
  for (const [provId, armies] of Object.entries(byProv)) {
    if (armies.length < 2) continue;
    // la prima coppia in guerra, in ordine stabile: un terzo neutrale non blocca la battaglia
    let first = null, enemy = null;
    for (const x of armies) {
      enemy = armies.find(y => atWar(game, x.owner, y.owner));
      if (enemy) { first = x; break; }
    }
    if (!enemy) continue;
    if (first.owner === RIBELLI || enemy.owner === RIBELLI) {
      // contro i ribelli combatte chi li ha trovati, insieme ai suoi amici
      const altro = first.owner === RIBELLI ? enemy.owner : first.owner;
      battleDay(game, provId, armies.filter(x => x.owner === RIBELLI),
        armies.filter(x => x.owner === altro || (x.owner !== RIBELLI && friendly(game, x.owner, altro))));
      continue;
    }
    // tutti gli eserciti dello stesso lato della guerra combattono insieme
    const war = warBetween(game, first.owner, enemy.owner);
    const lato = sideOf(war, first.owner), altro = sideOf(war, enemy.owner);
    battleDay(game, provId,
      armies.filter(x => sideOf(war, x.owner) === lato),
      armies.filter(x => sideOf(war, x.owner) === altro));
  }
}

function men(side) {
  return side.reduce((s, a) => s + a.fanteria + a.cavalleria, 0);
}

export function battleModifier(game, prov, side) {
  const owner = side[0].owner, n = game.nazioni[owner], t = n.tratti, c = game.balance.combattimento;
  let m = (t.battaglia || 0) + difficultyOf(game, owner).dado;
  const controlla = side.some(a => a.owner === prov.controller);
  if (controlla) m += c.terreno[prov.terreno];
  if (side.some(a => a.owner === prov.owner && a.owner === prov.controller)) m += c.difesaCasa ?? 0; // in casa propria
  if (prov.terreno === 'montagna') m += t.montagna || 0;
  if (n.stabilita >= c.stabilitaDado) m += 1;
  else if (n.stabilita <= -c.stabilitaDado) m -= 1;
  const g = sliderOf(game, owner).guerra, e = game.balance.slider.estremoGuerra;
  if (g >= e && !controlla) m += 1; // dottrina offensiva: meglio in terra nemica
  if (g <= -e && controlla) m += 1; // dottrina difensiva: meglio in casa
  return m;
}

function applyLosses(side, losses, moraleLoss) {
  const total = men(side);
  for (const a of side) {
    const n = a.fanteria + a.cavalleria;
    if (!n) continue;
    const share = losses * n / total;
    a.fanteria -= Math.min(a.fanteria, Math.round(share * a.fanteria / n));
    a.cavalleria -= Math.min(a.cavalleria, Math.round(share * a.cavalleria / n));
    a.morale = Math.max(0, a.morale - moraleLoss);
  }
}

export function battleDay(game, provId, sideA, sideB) {
  const prov = game.province[provId], c = game.balance.combattimento;
  for (const a of [...sideA, ...sideB]) a.inBattaglia = true;
  const strength = side => side.reduce((s, a) => s + armyStrength(game, a), 0);
  const sA = strength(sideA), sB = strength(sideB);
  const rA = rollD10(game) + battleModifier(game, prov, sideA) + 1;
  const rB = rollD10(game) + battleModifier(game, prov, sideB) + 1;
  // il vantaggio del numero sul morale cresce piano e si ferma al doppio
  const numero = r => clamp(r, 0.5, 2) ** (c.esponenteNumero ?? 1);
  applyLosses(sideB, sA * rA * c.perdite, rA * c.morale * numero(sA / Math.max(1, sB)));
  applyLosses(sideA, sB * rB * c.perdite, rB * c.morale * numero(sB / Math.max(1, sA)));
  const beaten = side => side.every(a => a.morale <= 0 || a.fanteria + a.cavalleria < c.minimoUomini);
  // rotta: chi resta con meno di una quota degli uomini nemici è travolto, qualunque sia il morale
  const rotta = (side, altro) => men(side) < men(altro) * (c.rotta ?? 0);
  const aLost = beaten(sideA) || rotta(sideA, sideB), bLost = beaten(sideB) || rotta(sideB, sideA);
  if (!aLost && !bLost) return null;
  // se cadono entrambe, perde chi ha meno uomini
  const loser = aLost && bLost ? (men(sideA) <= men(sideB) ? sideA : sideB) : (aLost ? sideA : sideB);
  const winner = loser === sideA ? sideB : sideA;
  recordBattle(game, winner[0].owner, loser[0].owner);
  log(game, { tipo: 'battaglia', prov: provId, vincitore: winner[0].owner, sconfitto: loser[0].owner });
  for (const a of loser) retreat(game, a);
  if (loser[0].owner === RIBELLI) colonySuppressed(game, provId, winner[0].owner);
  return winner[0].owner;
}

function recordBattle(game, winner, loser) {
  const war = warBetween(game, winner, loser);
  if (!war) return;
  const g = game.balance.guerra;
  const delta = sideOf(war, winner) === 'attaccanti' ? g.puntiBattaglia : -g.puntiBattaglia;
  war.battaglie = clamp(war.battaglie + delta, -g.maxBattaglie, g.maxBattaglie);
}

// Ritirata nella provincia propria più vicina, controllata e senza nemici; altrimenti si scioglie.
// La provincia propria più vicina, controllata e senza nemici: la cerca a cerchi dai vicini. null se non c'è.
export function nearestSafe(game, owner, from) {
  const safe = id => {
    const p = game.province[id];
    return p.owner === owner && p.controller === owner &&
      !Object.values(game.eserciti).some(e => e.prov === id && atWar(game, owner, e.owner));
  };
  const seen = new Set([from]);
  let frontier = [from];
  while (frontier.length) {
    const next = [];
    for (const id of frontier) {
      for (const v of game.province[id].vicini) {
        if (seen.has(v)) continue;
        seen.add(v);
        if (safe(v)) return v;
        next.push(v);
      }
    }
    frontier = next;
  }
  return null;
}

// Ritirata nella provincia propria più vicina, controllata e senza nemici; altrimenti si scioglie.
export function retreat(game, army) {
  const dove = army.fanteria + army.cavalleria < game.balance.combattimento.minimoUomini ? null : nearestSafe(game, army.owner, army.prov);
  if (!dove) { delete game.eserciti[army.id]; return; }
  army.prov = dove;
  army.percorso = [];
  army.morale = 0;
}

const inBattagliaQui = (game, owner, provId) => Object.values(game.eserciti).filter(a => a.owner === owner && a.prov === provId && a.inBattaglia);

export function checkRetreat(game, owner, provId) {
  return inBattagliaQui(game, owner, provId).length ? null : 'nessun tuo esercito in battaglia qui';
}

// Ritirata ordinata dal giocatore: i suoi eserciti in battaglia lì perdono il 10% e scappano; la battaglia conta persa.
export function orderedRetreat(game, owner, provId) {
  const err = checkRetreat(game, owner, provId);
  if (err) return { ok: false, motivo: err };
  const nemico = Object.values(game.eserciti).find(e => e.prov === provId && atWar(game, owner, e.owner));
  const q = game.balance.combattimento.ritirataPerdita;
  for (const a of inBattagliaQui(game, owner, provId)) {
    a.fanteria -= Math.round(a.fanteria * q);
    a.cavalleria -= Math.round(a.cavalleria * q);
    a.inBattaglia = false;
    retreat(game, a);
  }
  if (nemico) recordBattle(game, nemico.owner, owner);
  log(game, { tipo: 'ritirata', prov: provId, nazione: owner });
  return { ok: true };
}

// La provincia sicura più vicina in giorni di marcia, tra quelle che si possono raggiungere. null se non c'è.
export function nearestSafeReachable(game, owner, from) {
  const { dist } = distancesFrom(game, owner, from);
  let best = null;
  for (const [id, d] of Object.entries(dist)) {
    if (id === from) continue;
    const p = game.province[id];
    if (p.owner !== owner || p.controller !== owner) continue;
    if (Object.values(game.eserciti).some(e => e.prov === id && atWar(game, owner, e.owner))) continue;
    if (best === null || d < dist[best] || (d === dist[best] && id < best)) best = id;
  }
  return best;
}

// Ripiego da un assedio: gli eserciti fermi lì marciano verso la provincia sicura più vicina che si può raggiungere.
export function fallBack(game, owner, provId) {
  const mine = Object.values(game.eserciti).filter(a => a.owner === owner && a.prov === provId && !a.percorso.length);
  if (!mine.length) return { ok: false, motivo: 'nessun tuo esercito fermo qui' };
  if (mine.some(a => a.inBattaglia)) return { ok: false, motivo: 'sono in battaglia: usa la ritirata' };
  const dove = nearestSafeReachable(game, owner, provId);
  if (!dove) return { ok: false, motivo: 'nessuna provincia sicura raggiungibile' };
  for (const a of mine) orderMove(game, a.id, dove);
  return { ok: true, verso: dove };
}

export function recoverMorale(game) {
  const c = game.balance.combattimento;
  for (const a of Object.values(game.eserciti)) {
    if (!a.inBattaglia) a.morale = Math.min(c.moraleMax, a.morale + c.recuperoMorale);
  }
}
