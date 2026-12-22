// Costruttori di HTML per i pannelli: ricevono i modelli di views.js e restituiscono stringhe.
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const diffClass = d => `diff-${d.replace(' ', '-')}`;

export function cardsHtml(cards, scelto) {
  return cards.map(c => `<div class="carta${c.id === scelto ? ' scelta' : ''}" data-popolo="${esc(c.id)}">` +
    `<span class="colore" style="background:${esc(c.colore)}"></span>${esc(c.nome)}` +
    `<span class="diff ${diffClass(c.difficolta)}">${esc(c.difficolta)}</span></div>`).join('');
}

export function cardDetailHtml(c) {
  return `<h3>${esc(c.nome)}</h3>` +
    `<div>Difficoltà: <b class="${diffClass(c.difficolta)}">${esc(c.difficolta)}</b> · ${esc(c.governo)}</div>` +
    `<div class="muto">${esc(c.tratti || 'nessun tratto')}</div>` +
    (c.bonus ? `<div class="muto">Bonus della difficoltà: ${esc(c.bonus)}</div>` : '') +
    (c.ambizione ? `<div>Ambizione: <b>${esc(c.ambizione)}</b></div>` : '') + `<p>${esc(c.carattere)}</p>`;
}

export function provinceHtml(v) {
  if (v.sconosciuta) return `<h2>${esc(v.nome)}</h2><p class="muto">Non conosci ancora chi abita queste terre.</p>`;
  const righe = [['Proprietario', v.proprietario.nome], ...(v.occupante ? [['Occupata da', v.occupante.nome]] : []),
    ['Cultura', v.cultura], ['Terreno', v.terreno], ['Tasse', v.tasse], ['Uomini', v.uomini], ['Fortificazione', v.fort],
    ['Malcontento', `${v.malcontento}/10`],
    ...(v.influenza?.valore > 0 ? [['Influenza', `${v.influenza.valore} a sfavore — ${v.influenza.cause.join(', ')}`]] : []), ...(v.assimilazione !== null && v.assimilazione !== undefined ? [['Assimilazione', `${v.assimilazione}%`]] : []),
    ...(v.integrazione ? [['In integrazione', `fino al ${v.integrazione} a.C.`]] : []),
    ...(v.colonia ? [['Colonia', v.colonia.pronta === null ? 'pronta' : `${v.colonia.progresso}% (pronta nel ${v.colonia.pronta} a.C.)` +
      (v.colonia.rischio ? ` — ${v.colonia.rischio}: rischio di rivolta` : '')]] : [])];
  const eserciti = v.eserciti.length
    ? v.eserciti.map(e => `<div class="riga"><span>${esc(e.nazione)}: ${esc(e.uomini)} uomini, morale ${esc(e.morale)}</span>` +
      (e.mio ? `<button data-azione="seleziona-esercito" data-id="${esc(e.id)}" title="Seleziona questo esercito: poi clic destro sulla mappa per mandarlo dove vuoi">Seleziona</button>` +
        `<button class="piccolo" data-azione="sciogli-esercito" data-id="${esc(e.id)}" title="Gli uomini tornano nella riserva e non li paghi più">Sciogli</button>` : '') + '</div>').join('')
    : '<p class="muto">Nessun esercito.</p>';
  const recluta = v.puoReclutare
    ? '<h3>Recluta</h3><div class="comandi">' +
      '<label>Fanti <input id="r-fanti" type="number" min="0" step="100" value="1000"></label>' +
      '<label>Cavalieri <input id="r-cavalieri" type="number" min="0" step="100" value="0"></label>' +
      `<button data-azione="recluta" data-id="${esc(v.id)}" title="Recluta qui i fanti e i cavalieri indicati: costano denari e uomini della riserva, e poi un mantenimento ogni mese">Recluta</button></div>`
    : '';
  const azioni = v.azioni ? '<h3>Provincia</h3><div class="comandi">' +
    bottone('colonia', v.id, `Fonda colonia (${v.azioni.colonia.costo} denari, ${v.azioni.colonia.uomini} uomini)`, v.azioni.colonia.motivo) +
    bottone('fortifica', v.id, v.azioni.fortifica.costo === null ? 'Fortificazione al massimo' : `Fortifica (${v.azioni.fortifica.costo} denari)`, v.azioni.fortifica.motivo) +
    '</div>' : '';
  return `<h2>${esc(v.nome)}</h2><table>${righe.map(([k, x]) => `<tr><td>${k}</td><td>${esc(x)}</td></tr>`).join('')}</table>` +
    `<h3>Eserciti</h3>${eserciti}${v.assedio ? assedioHtml(v.assedio, { finestra: false }) : ''}${v.unibili ? `<div class="comandi"><button data-azione="unisci-qui" data-id="${esc(v.id)}" title="Unisce in un solo esercito tutti i tuoi eserciti fermi in questa provincia">Unisci tutti qui</button></div>` : ''}${recluta}${azioni}${popoloHtml(v.popolo)}`;
}

