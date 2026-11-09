# Tappa 8c: Cartagine, Pirro ed eventi storici — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le forze esterne (Cartagine con i Fenici di Sicilia, Pirro per Taranto) e otto grandi momenti della storia d'Italia arrivano come eventi con scelte; negli eventi tra due popoli il giocatore risponde sempre con una scelta sua; i popoli piccoli cercano alleati.

**Architecture:** Tutto passa dal motore degli eventi (`sim/events.js`): nuove condizioni e nuovi effetti, validati in `sim/validate-events.js` e descritti in `describeEffects`. Gli effetti che toccano più sistemi stanno in un modulo nuovo `sim/history.js` (rinforzi, rinascita, cessione, foedus, favori a tempo, Pirro, chiamata contro). Un evento può generarne un altro per il secondo popolo (`risposta`): il giocatore lo vede come ogni evento, l'IA lo risolve con la `regola` (o Jev). I nuovi eventi stanno in `public/data/eventi/esterni.json` (Cartagine, Pirro) e in `storici.json` (gli otto).

**Tech Stack:** Node 24 ES modules, Canvas 2D, `node --test`, playwright-core. Nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-10-12-universalis-romae-design.md`, sezione 17 (parti "Cartagine", "Pirro", "Eventi storici", e "un popolo piccolo è più prudente e cerca alleati" delle Ambizioni); obiettivi della sezione 14.

## Global Constraints

- Simulazione deterministica (solo `game.rng`, iterazioni in ordine stabile); comandi solo da `applyCommand`; numeri in `balance.json`; ogni bottone con `title`; testi in italiano.
- Il giocatore non entra in una guerra, una pace, una cessione o un'alleanza senza un suo clic (spec 17, regola della tappa 8a); essere attaccato non conta come trascinamento.
- Eventi solo se i protagonisti esistono e tengono le terre giuste; ogni evento offre scelte (`regola` per l'IA).
- Salvataggi vecchi validi: campi nuovi assenti → `null`/assenti (`n.bonusGuerra`, `n.assedioRapido`, `a.pirro`, `proposta.libera`); catalogo controllato da `npm run validate-events`.
- `balance.json`, blocchi nuovi (valori di partenza, da tarare nel Task 8):
  `"rinforzi": { "cartagine": { "fanteria": 6000, "cavalleria": 1000, "tesoroMesi": 6 }, "cartagine_grande": { "fanteria": 10000, "cavalleria": 2000, "tesoroMesi": 0 }, "porsenna": { "fanteria": 4000, "cavalleria": 500, "tesoroMesi": 0 }, "siracusa": { "fanteria": 4000, "cavalleria": 500, "tesoroMesi": 0 }, "dionisio": { "fanteria": 6000, "cavalleria": 1000, "tesoroMesi": 0 } }`,
  `"pirro": { "fanteria": 20000, "cavalleria": 3000, "anni": 5, "dado": 2, "morale": 0.5 }`;
  in `ambizioni` si aggiungono `"minaccia": 1.0, "alleanzaSconto": 20`.
- Il sito resta statico; niente Jev online.

## Scelte del piano (oltre la spec)

- Porsenna arriva al popolo etrusco che confina con Roma (non solo a Chiusi, che all'inizio non confina): con il solo Chiusi l'evento non scatterebbe quasi mai.
- Dionisio: tirannide, esercito e pretesto contro i Fenici; il saccheggio di Pyrgi (384) non è un evento a parte.
- L'esercito di Pirro non costa mantenimento (lo paga Taranto nella storia) ma subisce la diserzione per debiti come gli altri.
- Le risposte dell'IA seguono la storia (regola = prima opzione): Roma resiste a Porsenna, Siracusa aiuta Cuma, Roma accetta il foedus latino e le Forche Caudine.

## Review Focus

1. **Risposta a un evento quando uno dei due è sparito** (l'iniziatore eliminato prima della risposta, o il rispondente morto): niente errori, gli effetti sull'altro si saltano, l'evento orfano si scarta. → test nel Task 1.
2. **Pirro chiamato da Roma stessa, o da chi è già in guerra con Roma, o da chi non confina con nessuno**: bersaglio = vicino più forte / guerra esistente / nessuna guerra, e l'esercito sbarca comunque e riparte a 5 anni. → test nel Task 4.
3. **Fenici rinati**: hanno un controllore IA (ordini dal giorno dopo), la loro ambizione, e un salvataggio dopo la rinascita si ricarica uguale. → test nel Task 2.
4. **Esercito di Pirro del giocatore**: non si unisce, non si divide, non si scioglie (bottoni spenti con `title`), sparisce alla data anche se in marcia o in assedio; il proprietario eliminato prima lo perde. → test nel Task 4.
5. **Invito di Sentino al giocatore**: arriva come chiamata libera, rifiutarla non costa nulla; accettarla lo mette nella guerra dei Sanniti anche senza alleanza; gli altri popoli invitati che sono amici di Roma o in tregua con lei restano fuori. → test nel Task 5.

---

### Task 1: Eventi a due popoli

**Files:**
- Create: `public/js/sim/history.js`
- Modify: `public/js/sim/events.js` (condizioni nuove, effetti nuovi, eventi di risposta), `public/js/sim/validate-events.js`, `public/js/sim/diplomacy.js` (estrai `applyFoedus` dal ramo `foedus` di `answerDiplomatic`)
- Test: `test/events.test.js`, `test/events-data.test.js`

**Interfaces:**
- Produces:
  - evento con `"risposta": true` a livello radice: non scatta mai da solo (`conditionsHold` → false), arriva solo da un effetto `risposta`; le sue `condizioni` contengono solo `probabilita`.
  - condizioni: `altro.ovunque: true` (l'altro non deve confinare; in `applyEffect` gli effetti sull'altro valgono anche senza confine, come per gli eventi di risposta), `guerraConAltro: boolean` (in guerra con l'altro risolto), `altroForza: number` (potenza dell'altro ≥ `altroForza ×` la propria, `power` di `state.js`), `morti: string[]` (popoli che devono essere non vivi; usata dal Task 2).
  - effetti sull'altro (richiedono `condizioni.altro` o `risposta: true`): `attacca: true` (`startWar(game, id, altro)` se non già in guerra), `risposta: "<id evento>"` (crea in `game.eventi` l'evento `<id>` per l'altro con `altro = id`, log `evento_arrivato`), `cedi: <intero ≥1>` (`cede(game, id, altro, n)`), `alleanza: true` (alleati reciproci se non lo sono e nessuno dei due ha un protettore), `foedusAltro: true` (l'altro diventa federato di `id` con `applyFoedus(game, id, altro)`).
  - `history.js`: `cede(game, da, a, n) -> string[]` — cede fino a `n` province di `da` che confinano con `a` o sono occupate da `a`, mai la capitale, prima quelle occupate da `a`, poi tasse più basse, poi id; se `da` e `a` sono i due capofila di una guerra, la chiude con `makePeace(game, war, a, { province: [] })`; log `{ tipo: 'cessione', da, a, province }`.
  - `diplomacy.js`: `applyFoedus(game, protettore, federato)` (rompe le alleanze del federato, imposta `protettore` e `foedusDal`).

- [ ] **Step 1: test RED** in `test/events.test.js` (fixture: roma a,b; volsci c,f; latini d,e; siculi g):
  - `conditionsHold` con `altro: { preferiti: ['siculi'], soloPreferiti: true, ovunque: true }` → true per roma anche se non confina; con `guerraConAltro: true` → false finché `declareWar(g,'roma','volsci')`, poi true; con `altroForza: 2` → true solo se `power(volsci) ≥ 2 × power(roma)` (forza la riserva/eserciti nel test); evento con `risposta: true` → `conditionsHold` false sempre e `monthlyEvents` non lo crea mai.
  - catena: evento `x` per roma (altro volsci) con opzione `[{ attacca: true }, { risposta: 'x_r' }]` → `atWar(roma, volsci)`, e in `g.eventi` c'è `x_r` per volsci con `altro: 'roma'`; scegliendo in `x_r` l'opzione `[{ cedi: 1 }]` → una provincia di volsci confinante con roma (`c`, non la capitale `f` se `f` è la capitale) passa a roma, la guerra è chiusa e c'è il log `cessione`.
  - `foedusAltro` da risposta: volsci (rispondente) prende roma come federato → `g.nazioni.roma.protettore === 'volsci'`; `alleanza: true` → reciproca, e non fa nulla se uno dei due ha un protettore.
  - Review Focus 1: iniziatore eliminato prima della scelta nella risposta → `chooseOption` ok, nessun effetto sull'altro, nessuna eccezione; rispondente morto → `expireEvents` scarta l'evento.
- [ ] **Step 2:** in `test/events-data.test.js` casi del validatore: `risposta` verso un id inesistente o verso un evento senza `risposta: true` → errore `/risposta/`; `cedi: 0` → `/cedi/`; `attacca` senza `altro` né `risposta` → `/senza altro/`; `morti: ['nessuno']` → `/popolo sconosciuto/`.
- [ ] **Step 3:** `node --test test/events.test.js test/events-data.test.js` → FAIL (effetti sconosciuti).
- [ ] **Step 4:** implementa; `describeEffects`: `attacca` "dichiariamo guerra a X", `risposta` "X deciderà la sua risposta", `cedi` "cediamo N province a X", `alleanza` "alleanza con X", `foedusAltro` "X diventa nostro federato".
- [ ] **Step 5:** `npm test` verde; commit `feat: eventi a due popoli con risposta, cessioni e foedus`.

### Task 2: Rinforzi e rinascita (Cartagine)

**Files:**
- Create: `public/data/eventi/esterni.json`
- Modify: `public/js/sim/history.js`, `public/js/sim/events.js`, `public/js/sim/validate-events.js`, `tools/load-data.js:6` e `public/js/main.js:26` (`EVENTI_FILE` + `'esterni'`), `public/data/balance.json` (`rinforzi`)
- Test: `test/history.test.js` (nuovo), `test/events-data.test.js`

**Interfaces:**
- Consumes: condizione `morti` e meccanismo degli effetti del Task 1.
- Produces:
  - effetti `rinforzi: "<chiave>"` (per `id`) e `rinforziAltro: "<chiave>"` (per l'altro) → `reinforce(game, id, chiave)`: `createArmy` nella capitale con `fanteria`/`cavalleria` di `balance.rinforzi[chiave]`, tesoro `+ tesoroMesi × max(1, monthlyIncome)`; log `{ tipo: 'rinforzi', nazione, prov, chiave, uomini }`. Diventano eserciti normali.
  - effetto `rinasce: { popolo, provincia, rinforzi }` → `revive(game, popolo, provincia, chiave)`: il popolo morto torna `vivo` con capitale `provincia` presa al padrone (owner/controller, assimilazione azzerata come in `activateDormant`), `alleati: []`, `protettore: null`, `tributo: null`, tesoro 0, poi `reinforce`; guerra con il vecchio padrone (`startWar(popolo, vecchio)`), `protectNewborn`, `checkSurvival`, `sendStrandedHome`; log `{ tipo: 'rinascita', nazione, prov, da }`. Condizione implicita in `conditionsHold`: il popolo è morto e il destinatario ha più di una provincia (come `dormantReady`).
  - `esterni.json`: per ogni finestra — Imera `[481, 478]`, `[409, 405]`, Mozia `[398, 395]`, contro Pirro `[279, 276]` — due eventi `unaVolta: "partita"`, `probabilita: 0.1`, `storico: true`:
    - `cartagine_<anno>` (`popoli: ["fenici"]`): opzioni `aiuto` [`rinforzi: cartagine`], `mercenari` [`rinforzi: cartagine_grande`, `tesoroMesi: -6`], `rifiuta` []; `regola: aiuto`.
    - `cartagine_<anno>_ritorno` (`morti: ["fenici"]`, `provincia: "motya"`): un'opzione `sbarco` [`rinasce: { popolo: fenici, provincia: motya, rinforzi: cartagine }`]; `regola: sbarco` (come le invasioni dei dormienti).

- [ ] **Step 1: test RED** in `test/history.test.js` con i dati veri (`createGame({ ...loadData(), seed: 1 })`):
  - `reinforce(g, 'fenici', 'cartagine')` → nuovo esercito di fenici a `motya` con 6000/1000 e tesoro cresciuto di 6 mesi d'entrate; log `rinforzi`.
  - fenici eliminati (le loro province date a `sicani`): l'evento `cartagine_480_ritorno` vale per `sicani` (padrone di `motya`) e non `cartagine_480`; scelto → fenici vivi, `motya` loro, un esercito, in guerra con sicani, log `rinascita`.
  - Review Focus 3: dopo la rinascita, `syncControllers` dà ai fenici un controllore e `rulesController` produce comandi validi il giorno dopo; `serialize`/`deserialize` (da `ui/save.js`) e altri 30 giorni → stesso stato del gioco non salvato; `ambitionOf(g, 'fenici')` è ancora la Sicilia occidentale.
- [ ] **Step 2:** validatore: `rinforzi`/`rinforziAltro` con chiave assente da `balance.rinforzi` → `/rinforzi/`; `rinasce` con popolo che non è in `popoli.json` o provincia inesistente → `/rinasce/`; il catalogo vero valida (`validateEvents` → `[]`).
- [ ] **Step 3:** test → FAIL. **Step 4:** implementa; `describeEffects`: `rinforzi` "arrivano rinforzi: N uomini", `rinforziAltro` "X riceve N uomini", `rinasce` "Cartagine fa rinascere X".
- [ ] **Step 5:** `npm test`, `npm run validate-events` verdi; commit `feat: Cartagine manda rinforzi ai Fenici e li fa rinascere`.

### Task 3: Favori a tempo (Coriolano, Camillo)

**Files:**
- Modify: `public/js/sim/history.js` (`initHistory`), `public/js/sim/ambitions.js` (`initAmbitions` chiama `initHistory`), `public/js/sim/combat.js` (`battleModifier`), `public/js/sim/siege.js` (`siegeRate`), `public/js/sim/events.js`, `public/js/sim/validate-events.js`, `public/js/ui/save.js`
- Test: `test/history.test.js`, `test/combat.test.js`, `test/siege.test.js`, `test/save.test.js`

**Interfaces:**
- Produces:
  - `n.bonusGuerra` e `n.assedioRapido`: `null` oppure `{ contro: string, fine: number (giorno), valore: number }`; default `null` in `initHistory(game)` (chiamata da `initAmbitions`, quindi ovunque nasce un popolo e al caricamento).
  - effetti sull'altro `bonus_guerra: { anni, dado }` → `n.bonusGuerra = { contro: altro, fine: day + anni×365, valore: dado }`; `assedio_rapido: { anni, fattore }` → `n.assedioRapido = { contro: altro, fine, valore: fattore }`.
  - `battleModifier(game, prov, side, nemici = [])`: + `bonusGuerra.valore` se il proprietario di `side[0]` ha un bonus non scaduto contro un proprietario in `nemici`; `battleDay` passa i proprietari dell'altro lato.
  - `siegeRate(game, owner, men, prov)`: × `assedioRapido.valore` se non scaduto e `prov.owner === contro`.

- [ ] **Step 1: test RED**: `battleModifier` +1 contro roma con `bonusGuerra { contro: 'roma', valore: 1 }`, +0 contro altri e dopo `fine`; `siegeRate` raddoppia sulle province di veio con `assedioRapido` fattore 2 e non altrove; salvataggio con i due campi → si ricarica; salvataggio vecchio senza → `null`; `bonusGuerra` con `contro` inesistente → rifiutato.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa; `describeEffects`: "+N in battaglia contro X per A anni", "assedi contro X più rapidi (×F) per A anni". **Step 4:** `npm test` verde; commit `feat: favori a tempo in battaglia e negli assedi`.

### Task 4: Pirro

**Files:**
- Modify: `public/js/sim/history.js` (`landPyrrhus`, `pyrrhusLeaves`), `public/js/sim/events.js`, `public/js/sim/validate-events.js`, `public/js/sim/combat.js` (elefanti), `public/js/sim/armies.js` (`mergeArmies`, `splitArmy`, `disbandArmies`, `rallyArmies` rifiutano; `mergeArrivals` salta), `public/js/sim/economy.js` (Pirro non costa mantenimento), `public/js/sim/loop.js` (`pyrrhusLeaves` ogni giorno), `public/js/ai/rules.js` (`mergeIdle` salta Pirro), `public/js/ui/save.js` (`a.pirro`), `public/js/ui/views.js` (`selectionActions`: motivi), `public/data/eventi/esterni.json`, `public/data/balance.json` (`pirro`)
- Test: `test/history.test.js`, `test/armies.test.js`, `test/combat.test.js`, `test/save.test.js`, `test/views.test.js`

**Interfaces:**
- Produces:
  - effetto `pirro: true` → `landPyrrhus(game, id)`; bersaglio: se `id` è già in guerra con `roma` → nessuna guerra nuova; altrimenti `roma` se viva, diversa da `id`, confinante, non amica e non in tregua → `startWar(id, 'roma')`; altrimenti il vicino confinante più forte (`power`, poi id) non amico e non in tregua → `startWar`; se nessuno, niente guerra. Esercito `createArmy(game, id, 'taras', pirro.fanteria, pirro.cavalleria)` con `a.pirro = { fine: day + anni × 365 }`. Log `{ tipo: 'pirro', nazione: id, contro: <bersaglio|null> }`.
  - `pyrrhusLeaves(game)`: cancella gli eserciti con `a.pirro.fine <= game.day`, log `{ tipo: 'pirro_parte', nazione: owner }`.
  - In battaglia: lato con almeno un esercito di Pirro → `battleModifier` + `pirro.dado`; perdita di morale degli eserciti di Pirro × `pirro.morale`.
  - Motivi di rifiuto: `"l'esercito di Pirro non si unisce ad altri"` (unisci, riunisci), `"l'esercito di Pirro non si divide"`, `"l'esercito di Pirro non si scioglie"`.
  - Evento `pirro` in `esterni.json`: `{ probabilita: 0.2, anni: [282, 278], provincia: "taras", unaVolta: "partita" }`, opzioni `chiamare` [`pirro: true`], `rifiutare` []; `regola: chiamare`; `storico: true`.

- [ ] **Step 1: test RED** (dati veri, seme 1, con le province sistemate a mano):
  - chi possiede `taras` e confina con Roma: guerra con Roma, esercito di Pirro a `taras` 20000/3000, log `pirro`; dopo `5×365` giorni con `pyrrhusLeaves` l'esercito non c'è più (anche se in marcia), log `pirro_parte`.
  - Review Focus 2: `taras` di Roma → guerra al vicino più forte; chi chiama è già in guerra con Roma → nessuna guerra nuova (`Object.keys(g.guerre).length` invariato); nessun vicino attaccabile → esercito senza guerra.
  - Review Focus 4: `mergeArmies`/`splitArmy`/`disbandArmies`/`rallyArmies` con l'esercito di Pirro → `{ ok: false, motivo }` con i testi sopra; `selectionActions` mostra quei motivi; proprietario eliminato → l'esercito sparisce con gli altri; `monthlyUpkeep` non lo conta.
  - battaglia a parità di uomini: il lato con Pirro ha `battleModifier` +2 e perde metà morale per giorno.
  - salvataggio con `a.pirro` → si ricarica; `a.pirro` malformato → rifiutato.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa; `describeEffects`: "sbarca Pirro con gli elefanti (riparte dopo 5 anni)". **Step 4:** `npm test`, `npm run validate-events` verdi; commit `feat: Pirro sbarca con gli elefanti e riparte dopo cinque anni`.

### Task 5: Chiamata contro (Sentino) e invito libero

**Files:**
- Modify: `public/js/sim/history.js` (`callAgainst`), `public/js/sim/events.js`, `public/js/sim/validate-events.js`, `public/js/sim/diplomacy.js` (`joinCall` e rifiuto con `libera`), `public/js/ui/views.js` (`pendingProposals`), `public/js/ui/save.js` (`proposta.libera`)
- Test: `test/history.test.js`, `test/diplomacy.test.js`, `test/views.test.js`, `test/save.test.js`

**Interfaces:**
- Consumes: `controOrda(game, p)` già in `diplomacy.js` (tappa 8b) per il rifiuto senza costi.
- Produces:
  - effetto sull'altro `chiama_contro: { culture: string[] }` → `callAgainst(game, id, altro, culture)`: richiede una guerra tra `id` e `altro` (altrimenti non fa nulla); per ogni popolo vivo in `game.ordine` (in ordine), diverso da `id`/`altro`, di una di quelle culture, con relazione verso `altro` < 0, non amico di `altro`, non in tregua con `altro`, non già nella guerra: se è il giocatore → proposta `{ tipo: 'chiamata', guerra, da: id, a: giocatore, libera: true }`; altrimenti entra subito dal lato di `id` (log `chiamata`).
  - `joinCall` con `p.libera` non richiede l'alleanza; rifiuto di una proposta `libera` → nessuna rottura né malus (come `controOrda`).
  - `pendingProposals` per `libera`: `"${da} ti invita alla guerra contro ${contro}. Se rifiuti non succede nulla."`.

- [ ] **Step 1: test RED**: con dati veri (sanniti in guerra con roma, umbri e un etrusco ostili a roma, un gallico amico di roma, un etrusco in tregua con roma): entrano solo gli ostili non amici e non in tregua; il giocatore umbro riceve la proposta `libera` e non entra; rifiuto → relazioni e alleanze invariate; accetta → è tra gli attaccanti; testo della proposta; salvataggio con `libera` → ok.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa; `describeEffects`: "chiamiamo contro X i popoli ostili di cultura …". **Step 4:** `npm test` verde; commit `feat: chiamata dei popoli ostili contro un nemico, invito libero per il giocatore`.

### Task 6: Gli otto eventi storici

**Files:**
- Modify: `public/data/eventi/storici.json`
- Test: `test/events-data.test.js` (un test per evento, con i dati veri e le province sistemate a mano)

**Interfaces:**
- Consumes: condizioni ed effetti dei Task 1–5.

Eventi (`storico: true`, `unaVolta: "partita"`, testi in italiano con il nome storico; `probabilita` 0.1 salvo dove indicato). L'altro è sempre risolto dalle condizioni; la `regola` è la prima opzione elencata.

| id | condizioni | opzioni (effetti) |
|---|---|---|
| `porsenna` | `anni [510, 505]`, `culture ["etrusca"]`, `altro { preferiti [roma], soloPreferiti }` | `marciare` [attacca, rinforzi porsenna, risposta `porsenna_roma`] · `restare` [stabilita +1] |
| `porsenna_roma` (risposta) | — | `resistere` [stabilita +1] (Muzio Scevola) · `trattare` [cedi 1] |
| `coriolano` | `anni [493, 489]`, `popoli [volsci]`, `altro { preferiti [roma], soloPreferiti }` | `accogliere` [bonus_guerra {anni 10, dado 1}, pretesto] · `respingere` [relazione +10] |
| `cuma` | `anni [476, 472]`, `popoli [cuma]`, `guerra true`, `altro { preferiti [siracusa], soloPreferiti, ovunque }` | `chiedere` [risposta `cuma_siracusa`] · `da_soli` [stabilita +1] |
| `cuma_siracusa` (risposta) | — | `aiutare` [alleanza, rinforziAltro siracusa, relazione +20] · `rifiutare` [relazione −20] |
| `veio` | `anni [400, 392]`, `popoli [roma]`, `altro { preferiti [veio], soloPreferiti }`, `guerraConAltro true` | `camillo` [assedio_rapido {anni 5, fattore 2}, tesoroMesi −2] · `attendere` [] |
| `guerra_latina` | `anni [342, 336]`, `popoli [lega_latina]`, `altro { preferiti [roma], soloPreferiti }`, `altroForza 1.5`, `guerraConAltro false` | `ribellarsi` [attacca, stabilita +1] · `sottomettersi` [risposta `guerra_latina_roma`] |
| `guerra_latina_roma` (risposta) | — | `accogliere` [foedusAltro] · `respingere` [relazione −20] |
| `forche_caudine` | `anni [323, 319]`, `popoli [sanniti]`, `altro { preferiti [roma], soloPreferiti }`, `guerraConAltro true` | `umiliare` [risposta `forche_caudine_roma`] · `lasciare` [relazione +25, stabilita +1] |
| `forche_caudine_roma` (risposta) | — | `accettare` [cedi 1, stabilita −1] · `continuare` [stabilita −1, uominiQuota −0.1] |
| `sentino` | `anni [298, 293]`, `popoli [sanniti]`, `altro { preferiti [roma], soloPreferiti }`, `guerraConAltro true` | `chiamare` [chiama_contro {culture [gallica, etrusca, umbra]}] · `da_soli` [stabilita +1] |
| `dionisio` | `anni [405, 367]`, `popoli [siracusa]`, `governi ["città-stato"]`, `altro { preferiti [fenici], soloPreferiti, ovunque }`, `probabilita 0.02` | `tirannide` [cambia_governo monarchia, rinforzi dionisio, pretesto] · `liberta` [stabilita +1] |

La regola di `porsenna_roma`, `cuma_siracusa`, `guerra_latina_roma`, `forche_caudine_roma` è la prima opzione (la risposta storica).

- [ ] **Step 1: test RED** — per ognuno dei 12 eventi: con il catalogo vero, condizioni vere nello scenario giusto e false se manca il protagonista (es. `cuma` falso con Siracusa dormiente, `veio` falso senza guerra con Veio, `guerra_latina` falso con Roma debole); per i quattro eventi con risposta, scegliendo la prima opzione arriva l'evento di risposta all'altro, e se l'altro è `g.giocatore` nulla cambia finché non sceglie lui (nessuna cessione, nessun foedus); `validateEvents` → `[]`.
- [ ] **Step 2:** test → FAIL. **Step 3:** scrivi gli eventi. **Step 4:** `npm test`, `npm run validate-events` verdi; commit `feat: otto eventi storici, da Porsenna a Dionisio`.

### Task 7: I popoli piccoli cercano alleati

**Files:**
- Modify: `public/js/ai/rules.js` (`diplomacyInitiatives`, risposta `alleanza`), `public/data/balance.json` (`ambizioni.minaccia`, `ambizioni.alleanzaSconto`)
- Test: `test/rules.test.js`

**Interfaces:**
- Produces: per un popolo con ambizione `sopravvivere`, in `diplomacyInitiatives` la minaccia scatta con un vicino più forte di `mine × ambizioni.minaccia` (invece di 1.2) e l'alleato può essere più forte di lui (niente limite `≤ mine × 1.2`); nella risposta a un'`alleanza`, un popolo con ambizione `sopravvivere` accetta con relazione ≥ `alleanzaMinRelazione − ambizioni.alleanzaSconto`. Gli altri popoli: invariati.

- [ ] **Step 1: test RED**: popolo piccolo con un vicino appena più forte (1.1×) propone l'alleanza al vicino più forte con relazione sufficiente; lo stesso popolo senza ambizione no; accetta un'alleanza a `alleanzaMinRelazione − 15`, un popolo con ambizione `regione` no.
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test` verde; commit `feat: i popoli che devono sopravvivere cercano alleati`.

