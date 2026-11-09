# Universalis Romae — design

Data: 2026-10-12
Stato: approvato a voce sezione per sezione, in attesa di revisione scritta.

## 1. Obiettivo

Clone di Europa Universalis II ambientato nell'Italia antica, dalla fondazione di Roma
(21 aprile 753 a.C.) all'inizio della prima guerra punica (264 a.C.). Due scopi alla pari:

- un gioco vero, rigiocabile, con qualsiasi popolo;
- una vetrina di Jev (TypeSafe System One): i popoli non giocati prendono le decisioni
  strategiche chiedendole a Jev, e un pannello mostra scelte e probabilità.

Criteri di successo:

- una partita completa si gioca dall'inizio alla fine con qualsiasi popolo;
- la difficoltà cambia con il popolo, verificata dal bench (Roma più facile dei Volsci);
- i popoli guidati da Jev si comportano in modo diverso secondo il loro carattere, e il
  pannello rende leggibile perché;
- il gioco funziona anche senza Jev (IA a regole).

### Fuori dalla prima versione

Flotte e sbarchi, commercio, religione, generali (salvo quelli creati da eventi),
multigiocatore, versione mobile, pubblicazione online, audio.

## 2. Architettura

JavaScript semplice (moduli ES), Canvas 2D, nessuna build. Gira in locale.

```
server.js                 server Node senza dipendenze: file statici + POST /api/jev (proxy TypeSafe)
public/index.html
public/css/
public/js/sim/            simulazione pura, senza DOM; importata da browser, test e bench
public/js/ai/rules.js     IA a regole (micro + riserva)
public/js/ai/questions.js costruisce le domande a Jev dallo stato (pura, testabile)
public/js/ai/jev.js       coda, invio, interpretazione risposte
public/js/ui/             mappa, pannelli, finestre
public/data/              map.json, popoli.json, eventi/*.json, balance.json
data/centri.json          sorgente della mappa
tools/build-map.js        genera public/data/map.json
tools/validate-events.js  valida gli eventi
bench.js                  partite headless
test/*.test.js            node --test
```

Regole di confine:

- `sim/` non conosce né UI né Jev. Riceve stato e comandi, restituisce il nuovo stato.
- Le decisioni dell'IA entrano nella simulazione come comandi, uguali a quelli del giocatore.
- La chiave TypeSafe resta nel server (`TYPESAFE_API_KEY` da ambiente). Il bench in Node
  usa lo stesso modulo del proxy.
- `d3-delaunay` e `d3-geo` sono dipendenze di sviluppo, usate solo da `tools/build-map.js`.
  Il gioco non ha dipendenze a runtime.

## 3. Modello di gioco

### Tempo

- Inizio 21 aprile 753 a.C. (AUC 1), fine 264 a.C. Il calendario mostra a.C. e AUC.
- Passo della simulazione: un giorno.
  - Ogni giorno: movimenti, battaglie, assedi.
  - Ogni mese: entrate, reclute, malcontento e rivolte, eventi, assimilazione.
  - Ogni anno: la stabilità tende al valore di equilibrio, l'infamia cala.
- Velocità 1–5: 1000, 500, 200, 100, 50 ms per giorno. Pausa con la barra spaziatrice.
- RNG con seme: la stessa partita con lo stesso seme e la stessa IA a regole è identica.

### Provincia

Proprietario, occupante, cultura, terreno (pianura, collina, montagna, palude), tasse,
uomini, fortificazione (0–3), malcontento, assimilazione (0–100), colonia sì/no.

### Popolo

- Governo: tribù, monarchia, repubblica, lega, città-stato.
- Tesoro, riserva di uomini.
- Stabilità da -3 a +3. Alzarla costa denaro; influisce su entrate e rivolte.
- Infamia. Sopra la soglia (`balance.json`, iniziale 20) i vicini ottengono un pretesto
  di guerra contro di lui e le relazioni peggiorano: si formano coalizioni.
- Tre slider da -5 a +5: patrizi↔plebe, offensiva↔difensiva, accentramento↔autonomia
  degli alleati. Uno spostamento ogni 10 anni, come in EU2.
- Relazioni da -200 a +200, alleanze, foedus, tributi, tregue, pretesti di guerra.
- Tratti nazionali: pochi bonus numerici (es. Roma: +reclute, assimilazione più rapida,
  recupero della stabilità; Sanniti: bonus in montagna, malus negli assedi).
- Carattere: un testo breve per Jev (es. "montanari bellicosi, diffidenti verso le città").
- Etichetta di difficoltà: Facile, Normale, Difficile, Molto difficile. È un dato in
  `popoli.json`, verificato e corretto con il bench.

### Eserciti e guerra

- Esercito: proprietario, posizione, fanteria, cavalleria, morale, percorso.
- Battaglia su più giorni. Ogni giorno ogni parte tira 0–9 e somma i modificatori
  (terreno, slider, stabilità, tratti). Il tiro decide le perdite inflitte e il calo di
  morale. Chi arriva a morale 0 si ritira in una provincia amica vicina.
- Assedio: ogni giorno una probabilità di resa che dipende dalla fortificazione e dal
  rapporto di forze.
- Punteggio di guerra da -100 a +100: province occupate (in proporzione al loro valore)
  più battaglie vinte.
- Pace: chi propone sceglie le richieste (province, tributo, foedus). Ogni provincia
  costa punteggio in proporzione alle tasse, e infamia (di più se di cultura diversa).
- Dopo la pace, tregua di 5 anni tra le parti.
- Dichiarare guerra senza pretesto costa stabilità.

### Diplomazia

Azioni con costo in denaro e tempo di attesa: dichiarare guerra, proporre alleanza,
proporre foedus (solo verso popoli molto più deboli con buone relazioni; il popolo
federato dà una quota di uomini e segue in guerra), chiedere tributo, ultimatum (richiesta
di una provincia; il rifiuto dà un pretesto), ambasceria (migliora le relazioni).

### Governo

- Il governo cambia solo per evento (es. cacciata del re per una monarchia con stabilità
  bassa; la condizione storica per Roma è attorno al 509 a.C.).
- Il governo modifica entrate, stabilità di equilibrio e azioni disponibili (una lega
  può federare più facilmente, una repubblica ha malus al cambio di slider).

### Cultura e assimilazione

- Malcontento di base più alto se la cultura della provincia è diversa da quella del
  proprietario. Lo modificano stabilità, slider e occupazione.
- Ogni mese c'è una probabilità di rivolta legata al malcontento: nasce un esercito
  ribelle. Se i ribelli tengono la provincia per un anno, la provincia torna indipendente
  (al popolo originario, se esiste ancora; altrimenti ne nasce uno).
- L'assimilazione sale ogni mese. A 100 la provincia prende la cultura del proprietario.
- Colonia: costa denaro e uomini, accelera l'assimilazione. Per Roma e i Latini si chiama
  "colonia latina".

### Eventi

- File `public/data/eventi/*.json`. Ogni evento ha:
  - condizioni: intervallo di anni, popolo/cultura/governo, possesso di province,
    stabilità, in guerra sì/no, probabilità mensile, una volta sola o ripetibile;
  - opzioni con effetti in un mini-linguaggio (`stabilita`, `tesoro`, `infamia`,
    `cede_provincia`, `crea_popolo`, `cambia_governo`, `relazione`…);
  - un suggerimento per l'IA.
- Eventi generici (carestia, rivolta, alleanza matrimoniale) per tutti.
- Eventi storici con condizioni larghe, così funzionano anche per chi non è Roma: ratto
  delle Sabine, cacciata dei Tarquini, sacco gallico, guerre sannitiche.
