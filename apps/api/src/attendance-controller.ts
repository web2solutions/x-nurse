import { randomUUID } from 'node:crypto';
import type { OperatorSignIn } from '@x-nurse/application';
import type { PostgresAttendanceStore } from '@x-nurse/adapters';
import {
  attendanceCreateSchema, attendanceRecordingSchema, attendanceSignalSchema,
} from '@x-nurse/contracts';
import type CustomerGate from './customer-gate';
import { asOperator, fail, uuidPattern } from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

const viewOf = (
  row: {
    id: string;
    professionalAccountId: string;
    patientAccountId: string;
    professionalConsent: boolean;
    patientConsent: boolean;
    recordingStored: boolean;
  },
  accountId: string,
) => ({
  ...row,
  viewerRole: row.professionalAccountId === accountId
    ? 'professional' as const
    : 'patient' as const,
});

/** Optional attendance. Harm control stays readable without this screen. */
export default class AttendanceController {
  readonly #store: PostgresAttendanceStore;

  readonly #customers: CustomerGate;

  readonly #operators: OperatorSignIn;

  constructor(store: PostgresAttendanceStore, customers: CustomerGate, operators: OperatorSignIn) {
    this.#store = store;
    this.#customers = customers;
    this.#operators = operators;
  }

  create(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const input = attendanceCreateSchema.safeParse(request.body);
      if (!input.success) return fail(400, 'validation_failed', ['patientAccountId']);
      if (!await this.#store.isProfessional(customer.accountId)) {
        return fail(403, 'professional_only');
      }
      if (input.data.patientAccountId === customer.accountId) {
        return fail(400, 'validation_failed', ['patientAccountId']);
      }
      const id = randomUUID();
      await this.#store.create({
        id,
        professionalAccountId: customer.accountId,
        patientAccountId: input.data.patientAccountId,
      });
      const row = await this.#store.read(customer.accountId, id);
      return row ? ok(viewOf(row, customer.accountId), 201) : fail(404, 'not_found');
    }, 'member');
  }

  read(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.read(customer.accountId, id);
      return row ? ok(viewOf(row, customer.accountId)) : fail(404, 'not_found');
    }, 'member');
  }

  consent(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.consent(customer.accountId, id);
      return row ? ok(viewOf(row, customer.accountId)) : fail(404, 'not_found');
    }, 'member');
  }

  addSignal(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      const input = attendanceSignalSchema.safeParse(request.body);
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      if (!input.success) return fail(400, 'validation_failed', ['payload']);
      const row = await this.#store.read(customer.accountId, id);
      if (!row) return fail(404, 'not_found');
      await this.#store.addSignal(customer.accountId, id, {
        id: randomUUID(),
        senderAccountId: customer.accountId,
        kind: input.data.kind,
        payload: input.data.payload,
      });
      return ok({ stored: true }, 201);
    }, 'member');
  }

  signals(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.read(customer.accountId, id);
      if (!row) return fail(404, 'not_found');
      return ok({ signals: await this.#store.signals(customer.accountId, id) });
    }, 'member');
  }

  recording(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      const input = attendanceRecordingSchema.safeParse(request.body);
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      if (!input.success) return fail(400, 'validation_failed', ['recording']);
      const row = await this.#store.read(customer.accountId, id);
      if (!row) return fail(404, 'not_found');
      if (!row.professionalConsent || !row.patientConsent) {
        return fail(409, 'consent_required');
      }
      const saved = await this.#store.saveRecording(customer.accountId, id, input.data.recording);
      return saved ? ok({ stored: true }) : fail(409, 'consent_required');
    }, 'member');
  }

  grant(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async () => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const granted = await this.#store.grantProfessional(id);
      return granted ? ok({ professional: true }) : fail(404, 'not_found');
    });
  }
}
