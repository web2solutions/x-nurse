import type {
  ExchangeRate, JobStatus, OperationsDesk, OperatorSignIn, ScheduledRun,
} from '@x-nurse/application';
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

  constructor(desk: OperationsDesk, operators: OperatorSignIn) {
    this.#desk = desk;
    this.#operators = operators;
  }

  /** GET /v1/admin/jobs */
  jobs(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.jobs(operator),
      (value) => ({ jobs: jobs(value) }),
    ));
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