- Popoli dormienti, attivati da `crea_popolo`: colonie greche (Siracusa 734, Reggio, Sibari,
  Crotone, Taranto 706, Locri, Gela), Lucani, Bruzi, Galli nel IV secolo. Una colonia
  greca prende una provincia costiera dal popolo che la possiede.
- Evento del giocatore: finestra che mette in pausa finché non sceglie.
- Evento di un popolo IA: scelta di Jev (o della regola).

### Fine partita

Al 264 a.C. il gioco si ferma e mostra la classifica per punteggio: somma delle tasse
delle province possedute più un bonus per le province di cultura propria.

## 4. Mappa e dati

### Generazione (`tools/build-map.js`, eseguito una volta)

1. Costa d'Italia e Sicilia da Natural Earth 10m (dominio pubblico).
2. Sardegna e Corsica disegnate in grigio come "terra incognita", non raggiungibili.
3. `data/centri.json`: circa 120 centri con nome, coordinate, terreno, tasse, uomini,
   fortificazione, cultura, proprietario nel 753.
4. Voronoi sui centri, tagliato sulla costa.
5. Confinanze dai lati condivisi. Collegamenti aggiunti a mano (stretto di Messina) e
   tagli a mano (cresta alpina) dichiarati in `centri.json`.
6. Uscita `public/data/map.json`: poligoni semplificati, centro, vicini.

Spostare un centro e rigenerare corregge i confini.

### Popoli nel 753 (circa 30)

Roma, Lega latina (Alba Longa), Sabini, Falisci, città etrusche separate (Veio, Caere,
Tarquinia, Vulci, Volsinii, Chiusi, Volterra…), Umbri, Piceni, Volsci, Equi, Ernici,
Aurunci, Sanniti, Opici/Campani, Enotri, Iapigi/Messapi, Dauni, Veneti, Liguri, Siculi,
Sicani, Elimi, Fenici (Mozia), Cuma. Tutta la terraferma ha un proprietario.

### Fonti

Natural Earth per la geografia. Date e fondazioni scritte a mano e controllate sulle
principali (Siracusa 734, Taranto 706, cacciata dei Tarquini 509, sacco gallico 390).

## 5. IA e Jev

### Due livelli

- **Codice (IA a regole):** percorsi, scelta della fortezza da assediare dato l'obiettivo,
  reclutamento, bilancio. Le stesse regole prendono anche le decisioni strategiche quando
  Jev non c'è.
- **Jev:** decisioni strategiche. Il codice prepara le opzioni con i fatti già calcolati
  (rapporto di forze, alleati, pretesti, infamia, carattere del popolo).

### Domande a Jev

