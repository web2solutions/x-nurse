import type { Database } from 'bun:sqlite';
import type { FaultView } from './faults.ts';
import { siteNames } from './nginx-settings.ts';
import type { Words } from './site-notice.ts';

type Told = { key: string; since: number };
type Event = { state: 'open' | 'closed'; fault: FaultView; since: number };

const minute = 60_000;
const hour = 60 * minute;
/** 038/FR-007: the most messages in one hour. The last one stands for all that wait. */
const most = 10;
/** The last message of an hour waits, so that it stands for as many as possible. */
const gatherMs = 10 * minute;

const place = `https://${siteNames.panel}/#logs`;
const time = (at: number) => new Date(at).toLocaleString('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});
const line = ({ state, fault }: Event) => (
  `${state === 'open' ? 'Começou' : 'Acabou'}: ${fault.name} (${fault.code}) em ${fault.route}`);

function one(event: Event): Words {
  const { state, fault, since } = event;
  return state === 'open' ? {
    subject: `Erro na API: ${fault.code} em ${fault.route}`,
    text: [
      `${fault.name} (${fault.code}) acontece em ${fault.route} desde ${time(since)}, na versão ${fault.lastVersion.slice(0, 8)}.`,
      ...(fault.requests[0] ? [`Código do último pedido: ${fault.requests[0]}`] : []),
      `Para ver o que falhou: ${place}`,
    ].join('\n\n'),
  } : {
    subject: `O erro acabou: ${fault.code} em ${fault.route}`,
    text: [
      `${fault.name} (${fault.code}) não acontece desde ${time(fault.lastAt)}. Começou em ${time(since)}.`,
      `Para ver o erro: ${place}`,
    ].join('\n\n'),
  };
}

const all = (events: readonly Event[]): Words => ({
  subject: `${events.length} avisos de erro da API em uma só mensagem`,
  text: [
    `Esta mensagem vale por ${events.length} avisos. O limite é de ${most} mensagens por hora.`,
    [...events.slice(0, 20).map(line), ...(events.length > 20 ? [`e mais ${events.length - 20}`] : [])].join('\n'),
    `Para ver todos: ${place}`,
  ].join('\n\n'),
});

/** 038/FR-007: one message when an incident of the API opens, and one when it closes. */
export default class IncidentNotice {
  readonly #file: Database;

  readonly #send: (words: Words) => Promise<void>;

  constructor(file: Database, send: (words: Words) => Promise<void>) {
    this.#file = file;
    this.#send = send;
    file.exec(`
      CREATE TABLE IF NOT EXISTS incident_told (key TEXT PRIMARY KEY, since INTEGER) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS incident_sent (id INTEGER PRIMARY KEY, at INTEGER);`);
  }

  /** What was not sent is not written down, so the next call tries again. */
  async see(faults: readonly FaultView[], now: number): Promise<void> {
    const events = this.#events(faults);
    this.#file.query('DELETE FROM incident_sent WHERE at <= ?').run(now - hour);
    let { count, last } = this.#file
      .query<{ count: number; last: number | null }, []>('SELECT count(*) AS count, max(at) AS last FROM incident_sent')
      .get()!;
    while (events.length > 0 && count < most - 1) {
      const event = events.shift()!;
      // One at a time: the next message counts this one.
      // eslint-disable-next-line no-await-in-loop
      await this.#send(one(event));
      this.#keep([event], now);
      count += 1;
      last = now;
    }
    if (events.length > 0 && count === most - 1 && now - (last ?? 0) >= gatherMs) {
      await this.#send(events.length === 1 ? one(events[0]!) : all(events));
      this.#keep(events, now);
    }
  }

  /** What the owner was not told: the incidents that began, and those that ended. */
  #events(faults: readonly FaultView[]): Event[] {
    const told = new Map(this.#file.query<Told, []>('SELECT key, since FROM incident_told').all()
      .map(({ key, since }) => [key, since]));
    return faults.flatMap((fault): Event[] => {
      const since = told.get(fault.key);
      const closed: Event[] = since !== undefined && since !== fault.incidentAt
        ? [{ state: 'closed', fault, since }] : [];
      const opened: Event[] = fault.incidentAt !== null && since !== fault.incidentAt
        ? [{ state: 'open', fault, since: fault.incidentAt }] : [];
      // It ended and began again between two readings: the new start says all.
      return opened.length > 0 ? opened : closed;
    });
  }

  #keep(events: readonly Event[], now: number): void {
    this.#file.transaction(() => {
      this.#file.query('INSERT INTO incident_sent (at) VALUES (?)').run(now);
      events.forEach(({ state, fault, since }) => (state === 'open'
        ? this.#file.query('INSERT OR REPLACE INTO incident_told VALUES (?, ?)').run(fault.key, since)
        : this.#file.query('DELETE FROM incident_told WHERE key = ?').run(fault.key)));
    })();
  }
}