export function governoHtml(v) {
  const leva = l => `<div class="leva"><span class="nome">${esc(l.nome)}</span>` +
    `<button class="piccolo" data-azione="slider" data-quale="${esc(l.quale)}" data-verso="-1"${l.meno ? ` disabled title="${esc(l.meno)}"` : ` title="${esc(l.effettoMeno)}"`}>◀ ${esc(l.sinistra)}</button>` +
    `<b>${esc(l.valore)}</b>` +
    `<button class="piccolo" data-azione="slider" data-quale="${esc(l.quale)}" data-verso="1"${l.piu ? ` disabled title="${esc(l.piu)}"` : ` title="${esc(l.effettoPiu)}"`}>${esc(l.destra)} ▶</button></div>`;
  return `<h3>${esc(v.nome)}</h3><table>` +
    `<tr><td>Governo</td><td>${esc(v.governo)}${v.effettiGoverno ? ` <span class="muto">(${esc(v.effettiGoverno)})</span>` : ''}</td></tr>` +
    `<tr><td>Stabilità</td><td>${esc(v.stabilita)}</td></tr>` +
    `<tr><td>Tratti</td><td>${esc(v.tratti || 'nessuno')}</td></tr>` +
    (v.ambizione ? `<tr><td>Ambizione</td><td>${esc(v.ambizione.testo)} <span class="muto">(${esc(v.ambizione.stato)})</span></td></tr>` : '') +
    (v.sovraestensione && v.sovraestensione.province > v.sovraestensione.soglia ? `<tr><td>Province</td><td>${esc(v.sovraestensione.province)} (oltre ${esc(v.sovraestensione.soglia)}: sovraestensione` +
      `${v.sovraestensione.malcontento ? `, +${esc(v.sovraestensione.malcontento)} malcontento nelle terre straniere` : ''})</td></tr>` : '') + '</table>' +
    `<div class="comandi"><button data-azione="alza-stabilita"${v.puoAlzare ? ' title="Spendi i denari indicati: stabilità +1 (più entrate, meno malcontento; da +2 aiuta in battaglia)"' : ` disabled title="${esc(v.motivoAlzare ?? 'non si può ora')}"`}>Alza stabilità (${esc(v.costoStabilita)} denari)</button></div>` +
    `<h3>Riforme</h3>${v.slider.map(leva).join('')}`;
}

const STATI = { guerra: 'in guerra', tregua: 'tregua', alleato: 'alleato', federato: 'tuo federato', protettore: 'tuo protettore', pace: 'in pace' };

// Cosa succede cliccando: la spiegazione dei bottoni attivi (quelli spenti mostrano il motivo).
const SPIEGA = {
  ambasceria: 'Invii doni: costa qualche denaro e migliora la relazione con questo popolo (una volta l\'anno).',
  alleanza: 'Proponi un\'alleanza: se accetta, vi chiamerete a vicenda nelle guerre.',
  rompi: 'Rompi l\'alleanza: non vi aiuterete più e la relazione peggiora.',
  esci: 'Esci dal foedus: perdi 2 di stabilità e il protettore ottiene un pretesto di guerra contro di te.',
  integra: 'Integri il federato: paghi i denari indicati e tutte le sue province diventano tue, con metà dell\'infamia di una conquista; i suoi eserciti passano a te.',
  libera: 'Liberi il federato: torna indipendente e la relazione migliora.',
  foedus: 'Proponi un foedus: se accetta diventa tuo federato, ti cede uomini ogni mese e combatte con te.',
  tributo: 'Chiedi un tributo (il 20% delle sue entrate per 10 anni): se rifiuta, hai un pretesto di guerra.',
  ultimatum: 'Chiedi la provincia scelta nel menu: se rifiuta, hai un pretesto di guerra.',
  dichiara: 'Apre la conferma con gli schieramenti: la guerra parte solo se confermi.',
  'prepara-guerra': 'Apre la conferma con gli schieramenti: la guerra parte solo se confermi.',
  colonia: 'Fonda una colonia: si forma in 10–20 anni (di più dove l\'influenza è degli altri); finché non è pronta tienici un esercito di almeno 1000 uomini, o con la stabilità negativa può ribellarsi. Pronta, l\'assimilazione va al doppio e il malcontento scende di 1.',
  fortifica: 'Alza la fortificazione di un livello: assediare questa provincia diventa più lento.'
};

