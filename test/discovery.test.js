import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../tools/load-data.js';
import { createGame } from '../public/js/sim/setup.js';
import { createArmy, neighborsOf } from '../public/js/sim/state.js';
import { declareWar } from '../public/js/sim/war.js';
import { activateHorde } from '../public/js/sim/hordes.js';
import { initDiscovery, updateDiscovery, known, fogged, armyVisible, entryVisible } from '../public/js/sim/discovery.js';
import { createSession, runDays } from '../public/js/ui/session.js';
import { serialize, deserialize } from '../public/js/ui/save.js';

const data = loadData();
const roma = () => { const g = createGame({ ...data, seed: 1 }); g.giocatore = 'roma'; initDiscovery(g, 'roma'); return g; };

test('nebbia: senza scoperti si vede tutto', () => {
  const g = createGame({ ...data, seed: 1 });
  assert.equal(known(g, 'sanniti'), true);
  assert.equal(fogged(g, 'mediolanum'), false);
  assert.deepEqual(updateDiscovery(g, 'roma'), []);
  assert.equal(g.scoperti, undefined);
});

test('nebbia: all\'inizio conosci i confinanti e i loro confinanti', () => {
  const g = roma();
  const vicini = [...neighborsOf(g, 'roma')];
  assert.ok(vicini.length > 0 && vicini.every(v => known(g, v)));
  for (const v of vicini) for (const w of neighborsOf(g, v)) assert.ok(known(g, w), w);
  for (const lontano of ['sanniti', 'orobi', 'fenici', 'messapi']) assert.equal(known(g, lontano), false, lontano);
  assert.deepEqual(g.scoperti, [...g.scoperti].sort());
  assert.equal(fogged(g, 'mediolanum'), true);
  assert.equal(fogged(g, 'roma'), false);
});

test('nebbia: un tuo esercito accanto alle sue terre, o il suo accanto alle tue, lo scopre', () => {
  const g = roma();
  const accanto = g.province.bovianum.vicini.find(v => g.province[v].owner !== 'sanniti');
  const a = createArmy(g, 'roma', accanto, 1000, 0);
  assert.equal(armyVisible(g, 'roma', a), true); // i tuoi si vedono sempre
  assert.ok(updateDiscovery(g, 'roma').includes('sanniti')); // e chi altro sta lì intorno
  assert.deepEqual(updateDiscovery(g, 'roma'), []); // una volta sola
  const h = roma();
  const b = createArmy(h, 'orobi', h.province.roma.vicini[0], 1000, 0);
  assert.equal(armyVisible(h, 'roma', b), false); // ignoto: non si vede finché non lo scopri
  assert.deepEqual(updateDiscovery(h, 'roma'), ['orobi']);
  assert.equal(armyVisible(h, 'roma', b), true);
  b.prov = 'mediolanum'; // un popolo noto dentro la nebbia? qui la provincia è sua, quindi visibile
  assert.equal(armyVisible(h, 'roma', b), true);
  b.prov = 'bovianum'; // ma non dentro le terre di un popolo ignoto
  assert.equal(armyVisible(h, 'roma', b), false);
});

test('nebbia: proposte, guerre comuni, coalizioni, alleati che confinano e orde che puntano su di te', () => {
  let g = roma();
  g.proposte.p1 = { id: 'p1', tipo: 'alleanza', da: 'sanniti', a: 'roma', giorno: 0 };
  assert.deepEqual(updateDiscovery(g, 'roma'), ['sanniti']);
  g = roma();
  const amico = [...neighborsOf(g, 'roma')][0];
  const { guerra } = declareWar(g, 'roma', amico);
  g.guerre[guerra].difensori.push('messapi');
  assert.ok(updateDiscovery(g, 'roma').includes('messapi'));
  g = roma();
  g.coalizioni.roma = { membri: ['fenici'], dal: 0 };
  assert.deepEqual(updateDiscovery(g, 'roma'), ['fenici']);
  g = roma();
  g.nazioni.roma.alleati.push('dauni'); g.nazioni.dauni.alleati.push('roma');
  const nuovi = updateDiscovery(g, 'roma');
  assert.ok(nuovi.includes('dauni') && [...neighborsOf(g, 'dauni')].every(v => known(g, v)));
  g = roma();
  activateHorde(g, 'boi', 'roma');
  assert.deepEqual(updateDiscovery(g, 'roma'), ['boi']);
  g = roma();
  activateHorde(g, 'boi');
  assert.deepEqual(updateDiscovery(g, 'roma'), []); // un'orda lontana resta ignota
});

