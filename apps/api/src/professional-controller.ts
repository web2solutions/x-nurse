import { randomUUID } from 'node:crypto';
import {
  NutritionGrants, FoodShelf, LoggableFoods, type AttemptLimits, type Clock,
  type GrantedPerson, type GrantedReadingStore, type LimitedAction, type LogMeal,
  type NutritionMember, type OperatorSignIn, type ProfessionalAccounts,
  type ProfessionalListing, type ProfessionalResult, type TokenCodec,
} from '@x-nurse/application';
import { LocalDayMath, Measurement } from '@x-nurse/domain';
import {
  assessmentInputSchema,
  grantSectionSchema, grantTokenSchema,
  mealLogSchema,
  professionalBodyWriteSchema,
  professionalDecisionSchema, professionalEmailSchema, professionalInviteSchema,
  professionalPlanWriteSchema,
  professionalRegistrationSchema, professionalRemovalSchema, professionalSignUpSchema,
  professionalStatusSchema, secondFactorResetSchema,
  checkInSchema,
} from '@x-nurse/contracts';
import {
  asOperator, fail, fieldsOf, uuidPattern,
} from './operator-call';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

export type ProfessionalControllerDeps = {
  accounts: ProfessionalAccounts;
  /** Operator sign-in for admin invitations and support actions (025/FR-015). */
  operators: OperatorSignIn;
  reading: GrantedReadingStore;
  meals: LogMeal;
  foods: LoggableFoods;
  member: NutritionMember;
  vault: { seal(plain: string): string };
  limits: AttemptLimits;
  tokens: TokenCodec;
  clock: Clock;
  timeZoneOf: (accountId: string) => Promise<string>;
  dayIn: (timeZone: string, at: Date) => string;
  /** Customer access credential to account id (027/FR-006). */
  accountOf: (token: string) => string | null;
  emailOf: (accountId: string) => Promise<string | null>;
};

const done: ApiResponse = { status: 204, body: null };
const accepted: ApiResponse = { status: 202, body: { status: 'link_sent' } };

/**
 * The professional account (021/FR-020, FR-021, FR-023, FR-024, FR-028). It has its own session,
 * so a customer token opens nothing here and a professional token opens nothing elsewhere. There
 * writes granted nutrition sections under the same grant gate as reads (033/FR-009).
 */
export default class ProfessionalController {
  readonly #deps: ProfessionalControllerDeps;

  constructor(deps: ProfessionalControllerDeps) {
    this.#deps = deps;
  }

  async signUp(request: ApiRequest): Promise<ApiResponse> {
    if (!await this.#deps.limits.allow('professional_sign_in', addressOf(request))) {
      return rateLimited;
    }
    const input = professionalSignUpSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return fail(403, 'invite_required');
  }

