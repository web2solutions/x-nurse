import { createHash } from 'node:crypto';
import type {
  DeskResult, DoseRecord, DoseSchedule, IdempotencyDeps, InjectionSiteRefused, InjectionSites,
  ProtocolDesk, ProtocolProposals, RoutineWindowRecord, RoutineWindows, ScheduleResult,
  WindowsResult,
} from '@x-nurse/application';
import { idempotencyHeader, runOnce } from '@x-nurse/application';
import {
  batchSchema, confirmCombinedSchema, confirmDoseSchema, copyProtocolSchema, editDoseSchema,
  editProtocolDetailSchema, editProtocolSchema, newProtocolSchema, proposeProtocolSchema,
  saveWindowsSchema,
} from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const protocolStates = { pause: 'paused', resume: 'active', complete: 'completed' } as const;

/** The request fingerprint of decision 0019 item 8: verb, path, and body. */
export function requestHash(request: ApiRequest): string {
  return createHash('sha256')
    .update(`${request.method.toUpperCase()} ${request.path}\n${JSON.stringify(request.body ?? null)}`)
    .digest('hex');
}

/** Protocol and dose routes (XNU-81, XNU-175, 001/FR-010, FR-011, FR-013, FR-018, FR-019). */
export default class ScheduleController {
  readonly #schedule: DoseSchedule;

  readonly #sites: InjectionSites;

  readonly #desk: ProtocolDesk;

  readonly #proposals: ProtocolProposals;

  readonly #windows: RoutineWindows;

  readonly #gate: CustomerGate;

  readonly #idempotency: IdempotencyDeps | null;

  constructor(
    schedule: DoseSchedule,
    sites: InjectionSites,
    desk: ProtocolDesk,
    proposals: ProtocolProposals,
    windows: RoutineWindows,
    gate: CustomerGate,
    idempotency: IdempotencyDeps | null = null,
  ) {
    this.#schedule = schedule;
    this.#sites = sites;
    this.#desk = desk;
    this.#proposals = proposals;
    this.#windows = windows;
    this.#gate = gate;
    this.#idempotency = idempotency;
  }

