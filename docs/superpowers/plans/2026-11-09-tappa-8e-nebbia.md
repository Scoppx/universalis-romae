# Tappa 8e: nebbia sui popoli non scoperti — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Il giocatore vede sulla mappa, nei pannelli e nelle notizie solo i popoli che ha scoperto.

**Architecture:** `game.scoperti` (elenco ordinato di id, assente = niente nebbia) vive nello stato e si salva. `sim/discovery.js` ha funzioni pure (regole di scoperta e di visibilità); `ui/session.js` le chiama a ogni giorno e filtra il registro; viste e disegno chiedono a `discovery.js` cosa mostrare. La simulazione e l'IA non leggono mai `scoperti`.

**Tech Stack:** Node 24 ES modules, Canvas 2D, `node --test`, playwright-core.

**Spec:** `docs/superpowers/specs/2026-10-12-universalis-romae-design.md`, sezione 19.

## Global Constraints

- Simulazione deterministica e identica con e senza nebbia (la nebbia non cambia `game` tranne `scoperti`); testi in italiano; ogni bottone con `title`.
- Senza `game.scoperti` (bench, test, salvataggi senza giocatore) tutto si vede come oggi.

## Review Focus

1. Il giocatore eliminato o un popolo scoperto che muore: nessun errore nelle viste.
2. Notizia che nomina insieme un popolo noto e uno ignoto (guerra tra i due): non arriva, e nessuna finestra "notizie" ferma il tempo per lei.
3. Provincia selezionata che finisce nella nebbia, esercito selezionato in terra ignota: la scheda mostra "Terre sconosciute", i tuoi eserciti restano visibili.
4. Salvataggio vecchio senza `scoperti` e con `scoperti` che nomina un id inesistente.
5. Stessa partita con e senza nebbia: stesso stato dopo 2 anni (a parte `scoperti`).

---

### Task 1: Regole di scoperta

**Files:** Create `public/js/sim/discovery.js`, `test/discovery.test.js`; Modify `public/js/ui/session.js` (`createSession` → `initDiscovery`; `runDays` → `updateDiscovery` ogni giorno, registro filtrato, notizia di scoperta), `public/js/ui/save.js` (valida `scoperti`; al caricamento, se manca e c'è un giocatore, `initDiscovery`), `public/js/ui/views.js` (`formatLogEntry` caso `scoperta`).

**Interfaces — Produces:**
- `initDiscovery(game, g)`: `game.scoperti` = `g`, i confinanti e i confinanti dei confinanti (ordinati), poi `updateDiscovery`.
- `updateDiscovery(game, g) -> string[]`: aggiunge i popoli che rispettano le regole della spec; restituisce i nuovi (ordinati). Senza `game.scoperti` → `[]`.
- `known(game, id) -> boolean` (vero se `scoperti` assente), `fogged(game, provId) -> boolean` (padrone non noto), `armyVisible(game, g, army) -> boolean` (tuo, oppure padrone noto e provincia non nella nebbia), `entryVisible(game, e) -> boolean` (nessun popolo ignoto tra `nazione, attaccante, difensore, da, a, contro, federato, alleato, protettore, vincitore, sconfitto, pagatore, ricevente`, e negli elenchi `membri, parti, padroni`; le stringhe che non sono id di popolo non contano).
- `runDays`: dopo `advanceDay`, `updateDiscovery`; per ogni nuovo popolo una voce `{ tipo: 'scoperta', nazione }` in coda al registro; poi il registro passa da `entryVisible` prima di `onLog`, `formatLogEntry` e `importantNews`. Testo: "Hai scoperto <nome>." La scoperta non è una notizia importante.

- [ ] test RED (dati veri, Roma): all'inizio noti i confinanti e i loro confinanti, ignoti Sanniti, Orobi, Fenici; un esercito romano accanto a una provincia sannita → scoperti; proposta, guerra comune, coalizione contro di te, orda con `bersaglio` → scoperti; alleato che confina → scoperto; `entryVisible` falso per una guerra tra noto e ignoto; `runDays` 2 anni con e senza nebbia → stesso stato tolto `scoperti` (Focus 5), e nessuna notizia nomina un ignoto (Focus 2); salvataggio: `scoperti` salvato, vecchio senza → calcolato, id inesistente → rifiutato (Focus 4).
- [ ] FAIL → implementa → `npm test` verde → commit `feat: popoli scoperti e regole di scoperta`.

### Task 2: Pannelli nella nebbia

**Files:** Modify `public/js/ui/views.js` (`provinceInfo`, `diplomacyView`, `rankingView`, `warConfirmView`), `public/js/ui/panels.js` (`provinceHtml`), Test `test/discovery.test.js`.

**Interfaces — Produces:** `provinceInfo` di una provincia nella nebbia (per un giocatore `g`) → `{ id, nome: 'Terre sconosciute', sconosciuta: true }`; `provinceHtml` la mostra con una riga "Non conosci ancora chi abita queste terre." e nessun comando; `diplomacyView` e `rankingView` senza i popoli ignoti (il giocatore sempre presente; in classifica le posizioni si ricontano sui noti); in `warConfirmView` un alleato ignoto del bersaglio si chiama "un popolo sconosciuto".

- [ ] test RED: i quattro casi sopra, più Focus 1 (giocatore morto, popolo scoperto morto: nessuna eccezione) e Focus 3. → FAIL → implementa → `npm test`, `npm run smoke` verdi → commit `feat: pannelli e classifica solo con i popoli scoperti`.

### Task 3: Mappa nella nebbia

**Files:** Modify `public/js/ui/renderer.js`, `public/js/ui/colors.js` (`fillSignature` include `scoperti`), `README.md` (sezione "Nebbia"), Test `test/discovery.test.js`, `tools/smoke.mjs`.

**Interfaces — Consumes:** `fogged`, `armyVisible`. Nel disegno di base: le province nella nebbia non prendono colore né strisce d'occupazione, ma una velatura `rgba(222, 208, 176, 0.82)`; i confini tra due province nella nebbia non si disegnano; i nomi nella nebbia non si scrivono; l'evidenziazione salta le province nella nebbia. Eserciti, etichette, frecce e simboli d'assedio solo per `armyVisible`.

- [ ] test RED: `fillSignature` cambia quando si scopre un popolo; smoke: a inizio partita con Roma cliccando una provincia lontana (Mediolanum) la scheda dice "Terre sconosciute". → FAIL → implementa → `npm test`, `npm run smoke` verdi → README → commit `feat: nebbia sulla mappa`.

### Task 4: Revisione, unione, pubblicazione

- [ ] revisore sul modello più capace con il Review Focus; Critical/Important corretti con test; unione in main, push, memoria aggiornata.