  async request(request: ApiRequest): Promise<ApiResponse> {
    const token = ProfessionalController.#bearer(request);
    const accountId = token ? this.#deps.accountOf(token) : null;
    if (accountId === null) {
      return fail(401, 'session_ended');
    }
    const input = professionalRegistrationSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    const email = await this.#deps.emailOf(accountId);
    if (email === null) {
      return fail(401, 'session_ended');
    }
    const kind = input.data.kind ?? '';
    if (!['physician', 'nutrologist', 'nutritionist', 'personal-trainer'].includes(kind)) {
      return fail(400, 'validation_failed', ['kind']);
    }
    const result = await this.#deps.accounts.requestForAccount(accountId, email, {
      ...input.data,
      council: (input.data.authority ?? input.data.council).slice(0, 20),
      region: (input.data.country ?? input.data.region).slice(0, 20),
    });
    return result === 'taken' ? fail(409, 'already_requested') : this.#meForAccount(accountId);
  }

  async invite(request: ApiRequest): Promise<ApiResponse> {
    const input = professionalInviteSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return asOperator(this.#deps.operators, request, async (operator) => {
      if (!operator.roles.includes('support') && !operator.roles.includes('super admin')) {
        return fail(403, 'role_denied');
      }
      const {
        email, name, kind, country, authority, registration,
      } = input.data;
      const invited = await this.#deps.accounts.invite(operator, {
        email,
        name,
        council: authority.slice(0, 20),
        region: country.slice(0, 20),
        registration,
        kind,
        country,
        authority,
      });
      return invited ? accepted : fail(403, 'role_denied');
    });
  }

  async resendInvitation(request: ApiRequest): Promise<ApiResponse> {
    return this.#invitationAction(request, (operator, email) => (
      this.#deps.accounts.resend(operator, email)
    ));
  }

  async revokeInvitation(request: ApiRequest): Promise<ApiResponse> {
    return this.#invitationAction(request, (operator, email) => (
      this.#deps.accounts.revoke(operator, email)
    ));
  }

  async #invitationAction(
    request: ApiRequest,
    work: (operator: Parameters<ProfessionalAccounts['invite']>[0], email: string) => Promise<boolean>,
  ): Promise<ApiResponse> {
    const input = professionalEmailSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['email']);
    }
    return asOperator(this.#deps.operators, request, async (operator) => {
      if (!operator.roles.includes('support') && !operator.roles.includes('super admin')) {
        return fail(403, 'role_denied');
      }
      return await work(operator, input.data.email) ? accepted : fail(404, 'not_found');
    });
  }

  async passwordLink(request: ApiRequest): Promise<ApiResponse> {
    return this.#refuseProfessionalSignIn(request, 'recovery');
  }

  async setPassword(request: ApiRequest): Promise<ApiResponse> {
    return this.#refuseProfessionalSignIn(request, 'confirm');
  }

  async signIn(request: ApiRequest): Promise<ApiResponse> {
    return this.#refuseProfessionalSignIn(request, 'professional_sign_in');
  }

  async enroll(request: ApiRequest): Promise<ApiResponse> {
    return this.#refuseProfessionalSignIn(request, 'professional_sign_in');
  }

  async #refuseProfessionalSignIn(request: ApiRequest, limit: LimitedAction): Promise<ApiResponse> {
    if (!await this.#deps.limits.allow(limit, addressOf(request))) {
      return rateLimited;
    }
    return fail(403, 'customer_sign_in');
  }

  async signOut(request: ApiRequest): Promise<ApiResponse> {
    const token = ProfessionalController.#bearer(request);
    if (token !== null) {
      this.#deps.accountOf(token);
    }
    return done;
  }

  async me(request: ApiRequest): Promise<ApiResponse> {
    return this.#professional(request, async (id) => this.#me(id));
  }

  async correct(request: ApiRequest): Promise<ApiResponse> {
    return this.#professional(request, async (id) => {
      const input = professionalRegistrationSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', fieldsOf(input.error.issues));
      }
      return await this.#deps.accounts.correct(id, input.data)
        ? this.#me(id)
        : fail(409, 'registration_checked');
    });
  }

  async remove(request: ApiRequest): Promise<ApiResponse> {
    return this.#professional(request, async (id) => {
      const input = professionalRemovalSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', ['password']);
      }
      if (!await this.#deps.limits.allow('professional_sign_in', addressOf(request), id)) {
        return rateLimited;
      }
      if (!await this.#deps.accounts.remove(id, input.data.password)) {
        await this.#deps.limits.failed('professional_sign_in', id);
        return fail(403, 'invalid_password', ['password']);
      }
      return done;
    });
  }

  async accept(request: ApiRequest): Promise<ApiResponse> {
    return this.#approved(request, async (id) => {
      const input = grantTokenSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'invalid_invitation');
      }
      const { reading, tokens } = this.#deps;
      switch (await reading.accept(id, tokens.hash(input.data.token))) {
        case 'accepted': return done;
        case 'not_approved': return fail(403, 'not_approved');
        default: return fail(400, 'invalid_invitation');
      }
    });
  }

  async people(request: ApiRequest): Promise<ApiResponse> {
    return this.#approved(request, async (id) => ({
      status: 200,
      body: {
        people: (await this.#deps.reading.people(id))
          .map(ProfessionalController.#person),
      },
    }));
  }

  /** Accepted grants that still wait for the member. Name only (028/FR-008). */
  async pending(request: ApiRequest): Promise<ApiResponse> {
    return this.#approved(request, async (id) => ({
      status: 200,
      body: { pending: await this.#deps.reading.waiting(id) },
    }));
  }

  /** Logs a meal into the patient's diary when the grant includes it (033/AC-009.1). */
  async writeDiary(request: ApiRequest): Promise<ApiResponse> {
    const input = mealLogSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#writeSection(request, 'diary', async (id, person) => {
      const prepared = await this.#deps.meals.prepare({
        memberId: person.memberId,
        localDay: input.data.localDay,
        items: input.data.items.map((item) => ({
          ...item,
          mealSlot: input.data.mealSlot,
          eatenAt: input.data.eatenAt,
        })),
      });
      if (prepared.status !== 'ok') {
        return prepared.status === 'not_found'
          ? fail(404, 'not_found')
          : fail(400, 'refused', [prepared.reason]);
      }
      const saved = await this.#deps.reading.appendDiary(id, person, prepared.entries);
      return saved
        ? { status: 201, body: { logged: prepared.entries.length } }
        : fail(404, 'not_found');
    });
  }

  async writeRecord(request: ApiRequest): Promise<ApiResponse> {
    const input = checkInSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#writeSection(request, 'record', async (id, person) => {
      const sealed = this.#deps.vault.seal(JSON.stringify({
        hunger: input.data.hunger,
        energy: input.data.energy,
        digestion: input.data.digestion,
        sleepHours: input.data.sleepHours,
        note: input.data.note ?? '',
      }));
      const saved = await this.#deps.reading.saveCheckIn(id, person, input.data, sealed);
      return saved ? done : fail(404, 'not_found');
    });
  }

  async writePlan(request: ApiRequest): Promise<ApiResponse> {
    const input = professionalPlanWriteSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#writeSection(request, 'plan', async (id, person) => {
      const today = this.#deps.dayIn(
        await this.#deps.timeZoneOf(person.memberId),
        this.#deps.clock.now(),
      );
      if (!LocalDayMath.isDay(input.data.localDay) || input.data.localDay < today) {
        return fail(400, 'refused', ['day-invalid']);
      }
      const found = await this.#deps.foods.find(
        person.memberId,
        input.data.items.map(({ foodId, ownFoodId }) => ({ foodId, ownFoodId })),
      );
      const missing = found.indexOf(null);
      if (missing !== -1) {
        return fail(404, 'not_found');
      }
      const items = input.data.items.map((item, index) => ({
        id: randomUUID(),
        foodId: item.foodId,
        ownFoodId: item.ownFoodId,
        foodName: FoodShelf.present(found[index]!).name,
        grams: item.grams,
      }));
      const { localDay, mealSlot } = input.data;
      try {
        const saved = await this.#deps.reading.savePlan(id, person, localDay, mealSlot, items);
        return saved ? done : fail(404, 'not_found');
      } catch (error) {
        if (error instanceof Error && error.message === 'meal_closed') {
          return fail(409, 'refused', ['meal-closed']);
        }
        throw error;
      }
    });
  }

  async writeBody(request: ApiRequest): Promise<ApiResponse> {
    const input = professionalBodyWriteSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#writeSection(request, 'body', async (id, person) => {
      const { localDay, weightKg, measurement } = input.data;
      let patch: {
        readonly values: import('@x-nurse/domain').MeasurementPatch;
        readonly manualBodyFatPercent: number | null;
      } | null = null;
      if (measurement !== undefined) {
        const existing = await this.#deps.member.measurement(person.memberId, localDay);
        const restored = Measurement.restore(
          person.memberId,
          localDay,
          existing.values,
        );
        const patchValues = Object.fromEntries(
          Object.entries(measurement.values).flatMap(([key, value]) => (
            value === undefined ? [] : [[key, value]]
          )),
        ) as import('@x-nurse/domain').MeasurementPatch;
        const saved = restored.save(patchValues);
        if (!saved.ok) {
          return fail(400, 'validation_failed', [...saved.refused]);
        }
        patch = {
          values: saved.measurement.values(),
          manualBodyFatPercent: measurement.manualBodyFatPercent ?? existing.manualBodyFatPercent,
        };
      }
      const stored = await this.#deps.reading.saveBody(
        id,
        person,
        localDay,
        weightKg ?? null,
        patch,
      );
      return stored ? done : fail(404, 'not_found');
    });
  }

  async writeAssessment(request: ApiRequest): Promise<ApiResponse> {
    const input = assessmentInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#writeSection(request, 'assessment', async (id, person) => {
      const updatedOn = this.#deps.dayIn(
        await this.#deps.timeZoneOf(person.memberId),
        this.#deps.clock.now(),
      );
      const sealed = this.#deps.vault.seal(JSON.stringify(input.data));
      const payload = { ...input.data, updatedOn };
      const saved = await this.#deps.reading.saveAssessment(id, person, payload, updatedOn, sealed);
      return saved ? done : fail(404, 'not_found');
    });
  }

  /** One section of one person. Whatever is not granted answers as not found (021/FR-024). */
  async section(request: ApiRequest): Promise<ApiResponse> {
    return this.#approved(request, async (id) => {
      const section = grantSectionSchema.safeParse(request.params?.section);
      const { reading, timeZoneOf, dayIn } = this.#deps;
      const person = (await reading.people(id)).find((one) => one.id === request.params?.id);
      if (!section.success || person === undefined) {
        return fail(404, 'not_found');
      }
      const today = dayIn(await timeZoneOf(person.memberId), this.#deps.clock.now());
      const range = NutritionGrants.range(section.data, request.query.get('from'), today);
      if (range === null) {
        return fail(400, 'refused', ['day-invalid']);
      }
      const content = await reading.read(id, person, section.data, range);
      return content === null ? fail(404, 'not_found') : {
        status: 200,
        body: {
          person: ProfessionalController.#person(person),
          today,
          ...range,
          content,
        },
        headers: { 'cache-control': 'no-store' },
      };
    });
  }

  // The support desk (021/FR-021).

  async list(request: ApiRequest): Promise<ApiResponse> {
    const raw = request.query.get('status');
    const status = raw ? professionalStatusSchema.safeParse(raw) : null;
    if (status !== null && !status.success) {
      return fail(400, 'validation_failed', ['status']);
    }
    return asOperator(this.#deps.operators, request, async (operator) => {
      const found = await this.#deps.accounts.list(operator, status?.data ?? null);
      return found === null
        ? fail(403, 'role_denied')
        : { status: 200, body: { professionals: found.map(ProfessionalController.#listing) } };
    });
  }

  async decide(request: ApiRequest): Promise<ApiResponse> {
    return this.#desk(request, async (id, operator) => {
      const input = professionalDecisionSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', fieldsOf(input.error.issues));
      }
      const { data } = input;
      return ProfessionalController.#answer(await this.#deps.accounts.decide(
        operator,
        id,
        data.status === 'approved'
          ? { status: data.status, reason: null, checked: data.checked }
          : { status: data.status, reason: data.reason, checked: null },
      ));
    });
  }

  async resetSecondFactor(request: ApiRequest): Promise<ApiResponse> {
    return this.#desk(request, async (id, operator) => {
      const input = secondFactorResetSchema.safeParse(request.body);
      return input.success
        ? ProfessionalController.#answer(
          await this.#deps.accounts.resetSecondFactor(operator, id, input.data.reason),
        )
        : fail(400, 'validation_failed', ['reason']);
    });
  }

  async #meForAccount(accountId: string): Promise<ApiResponse> {
    const profile = await this.#deps.accounts.profileForAccount(accountId);
    return profile === null ? fail(404, 'not_found') : this.#me(profile.id);
  }

  async #me(id: string): Promise<ApiResponse> {
    const profile = await this.#deps.accounts.profile(id);
    if (profile === null) {
      return fail(401, 'session_ended');
    }
    const {
      email, name, council, region, registration, status, reason, kind, country, authority,
    } = profile;
    return {
      status: 200,
      body: {
        email, name, council, region, registration, status, reason, kind, country, authority,
      },
    };
  }

  async #desk(
    request: ApiRequest,
    work: (id: string, operator: Parameters<ProfessionalAccounts['decide']>[0]) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    return asOperator(this.#deps.operators, request, async (operator) => (
      uuidPattern.test(id) ? work(id, operator) : fail(404, 'not_found')
    ));
  }

  async #writeSection(
    request: ApiRequest,
    section: 'diary' | 'body' | 'plan' | 'record' | 'assessment',
    work: (id: string, person: GrantedPerson) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    return this.#approved(request, async (id) => {
      const people = await this.#deps.reading.people(id);
      const person = people.find((one) => one.id === request.params?.id);
      if (person === undefined || !person.sections.includes(section)) {
        return fail(404, 'not_found');
      }
      return work(id, person);
    });
  }

  async #approved(
    request: ApiRequest,
    work: (id: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    return this.#professional(request, async (id) => {
      const profile = await this.#deps.accounts.profile(id);
      if (profile === null || profile.status !== 'approved') {
        return fail(403, 'not_approved');
      }
      return work(id);
    });
  }

  async #professional(
    request: ApiRequest,
    work: (id: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const token = ProfessionalController.#bearer(request);
    const accountId = token ? this.#deps.accountOf(token) : null;
    if (accountId === null) {
      return fail(401, 'session_ended');
    }
    const profile = await this.#deps.accounts.profileForAccount(accountId);
    return profile ? work(profile.id) : fail(404, 'not_found');
  }

  static #bearer(request: ApiRequest): string {
    const header = request.headers.authorization ?? '';
    return header.startsWith('Bearer ') ? header.slice(7) : '';
  }

  static #answer(result: ProfessionalResult): ApiResponse {
    switch (result.status) {
      case 'ok': return { status: 200, body: ProfessionalController.#listing(result.professional) };
      case 'denied': return fail(403, 'role_denied');
      case 'conflict': return fail(409, 'state_changed');
      default: return fail(404, 'not_found');
    }
  }

  /** The account id of the member stays on the server. */
  static #person({
    id, name, sections, expiresAt,
  }: GrantedPerson) {
    return {
      id, name, sections, expiresAt: expiresAt.toISOString(),
    };
  }

  static #listing(one: ProfessionalListing) {
    return {
      ...one,
      createdAt: one.createdAt.toISOString(),
      decidedAt: one.decidedAt?.toISOString() ?? null,
    };
  }
}