function bottone(azione, id, testo, motivo, spiegazione = SPIEGA[azione]) {
  return `<button class="piccolo" data-azione="${azione}" data-id="${esc(id)}"${motivo ? ` disabled title="${esc(motivo)}"` : ` title="${esc(spiegazione ?? testo)}"`}>${esc(testo)}</button>`;
}

const elencoRiv = l => l.map(r => `${esc(r.nome)} (fino al ${esc(r.fino)} a.C.)`).join(', ');
const rivendicazioni = d => !d.rivendicazioni ? '' :
  (d.rivendicazioni.loro.length ? `<div class="muto">Rivendicazioni di ${esc(d.nome)}: ${elencoRiv(d.rivendicazioni.loro)}</div>` : '') +
  (d.rivendicazioni.mie.length ? `<div class="muto">Rivendichi: ${elencoRiv(d.rivendicazioni.mie)}</div>` : '');

export function diplomaziaHtml(list, coalizione = null) {
  const avviso = coalizione ? `<div class="avviso-coalizione"><b>Coalizione contro di te</b>: ${coalizione.membri.map(esc).join(', ')}. ` +
    `Ti dichiarerà guerra il ${esc(coalizione.entro)} se la tua infamia resta sopra ${esc(coalizione.soglia)}; abbassala o migliora le relazioni con i membri.</div>` : '';
  if (!list.length) return avviso + '<p class="muto">Nessun altro popolo.</p>';
  const riga = d => {
    const pct = Math.round((d.relazione + 200) / 4);
    return `<div class="dipl"><div class="riga"><span><b>${esc(d.nome)}</b> <span class="muto">${esc(STATI[d.stato])}` +
      `${d.tregua ? ` ${d.stato === 'tregua' ? '' : '· tregua '}${esc(d.tregua)}` : ''}` +
      `${d.coalizione ? ' · <span class="guerra">coalizione contro di te</span>' : ''}</span></span>` +
      `<span class="rel" title="relazione ${esc(d.relazione)}"><span style="width:${pct}%"></span></span></div>` +
      rivendicazioni(d) +
      '<div class="comandi">' +
      bottone('ambasceria', d.id, 'Ambasceria', d.azioni.ambasceria) +
      (d.stato === 'alleato' ? bottone('rompi', d.id, 'Rompi alleanza', d.azioni.rompi)
        : d.stato === 'protettore' ? bottone('esci', d.id, 'Esci dal foedus (−2 stab.)', d.azioni.esci)
        : d.stato === 'federato' ? bottone('integra', d.id, `Integra (${d.costoIntegrazione} denari)`, d.azioni.integra) + bottone('libera', d.id, 'Libera', d.azioni.libera)
        : bottone('alleanza', d.id, 'Alleanza', d.azioni.alleanza)) +
      bottone('foedus', d.id, 'Foedus', d.azioni.foedus) +
      bottone('tributo', d.id, 'Tributo', d.azioni.tributo) +
      (d.azioni.ultimatum.province.length
        ? `<select id="ult-${esc(d.id)}">${d.azioni.ultimatum.province.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>` +
          bottone('ultimatum', d.id, 'Ultimatum', null)
        : bottone('ultimatum', d.id, 'Ultimatum', d.azioni.ultimatum.motivo)) +
      bottone('dichiara', d.id, `Guerra${d.costoGuerra ? ` (−${d.costoGuerra} stab.)` : ''}`, d.azioni.guerra) +
      '</div></div>';
  };
  const vicini = list.filter(d => d.confina), altri = list.filter(d => !d.confina);
  return avviso + (vicini.length ? `<h3>Confinanti</h3>${vicini.map(riga).join('')}` : '') +
    (altri.length ? `<h3>Altri popoli</h3>${altri.map(riga).join('')}` : '');
}

