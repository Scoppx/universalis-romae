// Partita del giocatore: gli altri popoli hanno un controller, il giocatore comanda dall'interfaccia.
import { createGame } from '../sim/setup.js';
import { advanceDay, isOver } from '../sim/loop.js';
import { isNewYear } from '../sim/calendar.js';
import { buildControllers, syncControllers } from '../ai/modes.js';
import { formatLogEntry, importantNews } from './views.js';
import { eventDef } from '../sim/events.js';
import { initDiscovery, updateDiscovery, entryVisible } from '../sim/discovery.js';

export function createSessionFrom(game, giocatore, seme, ia = 'regole', ai = null) {
  return { game, giocatore, seme, ia, ai, controllers: buildControllers(game, ia, ai, giocatore) };
}

export function createSession(data, giocatore, seme, ia = 'regole', ai = null, sfida = 'normale') {
  const game = createGame({ ...data, seed: seme });
  game.giocatore = giocatore; // chi gioca, per il livello di sfida
  game.sfida = sfida;
  initDiscovery(game, giocatore); // nebbia: all'inizio conosci solo i dintorni
  return createSessionFrom(game, giocatore, seme, ia, ai);
}

// Perché il gioco deve fermarsi adesso, se deve.
export function pausaNecessaria(session) {
  const { game, giocatore } = session;
  if (isOver(game)) return 'fine';
  if (!game.nazioni[giocatore].vivo) return 'sconfitta';
  if (Object.values(game.proposte).some(p => p.a === giocatore)) return 'proposta';
  if (Object.values(game.eventi ?? {}).some(e => e.nazione === giocatore && eventDef(game, e.evento))) return 'evento';
  return null;
}

// Avanza fino a `days` giorni. Si ferma prima se serve una decisione del giocatore (pausaNecessaria) o, a fine
// giornata, se è successo qualcosa che lo riguarda (motivo 'notizie', con le notizie in `importanti`).
export function runDays(session, days, { onYear, onLog } = {}) {
  const notizie = [];
  let importanti = [];
  let giorni = 0;
  let motivo = pausaNecessaria(session);
  while (!motivo && giorni < days) {
    const tutto = advanceDay(session.game, session.controllers);
    // nebbia: prima si scopre chi si è incontrato oggi, poi restano solo le voci che non nominano popoli ignoti
    const nuovi = updateDiscovery(session.game, session.giocatore);
    const log = [...tutto, ...nuovi.map(nazione => ({ day: session.game.day, tipo: 'scoperta', nazione }))]
      .filter(e => entryVisible(session.game, e));
    if (onLog) onLog(log);
    syncControllers(session.controllers, session.game, session.ia, session.ai, session.giocatore);
    giorni++;
    for (const e of log) {
      const t = formatLogEntry(e, session.game, session.giocatore);
      if (t) notizie.push(t);
    }
    if (onYear && isNewYear(session.game.day)) onYear(session);
    importanti = importantNews(log, session.game, session.giocatore);
    motivo = pausaNecessaria(session) ?? (importanti.length ? 'notizie' : null);
  }
  return { giorni, motivo, notizie, importanti };
}
