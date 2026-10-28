import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../tools/load-data.js';
import { createGame } from '../public/js/sim/setup.js';
import { createArmy } from '../public/js/sim/state.js';
import { declareWar } from '../public/js/sim/war.js';
import { influence } from '../public/js/sim/influence.js';
import { malcontent, assimilationRate, independence, ensureRebels } from '../public/js/sim/culture.js';

const partita = () => createGame({ ...loadData(), seed: 1 });
const dai = (g, chi, ...ids) => { for (const id of ids) { g.province[id].owner = chi; g.province[id].controller = chi; } };
// velocità di assimilazione di prima dell'influenza (Roma: nessun tratto, slider a 0)
const base = g => 100 / (g.balance.cultura.anniAssimilazione * 12);

test('influenza: una provincia straniera unita al tuo territorio e vicina pesa poco', () => {
  const g = partita();
  dai(g, 'roma', 'veio', 'fidenae');
  const v = influence(g, 'veio');
  assert.ok(v.valore <= 0.5, `valore ${v.valore}`);
  assert.ok(!v.cause.some(c => c.includes('staccata')));
  assert.ok(malcontent(g, 'veio') <= 3.5);
  assert.deepEqual(influence(g, 'roma'), { valore: 0, cause: [] }); // della tua cultura
});

test('influenza: una città staccata in mezzo agli Orobi è a sfavore e non si assimila', () => {
  const g = partita();
  dai(g, 'roma', 'mediolanum');
  const v = influence(g, 'mediolanum');
  assert.ok(v.valore >= 3, `valore ${v.valore}`);
  assert.ok(v.cause.includes('staccata dal tuo territorio'));
  assert.ok(v.cause.includes('circondata da Orobi'));
  assert.ok(v.cause.some(c => /^lontana dalla capitale \(\d+ province\)$/.test(c)));
  assert.ok(malcontent(g, 'mediolanum') >= 6);
  g.balance = structuredClone(g.balance);
  g.balance.influenza.massimo = v.valore; // influenza al massimo
  assert.equal(assimilationRate(g, 'mediolanum'), 0);
  g.province.mediolanum.colonia = 'roma'; g.province.mediolanum.coloniaProgresso = 100;
  assert.ok(assimilationRate(g, 'mediolanum') >= base(g) * 2 * 0.5 - 1e-9); // con una colonia pronta almeno metà
});

test('influenza: l\'assimilazione rallenta in proporzione', () => {
  const g = partita();
  dai(g, 'roma', 'mediolanum');
  g.balance = structuredClone(g.balance);
  g.balance.influenza.massimo = 100; // senza tetto, per leggere il valore pieno
  g.balance.influenza.massimo = influence(g, 'mediolanum').valore * 2; // a metà
  assert.ok(Math.abs(assimilationRate(g, 'mediolanum') - base(g) / 2) < 1e-9);
  dai(g, 'roma', 'veio', 'fidenae');
  assert.ok(Math.abs(assimilationRate(g, 'veio') - base(g)) < 1e-9); // influenza 0: come prima
});

test('influenza: la città staccata che si ribella torna agli Orobi; i Romani lì restano solo se in guerra', () => {
  for (const guerra of [true, false]) {
    const g = partita();
    dai(g, 'roma', 'mediolanum');
    if (guerra) declareWar(g, 'roma', 'orobi');
    const a = createArmy(g, 'roma', 'mediolanum', 3000, 0);
    ensureRebels(g);
    g.province.mediolanum.controller = 'ribelli';
    independence(g, 'mediolanum');
    assert.equal(g.province.mediolanum.owner, 'orobi');
    assert.equal(g.eserciti[a.id].prov, guerra ? 'mediolanum' : g.nazioni.roma.capitale);
  }
});

test('influenza nella scheda della provincia', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = partita();
  dai(g, 'roma', 'mediolanum');
  const info = V.provinceInfo(g, 'mediolanum', 'roma');
  assert.equal(info.influenza.valore, influence(g, 'mediolanum').valore);
  assert.match(H.provinceHtml(info), /Influenza<\/t[dh]><td>[\d.]+ a sfavore — staccata dal tuo territorio, lontana dalla capitale \(\d+ province\), circondata da Orobi/);
  assert.doesNotMatch(H.provinceHtml(V.provinceInfo(g, 'roma', 'roma')), /Influenza/);
});
