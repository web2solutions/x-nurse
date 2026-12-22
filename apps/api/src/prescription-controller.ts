import {
  acceptInputSchema, coachInviteSchema, coachRoleSchema, suggestionWriteSchema,
} from '@x-nurse/contracts';
import { PostgresPrescriptionStore, type StoredSuggestion } from '@x-nurse/adapters';
import NutritionGate, { fail, ok } from './nutrition-gate';
import type { ApiRequest, ApiResponse } from './router';

const notice = 'Sugestão de prescrição. Ainda não foi aceita.';

type Store = PostgresPrescriptionStore;

/** Member, Coach, and professional prescription routes (025). */
export default class PrescriptionController {
  readonly #store: Store;

  readonly #gate: NutritionGate;

  readonly #professionalOf: (token: string) => Promise<string | null>;

  constructor(deps: {
    store: Store;
    accountOf: (token: string) => string | null;
    professionalOf: (token: string) => Promise<string | null>;
  }) {
    this.#store = deps.store;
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
      const board = await this.#store.board(memberId);
      const suggestion = board.suggestions.find((row: StoredSuggestion) => row.id === id);
      if (!suggestion) return fail(404, 'not_found');
      const pending = input.parts.filter((part) => !suggestion.acceptedParts.includes(part));
      const named = pending
        .map((part) => PostgresPrescriptionStore.missing(part, suggestion.body))
        .find((field) => field !== null);
      if (named !== undefined) return fail(409, 'missing_value', [named]);
      const missing = await pending.reduce(async (previous, part) => {
        const found = await previous;
        if (found !== null) return found;
        const result = await this.#apply(memberId, part, suggestion.body);
        return result === 'missing'
          ? PostgresPrescriptionStore.missing(part, suggestion.body) ?? part
          : null;
      }, Promise.resolve<string | null>(null));
      if (missing !== null) return fail(409, 'missing_value', [missing]);
      const recorded = pending.length === 0
        ? suggestion
        : await this.#store.recordParts(memberId, id, pending);
      if (!recorded) return fail(404, 'not_found');
      const openParts = PostgresPrescriptionStore.present(recorded.body)
        .filter((part) => !recorded.acceptedParts.includes(part));
      if (openParts.length > 0) return ok({ id, state: 'open' });
      const decided = await this.#store.decide(memberId, id, 'accepted');
      return decided ? ok({ id, state: 'accepted' }) : fail(404, 'not_found');
    });
  }

  async #apply(
    memberId: string,
    part: 'nutrition' | 'training' | 'dose',
    body: StoredSuggestion['body'],
  ): Promise<'ok' | 'missing'> {
    if (part === 'nutrition') return this.#store.applyNutrition(memberId, body);
    if (part === 'training') return this.#store.applyTraining(memberId, body);
    return this.#store.applyDose(memberId, body);
  }

  async dismiss(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = request.params?.id ?? '';
      const decided = await this.#store.decide(memberId, id, 'dismissed');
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
      const body = {
        dietSlug: input.dietSlug ?? null,
        targetCalories: input.targetCalories ?? null,
        menu: input.menu ?? [],
        trainingTitle: input.trainingTitle ?? null,
        trainingLoadKg: input.trainingLoadKg ?? null,
        doseText: input.doseText ?? null,
        doseRange: input.doseRange ?? null,
        frequencyText: input.frequencyText ?? null,
        weekday: input.weekday ?? null,
      };
      return await this.#store.coachSuggest(memberId, id, body)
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
    const body = {
      dietSlug: input.data.dietSlug ?? null,
      targetCalories: input.data.targetCalories ?? null,
      menu: input.data.menu ?? [],
      trainingTitle: input.data.trainingTitle ?? null,
      trainingLoadKg: input.data.trainingLoadKg ?? null,
      doseText: input.data.doseText ?? null,
      doseRange: input.data.doseRange ?? null,
      frequencyText: input.data.frequencyText ?? null,
      weekday: input.data.weekday ?? null,
    };
    return await this.#store.professionalSuggest(professionalId, memberId, body)
      ? ok({ state: 'open' }, 201)
      : fail(404, 'not_found');
  }
}