test('nebbia: le notizie che nominano un popolo ignoto non si vedono', () => {
  const g = roma();
  const noto = [...neighborsOf(g, 'roma')][0];
  assert.equal(entryVisible(g, { tipo: 'guerra', attaccante: noto, difensore: 'sanniti' }), false);
  assert.equal(entryVisible(g, { tipo: 'guerra', attaccante: noto, difensore: 'roma' }), true);
  assert.equal(entryVisible(g, { tipo: 'coalizione_formata', contro: noto, membri: ['roma', 'orobi'] }), false);
  assert.equal(entryVisible(g, { tipo: 'pace', parti: [noto, 'roma'], padroni: [], ricevente: noto }), true);
  assert.equal(entryVisible(g, { tipo: 'accordo', genere: 'alleanza', da: 'roma', a: noto, provincia: null }), true);
  assert.equal(entryVisible(g, { tipo: 'evento', evento: 'sanniti', nazione: noto, opzione: 'a' }), true); // solo i campi dei popoli
});

test('nebbia in partita: stessa storia con e senza, notizia di scoperta, niente ignoti nelle notizie', () => {
  const con = createSession(data, 'roma', 3);
  const senza = createSession(data, 'roma', 3);
  delete senza.game.scoperti;
  const viste = [];
  for (let i = 0; i < 24; i++) {
    const r = runDays(con, 30, { onLog: l => viste.push(...l) });
    runDays(senza, r.giorni);
    while (senza.game.day < con.game.day) runDays(senza, con.game.day - senza.game.day);
  }
  const { scoperti, ...a } = con.game;
  const { scoperti: _, ...b } = senza.game;
  assert.equal(a.day, b.day);
  assert.deepEqual(a.nazioni, b.nazioni);
  assert.deepEqual(a.province, b.province);
  assert.deepEqual(a.eserciti, b.eserciti);
  assert.ok(viste.every(e => entryVisible(con.game, e)));
  for (const e of viste.filter(x => x.tipo === 'scoperta')) assert.ok(known(con.game, e.nazione));
});

test('nebbia nei salvataggi', () => {
  const s = createSession(data, 'roma', 1);
  assert.ok(Array.isArray(s.game.scoperti) && s.game.scoperti.includes('roma'));
  const r = deserialize(serialize(s), data);
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(r.session.game.scoperti, s.game.scoperti);
  const old = JSON.parse(serialize(s));
  delete old.game.scoperti;
  assert.deepEqual(deserialize(JSON.stringify(old), data).session.game.scoperti, s.game.scoperti);
  old.game.scoperti = ['roma', 'atlantide'];
  assert.equal(deserialize(JSON.stringify(old), data).ok, false);
});

test('nebbia nei pannelli: terre sconosciute, diplomazia e classifica solo con i popoli noti', async () => {
  const V = await import('../public/js/ui/views.js');
  const H = await import('../public/js/ui/panels.js');
  const g = roma();
  const v = V.provinceInfo(g, 'mediolanum', 'roma');
  assert.deepEqual(v, { id: 'mediolanum', nome: 'Terre sconosciute', sconosciuta: true });
  const html = H.provinceHtml(v);
  assert.match(html, /<h2>Terre sconosciute<\/h2><p class="muto">Non conosci ancora chi abita queste terre\.<\/p>/);
  assert.doesNotMatch(html, /button|Orobi|Mediolanum/i);
  assert.equal(V.provinceInfo(g, 'roma', 'roma').sconosciuta, undefined);
  const dip = V.diplomacyView(g, 'roma').map(d => d.id);
  assert.ok(dip.length > 0 && dip.every(id => known(g, id)) && !dip.includes('sanniti'));
  const cl = V.rankingView(g, 'roma');
  assert.ok(cl.some(r => r.tu) && !cl.some(r => r.nome === 'Sanniti'));
  assert.deepEqual(cl.map(r => r.pos), cl.map((_, i) => i + 1));
  assert.equal(cl.length, g.scoperti.length);
  // un esercito ignoto in una provincia nota non compare nella scheda
  const vicina = g.province.roma.vicini.find(x => g.province[x].owner !== 'roma');
  g.eserciti.x1 = { id: 'x1', owner: 'sanniti', prov: vicina, fanteria: 500, cavalleria: 0, morale: 3, percorso: [], giorniAlProssimo: 0, inBattaglia: false };
  assert.ok(!V.provinceInfo(g, vicina, 'roma').eserciti.some(e => e.id === 'x1'));
});

