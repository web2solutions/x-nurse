import { timingSafeEqual } from 'node:crypto';
import type { Sequelize } from 'sequelize';
import {
  accountTimeZone,
  PostgresExerciseStore,
  PostgresFeedStore,
  PostgresJobRuns,
  PostgresLaunchStore,
  PostgresPreferencesStore,
  PostgresProgramStore,
  PostgresRoutineStore,
  PostgresSessionStore,
  PostgresWeightStore,
  withAccount,
  type PostgresOperatorStore,
} from '@x-nurse/adapters';
import {
  BackofficeTraining,
  LaunchSwitch,
  PublicTrainingPages,
  StartProgram,
  SuggestionBox,
  TrainingFeed,
  TrainingInsights,
  TrainingPreferences,
  TrainingPrivacy,
  TrainingSessions,
  TrainingWeight,
  localDayIn,
  type AttemptLimits,
  type Clock,
  type CommentRecord,
  type FollowRecord,
  type IdSource,
  type OperatorSignIn,
  type PasswordHasher,
  type PostRecord,
  type ProgramRecord,
  type RoutineRecord,
  type SessionResult,
  type SetResult,
  type TrainingSessionRecord,
  type OperatorContext,
} from '@x-nurse/application';
import {
  commentInputSchema,
  confirmFieldsSchema,
  exercisePatchSchema,
  followAnswerSchema,
  followRequestSchema,
  launchInputSchema,
  openDraftSchema,
  preferencesInputSchema,
  programPatchSchema,
  publishPostSchema,
  reactionInputSchema,
  routineInputSchema,
  setInputSchema,
  shareInputSchema,
  suggestionActionSchema,
  weightLogSchema,
} from '@x-nurse/contracts';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

type AuditSink = ConstructorParameters<typeof BackofficeTraining>[3];

/** Everything the training routes need, wired once by the composition root. */
export type TrainingControllerDeps = {
  sequelize: Sequelize;
  clock: Clock;
  ids: IdSource;
  accountOf: (token: string) => string | null;
  operators: OperatorSignIn;
  attempts: AttemptLimits;
  operatorStore: PostgresOperatorStore;
  hasher: PasswordHasher;
  audit: AuditSink;
  jobSecret: string;
  newFollowCode: () => string;
};

type TrainingStores = {
  programs: PostgresProgramStore;
  routines: PostgresRoutineStore;
  sessions: PostgresSessionStore;
  preferences: PostgresPreferencesStore;
  weights: PostgresWeightStore;
  feed: PostgresFeedStore;
  exercises: PostgresExerciseStore;
  launch: PostgresLaunchStore;
};

/**
 * Training routes (007/plan section 5): member routes under /v1/app/training scoped to the
 * caller's account, operator routes under /v1/admin/training behind the role gate, the public
 * exercise and program pages, and the draft-sweep job behind the job secret. Health numbers
 * stay on the server; logs name the action and the record id, never the body.
 */
export default class TrainingController {
  readonly #deps: TrainingControllerDeps;

  constructor(deps: TrainingControllerDeps) {
    this.#deps = deps;
  }

  // Member routes: programs and routines.

