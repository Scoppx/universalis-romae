import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, senzaInfluenza } from './fixtures.js';
import { applyCommand } from '../public/js/sim/commands.js';
import { changeRelation, checkIntegrate } from '../public/js/sim/diplomacy.js';
import { claimsOn } from '../public/js/sim/war.js';
import { malcontent, monthlyCulture, independence, ensureRebels } from '../public/js/sim/culture.js';
import { RIBELLI } from '../public/js/sim/state.js';
import { loadData } from '../tools/load-data.js';
import { createSession, runDays } from '../public/js/ui/session.js';
import { serialize, deserialize } from '../public/js/ui/save.js';

const ANNI = 20 * 365;

// fixture: i Latini (stessa cultura di Roma, province d ed e) federati di Roma da 20 anni, pronti da integrare
const federati = () => {
  const g = senzaInfluenza(makeGame());
  g.nazioni.latini.protettore = 'roma';
  g.nazioni.latini.foedusDal = 0;
  g.day = ANNI;
  changeRelation(g, 'roma', 'latini', 200);
  g.nazioni.roma.tesoro = 1000;
  return g;
};

test('integrazione: servono 20 anni di foedus', () => {
  const g = federati();
  g.day = 10 * 365;
  assert.equal(checkIntegrate(g, 'roma', 'latini'), 'foedus da troppo poco: ancora 10 anni');
  g.day = ANNI;
  assert.equal(checkIntegrate(g, 'roma', 'latini'), null);
});

test('integrazione: per 20 anni le province sono a rischio, anche della stessa cultura', () => {
  const g = federati();
  assert.equal(malcontent(g, 'd'), 0);
  assert.deepEqual(applyCommand(g, { tipo: 'integra', nazione: 'roma', verso: 'latini' }), { ok: true });
  assert.deepEqual(g.province.d.integrazione, { da: 'latini', a: 'roma', fine: ANNI + ANNI });
  assert.equal(malcontent(g, 'd'), g.balance.foedus.malcontentoIntegrazione);
  g.day = ANNI + ANNI;
  g.log = [];
  monthlyCulture(g);
  assert.equal(g.province.d.integrazione, null);
  assert.equal(malcontent(g, 'd'), 0);
  assert.ok(g.log.some(e => e.tipo === 'integrata' && e.prov === 'd' && e.nazione === 'roma'));
});

test('integrazione: una provincia ribelle torna al federato, che rinasce e rivendica le altre', () => {
  const g = federati();
  applyCommand(g, { tipo: 'integra', nazione: 'roma', verso: 'latini' });
  assert.equal(g.nazioni.latini.vivo, false);
  ensureRebels(g);
  g.province.d.controller = RIBELLI;
  g.log = [];
  independence(g, 'd');
  assert.equal(g.province.d.owner, 'latini');
  assert.equal(g.province.d.integrazione, null);
  const L = g.nazioni.latini;
  assert.equal(L.vivo, true);
  assert.equal(L.capitale, 'd');
  assert.deepEqual(L.alleati, []);
  assert.equal(L.protettore, null);
  assert.deepEqual(claimsOn(g, 'latini', 'roma'), ['e']);
  assert.ok(g.log.some(e => e.tipo === 'rinascita' && e.nazione === 'latini' && e.prov === 'd' && e.da === 'roma'));
});

test('integrazione e rinascita nei salvataggi', () => {
  const data = loadData();
  const s = createSession(data, 'roma', 1);
  const g = s.game;
  g.nazioni.lega_latina.protettore = 'roma';
  g.nazioni.lega_latina.foedusDal = g.day;
  g.day += ANNI;
  changeRelation(g, 'roma', 'lega_latina', 200);
  g.nazioni.roma.tesoro = 10000;
  for (const w of Object.values(g.guerre)) delete g.guerre[w.id];
  assert.deepEqual(applyCommand(g, { tipo: 'integra', nazione: 'roma', verso: 'lega_latina' }), { ok: true });
  ensureRebels(g);
  g.province.tibur.controller = RIBELLI;
  independence(g, 'tibur');
  assert.equal(g.nazioni.lega_latina.vivo, true);
  const r = deserialize(serialize(s), data);
  assert.equal(r.ok, true, r.motivo);
  assert.ok(r.session.controllers.lega_latina);
  runDays(s, 30);
  runDays(r.session, 30);
  assert.deepEqual(r.session.game, s.game);
  const old = JSON.parse(serialize(s));
  for (const p of Object.values(old.game.province)) delete p.integrazione;
  assert.equal(deserialize(JSON.stringify(old), data).session.game.province.tibur.integrazione, null);
  old.game.province.praeneste.integrazione = { da: 'atlantide', fine: 5 };
  assert.equal(deserialize(JSON.stringify(old), data).ok, false);
});

test('integrazione nella scheda della provincia', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = federati();
  applyCommand(g, { tipo: 'integra', nazione: 'roma', verso: 'latini' });
  const v = V.provinceInfo(g, 'd', 'roma');
  assert.equal(v.integrazione, 713); // fino al 713 a.C.
  assert.match(H.provinceHtml(v), /In integrazione<\/td><td>fino al 713 a\.C\./);
});
