import type { Database } from 'bun:sqlite';
import { randomUUID } from 'node:crypto';
import type { Problem, ProblemSample } from './problems.ts';
import { DelegationPath, publicText } from './safe-text.ts';
import EvidenceLocation, { type EvidenceTarget } from './evidence.ts';
import PanelSchema from './schema.ts';
import ProblemFamilyResolver from './problem-family.ts';

/**
 * seen: not long enough to be sure. waiting: Linear did not take it yet. open, started: an agent
 * can take it, or has it. checking: it was completed, and the panel measures again. solved: the
 * measure is good. muted: somebody cancelled it.
 */
export type TicketState = 'seen' | 'waiting' | 'open' | 'started' | 'checking' | 'solved' | 'muted';
export type TicketView = {
  key: string;
  text: string;
  fix: string;
  screen: string;
  target: EvidenceTarget | null;
  state: TicketState;
  firstAt: number;
  lastAt: number;
  present: boolean;
  identifier: string | null;
  url: string | null;
  completedAt: number | null;
  reopened: number;
  note: string;
  observation?: { state: 'current' | 'unavailable'; at: number | null; healthySince: number | null };
};
export type TicketHistoryView = {
  rows: TicketView[];
  total: number;
  more: boolean;
  next: string | null;
  coverage: { from: number | null; to: number | null; retained: number; transitions: false };
};
export type Issue = { id: string; identifier: string; url: string };
export type IssueState = { id: string; type: string; at: number | null };

/** Linear, by the program that has its key. Each call fails when Linear does not answer. */
export type Tracker = {
  open: (issue: { id: string; title: string; description: string }) => Promise<Issue>;
  states: (ids: readonly string[]) => Promise<IssueState[]>;
  comment: (id: string, text: string) => Promise<void>;
  reopen: (id: string, text: string) => Promise<void>;
};

type Row = {
  key: string;
  body: string;
  state: TicketState;
  firstAt: number;
  lastAt: number;
  returns: number;
  issue: string | null;
  identifier: string | null;
  url: string | null;
  openedAt: number | null;
  completedAt: number | null;
  reopened: number;
  note: string;
  sent: number;
};
type Observation = {
  key: string; available: number; observedAt: number | null; present: number;
  validSince: number | null; healthySince: number | null;
};

const minute = 60_000;
const day = 24 * 60 * minute;
export const lastsMs = 5 * minute;
export const checkMs = 10 * minute;
const goneMs = 30_000;
export const mostEachDay = 10;
const restKey = 'rest';

const table = `CREATE TABLE IF NOT EXISTS ticket (key TEXT PRIMARY KEY, body TEXT, state TEXT, firstAt INTEGER,
  lastAt INTEGER, returns INTEGER, issue TEXT, identifier TEXT, url TEXT, openedAt INTEGER,
  completedAt INTEGER, reopened INTEGER, note TEXT, sent INTEGER) WITHOUT ROWID`;

function describe({ issue: { evidence, where, check } }: Problem, first: number): string {
  return publicText(
    [
      'The panel of the server found this problem by itself, and will measure it again when this issue is completed.',
      `## Evidence\n\n${evidence.map((each) => `- ${each}`).join('\n')}\n- First seen: ${new Date(first).toISOString()}`,
      `## Where to look\n\n${where}`,
      `## How to check\n\n${check}`,
      'Claim it as `AGENTS.md` section 8 says. If the measure is still bad ten minutes after the correction is in use, this issue opens again with the new numbers.',
    ].join('\n\n'),
  );
}

/** 040/FR-012, FR-013: one problem, one issue, and a new measure after its correction. */
export default class Tickets {
  readonly #file: Database;

  readonly #tracker: Tracker;

  /** Starts a new measure of a problem, such as the count of one statement. */
  readonly #begin: (key: string) => Promise<void>;

  constructor(file: Database, tracker: Tracker, begin: (key: string) => Promise<void>) {
    this.#file = file;
    this.#tracker = tracker;
    this.#begin = begin;
    file.exec(table);
    new PanelSchema(file).migrate('ticket-observation', 2, () => {
      file.exec(`CREATE TABLE IF NOT EXISTS ticket_observation (
        key TEXT PRIMARY KEY, available INTEGER NOT NULL, observedAt INTEGER,
        present INTEGER NOT NULL, validSince INTEGER, healthySince INTEGER
      ) WITHOUT ROWID`);
      file.query<Row, []>('SELECT * FROM ticket').all().forEach((row) => {
        this.#registerFamily(row.key, JSON.parse(row.body) as Problem);
      });
    });
  }

