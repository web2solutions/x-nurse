import { timingSafeEqual } from 'node:crypto';
import type {
  ExchangeRate, HourlyRateRefresh, JobStatus, OperationsDesk, OperatorSignIn, ScheduledRun,
  SiteRefresh,
} from '@x-nurse/application';
import type { PostgresJobRuns } from '@x-nurse/adapters';
import { manualRateSchema } from '@x-nurse/contracts';
import { answer, asOperator, fail } from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const iso = (value: Date | null) => (value === null ? null : value.toISOString());

const run = (entry: ScheduledRun) => ({
  ...entry, startedAt: entry.startedAt.toISOString(), finishedAt: iso(entry.finishedAt),
});

const rate = (entry: ExchangeRate) => ({
  ...entry,
  effectiveHour: entry.effectiveHour.toISOString(),
  recordedAt: entry.recordedAt.toISOString(),
});

const rates = (value: { current: ExchangeRate | null; history: ExchangeRate[] }) => ({
  current: value.current === null ? null : rate(value.current),
  history: value.history.map(rate),
});

const jobs = (value: { jobs: JobStatus[] }) => value.jobs.map((entry) => ({
  job: entry.job,
  last: entry.last === null ? null : run(entry.last),
  recent: entry.recent.map(run),
}));

/** Scheduled work and exchange rate routes for the super admin (003/FR-019, FR-020). */
export default class OperationsController {
  readonly #desk: OperationsDesk;

  readonly #operators: OperatorSignIn;

  readonly #site: {
    refresh: SiteRefresh;
    jobRuns: PostgresJobRuns;
    jobSecret: string;
    clock: { now(): Date };
    ids: { next(): string };
  };

  readonly #rates: HourlyRateRefresh;

  constructor(
    desk: OperationsDesk,
    operators: OperatorSignIn,
    site: {
      refresh: SiteRefresh;
      jobRuns: PostgresJobRuns;
      jobSecret: string;
      clock: { now(): Date };
      ids: { next(): string };
    },
    hourlyRates: HourlyRateRefresh,
  ) {
    this.#desk = desk;
    this.#operators = operators;
    this.#site = site;
    this.#rates = hourlyRates;
  }

  /** GET /v1/admin/jobs */
  jobs(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.jobs(operator),
      (value) => ({ jobs: jobs(value) }),
    ));
  }

  /** GET /v1/admin/site-refresh — the pending state the editor screens poll (003/FR-029). */
  siteRefreshStatus(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async () => {
      const overview = await this.#site.refresh.overview();
      return {
        status: 200,
        body: {
          pending: overview.pending.length,
          scopes: overview.pending.map((item) => item.scope),
          lastSucceededAt: overview.latest?.status === 'succeeded'
            ? (overview.latest.succeededAt ?? overview.latest.updatedAt).toISOString()
            : null,
        },
      };
    });
  }

  /** POST /v1/jobs/site-refresh — the retry sweep pg_cron calls every minute; the job secret
   * authorizes it, never a member or operator token (002/FR-024). */
  async sweepSiteRefresh(request: ApiRequest): Promise<ApiResponse> {
    if (!OperationsController.#jobAuthorized(request, this.#site.jobSecret)) {
      return fail(401, 'session_ended');
    }
    const startedAt = this.#site.clock.now();
    const { affected, failures } = await this.#site.refresh.sweep();
    await this.#site.jobRuns.record({
      id: this.#site.ids.next(),
      job: 'site-refresh',
      startedAt,
      finishedAt: this.#site.clock.now(),
      affected,
      failures,
      status: failures > 0 ? 'partial' : 'succeeded',
    });
    return { status: 200, body: { affected, failures } };
  }

  /** POST /v1/jobs/exchange-rate — the hourly PTAX refresh pg_cron calls; the job secret
   * authorizes it (002/FR-012). A source failure keeps the last rate and records the run as
   * partial, so the Rotinas screen shows the failed hour. */
  async refreshExchangeRate(request: ApiRequest): Promise<ApiResponse> {
    if (!OperationsController.#jobAuthorized(request, this.#site.jobSecret)) {
      return fail(401, 'session_ended');
    }
    const startedAt = this.#site.clock.now();
    const { affected, failures } = await this.#rates.run();
    await this.#site.jobRuns.record({
      id: this.#site.ids.next(),
      job: 'exchange-rate',
      startedAt,
      finishedAt: this.#site.clock.now(),
      affected,
      failures,
      status: failures > 0 ? 'partial' : 'succeeded',
    });
    return { status: 200, body: { affected, failures } };
  }

  /** The job routes authenticate the shared job secret only, never a user token. */
  static #jobAuthorized(request: ApiRequest, jobSecret: string): boolean {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const expected = Buffer.from(jobSecret);
    const actual = Buffer.from(token);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  /** POST /v1/admin/jobs/:job/rerun */
  rerun(request: ApiRequest): Promise<ApiResponse> {
    const name = request.params?.job ?? '';
    if (!/^[a-z][a-z0-9-]{1,63}$/u.test(name)) {
      return Promise.resolve(fail(404, 'not_found'));
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.rerun(operator, name),
      (value) => ({ jobs: jobs(value), run: run(value.run) }),
    ));
  }

  /** GET /v1/admin/exchange-rates */
  rates(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.rates(operator),
      rates,
    ));
  }

  /** POST /v1/admin/exchange-rates */
  setManualRate(request: ApiRequest): Promise<ApiResponse> {
    const parsed = manualRateSchema.safeParse(request.body);
    if (!parsed.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.setManualRate(operator, parsed.data),
      rates,
    ));
  }
}
