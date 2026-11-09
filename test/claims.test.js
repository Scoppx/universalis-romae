import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './fixtures.js';
import { declareWar, makePeace, hasPretext, claimsOn } from '../public/js/sim/war.js';
import { propose, answerDiplomatic } from '../public/js/sim/diplomacy.js';
import { loadData } from '../tools/load-data.js';
import { createSession } from '../public/js/ui/session.js';
import { serialize, deserialize } from '../public/js/ui/save.js';

const ANNI = 50 * 365;

test('rivendicazioni: chi perde una provincia in pace la rivendica per 50 anni, senza costo di stabilità', () => {
  const g = makeGame();
  const { guerra } = declareWar(g, 'roma', 'volsci');
  g.province.c.controller = 'roma';
  assert.deepEqual(makePeace(g, guerra, 'roma', { province: ['c'] }), { ok: true });
  assert.equal(g.nazioni.volsci.rivendicazioni.c, g.day + ANNI);
  assert.deepEqual(claimsOn(g, 'volsci', 'roma'), ['c']);
  g.day += 11 * 365; // finita la tregua
  assert.equal(hasPretext(g, 'volsci', 'roma'), true);
  const stab = g.nazioni.volsci.stabilita;
  declareWar(g, 'volsci', 'roma');
  assert.equal(g.nazioni.volsci.stabilita, stab);
  g.day += ANNI;
  assert.deepEqual(claimsOn(g, 'volsci', 'roma'), []);
});

test('rivendicazioni: una provincia tornata tua non si rivendica più', () => {
  const g = makeGame();
  const { guerra } = declareWar(g, 'roma', 'volsci');
  g.province.c.controller = 'roma';
  makePeace(g, guerra, 'roma', { province: ['c'] });
  g.day += 11 * 365;
  const w2 = declareWar(g, 'volsci', 'roma').guerra;
  g.province.c.controller = 'volsci';
  makePeace(g, w2, 'volsci', { province: ['c'] });
  assert.equal(g.nazioni.volsci.rivendicazioni.c, undefined);
  assert.equal(g.nazioni.roma.rivendicazioni.c, g.day + ANNI); // ora la rivendica Roma
});

test('rivendicazioni: anche chi cede a un ultimatum', () => {
  const g = makeGame();
  const { proposta } = propose(g, 'roma', 'ultimatum', 'latini', { provincia: 'e' });
  const p = g.proposte[proposta];
  delete g.proposte[proposta];
  answerDiplomatic(g, p, true);
  assert.equal(g.province.e.owner, 'roma');
  assert.deepEqual(claimsOn(g, 'latini', 'roma'), ['e']);
});

test('rivendicazioni nei salvataggi', () => {
  const data = loadData();
  const s = createSession(data, 'roma', 1);
  s.game.nazioni.volsci.rivendicazioni = { roma: s.game.day + 100 };
  const r = deserialize(serialize(s), data);
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(r.session.game.nazioni.volsci.rivendicazioni, { roma: s.game.day + 100 });
  const old = JSON.parse(serialize(s));
  delete old.game.nazioni.volsci.rivendicazioni;
  assert.deepEqual(deserialize(JSON.stringify(old), data).session.game.nazioni.volsci.rivendicazioni, {});
  old.game.nazioni.volsci.rivendicazioni = { atlantide: 5 };
  assert.equal(deserialize(JSON.stringify(old), data).ok, false);
});

test('rivendicazioni nella diplomazia e nella conferma di guerra', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = makeGame();
  const { guerra } = declareWar(g, 'roma', 'volsci');
  g.province.c.controller = 'roma';
  makePeace(g, guerra, 'roma', { province: ['c'] });
  const volsci = V.diplomacyView(g, 'roma').find(d => d.id === 'volsci');
  assert.deepEqual(volsci.rivendicazioni, { loro: [{ nome: 'C', fino: 703 }], mie: [] });
  assert.match(H.diplomaziaHtml(V.diplomacyView(g, 'roma')), /<\/div><div class="muto">Rivendicazioni di volsci: C \(fino al 703 a\.C\.\)/);
  g.day += 11 * 365;
  const conferma = V.warConfirmView(g, 'volsci', 'roma');
  assert.equal(conferma.costo, 'Hai una rivendicazione su C: nessun costo di stabilità.');
});
