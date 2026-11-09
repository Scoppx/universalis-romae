import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './fixtures.js';
import { loadData } from '../tools/load-data.js';
import { createGame } from '../public/js/sim/setup.js';
import { armiesOf } from '../public/js/sim/state.js';
import { checkSurvival, declareWar, proposePeace } from '../public/js/sim/war.js';
import { monthlyUpkeep } from '../public/js/sim/economy.js';
import { fallProvince } from '../public/js/sim/siege.js';
import { validateEvents } from '../public/js/sim/validate-events.js';
import { activateHorde, isHorde } from '../public/js/sim/hordes.js';

// fixture: roma a, b; volsci c, f; latini d, e; siculi g. L'orda dei galli punta a c, f ed entra da g.
const conOrda = () => {
  const g = makeGame();
  g.balance = structuredClone(g.balance);
  g.balance.orde = { eserciti: 3, fanteria: 7000, cavalleria: 1000, insediamento: 2, saccheggio: 6 };
  g.ambizioni = { regioni: { orda_galli: { nome: 'le terre dei Volsci', province: ['c', 'f'] } }, popoli: {}, orde: { galli: { regione: 'orda_galli', ingresso: 'g' } } };
  g.dormienti.galli = { id: 'galli', nome: 'Galli', colore: '#777', cultura: 'gallica', governo: 'tribù', capitale: 'f', tratti: {}, difficolta: 'normale' };
  return g;
};

test('orda: nasce senza province, con i suoi eserciti all\'ingresso, e non muore per questo', () => {
  const g = conOrda();
  assert.equal(activateHorde(g, 'galli'), 'galli');
  checkSurvival(g);
  const n = g.nazioni.galli;
  assert.equal(n.vivo, true);
  assert.ok(isHorde(g, 'galli') && !isHorde(g, 'roma'));
  assert.deepEqual(n.orda, { regione: 'orda_galli', prima: null });
  const es = armiesOf(g, 'galli');
  assert.equal(es.length, 3);
  assert.ok(es.every(a => a.prov === 'g' && a.fanteria === 7000 && a.cavalleria === 1000));
  assert.equal(monthlyUpkeep(g, 'galli'), 0);
  assert.equal(g.dormienti.galli, undefined);
  assert.ok(g.log.some(e => e.tipo === 'orda' && e.nazione === 'galli' && e.prov === 'g'));
  assert.equal(activateHorde(g, 'galli'), null); // non è più dormiente
});

test('orda: senza eserciti sparisce', () => {
  const g = conOrda();
  activateHorde(g, 'galli');
  for (const a of armiesOf(g, 'galli')) delete g.eserciti[a.id];
  checkSurvival(g);
  assert.equal(g.nazioni.galli.vivo, false);
});

test('orda: niente pace finché è un\'orda', () => {
  const g = conOrda();
  activateHorde(g, 'galli');
  const { guerra } = declareWar(g, 'galli', 'siculi');
  assert.deepEqual(proposePeace(g, 'siculi', guerra, { ricevente: 'siculi', province: [] }), { ok: false, motivo: "un'orda non tratta" });
  assert.equal(g.nazioni.galli.stabilita, 0); // l'orda non perde stabilità a dichiarare guerra
});

test('orda: saccheggia e si stabilisce dopo due province della regione', () => {
  const g = conOrda();
  activateHorde(g, 'galli');
  declareWar(g, 'galli', 'roma'); declareWar(g, 'galli', 'volsci');
  fallProvince(g, g.province.b, 'galli'); // fuori regione
  assert.ok(g.nazioni.galli.tesoro > 0);
  assert.ok(isHorde(g, 'galli'));
  fallProvince(g, g.province.f, 'galli');
  assert.equal(g.nazioni.galli.orda.prima, 'f');
  fallProvince(g, g.province.c, 'galli');
  assert.equal(g.nazioni.galli.orda, null);
  assert.equal(g.province.f.owner, 'galli');
  assert.equal(g.province.c.owner, 'galli');
  assert.equal(g.nazioni.galli.capitale, 'f');
  assert.equal(g.province.b.owner, 'roma'); // fuori regione: solo controllata
  assert.equal(g.province.b.controller, 'galli');
  assert.ok(g.log.some(e => e.tipo === 'insediamento' && e.nazione === 'galli' && e.prov === 'f'));
  assert.equal(g.nazioni.volsci.vivo, false); // ha perso le sue due province
});

