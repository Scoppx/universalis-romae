// Correzioni della revisione finale della tappa 8d.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, senzaInfluenza } from './fixtures.js';
import { createArmy, RIBELLI } from '../public/js/sim/state.js';
import { applyCommand } from '../public/js/sim/commands.js';
import { changeRelation, relation } from '../public/js/sim/diplomacy.js';
import { declareWar, makePeace, addClaims, inTruce } from '../public/js/sim/war.js';
import { malcontent, independence, ensureRebels } from '../public/js/sim/culture.js';
import { diplomacyInitiatives, answerProposals } from '../public/js/ai/rules.js';
import { hordeTriggers } from '../public/js/sim/hordes.js';
import { loadData } from '../tools/load-data.js';
import { createGame } from '../public/js/sim/setup.js';

const integrati = () => {
  const g = senzaInfluenza(makeGame());
  g.nazioni.latini.protettore = 'roma'; g.nazioni.latini.foedusDal = 0;
  g.day = 20 * 365;
  changeRelation(g, 'roma', 'latini', 200);
  g.nazioni.roma.tesoro = 1000;
  applyCommand(g, { tipo: 'integra', nazione: 'roma', verso: 'latini' });
  return g;
};

test('revisione 8d: niente alleanze di rivincita a chi rifiuterebbe; si passa alle altre iniziative', () => {
  const g = makeGame();
  g.province.c.owner = 'roma'; g.province.c.controller = 'roma';
  addClaims(g, 'volsci', ['c']);
  changeRelation(g, 'latini', 'roma', -150);
  g.nazioni.latini.relazioni.volsci = -100; g.nazioni.volsci.relazioni.latini = -100; // i Latini rifiuterebbero
  assert.ok(!diplomacyInitiatives(g, 'volsci').some(c => c.genere === 'alleanza' && c.verso === 'latini'));
});

test('revisione 8d: il federato rinato è un popolo nuovo, in tregua e ostile al vecchio protettore', () => {
  const g = integrati();
  ensureRebels(g);
  const rib = createArmy(g, RIBELLI, 'd', 1000, 0);
  g.province.d.controller = RIBELLI;
  independence(g, 'd');
  assert.ok(g.eserciti[rib.id].fanteria > 1000); // l'esercito più grande dei popoli nuovi
  assert.equal(inTruce(g, 'roma', 'latini'), true);
  assert.ok(relation(g, 'latini', 'roma') <= 0);
  applyCommand(g, { tipo: 'proponi', nazione: 'roma', genere: 'foedus', verso: 'latini' });
  const r = answerProposals(g, 'latini').find(c => c.tipo === 'rispondi');
  assert.ok(!r || r.accetta === false);
});

test('revisione 8d: una provincia in integrazione che cambia padrone non è più in integrazione', () => {
  const g = integrati();
  const { guerra } = declareWar(g, 'volsci', 'roma');
  g.province.e.controller = 'volsci';
  assert.deepEqual(makePeace(g, guerra, 'volsci', { province: ['e'] }), { ok: true });
  g.province.e.cultura = 'volsca';
  g.nazioni.volsci.stabilita = 0; // la guerra senza pretesto gliel'aveva abbassata
  assert.equal(malcontent(g, 'e'), 0); // nessun +2 per i Volsci
  ensureRebels(g);
  g.province.e.controller = RIBELLI;
  independence(g, 'e');
  assert.notEqual(g.province.e.owner, 'latini'); // non rinasce in terra volsca
});

test('revisione 8d: i Galli non scendono per la forza di partenza di Felsina', () => {
  const g = createGame({ ...loadData(), seed: 1 });
  // Felsina prende una provincia in più: resta ben sotto il dominio della zona
  g.province.sena_gallica.owner = 'felsina'; g.province.sena_gallica.controller = 'felsina';
  hordeTriggers(g);
  assert.ok(g.dormienti.insubri && g.dormienti.boi && g.dormienti.senoni);
});

test('revisione 8d: la colonia spiega anni, guarnigione e rischio', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = makeGame();
  g.province.b.cultura = 'volsca'; g.nazioni.roma.tesoro = 1000; g.nazioni.roma.uomini = 5000;
  for (const a of Object.values(g.eserciti)) delete g.eserciti[a.id];
  applyCommand(g, { tipo: 'colonia', nazione: 'roma', provincia: 'b' });
  const html = H.provinceHtml(V.provinceInfo(g, 'b', 'roma'));
  assert.match(html, /senza guarnigione: rischio di rivolta/);
  createArmy(g, 'roma', 'b', 1000, 0);
  assert.doesNotMatch(H.provinceHtml(V.provinceInfo(g, 'b', 'roma')), /senza guarnigione/);
  g.province.a.cultura = 'volsca'; g.province.a.colonia = null;
  assert.match(H.provinceHtml(V.provinceInfo(g, 'a', 'roma')), /si forma in 10–20 anni[^"]*almeno 1000 uomini/);
});

test('revisione 8d: testi — influenza solo nelle tue province, rivendicazioni senza verbo plurale', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = createGame({ ...loadData(), seed: 1 });
  g.province.mediolanum.owner = 'roma'; g.province.mediolanum.controller = 'roma';
  assert.match(H.provinceHtml(V.provinceInfo(g, 'mediolanum', 'roma')), /Influenza/);
  assert.doesNotMatch(H.provinceHtml(V.provinceInfo(g, 'mediolanum', 'orobi')), /Influenza/);
  const h = makeGame();
  const { guerra } = declareWar(h, 'roma', 'volsci');
  h.province.c.controller = 'roma';
  makePeace(h, guerra, 'roma', { province: ['c'] });
  const html = H.diplomaziaHtml(V.diplomacyView(h, 'roma'));
  assert.match(html, /Rivendicazioni di volsci: C \(fino al 703 a\.C\.\)/);
  assert.doesNotMatch(html, /rivendicano/);
});

test('revisione 8d: dominare solo la zona non basta, serve essere forti anche in Italia', () => {
  const g = createGame({ ...loadData(), seed: 1 });
  for (const id of ['felsina', 'mutina', 'spina', 'ateste', 'faesulae', 'sarsina', ...g.ambizioni.regioni.orda_senoni.province]) {
    g.province[id].owner = 'umbri'; g.province[id].controller = 'umbri';
  }
  hordeTriggers(g); // gli Umbri hanno quasi tutta la zona dei Boi ma poco d'Italia
  assert.ok(g.dormienti.boi && g.dormienti.senoni && g.dormienti.insubri);
});
