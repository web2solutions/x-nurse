import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

export type RunStatus = 'running' | 'succeeded' | 'partial' | 'failed';

export type ScheduledRun = {
  id: string;
  job: string;
  status: RunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  affected: number;
  failures: number;
  error: string | null;
  triggeredByEmail: string | null;
};

export type JobStatus = { job: string; last: ScheduledRun | null; recent: ScheduledRun[] };

export type ExchangeRate = {
  effectiveHour: Date;
  source: 'automatic' | 'manual';
  rate: number;
  reason: string | null;
  recordedAt: Date;
};

export interface OperationsStore {
  /** The latest runs of each job, newest first. */
  runs(jobs: readonly string[], perJob: number): Promise<ScheduledRun[]>;
  start(run: { id: string; job: string; at: Date; by: string }): Promise<void>;
  finish(id: string, result: {
    at: Date; status: RunStatus; affected: number; failures: number; error: string | null;
  }): Promise<void>;
  /** Rates of the last hours, newest first; both sources of an hour are listed. */
  rates(limit: number): Promise<ExchangeRate[]>;
  /** Records the manual rate of an hour; a second manual rate of that hour replaces it. */
  saveManualRate(rate: {
    effectiveHour: Date; rate: number; reason: string; at: Date;
  }): Promise<void>;
  /** Records the automatic rate of an hour; a second automatic rate of that hour replaces it. */
  saveAutomaticRate(rate: {
    effectiveHour: Date; rate: number; at: Date;
  }): Promise<void>;
}

/** A job the backoffice may run again: its name and the work it does. */
export type RunnableJob = {
  name: string;
  run(): Promise<{ affected: number; failures: number }>;
};

export type OperationsResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

const staleMs = 60 * 60 * 1000;

/**
 * Scheduled work and the exchange rate for the super admin (003/FR-019, FR-020, AC-019.1;
 * decision 0019 items 7 and 11). A run with no end after an hour reads as failed. A re-run is
 * recorded like any run, with the operator who asked for it. A manual rate needs a reason and
 * wins over the automatic rate of the same hour.
 */
export default class OperationsDesk {
  readonly #store: OperationsStore;

  readonly #jobs: readonly RunnableJob[];

  readonly #ids: { next(): string };

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  readonly #report: ((error: unknown) => void) | undefined;

  constructor(ports: {
    store: OperationsStore;
    jobs: readonly RunnableJob[];
    ids: { next(): string };
    clock: { now(): Date };
    saveAudit: (row: AuditRow) => Promise<void>;
    /** Keeps the error of a job, which the operator reads only as a failed run (038/FR-003). */
    report?: (error: unknown) => void;
  }) {
    this.#report = ports.report;
    this.#store = ports.store;
    this.#jobs = ports.jobs;
    this.#ids = ports.ids;
    this.#clock = ports.clock;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async jobs(operator: OperatorContext): Promise<OperationsResult<{ jobs: JobStatus[] }>> {
    if (!await this.#allowed(operator, 'jobs')) {
      return { status: 'denied' };
    }
    return { status: 'ok', jobs: await this.#statuses() };
  }

  async rerun(
    operator: OperatorContext,
    name: string,
  ): Promise<OperationsResult<{ jobs: JobStatus[]; run: ScheduledRun }>> {
    const job = this.#jobs.find((entry) => entry.name === name);
    if (!job) {
      return { status: 'not_found' };
    }
    if (!await this.#allowed(operator, `job:${name}:rerun`)) {
      return { status: 'denied' };
    }
    const id = this.#ids.next();
    await this.#store.start({
      id, job: name, at: this.#clock.now(), by: operator.operatorId,
    });
    try {
      const { affected, failures } = await job.run();
      await this.#store.finish(id, {
        at: this.#clock.now(),
        status: failures > 0 ? 'partial' : 'succeeded',
        affected,
        failures,
        error: null,
      });
    } catch (error) {
      this.#report?.(error);
      await this.#store.finish(id, {
        at: this.#clock.now(),
        status: 'failed',
        affected: 0,
        failures: 1,
        error: (error instanceof Error ? error.message : 'unknown error').slice(0, 500),
      });
    }
    const jobs = await this.#statuses();
    const run = jobs.flatMap((entry) => entry.recent).find((entry) => entry.id === id)!;
    return { status: 'ok', jobs, run };
  }

  async rates(operator: OperatorContext): Promise<OperationsResult<{
    current: ExchangeRate | null; history: ExchangeRate[];
  }>> {
    if (!await this.#allowed(operator, 'rates')) {
      return { status: 'denied' };
    }
    return { status: 'ok', ...await this.#rates() };
  }

  async setManualRate(
    operator: OperatorContext,
    input: { rate: number; reason: string },
  ): Promise<OperationsResult<{ current: ExchangeRate | null; history: ExchangeRate[] }>> {
    const fields: string[] = [];
    if (!Number.isFinite(input.rate) || input.rate <= 0 || input.rate >= 1000) {
      fields.push('rate');
    }
    const reason = input.reason.trim();
    if (reason.length < 10 || reason.length > 500) {
      fields.push('reason');
    }
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const now = this.#clock.now();
    const effectiveHour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
    const allowed = await this.#allowed(
      operator,
      `rate:${effectiveHour.toISOString()}:manual`,
      reason,
    );
    if (!allowed) {
      return { status: 'denied' };
    }
    await this.#store.saveManualRate({
      effectiveHour, rate: Math.round(input.rate * 1_000_000) / 1_000_000, reason, at: now,
    });
    return { status: 'ok', ...await this.#rates() };
  }

  async #statuses(): Promise<JobStatus[]> {
    const runs = (await this.#store.runs(this.#jobs.map((job) => job.name), 10))
      .map((run) => this.#read(run));
    return this.#jobs.map(({ name }) => {
      const recent = runs.filter((run) => run.job === name);
      return { job: name, last: recent[0] ?? null, recent };
    });
  }

  async #rates(): Promise<{ current: ExchangeRate | null; history: ExchangeRate[] }> {
    const history = await this.#store.rates(48);
    const newest = history[0]?.effectiveHour.getTime();
    const sameHour = history.filter((rate) => rate.effectiveHour.getTime() === newest);
    const current = sameHour.find((rate) => rate.source === 'manual') ?? sameHour[0] ?? null;
    return { current, history };
  }

  /** A run still open an hour after it started is read as failed (decision 0019 item 11). */
  #read(run: ScheduledRun): ScheduledRun {
    if (run.status === 'running' && this.#clock.now().getTime() - run.startedAt.getTime() > staleMs) {
      return { ...run, status: 'failed', error: run.error ?? 'Sem término depois de uma hora.' };
    }
    return run;
  }

  async #allowed(
    operator: OperatorContext,
    target: string,
    justification: string | null = null,
  ): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'operations:write',
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
      justification,
    });
    return result.status === 'accepted';
  }
}
