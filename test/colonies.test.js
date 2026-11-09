import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, senzaInfluenza } from './fixtures.js';
import { loadData } from '../tools/load-data.js';
import { createGame } from '../public/js/sim/setup.js';
import { createArmy, RIBELLI } from '../public/js/sim/state.js';
import { foundColony, hasColony, colonyYears, garrisoned, monthlyCulture, independence, ensureRebels } from '../public/js/sim/culture.js';
import { battleDay } from '../public/js/sim/combat.js';
import { createSession } from '../public/js/ui/session.js';
import { serialize, deserialize } from '../public/js/ui/save.js';

// fixture: roma a, b; b di cultura volsca, con denaro e uomini per la colonia
const conColonia = () => {
  const g = senzaInfluenza(makeGame());
  g.province.b.cultura = 'volsca';
  g.nazioni.roma.tesoro = 1000; g.nazioni.roma.uomini = 5000;
  assert.deepEqual(foundColony(g, 'roma', 'b'), { ok: true });
  return g;
};
const mai = g => { g.rng = { ...g.rng }; g.balance = structuredClone(g.balance); g.balance.colonie.rivolta = 0; };

test('colonia: cresce in 10 anni dove l\'influenza è tua, pronta solo alla fine', () => {
  const g = conColonia();
  mai(g);
  assert.equal(g.province.b.coloniaProgresso, 0);
  assert.equal(colonyYears(g, 'b'), 10);
  for (let i = 0; i < 60; i++) monthlyCulture(g);
  assert.ok(Math.abs(g.province.b.coloniaProgresso - 50) < 0.1, `${g.province.b.coloniaProgresso}`);
  assert.equal(hasColony(g.province.b), false);
  g.log = [];
  for (let i = 0; i < 60; i++) monthlyCulture(g);
  assert.equal(hasColony(g.province.b), true);
  assert.ok(g.log.some(e => e.tipo === 'colonia_pronta' && e.prov === 'b' && e.nazione === 'roma'));
});

test('colonia: 20 anni in mezzo agli altri', () => {
  const g = createGame({ ...loadData(), seed: 1 });
  g.province.mediolanum.owner = 'roma'; g.province.mediolanum.controller = 'roma';
  g.balance = structuredClone(g.balance);
  g.balance.influenza.massimo = 1; // influenza al massimo
  assert.equal(colonyYears(g, 'mediolanum'), 20);
});

test('colonia in formazione: si ribella senza guarnigione, non con 1000 uomini e stabilità 0', () => {
  const g = conColonia();
  g.balance = structuredClone(g.balance);
  g.balance.colonie.rivolta = 1; // il dado la fa sempre scattare
  g.balance.cultura.rivoltaPerPunto = 0; // niente rivolte per malcontento
  createArmy(g, 'roma', 'b', 1000, 0);
  assert.equal(garrisoned(g, 'b'), true);
  monthlyCulture(g);
  assert.ok(!Object.values(g.eserciti).some(a => a.owner === RIBELLI));
  g.nazioni.roma.stabilita = -1;
  g.log = [];
  monthlyCulture(g);
  assert.ok(Object.values(g.eserciti).some(a => a.owner === RIBELLI && a.prov === 'b'));
  assert.ok(g.log.some(e => e.tipo === 'rivolta' && e.prov === 'b' && e.colonia === true));
  const h = conColonia();
  h.balance = structuredClone(h.balance);
  h.balance.colonie.rivolta = 1; h.balance.cultura.rivoltaPerPunto = 0;
  createArmy(h, 'roma', 'b', 999, 0); // troppo piccolo per fare da guarnigione
  assert.equal(garrisoned(h, 'b'), false);
  monthlyCulture(h);
  assert.ok(Object.values(h.eserciti).some(a => a.owner === RIBELLI));
});

test('colonia: rivolta soffocata −25, città persa → colonia cancellata', () => {
  const g = conColonia();
  g.province.b.coloniaProgresso = 60;
  ensureRebels(g);
  const rib = createArmy(g, RIBELLI, 'b', 200, 0);
  rib.morale = 0;
  const mio = createArmy(g, 'roma', 'b', 5000, 0);
  assert.equal(battleDay(g, 'b', [mio], [rib]), 'roma');
  assert.equal(g.province.b.coloniaProgresso, 35);
  g.province.b.coloniaProgresso = 10;
  const rib2 = createArmy(g, RIBELLI, 'b', 200, 0);
  rib2.morale = 0;
  battleDay(g, 'b', [mio], [rib2]);
  assert.equal(g.province.b.coloniaProgresso, 0);
  g.province.b.controller = RIBELLI;
  independence(g, 'b');
  assert.equal(g.province.b.colonia, null);
  assert.equal(g.province.b.coloniaProgresso, null);
});

test('colonia nella scheda: percentuale e anno in cui sarà pronta', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = conColonia();
  mai(g);
  for (let i = 0; i < 48; i++) monthlyCulture(g);
  const v = V.provinceInfo(g, 'b', 'roma');
  assert.equal(v.colonia.progresso, 40);
  assert.equal(v.colonia.pronta, 747); // il giorno resta il primo del 753: mancano 6 anni
  assert.match(H.provinceHtml(v), /Colonia<\/td><td>40% \(pronta nel 747 a\.C\.\)/);
  g.province.b.coloniaProgresso = 100;
  assert.match(H.provinceHtml(V.provinceInfo(g, 'b', 'roma')), /Colonia<\/td><td>pronta/);
  assert.equal(V.provinceInfo(g, 'a', 'roma').colonia, null);
});

test('colonia nei salvataggi: progresso salvato, vecchie colonie pronte, valori assurdi rifiutati', () => {
  const data = loadData();
  const s = createSession(data, 'roma', 1);
  s.game.province.roma.colonia = 'roma'; s.game.province.roma.coloniaProgresso = 30;
  const r = deserialize(serialize(s), data);
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.session.game.province.roma.coloniaProgresso, 30);
  const old = JSON.parse(serialize(s));
  delete old.game.province.roma.coloniaProgresso;
  const r2 = deserialize(JSON.stringify(old), data);
  assert.equal(r2.session.game.province.roma.coloniaProgresso, 100);
  old.game.province.roma.coloniaProgresso = 140;
  assert.equal(deserialize(JSON.stringify(old), data).ok, false);
});