| Decisione | Tipo | Opzioni |
|---|---|---|
| Guerra | `choice` | vicini attaccabili + "nessuna guerra" |
| Pace ricevuta | `noul` | accetta / rifiuta |
| Alleanza o foedus ricevuti | `noul` | accetta / rifiuta |
| Obiettivo dell'esercito | `choice` | opzioni con significato diverso: "difendi la capitale", "assedia Veio", "attacca l'esercito sannita" |
| Slider (una volta l'anno, se consentito) | `choice` | slider e verso, oppure nessuno |
| Evento | `choice` | opzioni dell'evento |

Il percorso, i numeri e le soglie li calcola il codice. Jev sceglie tra opzioni di
significato diverso (regola dai progetti Jev precedenti: le scelte fini collassano su
un'opzione sola).

### Interpretazione

- Guerra, pace, alleanze, obiettivi: si prende l'opzione più probabile.
- Incertezza: se l'opzione migliore è sotto 0,5 e il distacco dalla seconda è sotto 0,15,
  si sceglie l'opzione prudente (nessuna guerra, rifiuta, difendi la capitale).
- Scelte di evento e di slider: si estrae dalle probabilità con temperatura 0,8.

### Quando si chiede

- Revisione strategica una volta a stagione per popolo, a giorni sfalsati, **solo se il
  popolo ha qualcosa da decidere**: un vicino attaccabile (confinante, non alleato, non in
  tregua), una guerra in corso o una proposta in attesa.
- In più: proposte ricevute ed eventi, quando capitano.
- Le domande di una revisione partono in una sola richiesta.
- Coda con al massimo 4 richieste in parallelo. Una risposta che arriva dopo più di 60
  giorni di gioco viene scartata, perché lo stato è cambiato: decide la regola.
- Finché la risposta non arriva, il popolo continua il piano attuale. Il gioco non
  aspetta mai.
- Stima per una partita completa: circa 30.000 chiamate, circa 2–3 $.

### Registro e pannello

- Ogni chiamata viene registrata: popolo, data, domanda, opzioni, probabilità, scelta, e
  se ha deciso Jev o la regola.
- Il pannello "Consiglio di Jev" mostra il flusso con le barre delle probabilità,
  filtrabile per popolo.
- Il registro permette di rivedere una partita: il bench può rigiocarla usando le
  risposte registrate invece di richiamare Jev.

### Modalità IA (scelta all'inizio)

Jev, regole, oppure misto (metà dei popoli con Jev, metà con le regole).

## 6. Interfaccia

- **Schermata iniziale:** mappa dei popoli; clic su un popolo per la scheda (difficoltà,
  tratti, carattere). Seme e modalità IA.
- **Barra in alto:** data in a.C. e AUC, tesoro, uomini, stabilità, infamia, velocità.
- **Mappa:** zoom e trascinamento. Modalità politica, cultura, terreno, relazioni.
- **Provincia:** scheda con tasse, fortificazione, cultura, malcontento, assimilazione;
  azioni colonia e fortificazione.
- **Eserciti:** clic sinistro seleziona, clic destro muove, percorso disegnato.
- **Pannello del popolo** a schede: governo e slider, diplomazia, eserciti e
  reclutamento, guerre e proposta di pace.
- **Eventi del giocatore:** finestra con pausa.
- **Consiglio di Jev:** pannello a destra, richiudibile.
- **Salvataggi:** automatico in localStorage ogni anno di gioco, più esportazione e
  importazione JSON. Ogni accesso a localStorage è protetto da try/catch.
- **Stile:** mappa antica color pergamena, testi in italiano. Solo desktop.

## 7. Errori

- Jev in timeout o in errore: decide la regola, e il pannello mostra "regola (Jev non
  disponibile)".
- Manca `TYPESAFE_API_KEY`: il gioco parte in modalità regole con un avviso visibile.
- Salvataggio non valido all'importazione: messaggio chiaro, la partita in corso resta.
- Evento con riferimenti sbagliati: lo blocca il validatore prima che il gioco parta.

## 8. Test e bench

`node --test`:

- Simulazione: battaglia, assedio, punteggio di guerra, pace, infamia, stabilità,
  assimilazione, rivolta.
- Mappa: ogni provincia ha almeno un vicino, la terraferma (Sicilia compresa via stretto)
  è un solo grafo connesso.
- Eventi: ogni riferimento esiste, ogni effetto è noto.
- Domande a Jev: dato uno stato, `questions.js` produce le opzioni attese; interpretazione
  delle probabilità (regola di incertezza, estrazione).
- Determinismo: stesso seme con IA a regole uguale stesso stato dopo 100 anni.

`bench.js` (headless):

- **Regole:** N partite con semi diversi, costo zero. Per ogni popolo: sopravvivenza e
  crescita. Serve a tarare la difficoltà; il controllo minimo è che Roma risulti più
  facile dei Volsci.
- **Jev contro regole:** modalità mista su 100 anni, per contenere i costi.

## 9. Tappe

1. Mappa, simulazione base e IA a regole, senza UI. Il bench a regole funziona.
2. UI giocabile.
2b. Mappa realistica e truppe animate (sezione 10).
3. Jev e pannello Consiglio.
4a. Diplomazia (sezione 11).
4b. Governo, slider, cultura, rivolte, colonie, fortificazioni (sezione 12).
5. Eventi e popoli dormienti (sezione 13).
6. Taratura della difficoltà (sezione 14).
7. Battaglie e assedi visibili (sezione 15).

I valori numerici iniziali (perdite, soglie, costi) stanno in `public/data/balance.json`
e si correggono con il bench, non nel codice.

## 10. Tappa 2b: mappa realistica e truppe animate (aggiunta del 2026-10-12)

Chiesta dall'utente dopo aver provato la tappa 2; inserita prima della diplomazia.

### Mappa: rilievo vero con tratto da carta antica

- Rilievo da dati di elevazione reali (terrain tiles AWS, SRTM, zoom 8, circa 600 m per pixel),
  ombreggiato con luce da nord-ovest, proiettato come la mappa e colorato in seppia (pianure chiare,
  rilievi caldi, vette quasi bianche). Generato una volta (`tools/build-relief.js`) in
  `public/img/rilievo.jpg` (circa 3000×3600 px).
- Fiumi e laghi veri da Natural Earth 10m (più il supplemento europeo), in `map.json`.
- Confini tra province irregolari: ogni lato condiviso viene spostato poco (al massimo il 12% della
  lunghezza) in modo deterministico, uguale per le due province.
- Disegno a strati: mare color carta con linee di costa ripetute; rilievo; velatura trasparente del
  colore del popolo (o della cultura, o delle relazioni); tratteggio sottile tra province; linea
  spessa tra popoli diversi; fiumi e laghi a inchiostro; nomi in corsivo allo zoom alto.
  La modalità "terreno" sparisce: il rilievo la rende superflua.
- La mappa di base si ridisegna solo quando cambiano vista o confini; gli eserciti hanno uno strato
  a parte, ridisegnato a ogni fotogramma.

### Truppe: soldatini animati e comandi come in EU

- Soldatino vettoriale (fante con elmo, scudo nel colore del popolo, lancia), numero di uomini e
  barretta del morale sotto; alone quando è selezionato; a ventaglio se più eserciti stanno in una
  provincia.
- La posizione si interpola tra le province durante la marcia (giorni mancanti più la frazione di
  giorno dell'orologio); il soldatino guarda dove va e fa il passo. In battaglia le due figure si
  fronteggiano e colpiscono; in assedio compare una tenda.
- Percorso a frecce con i giorni di marcia di ogni tappa.
- Comandi: clic seleziona; Maiuscolo+clic aggiunge o toglie; Maiuscolo+trascinamento seleziona col
  rettangolo; clic destro manda tutti i selezionati; Esc deseleziona.
- Nuovi comandi della simulazione: `unisci` (eserciti propri, fermi, nella stessa provincia; morale
  medio pesato sugli uomini) e `dividi` (a metà, ogni metà con almeno 100 uomini). L'IA non li usa.

## 11. Tappa 4a: diplomazia (aggiunta del 2026-10-13)

La tappa 4 è divisa in 4a (diplomazia, questa sezione) e 4b (governo, slider, cultura, rivolte, colonie,
fortificazioni: sezione 3).

- **Relazioni** simmetriche da −200 a +200 per ogni coppia di popoli; base 0, +30 se stessa cultura;
  −100 quando scoppia una guerra fra due; ogni mese, fuori dalle guerre, tornano di 1 verso la base.
- **Ambasceria**: costa denaro, +25 alla relazione, una volta l'anno per popolo.
- **Alleanze** (al massimo 3): si propongono e l'altro accetta o rifiuta. Gli alleati attraversano le terre
  l'uno dell'altro e combattono insieme. Rompere un'alleanza costa relazione.
- **Guerre a più popoli**: quando A dichiara guerra a B entrano subito, dalla parte di B, i suoi alleati, i suoi
  federati, il suo protettore e la coalizione contro A (se A è sopra la soglia d'infamia). Dalla parte di A entrano
  i suoi federati; i suoi alleati ricevono una **chiamata alle armi**: chi rifiuta rompe l'alleanza e perde relazione.
  La pace la firma il capofila di ogni lato e chiude la guerra per tutti.
- **Foedus**: proposto da un popolo almeno 3 volte più forte, confinante, con relazioni ≥ 50. Il federato non
  dichiara guerre e non stringe alleanze, segue il protettore in guerra e gli manda ogni mese il 20% degli uomini
  che recluta. Il federato può uscirne (non durante una guerra): perde 2 di stabilità, 100 di relazione col
  protettore, e il protettore ottiene un pretesto di guerra per 5 anni. L'IA esce quando è più forte del
  protettore. (Aggiunto su richiesta dell'utente durante la tappa 4a.)
- **Tributo**: chiesto a un vicino; se accetta paga per 10 anni il 20% delle entrate mensili; se rifiuta, chi lo
  chiede ottiene un pretesto di guerra per 5 anni.
- **Ultimatum**: richiesta di una provincia confinante (non l'ultima). Se accettato la provincia passa (con infamia);
  se rifiutato, pretesto per 5 anni.
- **Pretesto**: oltre all'infamia sopra soglia, anche un tributo o un ultimatum rifiutati danno un pretesto.
- **Coalizione**: chi supera la soglia d'infamia ha contro i vicini con relazioni negative, che entrano insieme in
  difesa se attacca uno di loro.
- **IA a regole**: accetta o rifiuta per tipo (relazioni e rapporti di forze); iniziative una alla volta nei giorni
  di revisione: foedus a un vicino debole, alleanza contro una minaccia, ultimatum al posto della guerra contro un
  vicino molto più debole, ambasceria al vicino più forte.
- **Jev**: per i popoli che guida decide se accettare alleanze, foedus, tributi, ultimatum e chiamate alle armi
  (scelta tra "accetta" e "rifiuta" con la situazione nello stato).
- **Interfaccia**: scheda Diplomazia con tutti i popoli (confinanti prima), barra della relazione, stato e bottoni
  con il motivo quando un'azione non si può fare; finestra per ogni proposta ricevuta; modalità "relazioni" con
  alleati, federati e coalizione.

## 12. Tappa 4b: governo, slider, cultura, rivolte (aggiunta del 2026-10-13)

- **Governo** (effetti fissi; i cambi arrivano con gli eventi della tappa 5): tribù +20% reclute −20% tasse;
  monarchia: la stabilità tende a +1; repubblica +10% tasse, slider ogni 15 anni; lega: foedus con rapporto 2;
  città-stato +20% tasse −20% reclute.
- **Slider** da −5 a +5, uno spostamento ogni 10 anni (15 per le repubbliche): società (patrizi ↔ plebe:
  +2% tasse per punto verso i patrizi, +3% reclute per punto verso la plebe); guerra (difensiva ↔ offensiva:
  +1 al dado agli estremi, oltre ±4, in difesa o in attacco); governo (accentramento ↔ autonomia:
  l'accentramento accelera l'assimilazione del 10% per punto e aggiunge 0,2 di malcontento per punto,
  l'autonomia il contrario).
- **Stabilità nel dado**: +1 con stabilità ≥ +2, −1 con stabilità ≤ −2.
- **Malcontento** (0–10, calcolato): +3 se la cultura della provincia è diversa da quella del padrone, + la
  stabilità negativa, + o − lo slider di governo, −1 con una colonia.
- **Assimilazione** (0–100 per le province di altra cultura): sale ogni mese, circa 15 anni di base; tratto
  "assimilazione", slider e colonia (×2) la cambiano; a 100 la provincia prende la cultura del padrone.
  Si azzera quando la provincia cambia padrone.
- **Colonia**: costa denaro e uomini, raddoppia l'assimilazione, −1 al malcontento. **Fortificazione**:
  livello fino a 3, a pagamento.
- **Rivolte con eserciti ribelli**: ogni mese, oltre la soglia di malcontento (3), una probabilità di rivolta
  per punto in più. Nasce un esercito ribelle nella provincia (un "popolo" speciale `ribelli`, in guerra con
  tutti, fuori da `ordine`), che la assedia. Se i ribelli la tengono per un anno la provincia diventa
  indipendente: va al popolo vivo della sua cultura che vi confina, altrimenti nasce un popolo nuovo
  (`liberi_<provincia>`), con l'esercito ribelle come suo esercito. Le regole mandano gli eserciti contro i
  ribelli anche in pace.
- **IA**: le regole spostano gli slider con criteri fissi e fondano colonie; Jev sceglie lo slider una volta
  l'anno (scelta di gusto: estrazione dalle probabilità con temperatura 0,8, con un generatore separato da
  quello della partita, così il rigioco resta identico).
- **Interfaccia**: scheda Governo con slider e bottoni (motivo se spenti); scheda provincia con malcontento,
  assimilazione, colonia e fortificazione; modalità mappa "malcontento"; notizie di rivolte e indipendenze.

## 13. Tappa 5: eventi e popoli dormienti (aggiunta del 2026-10-13)

- **Catalogo** in `public/data/eventi/{generici,governo,storici,dormienti}.json`, circa 35 eventi, controllato da
  un validatore (`tools/validate-events.js` e un test) prima di ogni partita. Le definizioni non si salvano: come il
  bilanciamento, al caricamento vale il catalogo corrente.
- **Condizioni**: anni a.C. (da, a), probabilità mensile, una volta per partita o per popolo, popoli, culture,
  governi, provincia posseduta e controllata, numero di province, stabilità minima e massima, in guerra sì/no, e
  un "altro" popolo confinante (con un elenco di preferiti) a cui gli effetti possono riferirsi.
- **Effetti**: `stabilita`, `tesoroMesi` (mesi di entrate), `uominiQuota` (quota della riserva massima), `infamia`,
  `relazione` (con l'altro), `pretesto` (noi contro l'altro), `pretestoAltro` (l'altro contro di noi), `guerra`
  (l'altro ci attacca), `cambia_governo`, `slider` (sposta una leva senza contare l'intervallo), `crea_popolo`.
- **Svolgimento**: il primo del mese, per ogni popolo vivo al più un evento nuovo (in ordine di id); l'evento resta
  in attesa finché il popolo sceglie. Il giocatore lo vede in una finestra che mette in pausa; le regole scelgono
  l'opzione indicata nell'evento; Jev sceglie estraendo dalle probabilità con temperatura 0,8, vedendo per ogni
  opzione il testo e un riassunto degli effetti scritto dal codice. Un evento non scelto entro 60 giorni prende
  l'opzione delle regole.
- **Popoli dormienti**: i 13 popoli dormienti sono salvati nello stato della partita e si risvegliano con
  `crea_popolo`, che prende la loro provincia capitale dal padrone, crea il popolo con il suo esercito (multiplo di
  quello iniziale) e può dichiarare guerra al vecchio padrone. Le colonie greche arrivano con un evento per chi
  possiede la provincia: accoglierle (cede la provincia, relazioni buone, denaro dal commercio) o respingerle (la
  colonia nasce più armata e in guerra). Galli, Lucani e Bruzi arrivano senza scelta, con un'invasione armata.
  Neapolis nasce ad Acerrae (Cuma ha una sola provincia, che non può perdere per un evento). Un evento che
  porterebbe via l'ultima provincia di un popolo non scatta.
- **Notizie**: nascite di popoli e eventi storici per tutti; i propri eventi li si vede nella finestra.

## 14. Tappa 6: taratura (aggiunta del 2026-10-14)

- **Obiettivi**, misurati dal bench a regole a 100 anni su 20 semi: popoli vivi per difficoltà — facile (Roma)
  almeno 80% e più province di quante ne aveva all'inizio; normale 50–65%; difficile 30–45%; molto difficile
  al più 30% (nessun minimo: Volsci ed Equi restano duri anche per il giocatore, niente bonus per farli sopravvivere); in totale almeno il 55% dei popoli iniziali. In modalità Jev, guerre dichiarate per popolo e per anno
  vicine a quelle delle regole (entro un fattore 1,5).
- **Riepilogo del bench**: sopravvivenza per difficoltà e totale, Roma (viva, province, punteggio), guerre
  (numero, durata media, guerre per popolo-anno di regole e di Jev), popoli nuovi (nati, vivi), e un ✓/✗ per
  ogni obiettivo.
- **Bonus per difficoltà** (`balance.difficolta`): moltiplicatori dell'esercito, del tesoro e della riserva
  iniziali e un modificatore al dado, per ogni etichetta; normale senza effetti. La difficoltà è un campo del
  popolo nello stato della partita (i popoli nati durante la partita sono "normale").
- **Leve contro la letalità**, tutte in `balance.json`: anni di respiro a inizio partita senza guerre dell'IA;
  quota massima di province di un popolo cedibili in una pace; stanchezza di guerra (dopo tanti anni l'IA
  propone e accetta la pace bianca); rapporto di forze per attaccare.
- **Popoli nuovi** (indipendenze, risvegli): tregua con i confinanti per alcuni anni e, per le indipendenze, un
  esercito più grande.
- **Jev**: la domanda di guerra dice cosa si guadagna (province e tasse del bersaglio) e cosa si rischia; la scelta
  di restare in pace non è più descritta come la più saggia.
- **Metodo**: si cambia un valore alla volta, si misura su 20 semi, si tiene o si torna indietro; ogni modifica
  tenuta finisce nel registro con i numeri prima e dopo. Le soglie che non si riescono a raggiungere si dichiarano.
- **Decisioni prese durante la tappa** (2026-10-14): il bonus per difficoltà vale anche per reclute e tasse per
  tutta la partita, e per i facili la capitale non si cede né in pace né con un ultimatum; alla pace ogni provincia
  va a chi la occupa (il vincitore o un suo alleato), per tutti; i "molto difficili" non hanno un minimo di
  sopravvivenza e non ricevono bonus; Jev sceglie la guerra tra tutti i vicini attaccabili (libertà piena) anche se
  così resta più pacifico delle regole. I popoli dormienti risvegliati hanno la difficoltà dei dati; quelli nati da
  un'indipendenza sono "normale".

## 15. Tappa 7: battaglie e assedi visibili (aggiunta del 2026-10-15)

- **L'IA unisce i suoi eserciti**: ogni settimana, prima degli ordini, ogni popolo dell'IA unisce i suoi eserciti
  fermi nella stessa provincia. **Mappa**: al più 3 soldatini per popolo in una provincia, più un'etichetta "+N".
- **Battaglie in diretta**: un riquadro in alto per ogni battaglia con i tuoi eserciti (provincia, giorni, uomini e
  morale dei due schieramenti, caduti dell'ultimo giorno), aggiornato a ogni giorno; alla fine mostra l'esito per
  qualche secondo. **Ritirata**: i tuoi eserciti in quella battaglia scappano nella provincia sicura più vicina,
  perdono il 10% degli uomini, il morale va a zero e la battaglia conta come persa.
- **Presidio**: ogni provincia ha un presidio = uomini della provincia × 250 × (1 + fortificazione).
- **Assedio a giorni contati**: invece di una probabilità al giorno, ogni provincia assediata accumula punti; ogni
  giorno guadagna 100 × la vecchia probabilità giornaliera (stessa media di prima), calcolata sugli uomini di tutti
  gli assedianti; a 100 punti cade. I punti si azzerano se gli assedianti se ne vanno. Si vede "cade tra N giorni".
- **Simbolo d'assedio** sulla mappa dove assedi; cliccandolo (o dalla scheda della provincia) si apre la finestra
  dell'assedio: i tuoi uomini, il presidio, la fortificazione, i giorni rimasti e tre bottoni:
  - **Attacca**: assalto immediato con probabilità di vittoria = uomini / (uomini + presidio × (2 + fortificazione)),
    scritta sul bottone. Vittoria: la provincia cade, perdi uomini pari a metà del presidio. Sconfitta: perdi il 20%
    degli uomini, il morale va a zero, l'assedio continua.
  - **Assedia**: chiude la finestra, l'assedio prosegue.
  - **Ritirati**: gli eserciti marciano verso la provincia sicura più vicina.
- **IA**: assedia come ora e tenta l'assalto solo con probabilità di vittoria almeno 75%.
- **Taratura**: alla fine si rifanno le due misure da 20 semi; se gli obiettivi della sezione 14 si spostano si
  ritoccano i numeri.

## 16. Tappa 8a: la sfida (aggiunta del 2026-10-18)

Giocando Roma l'utente ha conquistato l'Italia in circa 150 anni, usando molto annessioni e ultimatum. Obiettivo:
un giocatore aggressivo con Roma, a sfida "normale", non controlla il 75% delle tasse d'Italia prima di 350 anni.

- **Ultimatum**: si cede solo se chi chiede è almeno 4 volte più forte (taratura; prima 3) del bersaglio **e dei suoi alleati**
  (federati e protettore compresi); chi cede perde 50 di relazione con chi chiede, i suoi confinanti 10; dopo un
  ultimatum accettato, niente altri ultimatum a quel popolo per 10 anni; l'infamia è 1,5 volte quella di una conquista.
- **Annessione**: l'infamia è il doppio di quella di una pace normale.
- **Coalizioni vere, annunciate**: contro un popolo con infamia oltre la soglia, i popoli ostili di tutta Italia,
  anche non confinanti (relazione negativa, non amici, **con infamia propria sotto la soglia**), che insieme hanno
  almeno 0,7 volte la sua forza (con i suoi alleati) **formano una coalizione** (decisione dell'utente in taratura:
  con i soli confinanti e il rapporto 1,2 contro una Roma grande non scattava mai): notizia per tutti e avviso nella Diplomazia del bersaglio. Dopo un
  anno, se il bersaglio ha ancora l'infamia oltre la soglia e la coalizione è ancora abbastanza forte, gli dichiara
  guerra (il più forte tra chi confina è il capofila, gli altri entrano nello stesso schieramento, senza perdere stabilità perché
  l'infamia del bersaglio è un pretesto); altrimenti si scioglie, con una notizia. Nelle paci i membri pagano
  l'infamia come tutti e valgono i limiti di quota. Un popolo affronta al più una coalizione ogni 10 anni.
- **Sovraestensione**: oltre 15 province, ogni provincia in più aggiunge 0,05 di malcontento a tutte le province
  di cultura diversa da quella del padrone (al più +1; taratura: con 0,15 e +3 bloccava ogni conquista).
- **Foedus**: il protettore può **integrare** un federato dopo 10 anni di foedus con relazione almeno 100: paga
  10 × le tasse delle sue province, prende tutte le province, infamia pari a metà di una conquista; oppure
  **liberarlo** (il federato torna indipendente, relazione +25).
- **Livello di sfida** del giocatore, scelto all'inizio: normale (nessun effetto), difficile (i popoli dell'IA hanno
  +20% di tasse e reclute), storico (+40%, e la soglia d'infamia per le coalizioni contro il giocatore scende da 20
  a 15). Non tocca il bench, che non ha un giocatore.
- **Giocatore automatico aggressivo** per il bench (`node bench.js anni semi conquistatore`): guida Roma con le
  regole ma attacca da un rapporto di 1,2, chiede sempre il massimo, annette appena può, manda ultimatum ogni volta
  che può. Il bench misura in quanti anni controlla il 75% delle tasse d'Italia (o se non ci arriva).

## 17. Tappa 8b–8c: la storia (aggiunta del 2026-10-19)

### Perché
Ogni popolo deve avere un motivo storico per cui giocarlo, e la partita deve sentire i grandi momenti della storia
d'Italia tra il 753 e il 264 a.C.: chi era piccolo deve lottare per non sparire, chi era grande per dominare la sua
regione, e dall'esterno devono arrivare forze che cambiano gli equilibri (Galli, Cartagine, Pirro). La mappa non si
allarga (servirebbe la marina): tutto ciò che sta fuori dall'Italia arriva come eserciti ed eventi.

### Obiettivi
1. **Ambizioni storiche** per ogni popolo, con bonus di punteggio quando sono raggiunte, seguite anche dall'IA.
2. **Orde galliche**: Senoni, Boi e Insubri arrivano come eserciti senza città, molto numerosi, che conquistano e poi
   si stabiliscono.
3. **Cartagine** attraverso i Fenici di Sicilia: rinforzi nelle date storiche.
4. **Pirro** chiamato da chi possiede Taranto: un esercito fortissimo con gli elefanti, che dopo circa 5 anni riparte.
5. **Otto eventi storici** nuovi: Porsenna, Coriolano, Cuma, Veio, guerra latina, Forche Caudine, Sentino, Dionisio.

### Non obiettivi
- Niente mappa più grande, niente marina, Cartagine non è un popolo giocabile né presente sulla mappa.
- Niente tipi di truppa nuovi: gli elefanti sono un bonus dell'esercito di Pirro.
- Le orde non si possono scegliere come popolo all'inizio (come gli altri dormienti).
- La partita non finisce quando si raggiunge un'ambizione.

### Da evitare (sarebbe un fallimento anche se funziona)
- Storia obbligata: gli eventi offrono scelte, e accadono solo se i protagonisti esistono e tengono le terre giuste.
- Forze esterne deboli che non si notano: Pirro deve vincere le prime battaglie, le orde devono fare paura.
- Forze esterne che conquistano l'Italia da sole: Pirro si consuma e riparte, Cartagine tiene la Sicilia occidentale
  ma non prende l'isola, le orde si fermano nella loro regione.
- Il giocatore trascinato in guerra senza un suo clic (regola della tappa 8a).

### Vincoli
Come le tappe precedenti: simulazione deterministica (`game.rng`), comandi solo da `applyCommand`, numeri in
`balance.json`, ogni bottone con `title`, testi in italiano, salvataggi vecchi validati e migrati, catalogo eventi
controllato da `npm run validate-events`, obiettivi della sezione 14 da riverificare (con la tolleranza accettata
nella tappa 8a), il sito online resta statico.

### Ambizioni (deciso con l'utente)
- **Popoli piccoli** (partono con una o due province): ambizione **sopravvivere** fino a un anno oltre quello in cui
  nella storia vera persero l'indipendenza (Veio cade nel 396 a.C.: l'ambizione è essere vivi qualche anno dopo).
- **Popoli grandi** (Sanniti, Etruschi grandi, Umbri…): **tenere le proprie terre e conquistare una regione** (i
  Sanniti tutto il Sud, ecc.). **Roma: l'Italia** (il 60% delle tasse, come le altre regioni; il bench della tappa 8a misura ancora il 75%).
- Si vede nella schermata iniziale accanto al popolo e nella scheda Governo con lo stato (es. "Sud Italia: 4 province
  su 11", "sopravvivi fino al 350 a.C.: mancano 40 anni").
- Raggiunta: notizia (con la finestra che ferma il tempo, se è tua), **bonus di punteggio**, la partita continua.
- L'IA la segue: un popolo grande preferisce le guerre verso la sua regione; un popolo piccolo è più prudente e cerca
  alleati. Jev riceve l'ambizione nel contesto delle sue domande.

**Scelte mie (da confermare leggendo):**
- Soglia tra piccoli e grandi: fino a 3 province all'inizio → sopravvivere; da 4 in su → regione; eccezioni scritte nei
  dati (Roma: Italia; Fenici: Sicilia occidentale; Siracusa: la Sicilia; le colonie greche dormienti: sopravvivere).
- Anno di sopravvivenza: anno storico della perdita d'indipendenza + 25, al più il 264 a.C. (fine partita).
- Regione raggiunta quando il popolo possiede almeno il 60% delle tasse della regione e tiene ancora la sua capitale
  (`ambizioni.quotaRegione`; era 75%, abbassata dall'utente dopo la taratura: al 75% la raggiungeva il 5% dei popoli).
- Orda che attacca un alleato del giocatore: il giocatore non entra da solo ma riceve una chiamata alle armi; rifiutarla
  non rompe l'alleanza (con un'orda non c'è pace). Gli alleati dell'IA difendono da soli come in ogni guerra.
- Bonus una volta sola, resta anche se poi si perdono le terre: `balance.ambizioni.bonusSopravvivenza` e
  `bonusRegione`, valori da tarare perché pesino come una buona espansione (punto di partenza: 15 e 30 punti).
- Regioni: le terre di partenza più l'area di espansione storica, circa 2–3 volte le province iniziali (i Sanniti:
  Sannio, Campania, Lucania, Apulia…); un buon giocatore deve raggiungerla a volte, non sempre. Ogni popolo da 4
  province in su ne ha una; "4 province su 11" è solo un esempio di come si mostra.
- Le regioni sono elenchi di id di provincia in `public/data/ambizioni.json` (o in `popoli.json`), validati all'avvio.

### Orde galliche (deciso con l'utente)
- Senoni, Boi e Insubri arrivano all'improvviso nelle date storiche (tra il 403 e il 375 a.C.) come **orde**:
  eserciti **molto numerosi**, senza province, che non spariscono per non avere terre, non riscuotono tasse né
  reclutano e vivono di saccheggio (ogni provincia presa dà denaro).
- Sono in guerra con chi possiede le terre verso cui marciano; marciano verso la loro regione e assediano.
- Quando hanno preso abbastanza province nella loro regione **si stabiliscono e diventano un popolo normale lì**: la
  prima provincia presa è la capitale, gli eserciti restano.
- Il sacco di Roma resta un evento per i Galli già stabiliti. Te ne accorgi dalla finestra delle notizie.

**Scelte mie:**
- Regioni: Insubri Lombardia (Mediolanum), Boi Emilia (Felsina), Senoni Marche (Sena Gallica).
- Forza: 2–3 eserciti per orda, in tutto circa 20–30 mila uomini (più di quasi ogni popolo che incontrano);
  si stabiliscono con 2–3 province prese nella regione.
- Ingresso: una provincia alpina o di margine della pianura padana; l'orda è guidata dalle regole (non da Jev).
- Il giocatore non entra mai in guerra con un'orda se non vi ha province sul percorso o non lo decide lui.
- Guerra: l'orda dichiara guerra al padrone della provincia verso cui marcia, una alla volta, man mano che avanza.
  Finché è un'orda (senza province) non fa pace e non si compra: chi ce l'ha in casa resta in guerra finché l'orda si
  stabilisce o viene distrutta. Da stabilita, le sue guerre continuano come quelle di un popolo normale.

### Cartagine (deciso con l'utente)
- Rinforzi ai Fenici di Sicilia nelle date storiche: un esercito cartaginese sbarca in una provincia fenicia, con
  denaro. Se i Fenici sono del giocatore è un evento con scelta (accettare l'aiuto, anche pagando); per l'IA avviene.
- Se i Fenici sono spariti, Cartagine sbarca e li fa rinascere in una provincia della Sicilia occidentale (come un
  risveglio dei dormienti).
- Basta a tenere la Sicilia occidentale contro Siracusa, non a prendere l'isola.

**Scelte mie:** date 480 (Imera), 409–405, 397 (dopo Mozia), 278 (contro Pirro); i rinforzi diventano normali
eserciti dei Fenici (si muovono, si sciolgono come gli altri); "tiene la Sicilia occidentale ma non l'isola" si
ottiene con la taratura della forza, non con un limite; forza da tarare col bench.

### Pirro (deciso con l'utente)
- Intorno al 280 a.C. evento per chi possiede Taranto (chiunque sia): chiamare Pirro.
- **Combatte contro Roma** (deciso con l'utente): accettare dichiara guerra a Roma, se confina (con pretesto, senza
  costo di stabilità); se Taranto è di Roma o Roma non confina, contro il vicino più forte. Pirro sbarca quindi in
  guerra e combatte subito. Se chi chiama è in guerra con Roma da prima, Pirro entra in quella guerra.
- Accetta: sbarca un esercito di Pirro molto forte, con gli **elefanti** (bonus in battaglia, dado e morale), che
  combatte per lui; vince quasi sempre le prime battaglie ma **non rimpiazza le perdite** ("vittoria di Pirro").
- Dopo circa 5 anni (275, Benevento) riparte: l'esercito sparisce, comunque vada.
- Se Taranto è del giocatore, lo comanda lui come un suo esercito, ma non può scioglierlo né tenerlo.

**Scelte mie:** rifiutare non costa nulla (al più un po' di stabilità); verifica col bench: Pirro vince le sue prime
due battaglie nella maggior parte delle partite in cui sbarca.

### Eventi storici (deciso con l'utente)
Scelte con effetti, solo se i protagonisti esistono e tengono le terre giuste. **Negli eventi tra due popoli, se
l'altro è il giocatore, ha sempre una scelta sua** (deciso con l'utente): gli arriva un evento di risposta con le sue
opzioni; nessuna pace, cessione o alleanza gli viene imposta senza un suo clic (regola della tappa 8a). Se l'altro è
dell'IA, risponde con la `regola` dell'evento di risposta (o con Jev). Es.: Forche Caudine — i Sanniti scelgono di
umiliare Roma; Roma (giocatore) sceglie se accettare la pace con province o continuare la guerra.
- **Porsenna (508)**, per Chiusi: marciare su Roma (guerra con pretesto e un esercito in più); Roma: resistere
  (Muzio Scevola) o trattare e cedere.
- **Coriolano (491)**, per i Volsci: un generale romano esule; bonus in guerra contro Roma per qualche anno.
- **Cuma (474)**, per Cuma: aiuto di Siracusa contro gli Etruschi (rinforzi e alleanza, se Siracusa esiste).
- **Veio (396)**, per Roma in guerra con Veio: Camillo e il cunicolo, l'assedio di Veio cade più in fretta.
- **Guerra latina (340–338)**, per la Lega latina confinante con una Roma forte: ribellarsi o sottomettersi (foedus).
- **Forche Caudine (321)**, per i Sanniti in guerra con Roma: umiliare l'esercito romano (pace con province) o
  lasciarlo andare.
- **Sentino (295)**, per i Sanniti: chiamare Galli, Etruschi e Umbri contro Roma. Scelta mia: l'evento scavalca la
  soglia d'infamia e l'attesa di 10 anni delle coalizioni; entrano i popoli di cultura gallica, etrusca e umbra
  ostili a Roma (relazione negativa), non in tregua con lei né suoi amici; il giocatore riceve un invito con la sua
  scelta, non viene messo dentro.
- **Dionisio di Siracusa (405–367)**, per Siracusa: diventare tirannide (il governo `monarchia`, come l'evento
  "tirannide" che esiste già; + esercito), poi saccheggi delle coste
  etrusche (Pyrgi, 384) e guerre ai Fenici.

### Lasciato a chi costruisce
Formato dei dati delle ambizioni, nuovi effetti degli eventi (es. `rinforzi`, `bonus_guerra`, `assedio_rapido`) e loro
validazione, come l'IA pesa l'ambizione nella scelta del bersaglio, il bonus esatto degli elefanti, i numeri in
`balance.json` da tarare con il bench.

### Ordine di lavoro
Due piani e due unioni a main: **8b** ambizioni + orde galliche; **8c** Cartagine, Pirro ed eventi.

## 18. Tappa 8d: conquiste lente e storia dinamica (aggiunta del 2026-10-28)

### Perché
Giocando Roma l'utente ha conquistato tutta l'Italia in circa 200 anni: le guerre si vincono subito, i vinti non
reagiscono, le terre conquistate e le colonie diventano tue in pochissimo tempo e non protestano, gli ultimatum
e l'integrazione dei federati regalano popoli interi. Così la partita finisce prima delle orde galliche, di Pirro e
di Cartagine. Nella storia a Roma servirono quasi 500 anni. La tappa 8d rallenta la conquista; nella stessa tappa
le forze esterne e gli eventi storici smettono di aspettare una data fissa e arrivano quando la partita li chiama
(questo sostituisce le date della sezione 17 per Galli, Cartagine, Pirro e gli otto eventi).

### Obiettivi
1. Una conquista lontana o circondata da un altro popolo si tiene a fatica: conta l'**influenza**.
2. Le **colonie** richiedono anni per formarsi e, finché non sono pronte, possono ribellarsi.
3. Le **battaglie** non si vincono solo con il numero; l'esercito in terra nemica si **logora**.
4. I **vinti cercano la rivincita** con alleati; chi attacca ha un **obiettivo preciso**.
5. **Ultimatum** e **integrazione** non regalano più terre senza rischio.
6. **Storia dinamica**: Galli, condottieri di Taranto (Pirro), Cartagine e gli otto eventi storici arrivano per la
   situazione della partita.

### Non obiettivi
- Conquistare l'Italia resta possibile; non si mettono limiti fissi al numero di province.
- Niente nuovi tipi di truppa, niente marina, niente mappa più grande.

### Da evitare
- Una difficoltà frustrante: ogni ribellione o perdita deve avere una causa che si legge (influenza, stabilità,
  guarnigione) e qualcosa da fare per evitarla.
- L'IA che si ammazza da sola con le nuove regole (popoli spariti tutti nei primi 100 anni).
- Il giocatore trascinato in guerra senza un suo clic (regola della tappa 8a).

### Successo
Un buon giocatore con Roma prende l'Italia verso la fine della partita, non a metà; la partita arriva davvero alle
orde, ai condottieri e a Cartagine. Si misura con la partita dell'utente; il bench (bot conquistatore) deve
metterci molto più di oggi (oggi 46–145 anni senza le leve della 8a), e la sezione 14 resta nella tolleranza.

### Influenza (deciso con l'utente)
- Una provincia di cultura diversa dalla tua (conquistata, ceduta per ultimatum, integrata) ha un'influenza tua e
  un'influenza degli altri. La tua è alta se la provincia è vicina alle tue terre, unita al resto del tuo territorio
  (raggiungibile da Roma passando per province tue) e vicina alla capitale; bassa se è lontana o staccata. Quella
  degli altri è alta se tutto intorno ci sono popoli della sua cultura (es. una città presa ai Galli in mezzo ai
  Galli).
- L'influenza a sfavore alza il malcontento e quindi le rivolte. Una rivolta che vince fa passare la provincia al
  popolo della sua cultura che la circonda (la regola delle indipendenze che esiste già).
- Si vede nella scheda della provincia, con le cause ("lontana da Roma", "circondata dai Galli").
- L'influenza a sfavore rallenta anche l'**assimilazione** (deciso con l'utente il 2026-10-28): unita al tuo territorio
  la provincia prende la tua cultura nei 15 anni di oggi; più è circondata o staccata, più ci mette; con l'influenza
  al massimo a sfavore non la prende mai, finché non cambi la situazione (conquisti i vicini, la colleghi al
  territorio, fondi una colonia).

**Scelte mie:** la formula esatta è di chi costruisce; vincolo: una provincia di cultura diversa ma unita al tuo
territorio e con pochi vicini stranieri non si ribella quasi mai con stabilità ≥ 0, una staccata in mezzo ai suoi
si ribella spesso. Oggi una provincia straniera ha malcontento 3 e la rivolta parte solo sopra 3: va cambiato.

### Colonie (deciso con l'utente)
- Una colonia fondata cresce da 0 a 100% in **10–20 anni** (10 dove l'influenza è tua, 20 dove è degli altri). La
  scheda mostra la percentuale e l'anno in cui sarà pronta ("fondata nel 580, pronta nel 560").
- Finché non è pronta, se non c'è un tuo esercito nella provincia (guarnigione) o se la tua stabilità è bassa, si
  può ribellare.
- Rivolta soffocata dal tuo esercito: la colonia perde un quarto del cammino. Rivolta che vince e ti toglie la
  città: la colonia è persa; riconquistata, si ricomincia da zero.
- Pronta, dà gli effetti di oggi (meno malcontento, assimilazione più rapida).

**Scelte mie:** "stabilità bassa" = stabilità negativa; il costo di fondazione resta quello di oggi.

### Battaglie e logoramento (deciso con l'utente)
- Il numero conta meno: il vantaggio per avere più uomini cresce piano e smette di crescere al doppio; chi
  difende nelle proprie terre ha un bonus fisso al dado. Un 30% di uomini in più in terra nemica è una battaglia
  aperta, non una vittoria scritta.
- **Logoramento**: un esercito in una provincia che non è sua né di un alleato (né controllata da loro) perde
  uomini ogni mese; più l'esercito è grande, più perde. Chi è in casa propria o di un alleato non perde nulla.

**Scelte mie:** logoramento di base 3% al mese, di più oltre il numero di uomini che la provincia può sfamare
(legato ai suoi abitanti); le orde non si logorano (vivono di saccheggio); valori in `balance.json` da tarare.

### Rivincita e obiettivi di guerra (deciso con l'utente)
- Chi perde province (in pace, per ultimatum o perché un federato integrato si ribella) ottiene una
  **rivendicazione** su ciascuna per 50 anni: un pretesto di guerra contro chi la tiene, senza costo di stabilità.
- Durante la tregua cerca alleanze con i popoli che temono o odiano il vincitore (soprattutto quelli che hanno perso
  anche loro); finita la tregua, se con gli alleati è abbastanza forte, attacca per riprendersele.
- **Obiettivo di guerra dell'IA**: dichiarando guerra sceglie uno o due province (prima quelle rivendicate, poi di
  confine); i suoi eserciti le assediano; quando le tiene chiede la pace solo per quelle; se rifiuti continua a
  tenerle e difenderle, e dopo qualche anno senza risultato accetta la pace bianca. Vale anche tra popoli dell'IA.
- Il giocatore che attacca non ha limiti di obiettivo.

### Ultimatum e integrazione (deciso con l'utente)
- Una provincia ceduta per ultimatum segue le regole dell'influenza come una conquista, e chi la cede ottiene la
  rivendicazione.
- Integrare un federato richiede 20 anni di foedus (oggi 10); le sue province passano al protettore ma restano "in
  integrazione" per 20 anni, con l'influenza e il rischio di rivolta; se se ne ribella la maggior parte, il popolo
  rinasce e se ne va.

**Scelte mie:** "la maggior parte" = più della metà delle sue province perse per rivolta durante l'integrazione.

### Storia dinamica (deciso con l'utente)
Le forze esterne e gli eventi storici arrivano quando la situazione lo chiede, non a un anno fisso; i nomi e lo
spirito vengono dalla storia. Le regole della sezione 17 (scelte del giocatore, risposte negli eventi a due, Pirro
che riparte, Cartagine che non prende l'isola, orde che si stabiliscono) restano.
- **Galli**: un'orda scende quando qualcuno diventa troppo forte al nord.
- **Condottieri di Taranto**: quando chi possiede Taranto è in difficoltà arriva un condottiero greco con un esercito
  forte, che combatte qualche anno e riparte. Il nome dipende dal periodo: Archidamo di Sparta (fino al 338),
  Alessandro il Molosso (fino al 330), Cleonimo (fino al 300), poi Pirro con gli elefanti.
- **Cartagine**: interviene quando la Sicilia occidentale è in pericolo: i Fenici in guerra con un nemico più forte o
  che perdono province, o qualcuno che prende troppa Sicilia. Se i Fenici non ci sono più li fa rinascere.
- **Otto eventi storici**, per situazione: Porsenna quando Roma caccia i suoi re (un popolo etrusco confinante);
  Coriolano quando Roma ha stabilità negativa e confina con i Volsci; Cuma quando è in guerra con un popolo etrusco
  più forte e Siracusa esiste; Camillo quando Roma assedia Veio da più di un anno; guerra latina quando Roma è
  molto più forte della Lega latina confinante; Forche Caudine quando i Sanniti in guerra con Roma vincono una
  battaglia; Sentino quando i Sanniti stanno perdendo una guerra con Roma; Dionisio quando Siracusa è in guerra con i
  Fenici o Cartagine sbarca in Sicilia.

**Scelte mie:**
- "In difficoltà" (Taranto, Fenici) = in guerra con un nemico di potenza almeno doppia, o con una provincia persa
  negli ultimi 5 anni; "troppa Sicilia" = un popolo che non sia i Fenici con almeno metà delle tasse dell'isola.
- "Troppo forte al nord" = un popolo con almeno il 40% delle tasse della regione dell'orda o delle regioni confinanti
  della pianura padana, oppure con più di 25 province; un'orda per volta, almeno 30 anni tra un'orda e la
  successiva. Se nessuno diventa troppo forte, ogni orda arriva comunque entro la sua data storica (403–375 a.C.),
  perché i Galli scesero anche nella storia vera.
- Condottieri e Cartagine possono tornare, con almeno 20 anni (condottieri) e 15 (Cartagine) tra un intervento e il
  successivo; gli otto eventi storici una volta per partita.
- "Stanno perdendo" (Sentino) = punteggio di guerra dei Sanniti ≤ −25.

### Precisazioni dopo la lettura del costruttore (scelte mie)
- **Misura del successo**: il bot conquistatore resta ingenuo come oggi (niente guarnigioni né colonie); obiettivo del
  bench `node bench.js 489 10 conquistatore`: nessun seme arriva al 75% d'Italia prima di 350 anni (prima del
  403 a.C.), cioè dopo l'arrivo dei Galli. Un giocatore bravo deve arrivarci verso il 300 a.C.; lo conferma la
  partita dell'utente.
- **Galli**: ogni orda ha il suo innesco, senza intervallo comune: scende quando un popolo ha almeno il 40% delle
  tasse della sua regione o delle regioni padane confinanti, oppure almeno il 30% delle tasse d'Italia (in quel caso
  arriva la prossima orda non ancora scesa, nell'ordine Insubri, Boi, Senoni); può scendere in qualunque anno; ogni
  orda scesa per un popolo troppo forte punta prima sulle sue terre, ne assedia e saccheggia una provincia (come Brenno
  a Roma nel 390), poi marcia verso la sua regione per stabilirsi (deciso con l'utente il 2026-10-28). Se nessun innesco scatta, arriva entro la sua data storica (finestre di
  oggi in `dormienti.json`). Dopo le tre orde non ne arrivano altre.
- **Integrazione**: il rischio vale qualunque sia la cultura (anche la Lega latina integrata da Roma): le province
  "in integrazione" hanno un malcontento in più per 20 anni. Una provincia in integrazione che si ribella e vince
  torna al federato (che rinasce lì se era sparito); se il federato rinato riprende più della metà delle sue province,
  l'integrazione è fallita e le restanti province in integrazione restano al protettore ma continuano il loro tempo.
- **Rivendicazioni**: le ottiene solo chi perde province per pace o ultimatum, e il federato rinato su quelle sue
  che il protettore tiene ancora; chi perde province per una rivolta non ne ottiene.
- **Guarnigione**: conta solo per le colonie in formazione; serve un tuo esercito di almeno 1000 uomini fermo nella
  provincia. La colonia in formazione ha una probabilità di rivolta in più, sommata a quella del malcontento.
- **Obiettivo di guerra**: vale per le guerre dichiarate dall'IA per conquista; le guerre di rivincita puntano a tutte
  le province rivendicate; le coalizioni della tappa 8a restano come sono; un difensore dell'IA che vince può chiedere
  ciò che occupa, come oggi.
- **Salvataggi vecchi**: si caricano; le colonie esistenti contano come pronte, le province valgono con le nuove
  regole (un salvataggio con mezza Italia conquistata avrà rivolte). Per provare la tappa conviene una partita nuova.

### Lasciato a chi costruisce
Le formule di influenza, logoramento e vantaggio numerico; come l'IA sceglie gli alleati della rivincita; i numeri
in `balance.json` da tarare col bench; come mostrare l'influenza sulla mappa (se serve).

### Ordine di lavoro
Prima la **8d** (influenza, colonie, battaglie, logoramento, rivincita, obiettivi, ultimatum, integrazione,
storia dinamica dei Galli), poi la **8c** (Cartagine, condottieri, eventi, popoli piccoli che cercano alleati) con
gli inneschi di questa sezione al posto delle date. Il piano della 8c già scritto va rifatto su questi inneschi.

## 19. Tappa 8e: nebbia sui popoli non scoperti (aggiunta del 2026-11-09)

### Perché
All'inizio un popolo conosce solo i suoi dintorni: il resto d'Italia si scopre allargandosi (deciso con l'utente).

### Cosa si vede (deciso con l'utente)
- Le terre dei popoli **non ancora scoperti** sono coperte da una velatura color pergamena sopra il rilievo: **del
  tutto nascosti**, niente colore, niente nomi di province, niente eserciti né assedi, niente confini interni.
- La scheda di una provincia nella nebbia dice solo "Terre sconosciute". I popoli sconosciuti non compaiono in
  Diplomazia né in classifica, e le notizie che li nominano non arrivano.
- La nebbia vale solo per il giocatore: l'IA gioca come prima. La schermata di scelta del popolo resta senza nebbia.

### Come si scopre un popolo (scelte mie, approvate)
Una volta scoperto resta scoperto. Si scopre quando:
- confina con te, con un tuo alleato, federato o protettore;
- ti manda una proposta o la riceve da te, è in una guerra in cui sei anche tu, forma una coalizione contro di te,
  o è un'orda scesa puntando su di te;
- un tuo esercito è in una sua provincia o in una provincia accanto alle sue, o un suo esercito è in una tua
  provincia o accanto alle tue.
All'inizio conosci i confinanti e i confinanti dei confinanti. Ogni scoperta dà una notizia ("Hai scoperto i
Sanniti."), che non ferma il tempo.

### Casi particolari (scelte mie)
- Vale per popolo, non per provincia: una provincia che passa a un popolo sconosciuto torna nella nebbia.
- Di un popolo conosciuto non si vedono gli eserciti che stanno dentro la nebbia; i tuoi si vedono sempre.
- Orde e popoli nati in partita sono sconosciuti finché non valgono le regole sopra.
- Salvataggi vecchi: i popoli scoperti si calcolano al caricamento con le regole d'inizio partita. Senza giocatore
  (bench, test) non c'è nebbia (`game.scoperti` assente).
