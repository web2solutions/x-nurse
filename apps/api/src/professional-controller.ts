import {
  NutritionGrants, type AttemptLimits, type Clock, type GrantedPerson,
  type GrantedReadingStore, type OperatorSignIn,
  type ProfessionalAccounts, type ProfessionalListing, type ProfessionalResult, type TokenCodec,
} from '@x-nurse/application';
import {
  adminEnrollRequestSchema, adminSignInRequestSchema, grantSectionSchema, grantTokenSchema,
  professionalDecisionSchema, professionalEmailSchema, professionalInviteSchema,
  professionalPasswordSchema,
  professionalRegistrationSchema, professionalRemovalSchema, professionalSignUpSchema,
  professionalStatusSchema, secondFactorResetSchema,
} from '@x-nurse/contracts';
import {
  asOperator, fail, fieldsOf, uuidPattern,
} from './operator-call';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

export type ProfessionalControllerDeps = {
  accounts: ProfessionalAccounts;
  /** The operator sign-in rules over the professional store. */
  signIn: OperatorSignIn;
  operators: OperatorSignIn;
  reading: GrantedReadingStore;
  limits: AttemptLimits;
  tokens: TokenCodec;
  clock: Clock;
  timeZoneOf: (accountId: string) => Promise<string>;
  dayIn: (timeZone: string, at: Date) => string;
};

const done: ApiResponse = { status: 204, body: null };
const accepted: ApiResponse = { status: 202, body: { status: 'link_sent' } };

/**
 * The professional account (021/FR-020, FR-021, FR-023, FR-024, FR-028). It has its own session,
 * so a customer token opens nothing here and a professional token opens nothing elsewhere. There
 * is no route that writes nutrition and none that exports it.
 */
export default class ProfessionalController {
  readonly #deps: ProfessionalControllerDeps;

  constructor(deps: ProfessionalControllerDeps) {
    this.#deps = deps;
  }

  async signUp(request: ApiRequest): Promise<ApiResponse> {
    const input = professionalSignUpSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#deps.accounts ? fail(403, 'invite_required') : fail(403, 'invite_required');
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
    const input = professionalEmailSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['email']);
    }
    if (!await this.#deps.limits.allow('recovery', addressOf(request))) {
      return rateLimited;
    }
    await this.#deps.accounts.requestLink(input.data.email);
    return accepted;
  }

  async setPassword(request: ApiRequest): Promise<ApiResponse> {
    const input = professionalPasswordSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    if (!await this.#deps.limits.allow('confirm', addressOf(request))) {
      return rateLimited;
    }
    switch (await this.#deps.accounts.setPassword(input.data.token, input.data.password)) {
      case 'saved': return done;
      case 'invalid': return fail(400, 'validation_failed', ['password']);
      case 'breached': return fail(400, 'password_breached', ['password']);
      default: return fail(400, 'invalid_token');
    }
  }

  async signIn(request: ApiRequest): Promise<ApiResponse> {
    const input = adminSignInRequestSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed');
    }
    const { email, password, code } = input.data;
    const { limits, signIn } = this.#deps;
    if (!await limits.allow('professional_sign_in', addressOf(request), email)) {
      return rateLimited;
    }
    const result = await signIn.signIn({
      email, password, origin: addressOf(request), ...(code ? { code } : {}),
    });
    if (result.status === 'rejected') {
      const burst = await limits.failed('professional_sign_in', email);
      const denied = fail(401, 'invalid_credentials');
      return burst ? { ...denied, security: { alert: 'failure_burst' } } : denied;
    }
    return { status: 200, body: result };
  }

  async enroll(request: ApiRequest): Promise<ApiResponse> {
    const input = adminEnrollRequestSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#deps.limits.allow('professional_sign_in', addressOf(request))) {
      return rateLimited;
    }
    const result = await this.#deps.signIn.enroll({ ...input.data, origin: addressOf(request) });
    return result.status === 'signed_in' ? { status: 200, body: result } : fail(401, 'invalid_code');
  }

  async signOut(request: ApiRequest): Promise<ApiResponse> {
    const token = ProfessionalController.#bearer(request);
    if (token) {
      await this.#deps.signIn.signOut(token, addressOf(request));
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
    return this.#professional(request, async (id) => {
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
    return this.#professional(request, async (id) => ({
      status: 200,
      body: {
        people: (await this.#deps.reading.people(id))
          .map(ProfessionalController.#person),
      },
    }));
  }

  /** One section of one person. Whatever is not granted answers as not found (021/FR-024). */
  async section(request: ApiRequest): Promise<ApiResponse> {
    return this.#professional(request, async (id) => {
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

  async #professional(
    request: ApiRequest,
    work: (id: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const token = ProfessionalController.#bearer(request);
    const session = token ? await this.#deps.signIn.session(token) : null;
    if (session) request.identify?.(session.id);
    return session ? work(session.id) : fail(401, 'session_ended');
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
