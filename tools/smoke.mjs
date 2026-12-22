// Prova di fumo nel browser: avvia il server, apre il gioco in Chromium headless e controlla i passaggi base.
// Uso: npm run smoke (usa il Chromium di Playwright in cache, oppure CHROME_PATH).
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { startServer } from '../server.js';

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(homedir(), 'Library/Caches/ms-playwright');
  const dirs = existsSync(base) ? readdirSync(base).filter(d => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const d of dirs) {
    for (const sub of readdirSync(path.join(base, d))) {
      const exe = path.join(base, d, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('Chromium non trovato: imposta CHROME_PATH');
}

const failures = [];
function check(cond, msg) {
  if (!cond) failures.push(msg);
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// Jev finto e deterministico, per provare l'interfaccia senza rete né chiave.
async function fakeAsk({ questions }) {
  const answers = {};
  for (const [k, q] of Object.entries(questions)) {
    if (q.type === 'noul') { answers[k] = { type: 'noul', noul: 0.8 }; continue; }
    const keys = Object.keys(q.criteria);
    answers[k] = { type: 'choice', choice: keys.at(-1), probabilities: Object.fromEntries(keys.map((o, i) => [o, i === keys.length - 1 ? 0.75 : 0.25 / (keys.length - 1)])), confidence: 0.6 };
  }
  return { answers, usage: { input_tokens: 10, output_tokens: 1 } };
}

const server = await startServer(0, { ask: fakeAsk });
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

// Clic sullo schermo nel punto della mappa dove sta il centro di una provincia.
async function clickProvince(id, button = 'left') {
  const [x, y] = await page.evaluate(pid => {
    const p = window.universalis.data.map.province.find(q => q.id === pid);
    return window.universalis.toScreen(...p.centro);
  }, id);
  const box = await page.locator('#mappa').boundingBox();
  await page.mouse.click(box.x + x, box.y + y, { button });
}

try {
  await page.goto(url);
  await page.waitForSelector('#inizio-lista .carta');

  // --- schermata iniziale e orologio (task 6)
  check((await page.locator('#inizio-lista .carta').count()) === 38, '38 popoli nella schermata iniziale');
  await page.click('[data-popolo="roma"]');
  check((await page.textContent('#inizio-scheda')).includes('facile'), 'Roma risulta facile');
  check((await page.textContent('#inizio-scheda')).includes("Conquista l'Italia"), "l'ambizione di Roma nella scheda iniziale");
  check(!(await page.isDisabled('#inizio-via')), 'Inizia attivo dopo la scelta');
  await page.screenshot({ path: 'smoke-inizio.png' });
  await page.click('#inizio-via');
  await page.waitForSelector('#barra:not([hidden])');
  check((await page.textContent('#b-data')) === '21 aprile 753 a.C. (AUC 1)', 'data iniziale nella barra');
  check(await page.isHidden('#inizio'), 'schermata iniziale chiusa');
  await page.keyboard.press('5');
  check((await page.textContent('#b-vel')) === 'velocità 5', 'tasto 5: velocità massima');
  await page.keyboard.press(' ');
  await wait(1200);
  await page.keyboard.press(' ');
  const giorno = await page.evaluate(() => window.universalis.ui.session.game.day);
  check(giorno >= 10, `il tempo scorre (giorno ${giorno})`);
  await wait(300);
  check(await page.evaluate(() => window.universalis.ui.session.game.day) === giorno, 'la pausa ferma il tempo');
  await page.click('[data-modo="cultura"]');
  check(await page.evaluate(() => window.universalis.ui.modo) === 'cultura', 'modalità cultura');
  check((await page.locator('[data-modo="terreno"]').count()) === 0, 'la modalità terreno non c\'è più');
  await page.waitForFunction(() => window.universalis.rilievoPronto(), null, { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => window.universalis.rilievoPronto()), 'rilievo caricato e disegnato');
  // con la nebbia si vedono solo gli eserciti dei popoli scoperti, fuori dalle terre ignote
  check(await page.evaluate(() => {
    const g = window.universalis.ui.session.game, noti = g.scoperti;
    const attesi = Object.values(g.eserciti).filter(a => noti.includes(a.owner) && noti.includes(g.province[a.prov].owner)).length;
    const m = window.universalis.markers();
    return m.length === attesi && attesi > 3 && attesi < Object.keys(g.eserciti).length && m.every(x => noti.includes(x.owner));
  }), 'un soldatino per ogni esercito visibile, nessuno nella nebbia');
  await page.click('[data-modo="politica"]');

  // --- nebbia (tappa 8e): le terre dei popoli non scoperti non dicono nulla
  await clickProvince('bovianum');
  check((await page.textContent('#provincia h2')) === 'Terre sconosciute', 'clic nella nebbia: terre sconosciute');
  check(!(await page.textContent('#provincia')).includes('Sanniti'), 'la nebbia non nomina il popolo');

  // --- pannelli, eserciti e comandi (task 7)
  await clickProvince('roma');
  check((await page.textContent('#provincia h2')) === 'Roma', 'clic su Roma apre la sua scheda');
  const prima = await page.evaluate(() => Object.values(window.universalis.ui.session.game.eserciti).filter(a => a.owner === 'roma').reduce((s, a) => s + a.fanteria, 0));
  await page.fill('#r-fanti', '100');
  await page.fill('#r-cavalieri', '0');
  await page.click('[data-azione="recluta"]');
  const dopo = await page.evaluate(() => Object.values(window.universalis.ui.session.game.eserciti).filter(a => a.owner === 'roma').reduce((s, a) => s + a.fanteria, 0));
  check(dopo === prima + 100, `reclutamento: fanti ${prima} → ${dopo}`);
  // menu rapido dalla provincia di un vicino: conferma con gli schieramenti, Annulla non fa nulla
  await clickProvince('veio');
  await page.click('#provincia [data-azione="prepara-guerra"][data-id="veio"]');
  const conferma = await page.textContent('#finestra');
  check(conferma.includes('Dichiarare guerra a Veio?') && conferma.includes('Contro di te') && conferma.includes('Con te'), 'conferma di guerra con gli schieramenti');
  await page.screenshot({ path: 'smoke-guerra.png' });
  await page.click('#finestra [data-azione="chiudi"]');
  check(await page.evaluate(() => Object.keys(window.universalis.ui.session.game.guerre).length === 0), 'annulla: nessuna guerra');
  await page.click('[data-scheda="diplomazia"]');
  await page.click('[data-azione="dichiara"][data-id="veio"]');
  await page.click('#finestra [data-azione="conferma-guerra"]');
  check((await page.textContent('#finestra')).includes('Guerra dichiarata'), 'riepilogo dopo la dichiarazione');
  await page.click('#finestra [data-azione="chiudi"]');
  await page.click('[data-scheda="guerre"]');
  check((await page.textContent('#scheda')).includes('Contro Veio'), 'guerra a Veio nella scheda Guerre');
  check((await page.getAttribute('#scheda [data-azione="chiedi"]', 'title') ?? '').includes('Spunta'), 'chiedi spento finché non spunti una provincia');
  await page.evaluate(() => {
    const g = window.universalis.ui.session.game;
    for (const p of Object.values(g.province)) if (p.owner === 'veio') p.controller = 'roma';
    window.universalis.avanza(0);
  });
  await page.click('#scheda [data-azione="annetti"][data-popolo="veio"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.proposte).some(p => p.termini?.annessione === 'veio')), 'annessione proposta (prima)');
  await page.evaluate(() => { const g = window.universalis.ui.session.game; g.proposte = {}; g.nazioni.veio.tesoro = 30; window.universalis.avanza(0); });
  await page.fill('#scheda input[type="number"][id^="denari-"]', '20');
  check(!(await page.isDisabled('#scheda [data-azione="chiedi"]')), 'con dei denari il bottone si accende');
  await page.click('#scheda [data-azione="chiedi"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.proposte).some(p => p.termini?.denari === 20)), 'proposta di pace con 20 denari');
  await page.evaluate(() => { window.universalis.ui.session.game.proposte = {}; window.universalis.avanza(0); });
  await page.click('#scheda [data-azione="annetti"][data-popolo="veio"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.proposte).some(p => p.termini?.annessione === 'veio')), 'annessione di Veio proposta');
  await page.evaluate(() => {
    const g = window.universalis.ui.session.game;
    g.proposte = {};
    for (const p of Object.values(g.province)) if (p.owner === 'veio') p.controller = 'veio';
    window.universalis.avanza(0);
  });
  await page.click('[data-scheda="eserciti"]');
  await page.click('#scheda [data-azione="seleziona-esercito"]');
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.length > 0), 'esercito selezionato');
  await clickProvince('veio', 'right');
  check(await page.evaluate(() => {
    const u = window.universalis.ui;
    return u.session.game.eserciti[u.selezione.eserciti[0]].percorso.at(-1) === 'veio';
  }), 'clic destro su Veio: esercito in marcia');
  await clickProvince('tarquinia', 'right'); // visibile e non in guerra con Roma
  check((await page.textContent('#avviso')) === 'nessun percorso', 'destinazione irraggiungibile: avviso');
  // il pannello si ridisegna mentre il gioco scorre: le scelte restano
  await page.evaluate(() => {
    const g = window.universalis.ui.session.game;
    g.province.veio.controller = 'roma'; // la capitale di Veio resta sua (Fidenae può cambiare padrone con un ultimatum)
  });
  await page.click('[data-scheda="guerre"]');
  await page.check('input[name^="chiedi-"][value="veio"]');
  // pausa con il bottone: la barra spaziatrice su una casella la toglierebbe
  await page.click('#b-pausa');
  await wait(400);
  await page.click('#b-pausa');
  check(await page.isChecked('input[name^="chiedi-"][value="veio"]'), 'la casella spuntata resta spuntata mentre il tempo scorre');
  // esercito selezionato che scompare
  await page.evaluate(() => {
    const u = window.universalis.ui;
    delete u.session.game.eserciti[u.selezione.eserciti[0]];
    window.universalis.avanza(1);
  });
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.length === 0), 'esercito scomparso: selezione azzerata');

  // --- revisione finale: clic durante i ridisegni, errore di disegno che non ferma il ciclo
  await page.click('[data-scheda="eserciti"]');
  await page.evaluate(async () => {
    const { createArmy } = await import('/js/sim/state.js');
    const g = window.universalis.ui.session.game;
    g.proposte = {};
    createArmy(g, 'roma', 'roma', 1000, 0).morale = 0; // il morale che risale cambia il pannello ogni giorno
    window.universalis.avanza(1);
  });
  await page.click('#b-pausa');
  let presi = 0;
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => { window.universalis.ui.selezione.eserciti = []; });
    const b = await page.evaluate(() => {
      const r = document.querySelector('#scheda [data-azione="seleziona-esercito"]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await wait(120);
    await page.mouse.up();
    if (await page.evaluate(() => window.universalis.ui.selezione.eserciti.length > 0)) presi++;
  }
  await page.click('#b-pausa');
  check(presi === 8, `clic sui bottoni col gioco in corsa: ${presi}/8`);
  const disegni = await page.evaluate(async () => {
    const u = window.universalis.ui, p = u.session.game.province.roma, owner = p.owner;
    p.owner = 'atlantide';
    u.sporco = true;
    await new Promise(r => setTimeout(r, 100));
    p.owner = owner;
    const prima = u.disegni;
    u.sporco = true;
    await new Promise(r => setTimeout(r, 100));
    return [prima, u.disegni];
  });
  check(disegni[1] > disegni[0], `dopo un errore di disegno la mappa si ridisegna (${disegni.join(' → ')})`);

  // --- proposte, fine partita, salvataggi (task 8)
  await page.evaluate(async () => {
    const { declareWar, proposePeace } = await import('/js/sim/war.js');
    const g = window.universalis.ui.session.game;
    g.proposte = {};
    const { guerra } = declareWar(g, 'caere', 'roma');
    proposePeace(g, 'caere', guerra, { ricevente: 'caere', province: [] });
    window.universalis.avanza(1);
  });
  check(await page.isVisible('#finestra'), 'proposta al giocatore: finestra aperta');
  check((await page.textContent('#finestra')).includes('pace bianca'), 'testo della proposta');
  await page.click('[data-azione="rispondi"][data-accetta="1"]');
  check(await page.isHidden('#finestra'), 'risposta data: finestra chiusa');
  check(await page.evaluate(() => !Object.values(window.universalis.ui.session.game.guerre).some(w => w.attaccanti.includes('caere'))), 'pace con Caere firmata');

  await page.evaluate(() => {
    const u = window.universalis.ui;
    const fine = u.session.game.day + 400;
    while (u.session.game.day < fine) {
      u.session.game.proposte = {};
      u.session.game.eventi = {}; // anche gli eventi del giocatore fermano il tempo
      window.universalis.avanza(fine - u.session.game.day);
    }
    document.getElementById('finestra').hidden = true;
  });
  check(await page.evaluate(() => Boolean(localStorage.getItem('universalis-romae:autosave'))), 'salvataggio automatico a capodanno');

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#b-esporta')]);
  check(/^universalis-romae-roma-giorno-\d+\.json$/.test(download.suggestedFilename()), `esporta: ${download.suggestedFilename()}`);

  const dataPrima = await page.textContent('#b-data');
  await page.setInputFiles('#barra input.importa', { name: 'rotto.json', mimeType: 'application/json', buffer: Buffer.from('boh') });
  // la lettura del file è asincrona: si aspetta l'avviso
  const avvisato = await page.waitForFunction(() => document.getElementById('avviso').textContent.includes('non valido'), null, { timeout: 2000 }).then(() => true, () => false);
  check(avvisato, `importazione di un file rotto: avviso (${await page.textContent('#avviso')})`);
  check((await page.textContent('#b-data')) === dataPrima, 'importazione fallita: la partita resta');

  await page.reload();
  await page.waitForSelector('#inizio-continua:not([hidden])');
  await page.click('#inizio-continua');
  await page.waitForSelector('#barra:not([hidden])');
  check((await page.textContent('#b-data')) !== '21 aprile 753 a.C. (AUC 1)', 'Continua riprende la partita salvata');

  await page.evaluate(async () => {
    const { END_DAY } = await import('/js/sim/calendar.js');
    window.universalis.ui.session.game.proposte = {};
    window.universalis.ui.session.game.day = END_DAY - 1;
    window.universalis.avanza(1);
  });
  check((await page.textContent('#finestra')).includes('Fine della partita'), 'al 264 a.C. compare la classifica');
  await page.click('[data-azione="chiudi"]');

  // --- Jev nell'interfaccia (tappa 3)
  await page.goto(url);
  await page.waitForSelector('#inizio-lista .carta');
  // isDisabled di Playwright non vede la proprietà disabled delle <option>: si legge dal DOM
  const opzione = (pg, v) => pg.evaluate(val => document.querySelector(`#inizio-ia option[value="${val}"]`).disabled, v);
  await page.waitForFunction(() => document.getElementById('inizio-ia-nota').textContent.length > 0);
  check(!(await opzione(page, 'misto')), 'Jev disponibile: modalità misto selezionabile');
  await page.click('[data-popolo="lega_latina"]'); // i Latini conoscono Roma: nella nebbia il Consiglio tace gli ignoti
  await page.selectOption('#inizio-ia', 'misto');
  await page.click('#inizio-via');
  await page.waitForSelector('#barra:not([hidden])');
  check(await page.isVisible('[data-scheda="consiglio"]'), 'scheda Consiglio presente');
  await page.keyboard.press('5');
  await page.click('#b-pausa');
  await page.waitForFunction(() => window.universalis.ui.consiglio.some(r => window.universalis.ui.session.game.scoperti.includes(r.nazione)), null, { timeout: 15000 }).catch(() => {});
  await page.click('#b-pausa').catch(() => {});
  await page.evaluate(() => { document.getElementById('finestra').hidden = true; });
  await page.click('[data-scheda="consiglio"]');
  check((await page.locator('#scheda .voto').count()) > 0, 'il Consiglio mostra le decisioni di Jev');
  check((await page.textContent('#scheda')).includes('%'), 'con le probabilità');
  check(await page.evaluate(() => {
    const noti = window.universalis.ui.session.game.scoperti;
    return [...document.querySelectorAll('#consiglio-filtro option')].every(o => !o.value || noti.includes(o.value));
  }), 'il filtro del Consiglio non nomina popoli ignoti');
  await page.selectOption('#consiglio-filtro', 'roma');
  check(await page.evaluate(() => window.universalis.ui.filtroConsiglio === 'roma'), 'filtro per popolo');

  const senza = await startServer(0, { ask: null });
  const p2 = await context.newPage();
  await p2.goto(`http://127.0.0.1:${senza.address().port}/`);
  await p2.waitForSelector('#inizio-lista .carta');
  await p2.waitForFunction(() => document.getElementById('inizio-ia-nota').textContent.length > 0);
  check(await opzione(p2, 'jev'), 'senza chiave: modalità Jev disattivata');
  await p2.close();
  senza.close();

  // --- soldatini: selezione, rettangolo, unisci, dividi, marcia (tappa 2b)
  await page.goto(url);
  await page.waitForSelector('#inizio-lista .carta');
  await page.click('[data-popolo="roma"]');
  await page.selectOption('#inizio-ia', 'regole');
  await page.click('#inizio-via');
  await page.waitForSelector('#barra:not([hidden])');
  await page.evaluate(async () => {
    const { createArmy } = await import('/js/sim/state.js');
    const g = window.universalis.ui.session.game;
    createArmy(g, 'roma', 'roma', 800, 0);
    window.universalis.avanza(0);
  });
  await page.waitForFunction(n => window.universalis.markers().filter(m => m.owner === 'roma').length >= n, 2);
  const box = await page.locator('#mappa').boundingBox();
  const mie = await page.evaluate(() => window.universalis.markers().filter(m => m.owner === 'roma'));
  await page.mouse.click(box.x + mie[0].x, box.y + mie[0].y);
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.length === 1), 'clic sul soldatino: selezionato');
  await page.keyboard.down('Shift');
  await page.mouse.click(box.x + mie[1].x, box.y + mie[1].y);
  await page.keyboard.up('Shift');
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.length === 2), 'Maiuscolo+clic: due selezionati');
  await page.keyboard.press('Escape');
  const xs = mie.map(m => m.x), ys = mie.map(m => m.y);
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + Math.min(...xs) - 25, box.y + Math.min(...ys) - 25);
  await page.mouse.down();
  await page.mouse.move(box.x + Math.max(...xs) + 25, box.y + Math.max(...ys) + 25, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.length >= 2), 'Maiuscolo+trascina: rettangolo seleziona');
  await page.click('[data-scheda="eserciti"]');
  await page.click('[data-azione="unisci"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.eserciti).filter(e => e.owner === 'roma').length === 1), 'unisci: un solo esercito');
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.length === 1), 'dopo l\'unione resta selezionato');
  await page.click('[data-azione="dividi"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.eserciti).filter(e => e.owner === 'roma').length === 2), 'dividi: due eserciti');
  await page.evaluate(async () => {
    const { declareWar } = await import('/js/sim/war.js');
    const g = window.universalis.ui.session.game;
    g.proposte = {}; // una proposta al giocatore fermerebbe il tempo
    declareWar(g, 'roma', 'veio');
  });
  await clickProvince('veio', 'right');
  check(await page.evaluate(() => window.universalis.ui.selezione.eserciti.every(id => window.universalis.ui.session.game.eserciti[id].percorso.at(-1) === 'veio')), 'clic destro: tutti i selezionati in marcia');
  const xPrima = await page.evaluate(() => window.universalis.markers().find(m => m.id === window.universalis.ui.selezione.eserciti[0]).x);
  await page.keyboard.press('1');
  await page.click('#b-pausa');
  await wait(1500);
  await page.click('#b-pausa');
  const xDopo = await page.evaluate(() => window.universalis.markers().find(m => m.id === window.universalis.ui.selezione.eserciti[0]).x);
  check(Math.abs(xDopo - xPrima) > 1, `il soldatino cammina (${xPrima.toFixed(1)} → ${xDopo.toFixed(1)})`);
  await page.screenshot({ path: 'smoke-truppe.png' });

  // --- diplomazia (tappa 4a)
  await page.goto(url);
  await page.waitForSelector('#inizio-lista .carta');
  await page.click('[data-popolo="roma"]');
  await page.selectOption('#inizio-ia', 'regole');
  await page.click('#inizio-via');
  await page.waitForSelector('#barra:not([hidden])');
  await page.click('[data-scheda="diplomazia"]');
  check((await page.textContent('#scheda')).includes('Confinanti'), 'diplomazia: confinanti in cima');
  check(await page.isDisabled('[data-azione="foedus"][data-id="veio"]'), 'foedus spento con il motivo');
  check((await page.getAttribute('[data-azione="foedus"][data-id="veio"]', 'title')).length > 0, 'il motivo è nel titolo del bottone');
  await page.evaluate(() => { window.universalis.ui.session.game.nazioni.roma.tesoro = 50; window.universalis.avanza(0); });
  await page.click('[data-azione="ambasceria"][data-id="veio"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.nazioni.roma.relazioni.veio) === 25, 'ambasceria: relazione con Veio a 25');
  await page.click('[data-azione="alleanza"][data-id="lega_latina"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.proposte).some(p => p.tipo === 'alleanza' && p.a === 'lega_latina')), 'alleanza proposta ai Latini');
  const seconda = await page.evaluate(() => document.querySelector('#ult-lega_latina').options[1].value);
  await page.selectOption('#ult-lega_latina', seconda);
  await page.evaluate(async () => {
    const { changeRelation } = await import('/js/sim/diplomacy.js');
    changeRelation(window.universalis.ui.session.game, 'roma', 'lega_latina', 3); // il pannello si ridisegna
    window.universalis.avanza(0);
  });
  check(await page.evaluate(() => document.querySelector('#ult-lega_latina').value) === seconda, 'il menu dell\'ultimatum resta sulla provincia scelta');
  await page.evaluate(async () => {
    const { propose } = await import('/js/sim/diplomacy.js');
    const g = window.universalis.ui.session.game;
    g.proposte = {};
    propose(g, 'veio', 'tributo', 'roma');
    window.universalis.avanza(1);
  });
  check((await page.textContent('#finestra')).includes('Tributo'), 'proposta di tributo al giocatore: finestra');
  await page.click('[data-azione="rispondi"][data-accetta="0"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.nazioni.veio.pretesti.roma > 0), 'tributo rifiutato: Veio ha un pretesto');
  await page.evaluate(() => { const g = window.universalis.ui.session.game; g.nazioni.roma.protettore = 'lega_latina'; window.universalis.avanza(0); });
  check(await page.isDisabled('[data-azione="dichiara"][data-id="veio"]'), 'da federato non si dichiara guerra');
  await page.click('[data-azione="esci"][data-id="lega_latina"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.nazioni.roma.protettore === null), 'esci dal foedus: di nuovo liberi');
  await page.click('[data-modo="relazioni"]');
  await page.screenshot({ path: 'smoke-diplomazia.png' });

  // --- governo e cultura (tappa 4b)
  await page.click('[data-scheda="governo"]');
  await page.click('[data-azione="slider"][data-quale="guerra"][data-verso="1"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.nazioni.roma.slider.guerra) === 1, 'riforma: dottrina +1');
  check(await page.isDisabled('[data-azione="slider"][data-quale="societa"][data-verso="1"]'), 'riforma successiva spenta');
  check((await page.getAttribute('[data-azione="slider"][data-quale="societa"][data-verso="1"]', 'title')).includes('anni'), 'motivo: anni alla prossima riforma');
  await page.evaluate(() => {
    const g = window.universalis.ui.session.game;
    g.province.roma.cultura = 'etrusca';
    g.nazioni.roma.tesoro = 200; g.nazioni.roma.uomini = 5000;
    window.universalis.ui.selezione.provincia = 'roma';
    window.universalis.avanza(0);
  });
  check((await page.textContent('#provincia')).includes('Malcontento'), 'provincia: malcontento mostrato');
  await page.click('[data-azione="colonia"][data-id="roma"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.province.roma.colonia) === 'roma', 'colonia fondata');
  const fortPrima = await page.evaluate(() => window.universalis.ui.session.game.province.roma.fort);
  await page.click('[data-azione="fortifica"][data-id="roma"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.province.roma.fort) === fortPrima + 1, 'fortificazione salita');
  await page.evaluate(async () => {
    const { ensureRebels } = await import('/js/sim/culture.js');
    const { createArmy } = await import('/js/sim/state.js');
    const g = window.universalis.ui.session.game;
    ensureRebels(g);
    createArmy(g, 'ribelli', 'veio', 800, 0);
    window.universalis.avanza(0);
  });
  await page.click('[data-modo="malcontento"]');
  await wait(300);
  check(await page.evaluate(() => window.universalis.markers().some(m => m.owner === 'ribelli')), 'esercito ribelle disegnato');
  await page.screenshot({ path: 'smoke-malcontento.png' });

  // --- eventi e popoli dormienti (tappa 5)
  await page.evaluate(() => {
    const g = window.universalis.ui.session.game;
    g.eventi.v900 = { id: 'v900', evento: 'carestia', nazione: 'roma', altro: null, giorno: g.day };
    g.eventi.v901 = { id: 'v901', evento: 'oracolo', nazione: 'roma', altro: null, giorno: g.day };
    window.universalis.avanza(1);
  });
  check((await page.textContent('#finestra')).includes('mesi di entrate'), 'evento: finestra con gli effetti');
  await page.click('[data-azione="scegli"][data-id="v900"]');
  check(await page.evaluate(() => !window.universalis.ui.session.game.eventi.v900), 'evento scelto');
  check(await page.isVisible('[data-azione="scegli"][data-id="v901"]'), 'secondo evento subito dopo');
  await page.click('[data-azione="scegli"][data-id="v901"]');
  check(await page.isHidden('#finestra'), 'finestra chiusa dopo l\'ultimo evento');
  await page.screenshot({ path: 'smoke-eventi.png' });

  // eserciti: unisci tutti qui dalla scheda della provincia
  await page.evaluate(async () => {
    const { createArmy } = await import('/js/sim/state.js');
    const g = window.universalis.ui.session.game;
    createArmy(g, 'roma', 'roma', 500, 0);
    createArmy(g, 'roma', 'roma', 500, 0);
    window.universalis.ui.selezione.provincia = 'roma';
    window.universalis.avanza(0);
  });
  await page.click('#provincia [data-azione="unisci-qui"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.eserciti).filter(a => a.owner === 'roma' && a.prov === 'roma' && !a.percorso.length).length === 1), 'unisci tutti qui: un solo esercito');
  const riservaPrima = await page.evaluate(() => window.universalis.ui.session.game.nazioni.roma.uomini);
  await page.click('#provincia [data-azione="sciogli-esercito"]');
  check(await page.evaluate(p => window.universalis.ui.session.game.nazioni.roma.uomini > p, riservaPrima), 'sciogli: gli uomini tornano nella riserva');
  // battaglie in diretta: riquadro in alto con la ritirata
  await page.evaluate(async () => {
    const { createArmy } = await import('/js/sim/state.js');
    const { atWar, startWar } = await import('/js/sim/war.js');
    const g = window.universalis.ui.session.game;
    g.proposte = {}; g.eventi = {};
    for (const x of Object.values(g.eserciti)) if (x.prov === 'veio') delete g.eserciti[x.id]; // i ribelli di una prova precedente
    if (!atWar(g, 'roma', 'veio')) { g.nazioni.roma.tregue = {}; g.nazioni.veio.tregue = {}; startWar(g, 'roma', 'veio'); }
    createArmy(g, 'roma', 'veio', 30000, 0);
    createArmy(g, 'veio', 'veio', 30000, 0);
    window.universalis.avanza(1);
    g.proposte = {}; g.eventi = {};
    window.universalis.avanza(1);
  });
  check((await page.textContent('#battaglie')).includes('Battaglia a Veio'), 'riquadro della battaglia in alto');
  check((await page.getAttribute('#battaglie [data-azione="ritirata"]', 'title') ?? '').includes('10%'), 'ritirata spiegata');
  // la ritirata si clicca anche con il gioco in corsa a tutta velocità (il riquadro cambia ogni giorno)
  // il morale cala pianissimo: la battaglia deve durare abbastanza da cliccare a velocità 5
  await page.evaluate(() => { const g = window.universalis.ui.session.game; g.balance = structuredClone(g.balance); g.balance.combattimento.morale = 0.0001; });
  await page.evaluate(() => { for (let i = 0; i < 4; i++) document.getElementById('b-piu').click(); });
  await page.click('#b-pausa');
  await wait(300);
  const rit = await page.evaluate(() => { const r = document.querySelector('#battaglie [data-azione="ritirata"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(rit.x, rit.y);
  await page.mouse.down();
  await wait(150);
  await page.mouse.up();
  await wait(100);
  await page.click('#b-pausa');
  check((await page.textContent('#battaglie')).includes('ritirata'), 'esito della ritirata mostrato (cliccata col gioco in corsa)');
  check(await page.evaluate(() => !Object.values(window.universalis.ui.session.game.eserciti).some(a => a.owner === 'roma' && a.prov === 'veio')), 'gli eserciti di Roma hanno lasciato Veio');
  // assedio: simbolo sulla mappa, finestra con Attacca / Assedia / Ritirati
  await page.evaluate(async () => {
    const { createArmy } = await import('/js/sim/state.js');
    const g = window.universalis.ui.session.game;
    for (const x of Object.values(g.eserciti)) if (x.prov === 'veio') delete g.eserciti[x.id];
    g.province.veio.controller = 'veio';
    createArmy(g, 'roma', 'veio', 6000, 0);
    window.universalis.ui.selezione.provincia = 'veio';
    window.universalis.avanza(0);
  });
  await wait(300);
  const simbolo = await page.evaluate(() => window.universalis.assedi().find(s => s.prov === 'veio'));
  check(Boolean(simbolo), 'simbolo d\'assedio su Veio');
  check((await page.textContent('#provincia')).includes('Assedio'), 'riquadro d\'assedio nella scheda della provincia');
  const boxMappa = await page.locator('#mappa').boundingBox();
  await page.mouse.click(boxMappa.x + simbolo.x, boxMappa.y + simbolo.y);
  const fin = await page.textContent('#finestra');
  check(fin.includes('Assedio di Veio') && fin.includes('Presidio') && fin.includes('Attacca') && fin.includes('Ritirati'), 'finestra dell\'assedio');
  await page.screenshot({ path: 'smoke-assedio.png' });
  await page.click('#finestra [data-azione="ripiega"]');
  check(await page.evaluate(() => Object.values(window.universalis.ui.session.game.eserciti).some(a => a.owner === 'roma' && a.prov === 'veio' && a.percorso.length)), 'ritirati: l\'esercito marcia verso casa');
  await page.evaluate(() => { for (const a of Object.values(window.universalis.ui.session.game.eserciti)) if (a.owner === 'roma' && a.prov === 'veio') a.percorso = []; window.universalis.avanza(0); });
  await page.click('#provincia [data-azione="assalto"]');
  check(await page.evaluate(() => window.universalis.ui.session.game.log.some(e => e.tipo === 'assalto')), 'attacca: assalto tentato');
  for (const scheda of ['governo', 'diplomazia', 'eserciti', 'guerre']) {
    await page.click(`[data-scheda="${scheda}"]`);
    const muti = await page.evaluate(() => [...document.querySelectorAll('button[disabled], option[disabled], input[disabled], select[disabled]')]
      .filter(e => !e.title).map(e => e.outerHTML.slice(0, 80)));
    check(muti.length === 0, `scheda ${scheda}: ogni elemento spento ha una spiegazione${muti.length ? ': ' + muti.join(' | ') : ''}`);
    // anche i bottoni attivi visibili dicono cosa fanno
    const senza = await page.evaluate(() => [...document.querySelectorAll('button')]
      .filter(b => b.offsetParent !== null && !b.title).map(b => b.outerHTML.slice(0, 80)));
    check(senza.length === 0, `scheda ${scheda}: ogni bottone ha una spiegazione${senza.length ? ': ' + senza.join(' | ') : ''}`);
  }
  // @@ controlli successivi @@
  await page.screenshot({ path: 'smoke-gioco.png' });
} catch (e) {
  failures.push(`eccezione: ${e.message}`);
  console.log(`FAIL eccezione: ${e.message}`);
} finally {
  check(errors.length === 0, `nessun errore in console${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} controlli falliti`);
  process.exit(1);
}
console.log('\nsmoke ok');