test('evento d\'invasione: crea l\'orda con i dati veri', () => {
  const data = loadData();
  assert.deepEqual(validateEvents(data.catalogo, data), []);
  const def = data.catalogo.find(e => e.id === 'invasione_insubri');
  assert.ok(def.opzioni.some(o => o.effetti.some(e => e.orda?.popolo === 'insubri')));
  const g = createGame({ ...data, seed: 1 });
  activateHorde(g, 'insubri');
  assert.ok(armiesOf(g, 'insubri').every(a => a.prov === 'eporedia'));
});

import { hordeOrders } from '../public/js/ai/orda.js';
import { buildControllers } from '../public/js/ai/modes.js';
import { rulesController } from '../public/js/ai/rules.js';
import { applyCommand } from '../public/js/sim/commands.js';
import { advanceDay } from '../public/js/sim/loop.js';
import { dayFromDate } from '../public/js/sim/calendar.js';
import { provincesOf } from '../public/js/sim/state.js';

const giornoOrdini = (g, id) => { for (let i = 0; i < 14 && !hordeOrders(g, id).length; i++) g.day++; };

test('orda IA: dichiara guerra solo al padrone della prossima provincia e marcia', () => {
  const g = conOrda();
  g.ambizioni.regioni.orda_galli.province = ['b']; // da g a b passando per f (volsci) e c (volsci) o e (latini)
  activateHorde(g, 'galli');
  giornoOrdini(g, 'galli');
  const cmds = hordeOrders(g, 'galli');
  const guerre = cmds.filter(c => c.tipo === 'dichiara_guerra');
  assert.deepEqual(guerre, [{ tipo: 'dichiara_guerra', nazione: 'galli', contro: 'volsci' }]);
  for (const c of cmds) applyCommand(g, c);
  const es = Object.values(g.eserciti).filter(a => a.owner === 'galli');
  assert.ok(es.some(a => a.percorso.length && a.percorso[0] === 'f'), 'in marcia verso f');
  assert.equal(g.nazioni.galli.stabilita, 0);
});

test('orda IA: con Jev resta a regole', () => {
  const g = conOrda();
  activateHorde(g, 'galli');
  const finto = { controller: () => [] };
  assert.equal(buildControllers(g, 'jev', finto).galli, rulesController);
});

test('orda IA: se marcia su un alleato del giocatore, al giocatore arriva una chiamata che può rifiutare senza perdere l\'alleanza', async () => {
  const { pendingProposals } = await import('../public/js/ui/views.js');
  const { answerDiplomatic } = await import('../public/js/sim/diplomacy.js');
  const g = conOrda();
  g.giocatore = 'roma';
  g.nazioni.roma.alleati.push('volsci'); g.nazioni.volsci.alleati.push('roma');
  activateHorde(g, 'galli');
  giornoOrdini(g, 'galli');
  for (const c of hordeOrders(g, 'galli')) applyCommand(g, c);
  const w = Object.values(g.guerre).find(x => x.attaccanti[0] === 'galli');
  assert.deepEqual(w.difensori, ['volsci']); // niente guerra automatica
  const p = Object.values(g.proposte).find(x => x.tipo === 'chiamata' && x.a === 'roma');
  assert.ok(p && p.da === 'volsci' && p.guerra === w.id);
  const [vista] = pendingProposals(g, 'roma');
  assert.match(vista.testo, /contro Galli\. Contro un'orda puoi restare fuori: l'alleanza resta\.$/);
  const rel = g.nazioni.roma.relazioni?.volsci;
  delete g.proposte[p.id];
  answerDiplomatic(g, p, false);
  assert.ok(g.nazioni.roma.alleati.includes('volsci') && g.nazioni.volsci.alleati.includes('roma'));
  assert.equal(g.nazioni.roma.relazioni?.volsci, rel);
  assert.deepEqual(answerDiplomatic(g, p, true), { ok: true, accettata: true }); // e se accetta entra
  assert.deepEqual(w.difensori, ['volsci', 'roma']);
});

