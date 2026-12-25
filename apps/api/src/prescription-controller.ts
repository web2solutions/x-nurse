import {
  acceptInputSchema, coachInviteSchema, coachRoleSchema, suggestionWriteSchema,
} from '@x-nurse/contracts';
import type { PostgresPrescriptionStore } from '@x-nurse/adapters';
import type { AcceptPrescription, StoredSuggestion, SuggestionBody } from '@x-nurse/application';
import type { z } from 'zod';
import NutritionGate, { fail, ok } from './nutrition-gate';
import type { ApiRequest, ApiResponse } from './router';

const notice = 'Sugestão de prescrição. Ainda não foi aceita.';

type Store = PostgresPrescriptionStore;

function bodyOf(input: z.output<typeof suggestionWriteSchema>): SuggestionBody {
  return {
    dietSlug: input.dietSlug ?? null,
    targetCalories: input.targetCalories ?? null,
    menu: input.menu ?? [],
    trainingTitle: input.trainingTitle ?? null,
    trainingLoadKg: input.trainingLoadKg ?? null,
    substance: input.substance ?? null,
    protocolId: null,
    doseText: input.doseText ?? null,
    doseRange: input.doseRange ?? null,
    frequencyText: input.frequencyText ?? null,
    weekday: input.weekday ?? null,
  };
}

/** Member, Coach, and professional prescription routes (025). */
export default class PrescriptionController {
  readonly #store: Store;

  readonly #acceptance: AcceptPrescription;

  readonly #gate: NutritionGate;

  readonly #professionalOf: (token: string) => Promise<string | null>;

  constructor(deps: {
    store: Store;
    acceptance: AcceptPrescription;
    accountOf: (token: string) => string | null;
    professionalOf: (token: string) => Promise<string | null>;
  }) {
    this.#store = deps.store;
    this.#acceptance = deps.acceptance;
    this.#gate = new NutritionGate(deps.accountOf);
    this.#professionalOf = deps.professionalOf;
  }

  async board(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const board = await this.#store.board(memberId);
      return ok({
        notice,
        suggestions: board.suggestions.map((row: StoredSuggestion) => ({
          ...row, accepted: false,
        })),
        coach: board.coach,
        pendingConsents: board.pendingConsents,
        clients: board.clients,
        activeCoaches: board.activeCoaches,
        history: board.history.map((row: StoredSuggestion) => ({ ...row, accepted: row.state === 'accepted' })),
      });
    });
  }

  async accept(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, acceptInputSchema, async (memberId, input) => {
      const id = request.params?.id ?? '';
      const result = await this.#acceptance.accept(memberId, id, input.parts, input.version);
      if (result.status === 'not_found') return fail(404, 'not_found');
      if (result.status === 'refused') return fail(409, result.code, [result.field]);
      return ok({ id, state: result.status });
    });
  }

  async dismiss(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = request.params?.id ?? '';
      const decided = await this.#store.dismiss(memberId, id);
      return decided ? ok({ id, state: 'dismissed' }) : fail(404, 'not_found');
    });
  }

  async exportData(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const exported = await this.#store.exportRows(memberId);
      return ok({
        suggestions: exported.suggestions.map((row: StoredSuggestion) => ({
          ...row, accepted: row.state === 'accepted',
        })),
        acceptance: exported.acceptance,
      });
    });
  }

  async supervise(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = request.params?.id ?? '';
      const seen = await this.#store.supervise(memberId, id);
      return seen === null ? fail(404, 'not_found') : ok(seen);
    });
  }

  async declare(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, coachRoleSchema, async (memberId) => {
      await this.#store.declareCoach(memberId);
      return ok({ coach: true });
    });
  }

  async invite(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, coachInviteSchema, async (memberId, input) => {
      const result = await this.#store.inviteClient(memberId, input.email);
      if (result === 'not_coach') return fail(404, 'not_found');
      if (result === 'missing') return fail(404, 'not_found');
      return ok({ state: 'invited' }, 201);
    });
  }

  async consent(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = request.params?.id ?? '';
      return await this.#store.consent(memberId, id) ? ok({ state: 'consented' }) : fail(404, 'not_found');
    });
  }

  async withdraw(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = request.params?.id ?? '';
      return await this.#store.withdraw(memberId, id) ? ok({ state: 'withdrawn' }) : fail(404, 'not_found');
    });
  }

  async coachSuggest(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, suggestionWriteSchema, async (memberId, input) => {
      const id = request.params?.id ?? '';
      return await this.#store.coachSuggest(memberId, id, bodyOf(input))
        ? ok({ state: 'open' }, 201)
        : fail(404, 'not_found');
    });
  }

  async professionalSuggest(request: ApiRequest): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const professionalId = token ? await this.#professionalOf(token) : null;
    if (professionalId === null) return fail(401, 'session_ended');
    const grantId = request.params?.id ?? '';
    const memberId = await this.#store.memberOfGrant(professionalId, grantId);
    if (memberId === null) return fail(404, 'not_found');
    const input = suggestionWriteSchema.safeParse(request.body ?? {});
    if (!input.success) return fail(400, 'validation_failed');
    return await this.#store.professionalSuggest(professionalId, memberId, bodyOf(input.data))
      ? ok({ state: 'open' }, 201)
      : fail(404, 'not_found');
  }
}
