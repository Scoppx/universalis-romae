# Tappa 8d: conquiste lente e storia dinamica — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conquistare l'Italia costa molto più tempo: le conquiste lontane o circondate si ribellano (influenza), le colonie richiedono anni, le battaglie non si vincono col solo numero, gli eserciti in terra nemica si logorano, i vinti cercano la rivincita, l'IA fa guerre con obiettivi limitati, ultimatum e integrazione non regalano più terre, e i Galli scendono quando qualcuno diventa troppo forte.

**Architecture:** Un modulo nuovo `sim/influence.js` calcola l'influenza di una provincia (usata da malcontento e colonie). Le colonie in formazione, l'integrazione e le rivolte restano in `sim/culture.js`; il logoramento è in `sim/armies.js`; le rivendicazioni in `sim/war.js` (pretesto) e `sim/diplomacy.js` (ultimatum); l'obiettivo di guerra è un campo della guerra (`war.obiettivo`) scritto dall'IA e letto da `ai/rules.js`. I Galli dinamici sono `hordeTriggers` in `sim/hordes.js`, mensile. Numeri tutti in `balance.json`.

**Tech Stack:** Node 24 ES modules, Canvas 2D, `node --test`, playwright-core. Nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-10-12-universalis-romae-design.md`, sezione 18 (con le "Precisazioni dopo la lettura del costruttore"); obiettivi della sezione 14.

## Global Constraints

- Simulazione deterministica (solo `game.rng`, iterazioni in ordine stabile); comandi solo da `applyCommand`; numeri in `balance.json`; ogni bottone con `title`; testi in italiano.
- Il giocatore non entra in guerra senza un suo clic (tappa 8a); l'obiettivo di guerra limita solo l'IA.
- Salvataggi vecchi: si caricano; campi nuovi con default (`p.coloniaProgresso` = 100 se c'è già una colonia, altrimenti `null`; `p.integrazione = null`; `n.rivendicazioni = {}`; `war.obiettivo` assente = nessun limite).
- `balance.json`, valori di partenza (da tarare nel Task 9):
  `"influenza": { "vicinoStraniero": 0.5, "vicinoTuo": 0.3, "staccata": 2, "distanzaSoglia": 4, "perPasso": 0.25, "massimo": 4 }`,
  `"colonie": { "anniMin": 10, "anniMax": 20, "rivolta": 0.02, "guarnigione": 1000, "perditaRivolta": 25 }`,
  in `combattimento`: `"esponenteNumero": 0.5, "difesaCasa": 1`,
  `"logoramento": { "base": 0.03, "sfamaPerUomo": 2000, "eccesso": 0.01, "massimo": 0.1 }`,
  `"rivincita": { "anni": 50 }`, in `ambizioni`: `"alleanzaSconto": 20`,
  in `ia`: `"obiettivoProvince": 2, "obiettivoAnni": 5`,
  in `foedus`: `"anniIntegrazione": 20, "anniInIntegrazione": 20, "malcontentoIntegrazione": 2`,
  `"orde"` in più: `"quotaZona": 0.4, "quotaItalia": 0.3`.
- Il sito resta statico; niente Jev online.

## Review Focus

1. **Provincia staccata che si ribella mentre il padrone è in guerra o la sta assediando**: la rivolta e l'indipendenza seguono le regole di oggi, nessun esercito resta in una provincia diventata straniera senza guerra (→ `sendStrandedHome`). → test nel Task 1.
2. **Logoramento di eserciti piccoli**: un esercito sotto `minimoUomini` dopo il logoramento sparisce senza lasciare battaglie o assedi appesi; ribelli e orde non si logorano. → test nel Task 4.
3. **Obiettivo di guerra non più valido** (la provincia obiettivo cambia padrone per una pace altrui, un'indipendenza o un'integrazione): l'IA non resta ferma per sempre, ripiega sulla pace bianca dopo `obiettivoAnni`. → test nel Task 6.
4. **Federato integrato già sparito che rinasce da una rivolta**: torna vivo con controllore IA, ambizione, rivendicazioni sulle sue province ancora del protettore; un salvataggio dopo la rinascita si ricarica uguale. → test nel Task 7.
5. **Due inneschi dei Galli nello stesso mese** (zona e Italia insieme): scende una sola orda per mese, nell'ordine Insubri, Boi, Senoni; un'orda già scesa non torna. → test nel Task 8.

---

### Task 1: Influenza

**Files:**
- Create: `public/js/sim/influence.js`
- Modify: `public/js/sim/culture.js` (`malcontent` aggiunge l'influenza), `public/js/ui/views.js` (`provinceInfo`: `influenza: { valore, cause }`), `public/js/ui/panels.js` (riga "Influenza" nella scheda provincia), `public/data/balance.json` (`influenza`, `cultura.sogliaRivolta` invariata a 3)
- Test: `test/influence.test.js` (nuovo), `test/culture.test.js`, `test/views.test.js`

**Interfaces:**
- Produces: `influence(game, provId) -> { valore: number (0..influenza.massimo, un decimale), cause: string[] }`. Vale 0 se la provincia ha la cultura del padrone e non è in integrazione (Task 7 aggiunge quel caso). Altrimenti, con `i = balance.influenza`:
  `valore = clamp(stranieri × i.vicinoStraniero − tuoi × i.vicinoTuo + (staccata ? i.staccata : 0) + max(0, passi − i.distanzaSoglia) × i.perPasso, 0, i.massimo)`, dove `stranieri` = vicini della stessa cultura della provincia posseduti da altri, `tuoi` = vicini del padrone, `staccata` = non raggiungibile dalla capitale passando solo per province del padrone, `passi` = distanza in province (BFS sui `vicini` di tutta la mappa) dalla capitale.
  Cause, nell'ordine: `"staccata dal tuo territorio"`, `"lontana dalla capitale (N province)"` se `passi > distanzaSoglia`, `"circondata da <nome del popolo con più vicini stranieri>"` se `stranieri ≥ 2`.
- `malcontent` = valore di oggi + `influence(...).valore` (prima dell'arrotondamento e del limite 10).
- `assimilationRate` = valore di oggi × `fattore`, con `fattore = 1 − valore / influenza.massimo` (0 con l'influenza al massimo); con una colonia pronta (`hasColony`) `fattore` è almeno 0.5.

- [ ] **Step 1: test RED** (dati veri, `createGame({ ...loadData(), seed: 1 })`, province date a mano a Roma): una provincia orobica unita a Roma e con un solo vicino orobico → `valore` ≤ 0.5 e malcontento ≤ 3.5 con stabilità 0; `mediolanum` di Roma staccata, in mezzo agli Orobi → `valore` ≥ 3, cause con "staccata dal tuo territorio" e "circondata da Orobi"; `assimilationRate` di una provincia con influenza al massimo → 0, a metà → metà di oggi, con colonia pronta → almeno metà del valore con colonia di oggi; una provincia latina di Roma → 0 e nessuna causa. Review Focus 1: Roma in guerra con gli Orobi, `mediolanum` si ribella, un anno dopo `independence` la dà agli Orobi e gli eserciti romani lì tornano a casa solo se la guerra è finita.
- [ ] **Step 2:** `node --test test/influence.test.js` → FAIL (modulo assente).
- [ ] **Step 3:** implementa; nella scheda provincia "Influenza: 3.5 a sfavore — staccata dal tuo territorio, circondata da Orobi" (solo per province tue con valore > 0).
- [ ] **Step 4:** `npm test` verde (aggiorna i test di `malcontent` che fissano numeri con la mappa di prova, motivando nel registro). Commit `feat: influenza delle province conquistate`.

### Task 2: Colonie in formazione

**Files:**
- Modify: `public/js/sim/culture.js` (`foundColony`, `hasColony`, `monthlyCulture`, `initCulture`, `independence`), `public/js/sim/combat.js` (rivolta soffocata), `public/js/ui/views.js` (`provinceInfo.colonia`), `public/js/ui/panels.js`, `public/js/ui/save.js` (`coloniaProgresso`), `public/data/balance.json` (`colonie`)
- Test: `test/culture.test.js`, `test/save.test.js`, `test/views.test.js`

**Interfaces:**
- Consumes: `influence(game, provId)` (Task 1).
- Produces:
  - `p.coloniaProgresso`: `null` senza colonia, 0..100 durante la formazione, 100 pronta. `foundColony` lo mette a 0. `hasColony(p)` è vero solo con `colonia === owner` e progresso ≥ 100.
  - `colonyYears(game, provId) -> number` = `anniMin + (anniMax − anniMin) × influence.valore / influenza.massimo`; ogni mese il progresso cresce di `100 / (colonyYears × 12)`; a 100 log `{ tipo: 'colonia_pronta', prov, nazione }`.
  - `garrisoned(game, provId) -> boolean`: un esercito del padrone, fermo nella provincia, con almeno `colonie.guarnigione` uomini.
  - Rivolta di colonia: ogni mese, per una colonia in formazione senza guarnigione o con stabilità del padrone < 0, con probabilità `colonie.rivolta` nascono ribelli come in `maybeRevolt` (log `{ tipo: 'rivolta', prov, nazione, colonia: true }`), in aggiunta alla rivolta per malcontento.
  - Ribelli battuti in una provincia con colonia in formazione del vincitore → progresso − `perditaRivolta` (minimo 0). Provincia persa per indipendenza → `colonia = null`, `coloniaProgresso = null`.
  - `provinceInfo(...).colonia`: `null` oppure `{ progresso, pronta: <anno a.C. previsto> }`; il pannello mostra "Colonia: 40% (pronta nel 560 a.C.)" o "Colonia: pronta".

- [ ] **Step 1: test RED**: colonia fondata in provincia unita → `colonyYears` 10, dopo 60 mesi progresso 50 ± 0.1 e `hasColony` falso, dopo 120 mesi vero e log `colonia_pronta`; in provincia con influenza massima → 20 anni; senza guarnigione con `rng` forzato sotto `colonie.rivolta` → ribelli e log con `colonia: true`; con guarnigione da 1000 e stabilità 0 → mai; ribelli battuti → −25; indipendenza → colonia cancellata; salvataggio vecchio con `colonia` e senza progresso → 100; testo del pannello con l'anno.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test`, `npm run smoke` verdi; commit `feat: colonie che richiedono anni e possono ribellarsi`.

