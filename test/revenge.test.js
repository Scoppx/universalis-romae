import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './fixtures.js';
import { createArmy } from '../public/js/sim/state.js';
import { declareWar, makePeace, addClaims } from '../public/js/sim/war.js';
import { applyCommand } from '../public/js/sim/commands.js';
import { changeRelation } from '../public/js/sim/diplomacy.js';
import { diplomacyInitiatives, warCandidates, warDecision, armyOrders, peaceProposals, answerProposals, warGoal } from '../public/js/ai/rules.js';
import { loadData } from '../tools/load-data.js';
import { createSession } from '../public/js/ui/session.js';
import { serialize, deserialize } from '../public/js/ui/save.js';

// fixture: roma a, b; volsci c, f; latini d, e; siculi g. Roma ha preso c ai Volsci, che la rivendicano.
const rivincita = () => {
  const g = makeGame();
  for (const a of Object.values(g.eserciti)) delete g.eserciti[a.id];
  g.province.c.owner = 'roma'; g.province.c.controller = 'roma';
  addClaims(g, 'volsci', ['c']);
  g.day = 20 * 365; // passati gli anni di respiro
  return g;
};

test('rivincita: chi rivendica cerca alleati tra i nemici del vincitore', () => {
  const g = rivincita();
  changeRelation(g, 'latini', 'roma', -150);
  g.nazioni.latini.relazioni.volsci = 50; // i Latini accetterebbero
  assert.deepEqual(diplomacyInitiatives(g, 'volsci'), [{ tipo: 'proponi', nazione: 'volsci', genere: 'alleanza', verso: 'latini' }]);
  const h = rivincita(); // nessun nemico di Roma: niente alleanza di rivincita
  assert.ok(!diplomacyInitiatives(h, 'volsci').some(c => c.genere === 'alleanza' && c.verso === 'latini'));
});

test('rivincita: con un nemico comune più forte si accetta l\'alleanza anche con relazione un po\' più bassa', () => {
  const g = rivincita();
  const min = g.balance.diplomazia.alleanzaMinRelazione;
  g.nazioni.latini.relazioni.volsci = min - 15; g.nazioni.volsci.relazioni.latini = min - 15;
  changeRelation(g, 'latini', 'roma', -150); changeRelation(g, 'volsci', 'roma', -150);
  createArmy(g, 'roma', 'a', 30000, 0);
  applyCommand(g, { tipo: 'proponi', nazione: 'volsci', genere: 'alleanza', verso: 'latini' });
  assert.equal(answerProposals(g, 'latini')[0].accetta, true);
});

test('rivincita: il rapporto contro chi tiene le terre rivendicate conta gli alleati', () => {
  const g = rivincita();
  const solo = warCandidates(g, 'volsci').find(c => c.id === 'roma').rapporto;
  g.nazioni.volsci.alleati.push('latini'); g.nazioni.latini.alleati.push('volsci');
  assert.ok(warCandidates(g, 'volsci').find(c => c.id === 'roma').rapporto > solo);
});

test('obiettivo: l\'IA dichiara guerra per le province rivendicate o per due di confine', () => {
  const g = rivincita();
  assert.deepEqual(warGoal(g, 'volsci', 'roma'), ['c']);
  assert.deepEqual(warGoal(g, 'latini', 'roma'), ['a', 'b']); // nessuna rivendicazione: le due più ricche di confine
  g.nazioni.volsci.uomini = 0; createArmy(g, 'volsci', 'f', 50000, 0);
  g.nazioni.volsci.tregue.siculi = g.day + 365; g.nazioni.volsci.tregue.latini = g.day + 365; // i più deboli sono fuori gioco
  const [cmd] = warDecision(g, 'volsci');
  assert.deepEqual(cmd, { tipo: 'dichiara_guerra', nazione: 'volsci', contro: 'roma', obiettivo: ['c'] });
  applyCommand(g, cmd);
  const w = Object.values(g.guerre)[0];
  assert.deepEqual(w.obiettivo, { nazione: 'volsci', province: ['c'] });
  const g2 = makeGame();
  applyCommand(g2, { tipo: 'dichiara_guerra', nazione: 'roma', contro: 'volsci' }); // il giocatore: nessun limite
  assert.equal(Object.values(g2.guerre)[0].obiettivo, undefined);
});

test('obiettivo: gli eserciti vanno solo sulle province obiettivo; prese, si chiede la pace per quelle', () => {
  const g = rivincita();
  g.province.b.owner = 'roma';
  const a = createArmy(g, 'volsci', 'f', 8000, 0);
  applyCommand(g, { tipo: 'dichiara_guerra', nazione: 'volsci', contro: 'roma', obiettivo: ['c'] });
  assert.deepEqual(armyOrders(g, 'volsci'), [{ tipo: 'muovi', nazione: 'volsci', esercito: a.id, verso: 'c' }]);
  a.prov = 'c'; g.province.c.controller = 'volsci';
  assert.ok(!armyOrders(g, 'volsci').some(c => c.tipo === 'muovi' && c.verso !== 'c')); // non va oltre
  const w = Object.values(g.guerre)[0];
  assert.deepEqual(peaceProposals(g, 'volsci'), [{ tipo: 'proponi_pace', nazione: 'volsci', guerra: w.id, termini: { ricevente: 'volsci', province: ['c'] } }]);
});

test('obiettivo: dopo 5 anni senza risultati, o se l\'obiettivo non è più del nemico, pace bianca', () => {
  const g = rivincita();
  applyCommand(g, { tipo: 'dichiara_guerra', nazione: 'volsci', contro: 'roma', obiettivo: ['c'] });
  const w = Object.values(g.guerre)[0];
  assert.deepEqual(peaceProposals(g, 'volsci'), []);
  g.day += 5 * 365;
  assert.deepEqual(peaceProposals(g, 'volsci'), [{ tipo: 'proponi_pace', nazione: 'volsci', guerra: w.id, termini: { ricevente: 'volsci', province: [] } }]);
  const h = rivincita();
  applyCommand(h, { tipo: 'dichiara_guerra', nazione: 'volsci', contro: 'roma', obiettivo: ['c'] });
  h.province.c.owner = 'latini'; h.province.c.controller = 'latini'; // ceduta a terzi
  const w2 = Object.values(h.guerre)[0];
  assert.deepEqual(peaceProposals(h, 'volsci'), [{ tipo: 'proponi_pace', nazione: 'volsci', guerra: w2.id, termini: { ricevente: 'volsci', province: [] } }]);
});

test('obiettivo nei salvataggi', () => {
  const data = loadData();
  const s = createSession(data, 'roma', 1);
  const g = s.game;
  const target = g.ordine.find(o => o !== 'roma' && Object.values(g.province).some(p => p.owner === o && p.vicini.some(v => g.province[v].owner === 'roma')));
  const prov = Object.values(g.province).find(p => p.owner === 'roma').id;
  const { guerra } = declareWar(g, target, 'roma', [prov]);
  assert.deepEqual(g.guerre[guerra].obiettivo, { nazione: target, province: [prov] });
  const r = deserialize(serialize(s), data);
  assert.equal(r.ok, true, r.motivo);
  const old = JSON.parse(serialize(s));
  old.game.guerre[guerra].obiettivo = { nazione: target, province: ['atlantide'] };
  assert.equal(deserialize(JSON.stringify(old), data).ok, false);
  assert.ok(makePeace);
});