  #registerFamily(key: string, problem: Problem): Problem['family'] {
    const family = ProblemFamilyResolver.read(problem);
    if (family && family !== problem.family) {
      this.#set(key, { body: JSON.stringify({ ...problem, family }) });
      // Inferred coverage never inherits a clock accumulated before its family was known.
      this.#file.query(`UPDATE ticket_observation SET available=0,validSince=NULL,
        healthySince=NULL WHERE key=?`).run(key);
    }
    return family;
  }

  static #members(problem: Problem): readonly string[] | null {
    const ledger = problem.aggregate;
    if (!problem.key.startsWith('rest:') || ledger?.complete !== true
      || !Array.isArray(ledger.members) || ledger.members.length === 0
      || ledger.members.some((key) => typeof key !== 'string' || key.length === 0
        || key.length > 2000 || key.startsWith('rest:'))) return null;
    return [...new Set(ledger.members)];
  }

  #observation(key: string): Observation | null {
    return this.#file.query<Observation, [string]>(
      'SELECT * FROM ticket_observation WHERE key = ?',
    ).get(key);
  }

  static #current(observation: Observation, now: number): boolean {
    return observation.available === 1 && observation.observedAt !== null
      && now >= observation.observedAt && now - observation.observedAt <= goneMs;
  }

  /** Missing families pause their own clock; another family's valid sample cannot clear them. */
  observe(sample: ProblemSample): void {
    if (!Number.isSafeInteger(sample.at) || sample.at < 0) throw new Error('Invalid observation time.');
    const covered = new Set(sample.observed);
    if (sample.problems.some(({ family }) => family === undefined || !covered.has(family))) {
      throw new Error('A problem must belong to an observed family.');
    }
    this.#file.transaction(() => {
      const incoming = new Map(sample.problems.map((problem) => [problem.key, problem]));
      const existing = this.#file.query<Row, []>('SELECT * FROM ticket').all();
      const rows = new Map(existing.map((row) => [row.key, row]));
      const definitions = new Map<string, Problem>();
      existing.forEach(({ key, body }) => definitions.set(key, JSON.parse(body) as Problem));
      definitions.forEach((problem, key) => { this.#registerFamily(key, problem); });
      const aliases = new Map<string, string>();
      definitions.forEach((problem, key) => {
        const identity = ProblemFamilyResolver.identity(problem);
        if (identity && identity !== key && !rows.has(identity) && !aliases.has(identity)) {
          aliases.set(identity, key);
        }
      });
      const normalized = sample.problems.map((problem) => {
        const key = aliases.get(problem.key) ?? problem.key;
        return { ...definitions.get(key), ...problem, key };
      });
      const keys = new Set(rows.keys());
      normalized.forEach(({ key }) => keys.add(key));
      const presentCause = (key: string): boolean => {
        if (incoming.has(key)) return true;
        const definition = definitions.get(key);
        const identity = definition ? ProblemFamilyResolver.identity(definition) : undefined;
        return identity !== undefined && incoming.has(identity);
      };
      keys.forEach((key) => {
        const row = rows.get(key);
        const previous = this.#observation(key);
        const stored = definitions.get(key);
        const family = incoming.get(key)?.family
          ?? (stored ? ProblemFamilyResolver.read(stored) : undefined);
        const members = stored ? Tickets.#members(stored) : null;
        const memberFamilies = members?.map((member) => {
          const definition = incoming.get(member) ?? definitions.get(member);
          return definition ? ProblemFamilyResolver.read(definition) : undefined;
        });
        const available = members !== null
          ? memberFamilies?.every((known) => known !== undefined && covered.has(known)) === true
          : family !== undefined && covered.has(family);
        const present = members?.some(presentCause) ?? presentCause(key);
        const continuous = previous !== null && Tickets.#current(previous, sample.at);
        const resumedAt = continuous ? previous.validSince ?? sample.at : sample.at;
        const validSince = available ? resumedAt : null;
        let healthySince: number | null = null;
        if (available && !present) {
          healthySince = continuous && previous.present === 0
            ? previous.healthySince ?? sample.at : sample.at;
        }
        const lastPresent = previous?.present ?? (row?.state === 'solved' || row?.state === 'muted' ? 0 : 1);
        this.#file.query(`INSERT INTO ticket_observation VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET available=excluded.available, observedAt=excluded.observedAt,
          present=excluded.present, validSince=excluded.validSince, healthySince=excluded.healthySince`)
          .run(
            key,
            available ? 1 : 0,
            available ? sample.at : previous?.observedAt ?? null,
            available || present ? Number(present) : lastPresent,
            validSince,
            healthySince,
          );
      });
      this.see(normalized, sample.at);
    })();
  }

  /** Since when a problem counts: what is older belongs to before its correction. */
  since = (key: string): number => {
    const row = this.#row(key) ?? this.#rows('checking', 'solved').find((candidate) => (
      ProblemFamilyResolver.identity(JSON.parse(candidate.body) as Problem) === key));
    return row && (row.state === 'checking' || row.state === 'solved') ? (row.completedAt ?? 0) : 0;
  };

  #row(key: string): Row | null {
    return this.#file.query<Row, [string]>('SELECT * FROM ticket WHERE key = ?').get(key);
  }

  #rows(...states: TicketState[]): Row[] {
    return this.#file
      .query<Row, string[]>(
      `SELECT * FROM ticket WHERE state IN (${states.map(() => '?').join(', ')}) ORDER BY firstAt`,
    )
      .all(...states);
  }

  #set(key: string, values: Partial<Omit<Row, 'key'>>): void {
    const names = Object.keys(values);
    this.#file
      .query(`UPDATE ticket SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE key = ?`)
      .run(...(Object.values(values) as (string | number | null)[]), key);
  }

  /** Records what is wrong now. It is quick and calls nobody. */
  see(problems: readonly Problem[], now: number): void {
    this.#file.transaction(() => {
      problems.forEach((problem) => {
        const row = this.#row(problem.key);
        const body = JSON.stringify(problem);
        if (row === null) {
          this.#file
            .query(
              "INSERT INTO ticket VALUES (?, ?, 'seen', ?, ?, 0, NULL, NULL, NULL, NULL, NULL, 0, '', 0)",
            )
            .run(problem.key, body, now, now);
          return;
        }
        const observation = this.#observation(problem.key);
        const unknownGap = observation?.validSince !== null
          && observation?.validSince !== undefined && observation.validSince > row.lastAt;
        const back = now - row.lastAt > goneMs && !unknownGap;
        if (row.state === 'solved' || (row.state === 'seen' && back)) {
          this.#set(problem.key, {
            body,
            state: 'seen',
            firstAt: now,
            lastAt: now,
            returns: row.state === 'seen' ? row.returns + 1 : 0,
          });
          return;
        }
        this.#set(problem.key, { body, lastAt: now });
      });
      this.#rows('seen').forEach((row) => {
        const { key } = row;
        const observation = this.#observation(key);
        if (observation && !Tickets.#current(observation, now)) return;
        const start = Math.max(row.firstAt, observation?.validSince ?? 0);
        const lasts = now - row.lastAt <= goneMs && now - start >= lastsMs;
        if (lasts || row.returns >= 2) {
          this.#set(key, { state: 'waiting', returns: 0 });
        } else if (now - row.lastAt > 60 * minute) {
          this.#file.query('DELETE FROM ticket WHERE key = ?').run(key);
        }
      });
      this.#file
        .query("DELETE FROM ticket WHERE state IN ('solved', 'muted') AND lastAt < ?")
        .run(now - 180 * day);
      this.#file.exec('DELETE FROM ticket_observation WHERE key NOT IN (SELECT key FROM ticket)');
    })();
  }

  /** Talks to Linear. What fails waits for the next time. */
  async follow(now: number, releaseSince: number | null): Promise<void> {
    await this.#send(now);
    await this.#ask(now);
    await this.#rows('checking').reduce(async (former, row) => {
      await former;
      await this.#check(row, now, releaseSince);
    }, Promise.resolve());
  }

  async #send(now: number): Promise<void> {
    const sent = () => this.#file
      .query<{ count: number }, [number]>('SELECT count(*) AS count FROM ticket WHERE sent > ?')
      .get(now - day)!.count;
    await this.#rows('waiting').reduce(async (former, row) => {
      await former;
      const observation = this.#observation(row.key);
      if (observation && !Tickets.#current(observation, now)) return;
      const problem = JSON.parse(row.body) as Problem;
      if (row.issue !== null && row.identifier !== null) {
        // It was solved once, so the same issue tells that it came back.
        await this.#tracker.reopen(
          row.issue,
          publicText(
            `The problem came back.\n\n${problem.issue.evidence.map((each) => `- ${each}`).join('\n')}`,
          ),
        );
        this.#set(row.key, {
          state: 'open',
          reopened: row.reopened + 1,
          completedAt: null,
          note: 'Voltou depois de resolvido.',
        });
        return;
      }
      if (sent() >= mostEachDay) {
        await this.#rest(row, problem, now);
        return;
      }
      // The identifier is made here, so an answer that was lost never makes a second issue.
      const id = row.issue ?? randomUUID();
      this.#set(row.key, { issue: id });
      const issue = await this.#tracker.open({
        id,
        title: publicText(problem.issue.title).slice(0, 200),
        description: describe(problem, row.firstAt),
      });
      this.#set(row.key, {
        state: 'open',
        issue: issue.id,
        identifier: issue.identifier,
        url: issue.url,
        openedAt: now,
        sent: now,
        note: '',
      });
    }, Promise.resolve());
  }

  /** The eleventh problem of a day, and the next ones, share one issue (AC-012.1). */
  async #rest(row: Row, problem: Problem, now: number): Promise<void> {
    const key = `${restKey}:${new Date(now).toISOString().slice(0, 10)}`;
    let rest = this.#row(key);
    if (rest === null) {
      const issue = await this.#tracker.open({
        id: randomUUID(),
        title: 'More problems of the server than one day should have',
        description:
          'The panel opens at most ten issues in a day. The others of today are in the comments. Many problems at once often have one cause.',
      });
      this.#file
        .query("INSERT INTO ticket VALUES (?, ?, 'open', ?, ?, 0, ?, ?, ?, ?, NULL, 0, '', 0)")
        .run(
          key,
          JSON.stringify({
            key,
            aggregate: { members: [row.key], complete: true },
            text: 'Mais de dez problemas em um dia: os outros estão neste ticket.',
            fix: 'Muitos problemas juntos costumam ter uma causa só.',
            screen: 'problemas',
            issue: {
              title: '',
              evidence: [],
              where: '',
              check: '',
            },
          } satisfies Problem),
          now,
          now,
          issue.id,
          issue.identifier,
          issue.url,
          now,
        );
      rest = this.#row(key)!;
    }
    const definition = JSON.parse(rest.body) as Problem;
    const members = Tickets.#members(definition);
    if (members && !members.includes(row.key)) {
      this.#set(key, {
        body: JSON.stringify({
          ...definition, aggregate: { members: [...members, row.key], complete: true },
        } satisfies Problem),
        ...(rest.state === 'solved' ? {
          state: 'checking',
          completedAt: now,
          note: 'Nova causa acrescentada. Medição reiniciada.',
        } : {}),
      });
      this.#file.query(`UPDATE ticket_observation SET available=0,present=1,
        validSince=NULL,healthySince=NULL WHERE key=?`).run(key);
    }
    await this.#tracker.comment(
      rest.issue!,
      publicText(
        `**${problem.issue.title}**\n\n${problem.issue.evidence.map((each) => `- ${each}`).join('\n')}`,
      ),
    );
    this.#set(row.key, {
      state: 'open',
      issue: rest.issue,
      identifier: rest.identifier,
      url: rest.url,
      openedAt: now,
      note: 'Está no ticket dos demais problemas do dia.',
    });
  }

  async #ask(now: number): Promise<void> {
    const rows = this.#rows('open', 'started');
    if (rows.length === 0) {
      return;
    }
    const states = new Map(
      (await this.#tracker.states([...new Set(rows.map(({ issue }) => issue!))])).map((state) => [
        state.id,
        state,
      ]),
    );
    await rows.reduce(async (former, row) => {
      await former;
      const state = states.get(row.issue!);
      if (state?.type === 'completed') {
        this.#set(row.key, { state: 'checking', completedAt: state.at ?? now, note: '' });
        await this.#begin(row.key);
      } else if (state?.type === 'canceled') {
        this.#set(row.key, { state: 'muted', note: 'Cancelado no Linear.' });
      } else if (state) {
        this.#set(row.key, { state: state.type === 'started' ? 'started' : 'open' });
      }
    }, Promise.resolve());
  }

  async #check(row: Row, now: number, releaseSince: number | null): Promise<void> {
    const problem = JSON.parse(row.body) as Problem;
    const observation = this.#observation(row.key);
    if (observation && !Tickets.#current(observation, now)) {
      const note = row.key.startsWith('rest:') && Tickets.#members(problem) === null
        ? 'A medição deste agregado legado está pausada: a lista completa de causas não foi registrada.'
        : 'A medição está pausada: a evidência necessária não está disponível.';
      this.#set(row.key, { note });
      return;
    }
    const completed = row.completedAt ?? now;
    const released = releaseSince !== null && releaseSince > (row.openedAt ?? 0);
    // The measure starts with the version that has the correction.
    const start = Math.max(completed, released ? releaseSince : 0, observation?.validSince ?? 0);
    if (now - start < checkMs) {
      return;
    }
    const present = observation ? observation.present === 1 : now - row.lastAt <= goneMs;
    if (!present) {
      if (observation && (observation.healthySince === null
        || now - Math.max(start, observation.healthySince) < checkMs)) return;
      if (!row.key.startsWith(restKey)) {
        await this.#tracker.comment(
          row.issue!,
          `The panel measured again for ten minutes, and the problem is gone.${released ? ' The version with the correction is in use.' : ''}`,
        );
      }
      this.#set(row.key, { state: 'solved', note: 'Medido de novo: resolvido.' });
      return;
    }
    // A correction that did not reach the server yet has one day to do it.
    if (!released && now - completed < day) {
      this.#set(row.key, { note: 'Concluído, à espera da versão com a correção.' });
      return;
    }
    await this.#tracker.reopen(
      row.issue!,
      publicText(
        `The panel measured again, and the problem goes on.\n\n${problem.issue.evidence.map((each) => `- ${each}`).join('\n')}`,
      ),
    );
    this.#set(row.key, {
      state: 'open',
      completedAt: null,
      reopened: row.reopened + 1,
      openedAt: now,
      note: 'Medido de novo: continua. Ticket reaberto.',
    });
  }

  static #view(row: Row, now: number, observation: Observation | null): TicketView {
    const {
      text, fix, screen, target,
    } = JSON.parse(row.body) as Problem;
    const {
      key, state, firstAt, lastAt, identifier, url, completedAt, reopened, note,
    } = row;
    return {
      key,
      text,
      fix,
      screen,
      target: EvidenceLocation.read(target),
      state,
      firstAt,
      lastAt,
      present: observation ? observation.present === 1 : now - lastAt <= goneMs,
      identifier,
      url,
      completedAt,
      reopened,
      note,
      ...(observation ? {
        observation: {
          state: Tickets.#current(observation, now) ? 'current' as const : 'unavailable' as const,
          at: observation.observedAt,
          healthySince: observation.healthySince,
        },
      } : {}),
    };
  }

  /** The last retained occurrence of every cause. Old transitions were never stored. */
  history(from: number, to: number, before: string | null): TicketHistoryView {
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from) {
      throw new Error('Período de histórico inválido.');
    }
    let cursor: { at: number; key: string } | null = null;
    if (before !== null) {
      let parsed: unknown;
      try { parsed = JSON.parse(before); } catch { throw new Error('Cursor de histórico inválido.'); }
      if (!Array.isArray(parsed) || parsed.length !== 2 || !Number.isSafeInteger(parsed[0])
        || parsed[0] < 0 || typeof parsed[1] !== 'string' || parsed[1].length > 2000) {
        throw new Error('Cursor de histórico inválido.');
      }
      if (DelegationPath.identity(parsed[1]) !== parsed[1]) {
        // Rekeying changes equal-time ordering. Guessing a replacement cursor can omit history.
        throw new Error('O histórico foi atualizado para proteger dados. Volte à primeira página da consulta.');
      }
      cursor = { at: parsed[0] as number, key: parsed[1] };
    }
    const where = 'lastAt >= ? AND firstAt < ?';
    const values: (number | string)[] = [from, to];
    if (cursor) values.push(cursor.at, cursor.at, cursor.key);
    type Binding = number | string;
    const rows = this.#file.query<Row, Binding[]>(`SELECT * FROM ticket WHERE ${where}
      ${cursor ? 'AND (firstAt < ? OR (firstAt = ? AND key < ?))' : ''}
      ORDER BY firstAt DESC, key DESC LIMIT 51`).all(...values);
    const count = this.#file.query<{ total: number }, [number, number]>(
      `SELECT COUNT(*) AS total FROM ticket WHERE ${where}`,
    ).get(from, to)!.total;
    type Coverage = { from: number | null; to: number | null; retained: number };
    const coverage = this.#file.query<Coverage, []>(
      'SELECT MIN(firstAt) AS "from", MAX(lastAt) AS "to", COUNT(*) AS retained FROM ticket',
    ).get()!;
    const page = rows.slice(0, 50);
    const last = page.at(-1);
    return {
      rows: page.map((row) => Tickets.#view(row, Date.now(), this.#observation(row.key))),
      total: count,
      more: rows.length > 50,
      next: rows.length > 50 && last ? JSON.stringify([last.firstAt, last.key]) : null,
      coverage: { ...coverage, transitions: false },
    };
  }

  view(now: number): TicketView[] {
    return this.#file
      .query<Row, [number]>(
      `SELECT * FROM ticket WHERE state NOT IN ('solved', 'muted')
        OR COALESCE(completedAt,lastAt) > ? ORDER BY firstAt DESC`,
    )
      .all(now - 7 * day)
      .map((row) => Tickets.#view(row, now, this.#observation(row.key)));
  }
}
