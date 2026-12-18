import type { Sequelize } from 'sequelize';
import {
  accountTimeZone,
  PostgresExerciseCatalogStore,
  PostgresRoutineStore,
  PostgresSessionStore,
  PostgresWeightStore,
} from '@x-nurse/adapters';
import {
  PersonalTrainer,
  localDayIn,
  type Clock,
  type IdSource,
  type PlanActionResult,
  type PlanSummary,
  type RoutineRecord,
  type TrainerPlanResult,
} from '@x-nurse/application';
import {
  alternativesQuerySchema,
  periodQuerySchema,
  planAnswersSchema,
  planLineChangeSchema,
  planSaveSchema,
  weekdaysInputSchema,
} from '@x-nurse/contracts';
import { uuidPattern } from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

const fields = (issues: { path: PropertyKey[] }[]): string[] => [
  ...new Set(issues.map((issue) => issue.path.map(String).join('.'))),
];

export type TrainerControllerDeps = {
  sequelize: Sequelize;
  clock: Clock;
  ids: IdSource;
  accountOf: (token: string) => string | null;
};

/**
 * Personal trainer routes (spec 016) under /v1/app/training, scoped to the caller's account.
 * The plan is rebuilt on the server from the answers; the client sends no exercise names.
 */
export default class TrainerController {
  readonly #deps: TrainerControllerDeps;

  constructor(deps: TrainerControllerDeps) {
    this.#deps = deps;
  }

  async catalog(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer) => ok({ exercises: await trainer.catalog() }));
  }

  async preview(request: ApiRequest): Promise<ApiResponse> {
    const input = planAnswersSchema.safeParse(request.body);
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer) => ok({
      days: await trainer.preview(input.data),
    }));
  }

  async alternatives(request: ApiRequest): Promise<ApiResponse> {
    const input = alternativesQuerySchema.safeParse({
      slug: request.query.get('slug'), equipment: request.query.get('equipment'),
    });
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer) => ok({
      slugs: await trainer.alternatives(input.data.slug, input.data.equipment),
    }));
  }

  async plan(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer, memberId) => {
      const routine = await trainer.plan(memberId);
      return ok({ plan: routine ? TrainerController.#plan(routine) : null });
    });
  }

  async savePlan(request: ApiRequest): Promise<ApiResponse> {
    const input = planSaveSchema.safeParse(request.body);
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer, memberId) => TrainerController.#result(
      await trainer.savePlan(memberId, input.data.answers, input.data.swaps),
      201,
    ));
  }

  async changeLine(request: ApiRequest): Promise<ApiResponse> {
    const input = planLineChangeSchema.safeParse(request.body);
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer, memberId) => TrainerController.#result(
      await trainer.changeLine(memberId, request.params?.id ?? '', input.data),
    ));
  }

  /** Meus planos (016/FR-020). */
  async plans(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer, memberId) => ok({
      plans: (await trainer.plans(memberId)).map(TrainerController.#summary),
    }));
  }

  /** One plan's statistics (016/FR-021). */
  async planStats(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer, memberId) => {
      const stats = await trainer.planStats(memberId, request.params?.id ?? '');
      if (!stats) return fail(404, 'not_found');
      return ok({ ...stats, plan: TrainerController.#summary(stats.plan) });
    });
  }

  async activatePlan(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer, memberId) => TrainerController.#action(
      await trainer.activate(memberId, request.params?.id ?? ''),
    ));
  }

  async archivePlan(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer, memberId) => TrainerController.#action(
      await trainer.archive(memberId, request.params?.id ?? ''),
    ));
  }

  async planWeekdays(request: ApiRequest): Promise<ApiResponse> {
    const input = weekdaysInputSchema.safeParse(request.body);
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer, memberId) => TrainerController.#action(
      await trainer.setWeekdays(memberId, request.params?.id ?? '', input.data.weekdays),
    ));
  }

  async today(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (trainer, memberId) => ok(await trainer.today(memberId)));
  }

  async evolution(request: ApiRequest): Promise<ApiResponse> {
    const input = periodQuerySchema.safeParse({ weeks: request.query.get('weeks') ?? '12' });
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer, memberId) => ok(
      await trainer.evolution(memberId, input.data.weeks),
    ));
  }

  async performance(request: ApiRequest): Promise<ApiResponse> {
    const input = periodQuerySchema.safeParse({ weeks: request.query.get('weeks') ?? '12' });
    if (!input.success) return fail(400, 'validation_failed', fields(input.error.issues));
    return this.#member(request, async (trainer, memberId) => ok({
      facts: await trainer.performance(memberId, input.data.weeks),
    }));
  }

  async #member(
    request: ApiRequest,
    work: (trainer: PersonalTrainer, memberId: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const memberId = token ? this.#deps.accountOf(token) : null;
    if (!memberId) return fail(401, 'session_ended');
    // A plan or line route with an id that is not a UUID names nothing: 404, not a SQL error.
    if (request.params?.id !== undefined && !uuidPattern.test(request.params.id)) {
      return fail(404, 'not_found');
    }
    const { sequelize, clock, ids } = this.#deps;
    const timeZone = await accountTimeZone(sequelize, memberId);
    const trainer = new PersonalTrainer({
      catalog: new PostgresExerciseCatalogStore(sequelize),
      routines: new PostgresRoutineStore(sequelize),
      sessions: new PostgresSessionStore(sequelize, memberId),
      weights: new PostgresWeightStore(sequelize),
      clock,
      ids,
      localDay: localDayIn(timeZone),
    });
    return work(trainer, memberId);
  }

  static #summary(summary: PlanSummary): unknown {
    return {
      ...summary,
      createdAt: summary.createdAt.toISOString(),
      archivedAt: summary.archivedAt?.toISOString() ?? null,
    };
  }

  static #action(result: PlanActionResult): ApiResponse {
    if (result.status === 'ok') return { status: 204, body: null };
    if (result.status === 'not_found') return fail(404, 'not_found');
    return fail(400, 'validation_failed', result.fields);
  }

  static #plan(routine: RoutineRecord): unknown {
    const { plan, ...rest } = routine;
    return {
      ...rest,
      origin: routine.origin ?? 'own',
      weekdays: PersonalTrainer.weekdaysOf(routine),
      archivedAt: routine.archivedAt?.toISOString() ?? null,
      createdAt: routine.createdAt.toISOString(),
      answers: plan ? {
        goal: plan.goal,
        daysPerWeek: plan.daysPerWeek,
        sessionMinutes: plan.sessionMinutes,
        equipment: plan.equipment,
        level: plan.level,
      } : null,
    };
  }

  static #result(result: TrainerPlanResult, status = 200): ApiResponse {
    if (result.status === 'ok') return ok({ plan: TrainerController.#plan(result.value) }, status);
    if (result.status === 'not_found') return fail(404, 'not_found');
    return fail(400, 'validation_failed', result.fields);
  }
}