export function esercitiHtml(list, azioni) {
  if (!list.length) return '<p class="muto">Nessun esercito. Recluta da una tua provincia.</p>';
  return '<div class="comandi">' +
    `<button data-azione="unisci"${azioni.puoUnire ? ' title="Unisce gli eserciti selezionati in uno solo"' : ` disabled title="${esc(azioni.motivoUnire ?? 'non si può ora')}"`}>Unisci</button>` +
    `<button data-azione="dividi"${azioni.puoDividere ? ' title="Divide l&#39;esercito selezionato in due metà uguali"' : ` disabled title="${esc(azioni.motivoDividere ?? 'non si può ora')}"`}>Dividi</button>` +
    `<button data-azione="riunisci"${azioni.puoRiunire ? ` title="Tutti marciano verso il più grande e si uniscono all'arrivo"` : ` disabled title="${esc(azioni.motivoRiunire ?? 'non si può ora')}"`}>Riunisci</button>` +
    // etichetta fissa: se cambiasse lunghezza la riga andrebbe a capo e i bottoni sotto si sposterebbero durante il clic
    `<button data-azione="sciogli"${azioni.puoSciogliere ? ` title="Risparmi ${esc(azioni.risparmio)} denari al mese: gli uomini tornano nella riserva"` : ` disabled title="${esc(azioni.motivoSciogliere ?? 'non si può ora')}"`}>Sciogli</button></div>` +
    list.map(a => `<div class="riga${a.scelto ? ' scelta' : ''}"><span>${esc(a.provincia)}: ` +
      `${esc(a.fanteria)} fanti, ${esc(a.cavalleria)} cavalieri, morale ${esc(a.morale)}` +
      (a.destinazione ? ` → ${esc(a.destinazione)}` : '') +
      (a.inBattaglia ? ' <span class="guerra">in battaglia</span>' : '') +
      (a.logoramento ? ` <span class="guerra" title="Fame e malattie in terra nemica: rientra in terre tue o alleate">logoramento ${esc(a.logoramento)}%/mese</span>` : '') +
      `</span><button data-azione="seleziona-esercito" data-id="${esc(a.id)}" title="Seleziona questo esercito e centra la mappa su di lui">Seleziona</button></div>`).join('') +
    '<p class="muto">Clic sul soldatino per selezionarlo, Maiuscolo+clic o Maiuscolo+trascina per sceglierne più d\'uno, clic destro sulla destinazione.</p>';
}

// guerra: se data, le province occupate da un alleato hanno la scelta di chi le riceve (all'alleato o a te)
function caselle(nome, list, guerra = null) {
  return list.map(p => `<label class="riga"><span><input type="checkbox" name="${esc(nome)}" value="${esc(p.id)}" data-owner="${esc(p.owner)}"> ${esc(p.nome)}</span>` +
    (guerra && p.verso
      ? `<span class="muto"><select class="assegna" id="assegna-${esc(guerra)}-${esc(p.id)}" data-guerra="${esc(guerra)}" data-prov="${esc(p.id)}"><option value="${esc(p.a)}">a ${esc(p.verso)} (la occupa)</option>` +
        `<option value="io">a te (l'alleato se ne ricorda)</option></select> · costo ${esc(p.costo)}</span>`
      : `<span class="muto">${p.verso ? `→ ${esc(p.verso)} · ` : ''}costo ${esc(p.costo)}</span>`) + '</label>').join('');
}

// Bottone di una richiesta di province: parte spento; main.js lo riaccende quando le caselle spuntate rispettano i limiti.
function bottonePace(azione, w, testo, limiti, denariMax = null) {
  const titolo = denariMax === null ? 'Spunta almeno una provincia.' : 'Spunta almeno una provincia o chiedi dei denari.';
  return `<button data-azione="${azione}" data-id="${esc(w.id)}" data-nemico="${esc(w.nemico.id)}" data-limiti="${esc(JSON.stringify(limiti))}"` +
    (denariMax === null ? '' : ` data-denari-max="${esc(denariMax)}"`) + ` disabled title="${titolo}">${esc(testo)}</button>`;
}

