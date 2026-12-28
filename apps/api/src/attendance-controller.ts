import { randomUUID } from 'node:crypto';
import type { OperatorSignIn } from '@x-nurse/application';
import type { PostgresAttendanceStore } from '@x-nurse/adapters';
import {
  attendanceCreateSchema, attendanceGrantSchema, attendanceOperatorCreateSchema,
  attendanceRecordingSchema, attendanceSignalSchema,
} from '@x-nurse/contracts';
import type CustomerGate from './customer-gate';
import { asOperator, fail, uuidPattern } from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

type AttendanceRow = {
  id: string;
  professionalAccountId: string;
  patientAccountId: string;
  grantId: string | null;
  purpose: 'kyc' | 'test' | null;
  professionalConsent: boolean;
  patientConsent: boolean;
  recordingStored: boolean;
  recordReleased: boolean;
};

const patientView = (row: AttendanceRow, accountId: string) => ({
  id: row.id,
  professionalAccountId: row.professionalAccountId,
  patientAccountId: row.patientAccountId,
  grantId: row.grantId ?? undefined,
  purpose: row.purpose ?? undefined,
  professionalConsent: row.professionalConsent,
  patientConsent: row.patientConsent,
  recordingStored: row.recordingStored,
  recordReleased: row.recordReleased,
  viewerRole: row.professionalAccountId === accountId
    ? 'professional' as const
    : 'patient' as const,
});

const professionalView = (row: AttendanceRow) => ({
  id: row.id,
  professionalAccountId: row.professionalAccountId,
  grantId: row.grantId ?? undefined,
  purpose: row.purpose ?? undefined,
  professionalConsent: row.professionalConsent,
  patientConsent: row.patientConsent,
  recordingStored: row.recordingStored,
  recordReleased: row.recordReleased,
  viewerRole: 'professional' as const,
});

/** Optional attendance. Harm control stays readable without this screen. */
export default class AttendanceController {
  readonly #store: PostgresAttendanceStore;

  readonly #customers: CustomerGate;

  readonly #operators: OperatorSignIn;

  readonly #professionals: OperatorSignIn;

  constructor(
    store: PostgresAttendanceStore,
    customers: CustomerGate,
    operators: OperatorSignIn,
    professionals: OperatorSignIn,
  ) {
    this.#store = store;
    this.#customers = customers;
    this.#operators = operators;
    this.#professionals = professionals;
  }

