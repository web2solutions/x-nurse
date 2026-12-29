import type { Database } from 'bun:sqlite';
import type { UptimeView } from './history.ts';
import { siteNames } from './nginx-settings.ts';

export type Words = { subject: string; text: string };
type Row = { since: number; state: 'down' | 'back' };

const time = (at: number) => new Date(at).toLocaleString('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

const down = (since: number, stopped: boolean): Words => ({
  subject: 'O site público está fora do ar',
  text: [
    `O site https://${siteNames.site} não responde desde ${time(since)}.`,
    stopped
      ? 'Um comando o parou, no painel ou no servidor. Um deploy não o inicia.'
      : 'Nenhum comando o parou. Veja o log dele no painel.',
    `Para iniciar: https://${siteNames.panel}/#servidor`,
  ].join('\n\n'),
});

const back = (since: number, at: number): Words => ({
  subject: 'O site público voltou',
  text: [
    `O site https://${siteNames.site} responde de novo desde ${time(at)}.`,
    `Ele ficou ${Math.max(1, Math.round((at - since) / 60_000))} min fora do ar, desde ${time(since)}.`,
  ].join('\n\n'),
});

/** 040/FR-016: one message for each stop of the public site, and one when it is back. */
export default class SiteNotice {
  readonly #file: Database;

  readonly #send: (words: Words) => Promise<void>;

  readonly #afterMs: number;

  constructor(file: Database, send: (words: Words) => Promise<void>, afterMs = 5 * 60_000) {
    this.#file = file;
    this.#send = send;
    this.#afterMs = afterMs;
    file.exec('CREATE TABLE IF NOT EXISTS notice (service TEXT PRIMARY KEY, since INTEGER, state TEXT) WITHOUT ROWID');
  }

  /** What was not sent is not written down, so the next call tries again (AC-016.3). */
  async see({ up, from }: Pick<UptimeView, 'up' | 'from'>, stopped: boolean, now: number): Promise<void> {
    const last = this.#file
      .query<Row, []>("SELECT since, state FROM notice WHERE service = 'site'")
      .get();
    if (up) {
      if (last?.state === 'down') {
        await this.#send(back(last.since, from));
        this.#keep(last.since, 'back');
      }
      return;
    }
    if (now - from >= this.#afterMs && last?.since !== from) {
      await this.#send(down(from, stopped));
      this.#keep(from, 'down');
    }
  }

  #keep(since: number, state: Row['state']): void {
    this.#file
      .query("INSERT OR REPLACE INTO notice VALUES ('site', ?, ?)")
      .run(since, state);
  }
}