export function guerreHtml(list) {
  if (!list.length) return '<p class="muto">Nessuna guerra.</p>';
  return list.map(w => {
    const limiti = w.limiti.map(l => `${l.max} ${l.max === 1 ? 'provincia' : 'province'} di ${esc(l.nome)}`).join(', ');
    const annetti = w.annessioni.map(a => `<button class="piccolo" data-azione="annetti" data-id="${esc(w.id)}" data-popolo="${esc(a.id)}"` +
      `${a.motivo ? ` disabled title="${esc(a.motivo)}"` : ` title="Proponi l'annessione: tutte le province di ${esc(a.nome)} passano a chi le occupa (o a chi scegli); la tua infamia sale di ${esc(a.infamia)}"`}>Annetti ${esc(a.nome)} (+${esc(a.infamia)} infamia)</button>`).join('');
    const perId = Object.fromEntries(w.limiti.map(l => [l.id, { max: l.max, nome: l.nome }]));
    const mie = Object.fromEntries(w.daCedere.map(p => [p.owner, { max: w.limiteMio, nome: 'tue' }]));
    return `<div><h3>Contro ${esc(w.nemico.nome)}</h3><div>Sei ${esc(w.ruolo)}. Punteggio: <b>${esc(w.punteggio)}</b></div>` +
      (w.daChiedere.length ? `<div class="muto">Province occupate che puoi chiedere (una pace prende al più ${limiti}):</div>${caselle(`chiedi-${w.id}`, w.daChiedere, w.capofila ? w.id : null)}` : '') +
      (w.daCedere.length ? `<div class="muto">Tue province occupate che puoi cedere (al più ${esc(w.limiteMio)} per pace):</div>${caselle(`cedi-${w.id}`, w.daCedere)}` : '') +
      '<div class="comandi">' + (w.controOrda
        ? `<button disabled title="un&#39;orda non tratta: la guerra finisce quando si stabilisce o quando la distruggi">Pace bianca</button>`
        : !w.capofila
        ? '<span class="muto">La pace la firma il capofila del tuo schieramento.</span>'
        : w.propostaInAttesa
        ? '<span class="muto">Proposta in attesa di risposta.</span>'
        : `<label>Denari <input id="denari-${esc(w.id)}" type="number" min="0" max="${esc(w.denariMax)}" step="1" value="0"></label>` +
          `<span class="muto">al più ${esc(w.denariMax)}; 10 denari costano ${esc(w.puntiPer10Denari)} punti</span>` +
          bottonePace('chiedi', w, 'Invia proposta', perId, w.denariMax) + bottonePace('cedi', w, 'Cedi e fai la pace', mie) +
          `<button data-azione="pace-bianca" data-id="${esc(w.id)}" data-nemico="${esc(w.nemico.id)}" title="Proponi la pace senza cessioni: le occupazioni finiscono e tutto torna com&#39;era">Pace bianca</button>`) +
      '</div>' + (annetti ? `<div class="comandi">${annetti}</div>` : '') + '</div>';
  }).join('');
}

export function proposalHtml(p) {
  return `<h3>${esc(p.titolo)}</h3><p>${esc(p.testo)}</p><div class="comandi">` +
    `<button data-azione="rispondi" data-id="${esc(p.id)}" data-accetta="1" title="Accetti: succede quello che è scritto sopra">Accetta</button>` +
    `<button data-azione="rispondi" data-id="${esc(p.id)}" data-accetta="0" title="Rifiuti: non succede nulla, ma chi ha proposto può prenderla male (con tributo e ultimatum ottiene un pretesto di guerra)">Rifiuta</button></div>`;
}

export function rankingHtml(titolo, list) {
  return `<h2>${esc(titolo)}</h2><table>` +
    list.map(r => `<tr${r.tu ? ' style="font-weight:bold"' : ''}><td>${esc(r.pos)}</td>` +
      `<td>${esc(r.nome)}${r.vivo ? '' : ' <span class="muto">(scomparso)</span>'}</td><td>${esc(r.punteggio)}</td></tr>`).join('') +
    '</table><div class="comandi"><button data-azione="chiudi" title="Chiude la finestra senza fare nulla">Chiudi</button></div>';
}