### Task 8: Interfaccia, bench, taratura, README

**Files:**
- Modify: `public/js/ui/views.js` (`formatLogEntry` e `importantNews` per `rinforzi`, `rinascita`, `cessione`, `pirro`, `pirro_parte`; nome "Pirro" e data di partenza nella lista eserciti), `bench.js` (riepilogo `storia`), `README.md` (sezione "Forze esterne ed eventi storici")
- Test: `test/views.test.js`, `test/bench.test.js`, `tools/smoke.mjs` se serve

**Interfaces:**
- Produces: testi — `rinforzi`: "Cartagine sbarca N uomini a P per X." (nomi delle chiavi: cartagine/cartagine_grande "Cartagine", porsenna "Porsenna", siracusa "Siracusa", dionisio "Dionisio"); `rinascita`: "Cartagine fa rinascere X a P."; `cessione`: "X cede a Y: P1, P2."; `pirro`: "Pirro sbarca a Taranto per X[ contro Y]."; `pirro_parte`: "Pirro riparte: il suo esercito lascia X.". Notizie importanti: quando il giocatore è `nazione`, `contro`, `da`, `a`, o in guerra con `nazione`.
  `riepilogo.storia = { pirro: { sbarchi, primeVinte }, cartagine: { feniciVivi, quotaOvest }, eventi: { [id]: volte } }` — `primeVinte` = quota delle prime due battaglie dell'esercito di Pirro vinte; `feniciVivi` = quota di partite con i Fenici vivi alla fine; `quotaOvest` = quota media delle tasse della `sicilia_occidentale` dei Fenici alla fine.