test('nebbia nei pannelli: popoli morti e alleati ignoti del bersaglio', async () => {
  const V = await import('../public/js/ui/views.js');
  const g = roma();
  const vicino = [...neighborsOf(g, 'roma')][0];
  g.nazioni[vicino].alleati.push('sanniti'); g.nazioni.sanniti.alleati.push(vicino);
  const c = V.warConfirmView(g, 'roma', vicino);
  assert.ok(c.nemici.some(x => x.nome === 'un popolo sconosciuto'));
  assert.ok(!c.nemici.some(x => x.nome === 'Sanniti'));
  g.nazioni[vicino].vivo = false; // un popolo scoperto che muore
  V.diplomacyView(g, 'roma'); V.rankingView(g, 'roma'); V.provinceInfo(g, 'mediolanum', 'roma');
  g.nazioni.roma.vivo = false; // e il giocatore stesso
  V.rankingView(g, 'roma'); V.provinceInfo(g, 'roma', 'roma');
});

test('nebbia sulla mappa: la base si ridisegna quando scopri un popolo', async () => {
  const { fillSignature } = await import('../public/js/ui/colors.js');
  const g = roma();
  const prima = fillSignature(g, 'politica', 'roma');
  g.scoperti = [...g.scoperti, 'sanniti'].sort();
  assert.notEqual(fillSignature(g, 'politica', 'roma'), prima);
});

test('nebbia: la classifica di fine partita mostra tutti i popoli', async () => {
  const V = await import('../public/js/ui/views.js');
  const g = roma();
  const finale = V.rankingView(g, 'roma', { tutti: true });
  assert.ok(finale.some(r => r.nome === 'Sanniti'));
  assert.ok(finale.length > V.rankingView(g, 'roma').length);
});

test('nebbia: un occupante ignoto non si nomina nella scheda della provincia', async () => {
  const V = await import('../public/js/ui/views.js');
  const g = roma();
  const vicina = g.province.roma.vicini.find(x => g.province[x].owner !== 'roma');
  g.province[vicina].controller = 'sanniti';
  assert.deepEqual(V.provinceInfo(g, vicina, 'roma').occupante, { id: null, nome: 'un popolo sconosciuto' });
  g.scoperti = [...g.scoperti, 'sanniti'].sort();
  assert.equal(V.provinceInfo(g, vicina, 'roma').occupante.nome, 'Sanniti');
});

test('nebbia: il Consiglio elenca solo i popoli scoperti', async () => {
  const V = await import('../public/js/ui/views.js');
  const g = roma();
  const ids = V.councilNations(g, 'roma').map(n => n.id);
  assert.ok(ids.length > 0 && ids.every(id => known(g, id)) && !ids.includes('sanniti') && !ids.includes('roma'));
  const voce = (nazione, probabilita, scelta) => ({ nazione, applicato: 1, domande: [{ domanda: 'guerra', scelta, fonte: 'jev', probabilita }] });
  const v = V.councilView([voce('sanniti', { roma: 1 }, 'roma'), voce(ids[0], { sanniti: 0.7, roma: 0.3 }, 'sanniti')], g, null);
  assert.equal(v.length, 1); // le decisioni di un popolo ignoto non si vedono
  assert.equal(v[0].scelta, 'un popolo sconosciuto');
  assert.deepEqual(v[0].opzioni.map(o => o.nome), ['un popolo sconosciuto', 'roma']);
});