  create(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async () => {
      const input = attendanceCreateSchema.safeParse(request.body);
      if (!input.success) return fail(400, 'validation_failed', ['patientAccountId']);
      return fail(403, 'professional_only');
    }, 'member');
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const rows = await this.#store.listForPatient(customer.accountId);
      return ok({ attendances: rows.map((row) => patientView(row, customer.accountId)) });
    }, 'member');
  }

  read(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.read(customer.accountId, id);
      return row ? ok(patientView(row, customer.accountId)) : fail(404, 'not_found');
    }, 'member');
  }

  consent(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.consent(customer.accountId, id);
      return row ? ok(patientView(row, customer.accountId)) : fail(404, 'not_found');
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

  release(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.release(customer.accountId, id);
      return row ? ok(patientView(row, customer.accountId)) : fail(404, 'not_found');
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

  deleteRecording(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.read(customer.accountId, id);
      if (!row) return fail(404, 'not_found');
      if (row.patientAccountId !== customer.accountId) {
        return fail(403, 'patient_only');
      }
      const deleted = await this.#store.deleteRecording(customer.accountId, id);
      return deleted ? ok(patientView(deleted, customer.accountId)) : fail(404, 'not_found');
    }, 'member');
  }

  refuseProfessionalDelete(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForProfessional(professionalId, id);
      return row ? fail(403, 'patient_only') : fail(404, 'not_found');
    });
  }

  createForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const input = attendanceGrantSchema.safeParse(request.body);
      if (!input.success) return fail(400, 'validation_failed', ['grantId']);
      const id = randomUUID();
      const created = await this.#store.createForProfessional(
        professionalId,
        input.data.grantId,
        id,
      );
      if (!created) return fail(404, 'not_found');
      const row = await this.#store.readForProfessional(professionalId, id);
      return row ? ok(professionalView(row), 201) : fail(404, 'not_found');
    });
  }

  readForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForProfessional(professionalId, id);
      return row ? ok(professionalView(row)) : fail(404, 'not_found');
    });
  }

  consentForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.consentForProfessional(professionalId, id);
      return row ? ok(professionalView(row)) : fail(404, 'not_found');
    });
  }

  addSignalForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      const input = attendanceSignalSchema.safeParse(request.body);
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      if (!input.success) return fail(400, 'validation_failed', ['payload']);
      const row = await this.#store.readForProfessional(professionalId, id);
      if (!row) return fail(404, 'not_found');
      await this.#store.addSignalForProfessional(professionalId, id, {
        id: randomUUID(),
        senderAccountId: professionalId,
        kind: input.data.kind,
        payload: input.data.payload,
      });
      return ok({ stored: true }, 201);
    });
  }

  signalsForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForProfessional(professionalId, id);
      if (!row) return fail(404, 'not_found');
      return ok({ signals: await this.#store.signalsForProfessional(professionalId, id) });
    });
  }

  recordForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForProfessional(professionalId, id);
      if (!row) return fail(404, 'not_found');
      if (!row.recordReleased) return fail(409, 'record_not_released');
      return ok({ released: true });
    });
  }

  recordingForProfessional(request: ApiRequest): Promise<ApiResponse> {
    return this.#asProfessional(request, async (professionalId) => {
      const id = request.params?.id ?? '';
      const input = attendanceRecordingSchema.safeParse(request.body);
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      if (!input.success) return fail(400, 'validation_failed', ['recording']);
      const row = await this.#store.readForProfessional(professionalId, id);
      if (!row) return fail(404, 'not_found');
      if (!row.professionalConsent || !row.patientConsent) {
        return fail(409, 'consent_required');
      }
      const saved = await this.#store.saveRecordingForProfessional(
        professionalId,
        id,
        input.data.recording,
      );
      return saved ? ok({ stored: true }) : fail(409, 'consent_required');
    });
  }

  createForOperator(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const input = attendanceOperatorCreateSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', ['patientAccountId', 'purpose']);
      }
      const id = randomUUID();
      const created = await this.#store.createForOperator(
        operator.operatorId,
        input.data.patientAccountId,
        input.data.purpose,
        id,
      );
      if (!created) return fail(404, 'not_found');
      const row = await this.#store.readForOperator(operator.operatorId, id);
      return row ? ok(professionalView(row), 201) : fail(404, 'not_found');
    });
  }

  readForOperator(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForOperator(operator.operatorId, id);
      return row ? ok(professionalView(row)) : fail(404, 'not_found');
    });
  }

  consentForOperator(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.consentForOperator(operator.operatorId, id);
      return row ? ok(professionalView(row)) : fail(404, 'not_found');
    });
  }

  addSignalForOperator(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      const input = attendanceSignalSchema.safeParse(request.body);
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      if (!input.success) return fail(400, 'validation_failed', ['payload']);
      const row = await this.#store.readForOperator(operator.operatorId, id);
      if (!row) return fail(404, 'not_found');
      await this.#store.addSignalForOperator(operator.operatorId, id, {
        id: randomUUID(),
        senderAccountId: operator.operatorId,
        kind: input.data.kind,
        payload: input.data.payload,
      });
      return ok({ stored: true }, 201);
    });
  }

  signalsForOperator(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForOperator(operator.operatorId, id);
      if (!row) return fail(404, 'not_found');
      return ok({ signals: await this.#store.signalsForOperator(operator.operatorId, id) });
    });
  }

  recordingForOperator(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      const input = attendanceRecordingSchema.safeParse(request.body);
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      if (!input.success) return fail(400, 'validation_failed', ['recording']);
      const row = await this.#store.readForOperator(operator.operatorId, id);
      if (!row) return fail(404, 'not_found');
      if (!row.professionalConsent || !row.patientConsent) {
        return fail(409, 'consent_required');
      }
      const saved = await this.#store.saveRecordingForOperator(
        operator.operatorId,
        id,
        input.data.recording,
      );
      return saved ? ok({ stored: true }) : fail(409, 'consent_required');
    });
  }

  refuseOperatorDelete(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const row = await this.#store.readForOperator(operator.operatorId, id);
      return row ? fail(403, 'patient_only') : fail(404, 'not_found');
    });
  }

  grant(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async () => {
      const id = request.params?.id ?? '';
      if (!uuidPattern.test(id)) return fail(404, 'not_found');
      const granted = await this.#store.grantProfessional(id);
      return granted ? ok({ professional: true }) : fail(404, 'not_found');
    });
  }

  async #asProfessional(
    request: ApiRequest,
    work: (professionalId: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#professionals.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) return fail(401, 'session_ended');
    // 021/AC-021.2, 027: a signed-in customer who is not an approved professional is refused
    // as not found, the same answer as a missing grant.
    if (session.roles.includes('unapproved')) return fail(404, 'not_found');
    return work(session.id);
  }
}