### Task 3: Battaglie in cui il numero conta meno

**Files:**
- Modify: `public/js/sim/combat.js` (`battleDay`, `battleModifier`), `public/data/balance.json` (`combattimento.esponenteNumero`, `combattimento.difesaCasa`)
- Test: `test/combat.test.js`

**Interfaces:**
- Produces: in `battleDay` il fattore di morale diventa `clamp(sA / sB, 0.5, 2) ** esponenteNumero` (oggi esponente 1); `battleModifier` aggiunge `difesaCasa` al lato il cui proprietario possiede e controlla la provincia (oltre al terreno di oggi).

- [ ] **Step 1: test RED**: 200 battaglie con semi 1..200 (stessa provincia di collina della mappa di prova, difensore padrone, attaccante con 1.3× uomini, stesso morale) → il difensore vince almeno il 40%; con 2.5× l'attaccante vince almeno l'85%; `battleModifier` del padrone in casa +1 rispetto a prima.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test` verde (i test di combattimento con numeri fissati si aggiornano con nota nel registro); commit `feat: in battaglia il numero conta meno, chi difende in casa ha un vantaggio`.

### Task 4: Logoramento

**Files:**
- Modify: `public/js/sim/armies.js` (`monthlyAttrition`), `public/js/sim/loop.js` (chiamata il primo del mese), `public/js/ui/views.js` (`armiesView`: `logoramento` in % per esercito), `public/js/ui/panels.js`, `public/data/balance.json` (`logoramento`)
- Test: `test/armies.test.js`, `test/views.test.js`

**Interfaces:**
- Produces: `attritionRate(game, army) -> number` (0..`logoramento.massimo`): 0 se la provincia è posseduta o controllata dal proprietario o da un amico (`friendly`), se l'esercito è dei ribelli o di un'orda; altrimenti `min(massimo, base + eccesso × max(0, uomini / (p.uomini × sfamaPerUomo) − 1))`. `monthlyAttrition(game)`: toglie `round(fanteria × rate)` e `round(cavalleria × rate)`; sotto `minimoUomini` l'esercito si cancella (log `{ tipo: 'logorato', nazione, prov }`).
- `armiesView` riga per esercito con `logoramento` (es. "logoramento 3%/mese"); il pannello lo mostra solo se > 0.

- [ ] **Step 1: test RED**: 10.000 uomini in una provincia nemica da 5 abitanti (capacità 10.000) → 3% (300 uomini dopo un mese); 20.000 in quella provincia → 4%; in casa o in terra alleata → 0; ribelli e orde → 0; Review Focus 2: un esercito da 102 uomini sotto logoramento sparisce senza errori e senza lasciare `inBattaglia`/assedi su di lui; `armiesView` mostra la percentuale.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test` verde; commit `feat: gli eserciti in terra nemica si logorano`.