  protocols(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: { protocols: await this.#schedule.protocols(customer) },
    }));
  }

  create(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = newProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(await this.#schedule.create(customer, input.data), 201);
    });
  }

  /**
   * 001/FR-026, NFR-004 (XNU-192): proposes protocol fields from free text, parsed in our
   * own process. Saves nothing — the confirmation endpoint is the first write.
   */
  propose(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async () => {
      const input = proposeProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return { status: 200, body: { proposal: this.#proposals.propose(input.data.text) } };
    });
  }

  edit(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      // The edit schema adds the adjustment reason of 012/FR-004 to the protocol fields.
      const input = editProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(
        await this.#schedule.edit(customer, request.params?.id ?? '', input.data),
      );
    });
  }

  /** The detail fields of 012/FR-001: description, notes, and the planned end. */
  detail(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = editProtocolDetailSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const id = request.params?.id ?? '';
      const saved = await this.#desk.updateDetail(customer, id, {
        description: input.data.description,
        notes: input.data.notes ?? null,
        plannedEnd: input.data.plannedEnd ?? null,
      });
      if (saved.status !== 'ok') {
        return ScheduleController.#deskAnswer(saved);
      }
      const protocol = (await this.#schedule.protocols(customer)).find((row) => row.id === id);
      return protocol ? { status: 200, body: protocol } : fail(404, 'not_found');
    });
  }

  /** The adherence of the last 30 days (012/FR-003). */
  adherence(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const result = await this.#desk.adherence(customer, request.params?.id ?? '');
      if (result.status !== 'ok') {
        return ScheduleController.#deskAnswer(result);
      }
      return { status: 200, body: result.value };
    });
  }

  /** The dose adjustments of the protocol, newest first (012/FR-004). */
  adjustments(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: { adjustments: await this.#desk.adjustments(customer, request.params?.id ?? '') },
    }));
  }

  remove(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.remove(customer, request.params?.id ?? ''),
    ));
  }

  reuse(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.reuse(customer, request.params?.id ?? ''),
      201,
    ));
  }

  /** 001/FR-015 (AC-015.1): copies a protocol configuration to another member of the group. */
  copy(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = copyProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(
        await this.#schedule.copy(customer, request.params?.id ?? '', input.data.memberId),
        201,
      );
    });
  }

  setState(request: ApiRequest, action: keyof typeof protocolStates): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.setState(customer, request.params?.id ?? '', protocolStates[action]),
    ));
  }

  /** The day with a rotation suggestion on each pending dose (001/FR-022, AC-044.1). */
  today(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: await this.#sites.today(customer),
    }), 'member');
  }

  /** The Agenda week that contains the requested local day (001/FR-052, FR-054). */
  week(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const view = await this.#schedule.week(customer, request.query.get('day') ?? '');
      return view ? { status: 200, body: view } : fail(400, 'validation_failed', ['day']);
    }, 'member');
  }

  editDose(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = editDoseSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(
        await this.#schedule.editDose(customer, request.params?.id ?? '', input.data),
      );
    });
  }

  batch(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = batchSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(await this.#schedule.recordBatch(customer, input.data));
    });
  }

  decide(request: ApiRequest, action: 'confirm' | 'reject' | 'undo'): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      // A confirmation may record the injection site it used (001/FR-022, decision 0019 item
      // 18); the site is validated against the rotation of the member the cycle belongs to.
      const siteInput = action === 'confirm'
        ? confirmDoseSchema.safeParse(request.body ?? {})
        : { success: true as const, data: {} };
      if (!siteInput.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(siteInput.error.issues));
      }
      const siteId = action === 'confirm' ? (siteInput.data.siteId ?? null) : null;
      const run = () => (action === 'confirm'
        ? this.#sites.confirmDose(customer, request.params?.id ?? '', siteId)
        : this.#schedule[action](customer, request.params?.id ?? ''));
      // The dose confirmation is the mutating customer flow of 002/T-109: with an
      // Idempotency-Key the replay answers the stored response and the same key carrying a
      // different request is a 422 (decision 0019 item 8).
      const key = (request.headers[idempotencyHeader.toLowerCase()] ?? '').trim();
      if (action !== 'confirm' || !this.#idempotency || key.length === 0) {
        return ScheduleController.#answer(await run());
      }
      const outcome = await runOnce(this.#idempotency, {
        groupId: customer.groupId,
        key,
        requestHash: requestHash(request),
        run,
      });
      if (outcome.status === 'conflict') {
        return fail(422, 'idempotency_conflict');
      }
      return ScheduleController.#answer(outcome.value);
    }, 'member');
  }

  /**
   * Confirms several pending doses of the same member at the same time as one shot (001/FR-039,
   * AC-039.1): one site, one note, one deduction per product, every entry pointing at the same
   * group. Idempotent like the single confirmation (002/T-109, decision 0019 item 8).
   */
  decideCombined(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = confirmCombinedSchema.safeParse(request.body ?? {});
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const { doseIds, siteId = null, note = null } = input.data;
      const run = () => this.#sites.confirmCombined(customer, doseIds, siteId, note);
      const key = (request.headers[idempotencyHeader.toLowerCase()] ?? '').trim();
      if (!this.#idempotency || key.length === 0) {
        return ScheduleController.#combinedAnswer(await run());
      }
      const outcome = await runOnce(this.#idempotency, {
        groupId: customer.groupId,
        key,
        requestHash: requestHash(request),
        run,
      });
      if (outcome.status === 'conflict') {
        return fail(422, 'idempotency_conflict');
      }
      return ScheduleController.#combinedAnswer(outcome.value);
    }, 'member');
  }

  /** The routine windows ruling the signed-in member (001/FR-038). */
  windows(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: await this.#windows.list(customer),
    }), 'member');
  }

  /** Replaces the member's own window set (AC-038.3); an empty set removes the override. */
  saveWindows(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = saveWindowsSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#windowsAnswer(
        await this.#windows.saveOwn(customer, input.data.windows),
      );
    }, 'member');
  }

  /** Replaces the group's window set; the gate keeps the route owner-only. */
  saveGroupWindows(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = saveWindowsSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#windowsAnswer(
        await this.#windows.saveGroup(customer, input.data.windows),
      );
    });
  }

  /** Confirms or rejects every pending dose of one window on the day (AC-038.1). */
  decideWindow(request: ApiRequest, action: 'confirm' | 'reject'): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.decideWindow(customer, request.params?.id ?? '', action),
    ), 'member');
  }

  static #windowsAnswer(result: WindowsResult<RoutineWindowRecord[]>): ApiResponse {
    if (result.status === 'ok') {
      return { status: 200, body: { windows: result.value } };
    }
    return fail(result.code === 'owner_only' ? 403 : 409, result.code);
  }

  static #answer<T>(
    result: ScheduleResult<T> | InjectionSiteRefused,
    created = 200,
  ): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: result.value };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(409, result.code);
  }

  static #deskAnswer(result: DeskResult<unknown>): ApiResponse {
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(409, result.status === 'refused' ? result.code : 'internal');
  }

  static #combinedAnswer(
    result: ScheduleResult<DoseRecord[]> | InjectionSiteRefused,
  ): ApiResponse {
    if (result.status === 'ok') {
      return { status: 200, body: { doses: result.value } };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(409, result.code);
  }
}