test('orda IA: gli alleati dell\'IA difendono ancora da soli', () => {
  const g = conOrda();
  g.giocatore = 'roma';
  g.nazioni.latini.alleati.push('volsci'); g.nazioni.volsci.alleati.push('latini');
  activateHorde(g, 'galli');
  giornoOrdini(g, 'galli');
  for (const c of hordeOrders(g, 'galli')) applyCommand(g, c);
  const w = Object.values(g.guerre).find(x => x.attaccanti[0] === 'galli');
  assert.deepEqual(w.difensori, ['volsci', 'latini']);
});

test('orda IA: arriva, assedia e si stabilisce in una partita headless', () => {
  const data = loadData();
  const g = createGame({ ...data, seed: 1 });
  g.day = dayFromDate({ year: 400, month: 1, day: 1 });
  const c = buildControllers(g, 'regole', null);
  activateHorde(g, 'insubri');
  c.insubri = rulesController;
  for (let i = 0; i < 10 * 365 && g.nazioni.insubri.orda; i++) advanceDay(g, c);
  assert.equal(g.nazioni.insubri.vivo, true);
  assert.equal(g.nazioni.insubri.orda, null);
  assert.ok(provincesOf(g, 'insubri').length >= 2);
});

test('orda nell\'interfaccia: notizie e pace spenta con la spiegazione', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = conOrda();
  activateHorde(g, 'galli');
  assert.equal(V.formatLogEntry({ tipo: 'orda', nazione: 'galli', prov: 'g' }, g, 'roma'), "Scende l'orda dei Galli da G: punta sulle terre dei Volsci.");
  assert.equal(V.importantNews([{ tipo: 'orda', nazione: 'galli', prov: 'g' }], g, 'volsci').length, 1); // la regione è sua
  assert.equal(V.importantNews([{ tipo: 'orda', nazione: 'galli', prov: 'g' }], g, 'roma').length, 0);
  declareWar(g, 'galli', 'volsci');
  const html = H.guerreHtml(V.warsView(g, 'volsci'));
  assert.match(html, /<button[^>]*disabled title="un&#39;orda non tratta[^"]*">Pace bianca<\/button>/);
  assert.ok(!html.includes('Invia proposta'));
  assert.equal(V.formatLogEntry({ tipo: 'insediamento', nazione: 'galli', prov: 'f' }, g, 'roma'), "L'orda dei Galli si stabilisce a F.");
  assert.equal(V.importantNews([{ tipo: 'insediamento', nazione: 'galli', prov: 'f' }], g, 'volsci').length, 1); // in guerra con lei
});