// Notizie che ti riguardano: il tempo è fermo finché non chiudi.
export function notizieHtml(list) {
  return '<h2>Notizie</h2>' + list.map(t => `<p>${esc(t)}</p>`).join('') +
    '<div class="comandi"><button data-azione="chiudi" title="Chiude la finestra; il gioco resta in pausa finché non lo fai ripartire">Continua</button></div>';
}

const FONTI = { jev: 'Jev', prudenza: 'Jev incerto: prudenza', regola: 'regola (Jev non disponibile)', superata: 'superata dagli eventi' };

export function consiglioHtml(list, nazioni, filtro) {
  const scelta = `<label class="muto">Popolo <select id="consiglio-filtro"><option value="">tutti</option>` +
    nazioni.map(n => `<option value="${esc(n.id)}"${n.id === filtro ? ' selected' : ''}>${esc(n.nome)}</option>`).join('') +
    '</select></label>';
  if (!list.length) return `${scelta}<p class="muto">Ancora nessuna decisione.</p>`;
  return scelta + list.map(d => `<div class="voto"><div><b>${esc(d.nazione)}</b> · ${esc(d.domanda)} <span class="muto">${esc(d.data)}</span></div>` +
    d.opzioni.map(o => `<div class="barra-voto${o.nome === d.scelta ? ' scelta' : ''}"><span>${esc(o.nome)}</span>` +
      `<span class="riempi" style="width:${esc(o.p)}%"></span><span class="pct">${esc(o.p)}%</span></div>`).join('') +
    `<div class="muto">scelta: ${esc(d.scelta ?? '—')} · ${esc(FONTI[d.fonte] ?? d.fonte)}</div></div>`).join('');
}

export function eventoHtml(v) {
  return `<h2>${esc(v.titolo)}</h2><p>${esc(v.testo)}</p>` + v.opzioni.map(o =>
    `<div class="opzione"><button data-azione="scegli" data-id="${esc(v.id)}" data-opzione="${esc(o.id)}" title="${esc(o.effetti)}">${esc(o.testo)}</button>` +
    `<div class="muto">${esc(o.effetti)}</div></div>`).join('');
}

// Riquadro della provincia di un vicino: guerra in un clic (spenta con il motivo) e scorciatoia alla diplomazia.
function popoloHtml(p) {
  if (!p) return '';
  return `<h3>${esc(p.nome)}</h3><div class="comandi">` +
    bottone('prepara-guerra', p.id, 'Dichiara guerra…', p.motivo) +
    `<button class="piccolo" data-azione="apri-diplomazia" data-id="${esc(p.id)}" title="Apre la scheda Diplomazia: alleanze, ambascerie, tributi, ultimatum">Diplomazia</button></div>`;
}

export function guerraConfermaHtml(v) {
  if (v.errore) {
    return `<h2>Guerra a ${esc(v.bersaglio.nome)}</h2><p>Non puoi dichiarare guerra: ${esc(v.errore)}.</p>` +
      '<div class="comandi"><button data-azione="chiudi" title="Chiude la finestra senza fare nulla">Chiudi</button></div>';
  }
  const riga = (nome, testo, forza) => `<tr><td>${esc(nome)}</td><td class="muto">${esc(testo)}</td><td>${esc(forza)}</td></tr>`;
  return `<h2>Dichiarare guerra a ${esc(v.bersaglio.nome)}?</h2>` +
    `<h3>Contro di te</h3><table><tr><th></th><th></th><th class="muto">forza</th></tr>${v.nemici.map(x => riga(x.nome, x.ruolo, x.forza)).join('')}</table>` +
    `<h3>Con te</h3><table><tr><th></th><th></th><th class="muto">forza</th></tr>${v.miei.map(x => riga(x.nome, x.stato, x.forza)).join('')}</table>` +
    `<p>Forze: <b>${esc(v.forzaMiei)}</b> (tu e chi entra di sicuro o probabilmente) contro <b>${esc(v.forzaNemici)}</b>.</p>` +
    `<p>${esc(v.costo)}</p>` +
    `<div class="comandi"><button data-azione="conferma-guerra" data-id="${esc(v.bersaglio.id)}" title="Dichiari guerra: i suoi alleati entrano subito, i tuoi vengono chiamati alle armi">Dichiara guerra</button>` +
    '<button data-azione="chiudi" title="Chiude la finestra senza fare nulla">Annulla</button></div>';
}