### Task 5: Rivendicazioni

**Files:**
- Modify: `public/js/sim/war.js` (`makePeace`, `hasPretext`, `claimsOn`), `public/js/sim/diplomacy.js` (ultimatum accettato, `initDiplomacy` default), `public/js/ui/views.js` (`diplomacyView`: rivendicazioni del giocatore e su di lui; `warConfirmView`: "hai una rivendicazione"), `public/js/ui/save.js`, `public/data/balance.json` (`rivincita`)
- Test: `test/war.test.js`, `test/diplomacy.test.js`, `test/save.test.js`, `test/views.test.js`

**Interfaces:**
- Produces:
  - `n.rivendicazioni: { [provId]: number (giorno di scadenza) }`, default `{}`.
  - `addClaims(game, perdente, provIds)`: scadenza `day + rivincita.anni × 365`; chiamata da `makePeace` per ogni provincia che cambia padrone (al vecchio padrone) e dall'ultimatum accettato (a chi cede).
  - `claimsOn(game, a, b) -> string[]`: province di `b` su cui `a` ha una rivendicazione non scaduta (ordinate per id).
  - `hasPretext(a, b)` è vero anche se `claimsOn(a, b).length > 0`; una rivendicazione su una provincia tornata tua si cancella.

- [ ] **Step 1: test RED**: pace in cui Roma prende `c` dai volsci → `volsci.rivendicazioni.c` = giorno + 50×365; `hasPretext(volsci, roma)` vero e `declareWar` senza perdita di stabilità; scaduta → falso; ultimatum accettato → rivendicazione a chi cede; salvataggio con rivendicazioni → ok, malformate → rifiutate; `diplomacyView` elenca "Volsci rivendicano: C (fino al 590 a.C.)".
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test` verde; commit `feat: chi perde province le rivendica per 50 anni`.

### Task 6: IA — rivincita e obiettivi di guerra

**Files:**
- Modify: `public/js/ai/rules.js` (`diplomacyInitiatives`, risposta `alleanza`, `warCandidates`/`warDecision`, `armyOrders`, `peaceProposals`), `public/js/sim/commands.js` (`dichiara_guerra` accetta `obiettivo: string[]`), `public/js/sim/war.js` (`declareWar` salva `war.obiettivo = { nazione, province }`), `public/js/ui/save.js` (`war.obiettivo`), `public/data/balance.json` (`ia.obiettivoProvince`, `ia.obiettivoAnni`)
- Test: `test/rules.test.js`, `test/war.test.js`, `test/save.test.js`

**Interfaces:**
- Consumes: `claimsOn` (Task 5).
- Produces:
  - Rivincita: un popolo con `claimsOn(id, X)` non vuoto propone alleanza (se `!checkProposal`) al popolo vivo con relazione verso X più bassa tra quelli con relazione verso X < 0 (pari: chi ha a sua volta rivendicazioni su X, poi id); un popolo che riceve un'alleanza accetta anche con relazione ≥ `alleanzaMinRelazione − ambizioni.alleanzaSconto` (`ambizioni.alleanzaSconto`) se entrambi hanno relazione < 0 con uno stesso vicino più forte.
  - In `warCandidates`, contro X con rivendicazioni il `rapporto` conta la potenza propria più quella degli alleati (che verranno chiamati); `warDecision` preferisce un bersaglio con rivendicazioni (peso × `ambizioni.preferenzaRegione`).
  - Obiettivo: l'IA che dichiara guerra manda `obiettivo` = le province rivendicate su X se ne ha, altrimenti fino a `ia.obiettivoProvince` province di X confinanti con le sue (tasse più alte, poi id). `armyOrders` per una guerra con `obiettivo.nazione === id` punta solo a quelle province (più le rivolte); `peaceProposals`: se il capofila controlla tutte le province obiettivo ancora del nemico → pace con esattamente quelle (se `validTerms`); se dopo `ia.obiettivoAnni` non le controlla → pace bianca; se nessuna provincia obiettivo è più del nemico (Review Focus 3) → pace bianca subito.
  - Le guerre dichiarate dal giocatore e dalle coalizioni non hanno `obiettivo`.

- [ ] **Step 1: test RED** (mappa di prova): volsci con rivendicazione su `c` di roma propongono alleanza ai latini ostili a roma; con i latini alleati il `rapporto` contro roma cresce; la guerra dichiarata ha `obiettivo { nazione: 'volsci', province: ['c'] }`; gli eserciti volsci vanno solo su `c`; occupata `c` → `proponi_pace` con `province: ['c']`; senza progressi dopo 5 anni → pace bianca; `c` ceduta a terzi → pace bianca subito; il giocatore che dichiara guerra non ha `obiettivo`; salvataggio con `obiettivo` ok.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test` verde; commit `feat: i vinti cercano la rivincita, l'IA fa guerre con obiettivi limitati`.