  async programs(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async () => {
      const programs = await this.#startProgram().catalog();
      return ok({ programs });
    });
  }

  async startProgram(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => TrainingController.#routineResult(
      await this.#startProgram().start(memberId, request.params?.id ?? ''),
      201,
    ));
  }

  async routines(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      routines: (await this.#startProgram().routines(memberId)).map(TrainingController.#routine),
    }));
  }

  async createRoutine(request: ApiRequest): Promise<ApiResponse> {
    const input = routineInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => TrainingController.#routineResult(
      await this.#startProgram().build(memberId, input.data),
      201,
    ));
  }

  async routine(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => TrainingController.#routineResult(
      await this.#startProgram().routine(memberId, request.params?.id ?? ''),
    ));
  }

  async updateRoutine(request: ApiRequest): Promise<ApiResponse> {
    const input = routineInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => TrainingController.#routineResult(
      await this.#startProgram().edit(memberId, request.params?.id ?? '', input.data),
    ));
  }

  // Member routes: sessions and sets.

  async openSession(request: ApiRequest): Promise<ApiResponse> {
    const input = openDraftSchema.safeParse(request.body ?? {});
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => TrainingController.#sessionResult(
      await (await this.#sessions(memberId)).openDraft(memberId, input.data),
      201,
    ));
  }

  async session(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => TrainingController.#sessionResult(
      await (await this.#sessions(memberId)).session(memberId, request.params?.id ?? ''),
    ));
  }

  async logSet(request: ApiRequest): Promise<ApiResponse> {
    const input = setInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await (await this.#sessions(memberId)).logSet(
        memberId,
        request.params?.id ?? '',
        input.data,
      );
      return TrainingController.#setResult(result);
    });
  }

  async completeSession(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const sessionId = request.params?.id ?? '';
      const result = await (await this.#sessions(memberId)).complete(memberId, sessionId);
      if (result.status === 'ok') {
        await this.#suggestionBox(memberId).apply(memberId, sessionId);
      }
      return TrainingController.#sessionResult(result);
    });
  }

  async history(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      sessions: (await (await this.#sessions(memberId)).history(memberId))
        .map(TrainingController.#session),
    }));
  }

  // Member routes: insights, suggestions, preferences, and weight.

  async volume(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok(
      await this.#insights(memberId).volume(memberId),
    ));
  }

  async records(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      records: await this.#insights(memberId).records(memberId),
    }));
  }

  async previousSet(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      previous: await this.#insights(memberId).previousSet(memberId, request.query.get('exercise') ?? ''),
    }));
  }

  async suggestions(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      suggestions: await this.#suggestionBox(memberId).forSession(memberId, request.params?.id ?? ''),
    }));
  }

  async acceptSuggestion(request: ApiRequest): Promise<ApiResponse> {
    const input = suggestionActionSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#suggestionBox(memberId).accept(
        memberId,
        request.params?.id ?? '',
        input.data.exerciseName,
      );
      return result.status === 'ok' ? ok(result.value) : fail(404, 'not_found');
    });
  }

  async dismissSuggestion(request: ApiRequest): Promise<ApiResponse> {
    const input = suggestionActionSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#suggestionBox(memberId).dismiss(
        memberId,
        request.params?.id ?? '',
        input.data.exerciseName,
      );
      return result.status === 'ok' ? ok({ dismissed: true }) : fail(404, 'not_found');
    });
  }

  async preferences(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok(
      await this.#preferencesUseCase().read(memberId),
    ));
  }

  async updatePreferences(request: ApiRequest): Promise<ApiResponse> {
    const input = preferencesInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#preferencesUseCase().update(memberId, input.data);
      return result.status === 'ok' ? ok(result.value) : fail(400, 'validation_failed', result.fields);
    });
  }

  async plates(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      plates: await this.#preferencesUseCase().plates(memberId, Number(request.query.get('loadKg'))),
    }));
  }

  async logWeight(request: ApiRequest): Promise<ApiResponse> {
    const input = weightLogSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const timeZone = await accountTimeZone(this.#deps.sequelize, memberId);
      const weight = new TrainingWeight(
        this.#stores().weights,
        this.#deps.clock,
        localDayIn(timeZone),
      );
      const result = await weight.log(memberId, input.data.weightKg);
      return result.status === 'ok' ? ok(result.value, 201) : fail(400, 'validation_failed', result.fields);
    });
  }

  // Member routes: follows, posts, comments, and reactions.

  async issueFollowCode(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      code: await this.#feedUseCase(memberId).issueCode(memberId),
    }, 201));
  }

  async follows(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok({
      follows: (await this.#feedUseCase(memberId).followsOfMember(memberId))
        .map(TrainingController.#follow),
    }));
  }

  async requestFollow(request: ApiRequest): Promise<ApiResponse> {
    const input = followRequestSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).request(memberId, input.data.code);
      switch (result.status) {
        case 'ok':
          return ok(TrainingController.#follow(result.value), 201);
        case 'rate_limited':
          return rateLimited;
        default:
          return fail(403, 'denied');
      }
    });
  }

  async answerFollow(request: ApiRequest): Promise<ApiResponse> {
    const input = followAnswerSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).answer(
        memberId,
        request.params?.id ?? '',
        input.data.verdict,
      );
      return result.status === 'ok' ? ok(TrainingController.#follow(result.value)) : fail(404, 'not_found');
    });
  }

  async revokeFollower(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).revoke(memberId, request.params?.id ?? '');
      return result.status === 'ok' ? ok({ revoked: true }) : fail(404, 'not_found');
    });
  }

  async withdrawFollow(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).withdraw(memberId, request.params?.id ?? '');
      return result.status === 'ok' ? ok({ withdrawn: true }) : fail(404, 'not_found');
    });
  }

  async liftFollowBlock(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).liftBlock(memberId, request.params?.id ?? '');
      return result.status === 'ok' ? ok({ lifted: true }) : fail(404, 'not_found');
    });
  }

  async publishPost(request: ApiRequest): Promise<ApiResponse> {
    const input = publishPostSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).publish(memberId, input.data.sessionId);
      switch (result.status) {
        case 'ok':
          return ok(TrainingController.#post(result.value), 201);
        case 'conflict':
          return fail(409, 'conflict');
        default:
          return fail(404, 'not_found');
      }
    });
  }

  async feed(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).feed(memberId, request.params?.authorId ?? '');
      return result.status === 'ok'
        ? ok({ posts: result.value.map(TrainingController.#post) })
        : fail(403, 'denied');
    });
  }

  async post(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).post(memberId, request.params?.id ?? '');
      return result.status === 'ok' ? ok(TrainingController.#postView(result.value)) : fail(403, 'denied');
    });
  }

  async withdrawPost(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).withdrawPost(memberId, request.params?.id ?? '');
      return result.status === 'ok' ? ok({ withdrawn: true }) : fail(404, 'not_found');
    });
  }

  async comment(request: ApiRequest): Promise<ApiResponse> {
    const input = commentInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).comment(
        memberId,
        request.params?.id ?? '',
        input.data.body,
      );
      switch (result.status) {
        case 'ok':
          return ok(TrainingController.#comment(result.value), 201);
        case 'invalid':
          return fail(400, 'validation_failed', result.fields);
        case 'rate_limited':
          return rateLimited;
        default:
          return fail(403, 'denied');
      }
    });
  }

  async deleteComment(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).deleteComment(memberId, request.params?.id ?? '');
      return result.status === 'ok' ? ok({ deleted: true }) : fail(403, 'denied');
    });
  }

  async react(request: ApiRequest): Promise<ApiResponse> {
    const input = reactionInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#feedUseCase(memberId).react(
        memberId,
        request.params?.id ?? '',
        input.data.kind,
      );
      return result.status === 'ok' ? ok({ reacted: true }) : fail(403, 'denied');
    });
  }

  // Member routes: share flag, owner reads, export, and deletion.

  async share(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const share = await this.#privacy(memberId).share(memberId);
      return ok(share);
    });
  }

  async updateShare(request: ApiRequest): Promise<ApiResponse> {
    const input = shareInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#privacy(memberId).setShare(memberId, input.data.shareWithOwner);
      return result.status === 'ok' ? ok(result.value) : fail(403, 'denied');
    });
  }

  /** A same-group member reads another member's sessions only while the share is on. */
  async sharedSessions(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const targetId = request.params?.id ?? '';
      if (!await this.#sameGroup(memberId, targetId)) {
        return fail(403, 'denied');
      }
      const result = await this.#privacy(memberId).ownerSessions(memberId, targetId);
      return result.status === 'ok'
        ? ok({ sessions: result.value.map(TrainingController.#session) })
        : fail(403, 'denied');
    });
  }

  async exportData(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const data = await this.#privacy(memberId).exportData(memberId);
      return ok({
        routines: data.routines.map(TrainingController.#routine),
        sessions: data.sessions.map(TrainingController.#session),
        preferences: data.preferences,
        follows: data.follows.map(TrainingController.#follow),
        posts: data.posts.map(TrainingController.#post),
      });
    });
  }

  async deleteData(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      await this.#privacy(memberId).deleteMemberData(memberId);
      return { status: 204, body: null };
    });
  }

  // Operator routes: catalog editing, field confirmation, and the launch switch.

  async adminPrograms(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().programs(operator);
      return TrainingController.#backofficeResult(result, (programs) => ({
        programs: programs.map(TrainingController.#adminProgram),
      }));
    });
  }

  async adminExercises(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().exercises(operator);
      return TrainingController.#backofficeResult(result, (exercises) => ({ exercises }));
    });
  }

  async adminEditProgram(request: ApiRequest): Promise<ApiResponse> {
    const input = programPatchSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().editProgram(operator, request.params?.id ?? '', input.data);
      return TrainingController.#backofficeResult(result, TrainingController.#adminProgram);
    });
  }

  async adminRetireProgram(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().retireProgram(operator, request.params?.id ?? '');
      return TrainingController.#backofficeResult(result, TrainingController.#adminProgram);
    });
  }

  async adminConfirmProgram(request: ApiRequest): Promise<ApiResponse> {
    const input = confirmFieldsSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().confirmProgramFields(
        operator,
        request.params?.id ?? '',
        input.data.fields,
      );
      return TrainingController.#backofficeResult(result, TrainingController.#adminProgram);
    });
  }

  async adminEditExercise(request: ApiRequest): Promise<ApiResponse> {
    const input = exercisePatchSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().editExercise(operator, request.params?.id ?? '', input.data);
      return TrainingController.#backofficeResult(result, (exercise) => exercise);
    });
  }

  async adminRetireExercise(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#backoffice().retireExercise(operator, request.params?.id ?? '');
      return TrainingController.#backofficeResult(result, (exercise) => exercise);
    });
  }

  async adminLaunch(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async () => {
      const launch = new LaunchSwitch(
        this.#stores().launch,
        { verify: async () => false },
        this.#deps.clock,
        async () => undefined,
      );
      return ok(await launch.read());
    });
  }

  async adminChangeLaunch(request: ApiRequest): Promise<ApiResponse> {
    const input = launchInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', TrainingController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const store = this.#stores().launch;
      const launch = new LaunchSwitch(
        store,
        {
          verify: async (operatorId, password) => {
            const found = await this.#deps.operatorStore.findById(operatorId);
            const hash = found?.passwordHash ?? null;
            return hash !== null && this.#deps.hasher.verify(hash, password);
          },
        },
        this.#deps.clock,
        async (row) => store.audit({
          operatorId: row.operatorId,
          roles: operator.roles,
          action: row.action,
          at: row.at,
          origin: operator.origin,
        }),
      );
      const result = await launch.change(operator, input.data.password, input.data.launched);
      if (result.status === 'ok') return ok(result.value);
      if (result.status === 'confirmation_failed') return fail(403, 'confirmation_failed');
      return fail(403, 'role_denied');
    });
  }

  // Public routes: catalogs, exercise and program pages, and the sitemap entries.

  async publicPrograms(): Promise<ApiResponse> {
    const { robots, programs } = await this.#publicPages().catalogs();
    return ok({ robots, programs });
  }

  async publicExercises(): Promise<ApiResponse> {
    const { robots, exercises } = await this.#publicPages().catalogs();
    return ok({ robots, exercises });
  }

  async publicProgram(request: ApiRequest): Promise<ApiResponse> {
    const result = await this.#publicPages().programPage(request.params?.id ?? '');
    return result.status === 'ok' ? ok(result.value) : fail(404, 'not_found');
  }

  async publicExercise(request: ApiRequest): Promise<ApiResponse> {
    const result = await this.#publicPages().exercisePage(request.params?.name ?? '');
    return result.status === 'ok' ? ok(result.value) : fail(404, 'not_found');
  }

  async publicSitemap(): Promise<ApiResponse> {
    return ok({ entries: await this.#publicPages().sitemapEntries() });
  }

  /** The 24-hour draft sweep; the job secret authorizes it, never a member token (AC-003.5). */
  async sweepDrafts(request: ApiRequest): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const expected = Buffer.from(this.#deps.jobSecret);
    const actual = Buffer.from(token);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return fail(401, 'session_ended');
    }
    const startedAt = this.#deps.clock.now();
    const swept = await this.#stores().sessions.deleteStaleDrafts(
      new Date(startedAt.getTime() - TrainingSessions.draftLifetimeMs),
    );
    await new PostgresJobRuns(this.#deps.sequelize).record({
      id: this.#deps.ids.next(),
      job: 'training-drafts',
      startedAt,
      finishedAt: this.#deps.clock.now(),
      affected: swept,
    });
    return ok({ swept });
  }

  // Wiring helpers.

  #stores(memberId: string | null = null): TrainingStores {
    const { sequelize } = this.#deps;
    return {
      programs: new PostgresProgramStore(sequelize),
      routines: new PostgresRoutineStore(sequelize),
      sessions: new PostgresSessionStore(sequelize, memberId),
      preferences: new PostgresPreferencesStore(sequelize),
      weights: new PostgresWeightStore(sequelize),
      feed: new PostgresFeedStore(sequelize, memberId),
      exercises: new PostgresExerciseStore(sequelize),
      launch: new PostgresLaunchStore(sequelize),
    };
  }

  #startProgram(): StartProgram {
    const stores = this.#stores();
    return new StartProgram(stores.programs, stores.routines, this.#deps.clock, this.#deps.ids);
  }

  async #sessions(memberId: string): Promise<TrainingSessions> {
    const stores = this.#stores(memberId);
    const timeZone = await accountTimeZone(this.#deps.sequelize, memberId);
    return new TrainingSessions(
      stores.sessions,
      stores.routines,
      stores.exercises,
      this.#deps.clock,
      this.#deps.ids,
      localDayIn(timeZone),
    );
  }

  #insights(memberId: string): TrainingInsights {
    return new TrainingInsights(this.#stores(memberId).sessions);
  }

  #suggestionBox(memberId: string): SuggestionBox {
    const stores = this.#stores(memberId);
    return new SuggestionBox(stores.sessions, stores.routines, stores.preferences);
  }

  #preferencesUseCase(): TrainingPreferences {
    return new TrainingPreferences(this.#stores().preferences);
  }

  #feedUseCase(memberId: string): TrainingFeed {
    const stores = this.#stores(memberId);
    return new TrainingFeed(
      stores.feed,
      stores.sessions,
      stores.preferences,
      this.#deps.attempts,
      this.#deps.clock,
      this.#deps.ids,
      this.#deps.newFollowCode,
    );
  }

  #privacy(memberId: string): TrainingPrivacy {
    const stores = this.#stores(memberId);
    return new TrainingPrivacy(stores.routines, stores.sessions, stores.preferences, stores.feed);
  }

  #backoffice(): BackofficeTraining {
    const stores = this.#stores();
    return new BackofficeTraining(
      stores.programs,
      stores.exercises,
      this.#deps.clock,
      this.#deps.audit,
    );
  }

  #publicPages(): PublicTrainingPages {
    const stores = this.#stores();
    return new PublicTrainingPages(stores.programs, stores.exercises, stores.launch);
  }

  async #member(
    request: ApiRequest,
    work: (memberId: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const memberId = token ? this.#deps.accountOf(token) : null;
    if (!memberId) {
      return fail(401, 'session_ended');
    }
    return work(memberId);
  }

  async #operator(
    request: ApiRequest,
    work: (operator: OperatorContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#deps.operators.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) {
      return fail(401, 'session_ended');
    }
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
    return work({ operatorId: session.id, roles: session.roles, origin });
  }

  /** True when both accounts belong to one group; app_customer sees only its own group. */
  async #sameGroup(memberId: string, targetId: string): Promise<boolean> {
    if (memberId === targetId) {
      return true;
    }
    return withAccount(this.#deps.sequelize, memberId, async (transaction) => {
      const [rows] = await this.#deps.sequelize.query(
        'SELECT id FROM accounts WHERE id = :targetId',
        { replacements: { targetId }, transaction },
      );
      return (rows as { id: string }[]).length === 1;
    });
  }

  // Result and serialization helpers.

  static #routineResult(
    result: { status: 'ok'; value: RoutineRecord } | { status: 'not_found' } | { status: 'invalid'; fields: string[] },
    created = 0,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return ok(TrainingController.#routine(result.value), created || 200);
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      default:
        return fail(404, 'not_found');
    }
  }

  static #sessionResult(result: SessionResult, created = 0): ApiResponse {
    switch (result.status) {
      case 'ok':
        return ok(TrainingController.#session(result.value), created || 200);
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      default:
        return fail(404, 'not_found');
    }
  }

  static #setResult(result: SetResult): ApiResponse {
    switch (result.status) {
      case 'ok':
        return ok(result.value, 201);
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      default:
        return fail(404, 'not_found');
    }
  }

  static #backofficeResult<T>(
    result: { status: 'ok'; value: T } | { status: 'denied' } | { status: 'not_found' } | { status: 'invalid'; fields: string[] },
    body: (value: T) => unknown,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return ok(body(result.value));
      case 'denied':
        return fail(403, 'role_denied');
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      default:
        return fail(404, 'not_found');
    }
  }

  static #routine(routine: RoutineRecord): unknown {
    return { ...routine, createdAt: routine.createdAt.toISOString() };
  }

  static #session(session: TrainingSessionRecord): unknown {
    return {
      ...session,
      updatedAt: session.updatedAt.toISOString(),
      completedAt: session.completedAt ? session.completedAt.toISOString() : null,
    };
  }

  static #follow(follow: FollowRecord): unknown {
    return {
      ...follow,
      blockedAt: follow.blockedAt ? follow.blockedAt.toISOString() : null,
      createdAt: follow.createdAt.toISOString(),
    };
  }

  static #post(post: PostRecord): unknown {
    return {
      ...post,
      publishedAt: post.publishedAt.toISOString(),
      withdrawnAt: post.withdrawnAt ? post.withdrawnAt.toISOString() : null,
    };
  }

  static #comment(comment: CommentRecord & { html: string }): unknown {
    return { ...comment, createdAt: comment.createdAt.toISOString() };
  }

  static #postView(view: {
    post: PostRecord;
    comments: (CommentRecord & { html: string })[];
    reacted: boolean;
    reactionCount: number;
  }): unknown {
    return {
      post: TrainingController.#post(view.post),
      comments: view.comments.map(TrainingController.#comment),
      reacted: view.reacted,
      reactionCount: view.reactionCount,
    };
  }

  static #adminProgram(program: ProgramRecord): unknown {
    return {
      ...program,
      retiredAt: program.retiredAt ? program.retiredAt.toISOString() : null,
      operatorEditedAt: program.operatorEditedAt ? program.operatorEditedAt.toISOString() : null,
    };
  }

  static #fields(issues: { path: PropertyKey[] }[]): string[] {
    return [...new Set(issues.map((issue) => issue.path.map(String).join('.')))];
  }
}