export function guerraRiepilogoHtml(v) {
  return '<h2>Guerra dichiarata</h2>' +
    `<p>Dalla tua parte: <b>${v.miei.map(esc).join(', ')}</b>.</p>` +
    `<p>Contro di te: <b>${v.nemici.map(esc).join(', ')}</b>.</p>` +
    (v.chiamati.length ? `<p>Alleati chiamati alle armi (risponderanno nei prossimi giorni): ${v.chiamati.map(esc).join(', ')}.</p>` : '<p class="muto">Nessun alleato da chiamare.</p>') +
    '<div class="comandi"><button data-azione="chiudi" title="Chiude la finestra senza fare nulla">Chiudi</button></div>';
}

// Riquadri delle battaglie in corso (in alto) e degli esiti appena arrivati.
export function battaglieHtml(list, esiti = []) {
  const lato = (titolo, x) => `<div><b>${esc(titolo)}</b>: ${esc(x.uomini)} uomini, morale ${esc(x.morale)}` +
    (x.caduti ? ` <span class="guerra">−${esc(x.caduti)} oggi</span>` : '') + '</div>';
  return list.map(b => `<div class="battaglia"><div class="titolo">Battaglia a ${esc(b.nome)}${b.giorni ? ` · giorno ${esc(b.giorni)}` : ''}</div>` +
    lato('I tuoi', b.miei) + lato(`Nemici (${b.nemici.popoli.join(', ')})`, b.nemici) +
    `<div class="comandi"><button class="piccolo" data-azione="ritirata" data-id="${esc(b.prov)}"` +
    `${b.motivoRitirata ? ` disabled title="${esc(b.motivoRitirata)}"` : ` title="${esc(b.spiegaRitirata)}"`}>Ritirata</button></div></div>`).join('') +
    esiti.map(e => `<div class="battaglia ${e.vinto ? 'vinta' : 'persa'}"><div class="titolo">${esc(e.nome)}: ${esc(e.testo)}</div></div>`).join('');
}

// L'assedio: nella finestra (con il bottone Assedia che la chiude) o nella scheda della provincia.
export function assedioHtml(v, { finestra = true } = {}) {
  const giorni = v.giorni === null ? v.motivoAssedio : `cade tra ${v.giorni} giorni`;
  const attacca = `<button data-azione="assalto" data-id="${esc(v.prov)}"` + (v.motivoAttacco ? ` disabled title="${esc(v.motivoAttacco)}"`
    : ` title="Assalto subito: con il ${esc(v.probabilita)}% la provincia cade e perdi uomini pari a metà del presidio; altrimenti perdi il 20% degli uomini e il morale, e l'assedio continua"`) +
    `>Attacca (${esc(v.probabilita)}%)</button>`;
  const assedia = finestra ? `<button data-azione="chiudi" title="Continui l'assedio: ${esc(giorni)}, se nessuno ti disturba">Assedia${v.giorni === null ? '' : ` (cade tra ${esc(v.giorni)} giorni)`}</button>` : '';
  const ritirati = `<button data-azione="ripiega" data-id="${esc(v.prov)}"` + (v.motivoRipiego ? ` disabled title="${esc(v.motivoRipiego)}"`
    : ` title="Lasci l'assedio: i tuoi eserciti marciano verso ${esc(v.destinazione)}"`) + '>Ritirati</button>';
  return `${finestra ? `<h2>Assedio di ${esc(v.nome)}</h2>` : `<h3>Assedio</h3>`}<table>` +
    `<tr><td>I tuoi uomini</td><td>${esc(v.uomini)}</td></tr><tr><td>Presidio</td><td>${esc(v.presidio)}</td></tr>` +
    `<tr><td>Fortificazione</td><td>livello ${esc(v.fort)}</td></tr><tr><td>Caduta</td><td>${esc(giorni)}</td></tr>` +
    (v.prende ? `<tr><td>La prende</td><td>${esc(v.prende)}</td></tr>` : '') + '</table>' +
    `<div class="comandi">${attacca}${assedia}${ritirati}</div>`;
}