### Task 7: Integrazione lenta

**Files:**
- Modify: `public/js/sim/diplomacy.js` (`integrate`, `checkIntegrate`), `public/js/sim/culture.js` (`independence` verso il federato, `revivePeople`, scadenza dell'integrazione, `initCulture` default), `public/js/sim/influence.js` (province in integrazione), `public/js/ui/views.js`, `public/js/ui/panels.js`, `public/js/ui/save.js`, `public/data/balance.json` (`foedus`)
- Test: `test/diplomacy.test.js`, `test/culture.test.js`, `test/save.test.js`

**Interfaces:**
- Produces:
  - `integrate` mette su ogni provincia `p.integrazione = { da: federato, fine: day + anniInIntegrazione × 365 }`; `checkIntegrate` usa `anniIntegrazione` 20. Il primo del mese, scaduta, `p.integrazione = null` (log `{ tipo: 'integrata', prov, nazione }`).
  - Malcontento + `foedus.malcontentoIntegrazione` per una provincia in integrazione, qualunque sia la cultura; `influence` la tratta come straniera (vicini stranieri = del federato o della sua cultura).
  - `independence` di una provincia in integrazione → al federato `da` (con `revivePeople(game, da, provId)` se era morto); il federato rinato riceve `addClaims` sulle sue province ancora in integrazione presso il protettore.
  - `revivePeople(game, id, provId)` in `culture.js`: il popolo torna `vivo` con capitale `provId`, alleati vuoti, niente protettore né tributo, tesoro come `spawnNation`, controllore IA dal giorno dopo (lo dà `syncControllers`), log `{ tipo: 'rinascita', nazione, prov, da }`. Il Task 2 della tappa 8c la riusa.

- [ ] **Step 1: test RED**: integrazione dopo 20 anni (a 10 → motivo "foedus da troppo poco"); province "in integrazione" con malcontento +2 anche della stessa cultura; scadute dopo 20 anni; Review Focus 4: federato integrato (morto), una sua provincia si ribella e vince → rinasce lì, ha rivendicazioni sulle altre, ambizione, controllore IA; salvataggio dopo la rinascita → si ricarica e 30 giorni dopo lo stato è identico al gioco non salvato.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa; scheda provincia "In integrazione fino al 430 a.C.". **Step 4:** `npm test` verde; commit `feat: integrazione dei federati lenta e a rischio di rivolta`.

### Task 8: Galli dinamici

**Files:**
- Modify: `public/js/sim/hordes.js` (`hordeTriggers`), `public/js/sim/loop.js` (mensile), `public/data/ambizioni.json` (`orde.<id>.zona`), `tools/gen-regioni.js` se genera le orde, `public/js/ui/save.js` se serve
- Test: `test/hordes.test.js`

**Interfaces:**
- Produces: `ambizioni.orde.insubri.zona = ['orda_insubri', 'orda_boi']`, `boi.zona = ['orda_insubri', 'orda_boi', 'orda_senoni']`, `senoni.zona = ['orda_boi', 'orda_senoni']`. `hordeTriggers(game)`: per le orde ancora dormienti, in ordine insubri, boi, senoni, la prima per cui un popolo vivo non orda possiede almeno `orde.quotaZona` delle tasse delle province della sua `zona` scende con `activateHorde`; se nessuna, e un popolo ha almeno `orde.quotaItalia` delle tasse d'Italia, scende la prima orda ancora dormiente. Al più una per mese. L'orda scesa per innesco ricorda il popolo che l'ha fatta scendere (`n.orda.bersaglio`): `hordeOrders` la manda prima sulla provincia più vicina di quel popolo, dichiarandogli guerra; presa (saccheggiata) quella provincia, `bersaglio = null` e marcia verso la sua regione come oggi. Le finestre storiche di `dormienti.json` restano come ultima data.

- [ ] **Step 1: test RED**: Roma con il 40% delle tasse della zona dei Boi → scendono i Boi (non gli Insubri, se la loro zona non è sopra soglia); Roma con il 30% d'Italia e nessuna zona sopra soglia → Insubri; orda dei Boi scesa per Roma → la sua prima guerra è contro Roma e marcia verso la provincia romana più vicina, presa quella punta sulla sua regione; Review Focus 5: entrambi gli inneschi nello stesso mese → una sola orda; un'orda già scesa non torna; senza inneschi niente orda prima della sua finestra.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test` verde; commit `feat: i Galli scendono quando qualcuno diventa troppo forte`.

### Task 9: Notizie, bench, taratura, README

**Files:**
- Modify: `public/js/ui/views.js` (`formatLogEntry`, `importantNews` per `colonia_pronta`, `rivolta` con `colonia`, `logorato`, `integrata`, `rinascita`), `bench.js` (riepilogo `conquista` già esistente; aggiungi `rivolte` per partita e `colonie` pronte), `README.md` (sezione "Conquiste lente")
- Test: `test/views.test.js`, `test/bench.test.js`

**Interfaces:**
- Produces: testi — `colonia_pronta` "La colonia di P è pronta."; `rivolta` con `colonia` "La colonia di P si ribella!"; `logorato` "L'esercito di X a P si è sciolto per fame e malattie."; `integrata` "P è ormai parte di X."; `rinascita` "X rinasce a P." Notizie importanti quando riguardano il giocatore.

- [ ] **Step 1: test RED** sui testi e le notizie; `runBench` con `riepilogo.rivolte` e `riepilogo.colonie`. **Step 2:** FAIL. **Step 3:** implementa. **Step 4:** `npm test`, `npm run smoke` verdi.
- [ ] **Step 5: taratura** — `node bench.js 489 10 conquistatore` (5 processi `--da 1,3,5,7,9`, 2 semi ciascuno): obiettivo nessun seme al 75% d'Italia prima di 350 anni; `node bench.js 100 20 regole` e `--da 21`: sezione 14 nella tolleranza (normale ≤ 71%, difficile ≤ 52%, totale ≥ 55%); `node bench.js 489 2 regole --da 1,3,5,7,9`: ambizioni `sopravvivere` ≥ 15% e `regione` 10–40%. Battaglie (con lo script delle 200 battaglie del Task 3): in pianura, difensore in casa contro 1.3× → vince almeno il 30% (oggi 16,5%); in collina resta ≥ 40%; 2.5× vince ≥ 85%; 5× in montagna ≥ 90% — se serve un test in `test/combat.test.js` per la pianura. Leve, una alla volta: `influenza.staccata`, `influenza.vicinoStraniero`, `logoramento.base`, `combattimento.esponenteNumero`, `combattimento.difesaCasa`. Registro con i numeri.
- [ ] **Step 6:** README; commit `feat: notizie delle conquiste lente, bench e taratura`.

### Task 10: Revisione, unione, pubblicazione

- [ ] **Step 1:** `review-package`, revisore sul modello più capace con il Review Focus e le righe `Ruling:` del registro.
- [ ] **Step 2:** Critical e Important corretti con test RED→GREEN, suite verde; minori nel registro.
- [ ] **Step 3:** unione in main (`--no-ff`), `npm test`, push (GitHub Actions pubblica), memoria del progetto aggiornata, workspace del piano cancellato. Poi il piano della 8c va riscritto con gli inneschi della sezione 18.