- [ ] **Step 1: test RED** — testi e notizie sopra; `runBench({ anni: 5, semi: 1 })` → `riepilogo.storia` con quei campi (numeri tra 0 e 1 o interi ≥ 0); l'esercito di Pirro nella lista eserciti mostra "Pirro (riparte nel 275 a.C.)".
- [ ] **Step 2:** test → FAIL. **Step 3:** implementa. **Step 4:** `npm test`, `npm run smoke` verdi.
- [ ] **Step 5: taratura** — `node bench.js 489 2 regole --da N` in 5 processi (N = 1,3,5,7,9; in zsh `${=S}` per le opzioni) e `node bench.js 100 20 regole` / `--da 21`. Obiettivi: Pirro vince le prime due battaglie nella maggior parte degli sbarchi (`primeVinte` ≥ 0.6) ma riparte; Fenici vivi a fine partita in almeno metà delle partite e Siracusa non prende mai tutta la Sicilia; sezione 14 entro la tolleranza (normale ≤ 71%, difficile ≤ 52% sui 100 anni); ambizioni `sopravvivere` non sotto il 21% della 8b. Leve, una alla volta: `pirro.fanteria`, `pirro.dado`, `rinforzi.cartagine.fanteria`, `ambizioni.minaccia`. Registro con i numeri.
- [ ] **Step 6:** README; commit `feat: notizie della storia, bench e taratura`.

### Task 9: Revisione, unione, pubblicazione

- [ ] **Step 1:** `review-package`, revisore sul modello più capace con il Review Focus di questo piano e le righe `Ruling:` del registro.
- [ ] **Step 2:** correggi Critical e Important con test RED→GREEN, suite verde; i minori nel registro.
- [ ] **Step 3:** unisci in main (`--no-ff`), `npm test`, push (GitHub Actions pubblica), aggiorna la memoria del progetto, cancella il workspace del piano.