test('orda nei testi: preposizione articolata davanti alla regione', async () => {
  const V = await import('../public/js/ui/views.js');
  const { describeEffects } = await import('../public/js/sim/events.js');
  const g = createGame({ ...loadData(), seed: 1 });
  assert.equal(describeEffects(g, { nazione: 'roma' }, { effetti: [{ orda: { popolo: 'insubri' } }] }), "arriva l'orda dei Galli Insubri");
  activateHorde(g, 'insubri'); activateHorde(g, 'boi');
  assert.match(V.formatLogEntry({ tipo: 'orda', nazione: 'insubri', prov: 'eporedia' }, g, 'roma'), /^Scende l'orda dei Galli Insubri da .*: punta sulle terre di Milano\.$/);
  assert.match(V.formatLogEntry({ tipo: 'insediamento', nazione: 'boi', prov: 'felsina' }, g, 'roma'), /^L'orda dei Galli Boi si stabilisce a /);
});

test('orda: una pace altrove non la teletrasporta nella sua regione', async () => {
  const { sendStrandedHome } = await import('../public/js/sim/war.js');
  const g = conOrda();
  activateHorde(g, 'galli'); // all'ingresso g, dei siculi, con cui non è in guerra
  sendStrandedHome(g);
  assert.ok(armiesOf(g, 'galli').every(a => a.prov === 'g'));
});

test('orda: chi la combatte non vince la guerra solo perché lei non ha terre', async () => {
  const { warscore } = await import('../public/js/sim/war.js');
  const g = conOrda();
  activateHorde(g, 'galli');
  const { guerra } = declareWar(g, 'galli', 'siculi');
  assert.equal(warscore(g, g.guerre[guerra]), 0);
});

import { hordeTriggers, hordeTook } from '../public/js/sim/hordes.js';

// Galli dinamici: una partita vera con le province date a mano.
const gallica = () => createGame({ ...loadData(), seed: 1 });
const prendi = (g, chi, ids) => { for (const id of ids) { g.province[id].owner = chi; g.province[id].controller = chi; } };
const NORD = new Set(['orda_insubri', 'orda_boi', 'orda_senoni'].flatMap(r => loadData().ambizioni.regioni[r].province));
const italiaRomana = (g, quota = 0.3) => { // una quota delle tasse d'Italia a Roma, tutto fuori dal nord
  const tot = Object.values(g.province).reduce((s, p) => s + p.tasse, 0);
  let roma = provincesOf(g, 'roma').reduce((s, p) => s + p.tasse, 0);
  for (const p of Object.values(g.province).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (roma >= tot * quota) break;
    if (NORD.has(p.id) || p.owner === 'roma') continue;
    prendi(g, 'roma', [p.id]); roma += p.tasse;
  }
};

test('Galli dinamici: senza nessuno troppo forte non scende nessuno', () => {
  const g = gallica();
  hordeTriggers(g);
  assert.ok(g.dormienti.insubri && g.dormienti.boi && g.dormienti.senoni);
  assert.ok(g.ambizioni.orde.boi.zona.includes('orda_senoni'));
});

test('Galli dinamici: il 60% della zona dei Boi fa scendere i Boi, che puntano prima su Roma', () => {
  const g = gallica();
  prendi(g, 'roma', [...g.ambizioni.regioni.orda_senoni.province, 'ateste', 'faesulae', 'felsina', 'mutina', 'spina']);
  italiaRomana(g, 0.2); // e forte anche in Italia (sotto il 30%)
  hordeTriggers(g);
  assert.equal(g.nazioni.boi?.vivo, true);
  assert.ok(g.dormienti.insubri); // la zona degli Insubri non è sopra soglia
  assert.equal(g.nazioni.boi.orda.bersaglio, 'roma');
  giornoOrdini(g, 'boi');
  const cmds = hordeOrders(g, 'boi');
  assert.deepEqual(cmds.filter(c => c.tipo === 'dichiara_guerra').map(c => c.contro), ['roma']);
  for (const c of cmds) applyCommand(g, c);
  const dove = Object.values(g.eserciti).filter(a => a.owner === 'boi').map(a => a.percorso.at(-1) ?? a.prov);
  assert.ok(dove.some(p => g.province[p].owner === 'roma'), `${dove}`);
  g.province.ateste.controller = 'boi';
  hordeTook(g, 'boi', g.province.ateste); // presa (e saccheggiata) una provincia romana
  assert.equal(g.nazioni.boi.orda?.bersaglio ?? null, null);
});

test('Galli dinamici: il 30% d\'Italia fa scendere la prima orda; una sola al mese; chi è sceso non torna', () => {
  const g = gallica();
  italiaRomana(g);
  hordeTriggers(g);
  assert.equal(g.nazioni.insubri?.vivo, true);
  assert.ok(g.dormienti.boi && g.dormienti.senoni);
  const h = gallica();
  italiaRomana(h);
  prendi(h, 'roma', [...h.ambizioni.regioni.orda_senoni.province, 'ateste', 'faesulae', 'felsina', 'mutina', 'spina']); // anche la zona dei Boi
  h.log = [];
  hordeTriggers(h);
  assert.equal(h.log.filter(e => e.tipo === 'orda').length, 1);
  hordeTriggers(h); hordeTriggers(h); hordeTriggers(h);
  assert.equal(h.log.filter(e => e.tipo === 'orda').length, 3);
  assert.equal(new Set(h.log.filter(e => e.tipo === 'orda').map(e => e.nazione)).size, 3); // ognuna una volta
});

test('Galli dinamici nei salvataggi: il bersaglio dell\'orda si salva, uno inventato no', async () => {
  const { serialize, deserialize } = await import('../public/js/ui/save.js');
  const { createSession } = await import('../public/js/ui/session.js');
  const data = loadData();
  const s = createSession(data, 'roma', 1);
  activateHorde(s.game, 'boi', 'roma');
  const r = deserialize(serialize(s), data);
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.session.game.nazioni.boi.orda.bersaglio, 'roma');
  const x = JSON.parse(serialize(s));
  x.game.nazioni.boi.orda.bersaglio = 'atlantide';
  assert.equal(deserialize(JSON.stringify(x), data).ok, false);
});
