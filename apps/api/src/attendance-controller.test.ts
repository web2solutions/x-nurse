import { describe, expect, it } from 'bun:test';
import type { PostgresAttendanceStore } from '@x-nurse/adapters';
import type { CustomerContext, CustomerSessions, OperatorSignIn } from '@x-nurse/application';
import AttendanceController from './attendance-controller';
import CustomerGate from './customer-gate';
import type { ApiRequest } from './router';

const professionalId = '22222222-2222-4222-8222-222222222222';
const patientId = '33333333-3333-4333-8333-333333333333';
const attendanceId = '44444444-4444-4444-8444-444444444444';

const customerOf = (accountId: string): CustomerContext => ({
  accountId,
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'America/Sao_Paulo',
  confirmationMode: 'manual',
  memberId: accountId,
  role: 'owner',
});

const request = (patch: Partial<ApiRequest>): ApiRequest => ({
  method: 'POST',
  path: '/v1/app/attendances',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${professionalId}` },
  body: {},
  ...patch,
});

function gate(accountId: string): CustomerGate {
  const sessions = {
    customer: () => Promise.resolve(customerOf(accountId)),
  } as unknown as CustomerSessions;
  return new CustomerGate(sessions, (token) => token);
}

function operators(): OperatorSignIn {
  return {
    session: async (token: string) => (
      token === 'op'
        ? { id: professionalId, email: 'op@example.com', roles: [] }
        : null
    ),
  } as unknown as OperatorSignIn;
}

function professionals(): OperatorSignIn {
  return {
    session: async (token: string) => {
      if (token === 'pro') return { id: professionalId, email: 'pro@example.com', roles: [] };
      if (token === 'pending') {
        return { id: professionalId, email: 'pending@example.com', roles: ['unapproved'] };
      }
      return null;
    },
  } as unknown as OperatorSignIn;
}

type Row = {
  professionalConsent: boolean;
  patientConsent: boolean;
};

describe('attendance controller (023/FR-014, FR-015)', () => {
  it('refuses a non-professional, one consent, and a bad id', async () => {
    const rows = new Map<string, Row & { recordReleased: boolean }>();
    rows.set(attendanceId, {
      professionalConsent: false, patientConsent: false, recordReleased: false,
    });
    const readRow = (id: string) => {
      const row = rows.get(id);
      if (!row) return null;
      return {
        id,
        professionalAccountId: professionalId,
        patientAccountId: patientId,
        professionalConsent: row.professionalConsent,
        patientConsent: row.patientConsent,
        recordingStored: false,
        recordReleased: row.recordReleased,
      };
    };
    const store = {
      isProfessional: async (id: string) => id === professionalId,
      grantProfessional: async (id: string) => id === professionalId,
      create: async (row: { id: string }) => {
        rows.set(row.id, {
          professionalConsent: false, patientConsent: false, recordReleased: false,
        });
      },
      read: async (_account: string, id: string) => readRow(id),
      release: async (account: string, id: string) => {
        const row = rows.get(id);
        if (!row || account !== patientId) return null;
        row.recordReleased = true;
        return readRow(id);
      },
      consent: async (account: string, id: string) => {
        const row = rows.get(id);
        if (!row) return null;
        if (account === professionalId) row.professionalConsent = true;
        else row.patientConsent = true;
        return readRow(id);
      },
      addSignal: async () => undefined,
      signals: async () => [],
      saveRecording: async () => true,
    } as unknown as PostgresAttendanceStore;

    const professional = new AttendanceController(
      store,
      gate(professionalId),
      operators(),
      professionals(),
    );
    const patient = new AttendanceController(
      store,
      gate(patientId),
      operators(),
      professionals(),
    );
    const asPatient = { authorization: `Bearer ${patientId}` };

    expect((await professional.create(request({ body: {} }))).status).toBe(400);
    expect((await patient.create(request({
      headers: asPatient,
      body: { patientAccountId: professionalId },
    }))).status).toBe(403);
    expect((await professional.create(request({
      body: { patientAccountId: professionalId },
    }))).status).toBe(403);

    expect((await professional.create(request({
      body: { patientAccountId: patientId },
    }))).status).toBe(403);
    const id = attendanceId;

    expect((await professional.read(request({ params: { id: 'nope' } }))).status).toBe(404);
    const opened = await professional.read(request({ params: { id } }));
    expect(opened.status).toBe(200);
    expect((opened.body as { viewerRole: string }).viewerRole).toBe('professional');

    expect((await professional.consent(request({ params: { id: 'nope' } }))).status).toBe(404);
    expect((await professional.consent(request({
      params: { id: '55555555-5555-4555-8555-555555555555' },
    }))).status).toBe(404);
    expect((await professional.consent(request({ params: { id } }))).status).toBe(200);

    expect((await professional.recording(request({
      params: { id },
      body: { recording: 'dGVzdGU=' },
    }))).status).toBe(409);
    await patient.consent(request({ headers: asPatient, params: { id } }));
    expect((await professional.recording(request({
      params: { id },
      body: {},
    }))).status).toBe(400);
    expect((await professional.recording(request({
      params: { id: 'nope' },
      body: { recording: 'dGVzdGU=' },
    }))).status).toBe(404);
    expect((await professional.recording(request({
      params: { id: '55555555-5555-4555-8555-555555555555' },
      body: { recording: 'dGVzdGU=' },
    }))).status).toBe(404);
    expect((await professional.recording(request({
      params: { id },
      body: { recording: 'dGVzdGU=' },
    }))).status).toBe(200);

    expect((await professional.addSignal(request({
      params: { id: 'nope' },
      body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(404);
    expect((await professional.addSignal(request({
      params: { id },
      body: { kind: 'nope', payload: '{}' },
    }))).status).toBe(400);
    expect((await professional.addSignal(request({
      params: { id: '55555555-5555-4555-8555-555555555555' },
      body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(404);
    expect((await professional.addSignal(request({
      params: { id },
      body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(201);

    expect((await professional.signals(request({ params: { id: 'nope' } }))).status).toBe(404);
    expect((await professional.signals(request({
      params: { id: '55555555-5555-4555-8555-555555555555' },
    }))).status).toBe(404);
    expect((await professional.release(request({ params: { id: 'nope' } }))).status).toBe(404);
    expect((await professional.release(request({ params: { id } }))).status).toBe(404);
    expect((await patient.release(request({ headers: asPatient, params: { id } }))).status)
      .toBe(200);
    expect((await professional.signals(request({ params: { id } }))).status).toBe(200);

    expect((await professional.grant(request({
      headers: { authorization: 'Bearer op' },
      params: { id: 'nope' },
    }))).status).toBe(404);
    expect((await professional.grant(request({
      headers: { authorization: 'Bearer op' },
      params: { id: patientId },
    }))).status).toBe(404);
    expect((await professional.grant(request({
      headers: { authorization: 'Bearer op' },
      params: { id: professionalId },
    }))).status).toBe(200);
  });

  it('lets a spec 021 professional open attendance from a grant', async () => {
    const grantId = '55555555-5555-4555-8555-555555555555';
    const rows = new Map<string, {
      professionalConsent: boolean;
      patientConsent: boolean;
      grantId: string;
      recordReleased: boolean;
    }>();
    const readRow = (id: string) => {
      const row = rows.get(id);
      if (!row) return null;
      return {
        id,
        professionalAccountId: professionalId,
        patientAccountId: patientId,
        grantId: row.grantId,
        professionalConsent: row.professionalConsent,
        patientConsent: row.patientConsent,
        recordingStored: false,
        recordReleased: row.recordReleased,
      };
    };
    const store = {
      createForProfessional: async (_pro: string, grant: string, id: string) => {
        if (grant !== grantId) return false;
        rows.set(id, {
          professionalConsent: false,
          patientConsent: false,
          grantId: grant,
          recordReleased: false,
        });
        return true;
      },
      readForProfessional: async (_pro: string, id: string) => readRow(id),
      consentForProfessional: async (_pro: string, id: string) => {
        const row = rows.get(id);
        if (!row) return null;
        row.professionalConsent = true;
        return readRow(id);
      },
      addSignalForProfessional: async () => undefined,
      signalsForProfessional: async () => [],
      saveRecordingForProfessional: async () => true,
      listForPatient: async () => [],
      read: async () => null,
      consent: async (_account: string, id: string) => {
        const row = rows.get(id);
        if (!row) return null;
        row.patientConsent = true;
        return readRow(id);
      },
      release: async (_account: string, id: string) => {
        const row = rows.get(id);
        if (!row) return null;
        row.recordReleased = true;
        return readRow(id);
      },
    } as unknown as PostgresAttendanceStore;
    const controller = new AttendanceController(
      store,
      gate(patientId),
      operators(),
      professionals(),
    );
    const asPro = { authorization: 'Bearer pro' };

    expect((await controller.createForProfessional(request({
      headers: { authorization: 'Bearer nope' },
      body: { grantId },
    }))).status).toBe(401);
    expect((await controller.createForProfessional(request({
      headers: { authorization: 'Bearer pending' },
      body: { grantId },
    }))).status).toBe(404);
    expect((await controller.createForProfessional(request({
      headers: asPro,
      body: {},
    }))).status).toBe(400);
    expect((await controller.createForProfessional(request({
      headers: asPro,
      body: { grantId: attendanceId },
    }))).status).toBe(404);

    const created = await controller.createForProfessional(request({
      headers: asPro,
      body: { grantId },
    }));
    expect(created.status).toBe(201);
    expect((created.body as { patientAccountId?: string }).patientAccountId).toBeUndefined();
    expect((created.body as { grantId: string }).grantId).toBe(grantId);
    const { id } = created.body as { id: string };

    expect((await controller.readForProfessional(request({
      headers: asPro, params: { id: 'nope' },
    }))).status).toBe(404);
    expect((await controller.readForProfessional(request({
      headers: asPro, params: { id },
    }))).status).toBe(200);
    expect((await controller.recordForProfessional(request({
      headers: asPro, params: { id },
    }))).status).toBe(409);
    expect((await controller.consentForProfessional(request({
      headers: asPro, params: { id },
    }))).status).toBe(200);
    expect((await controller.recordingForProfessional(request({
      headers: asPro, params: { id }, body: { recording: 'dGVzdGU=' },
    }))).status).toBe(409);
    await controller.consent(request({
      headers: { authorization: `Bearer ${patientId}` }, params: { id },
    }));
    expect((await controller.recordingForProfessional(request({
      headers: asPro, params: { id }, body: { recording: 'dGVzdGU=' },
    }))).status).toBe(200);
    await controller.release(request({
      headers: { authorization: `Bearer ${patientId}` }, params: { id },
    }));
    expect((await controller.recordForProfessional(request({
      headers: asPro, params: { id },
    }))).status).toBe(200);
    expect((await controller.addSignalForProfessional(request({
      headers: asPro, params: { id }, body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(201);
    expect((await controller.signalsForProfessional(request({
      headers: asPro, params: { id },
    }))).status).toBe(200);
    expect((await controller.list(request({
      headers: { authorization: `Bearer ${patientId}` },
    }))).status).toBe(200);
  });

  it('lets the patient delete a recording and refuses the professional', async () => {
    const store = {
      read: async (account: string, id: string) => (
        id === attendanceId && (account === patientId || account === professionalId)
          ? {
            id,
            professionalAccountId: professionalId,
            patientAccountId: patientId,
            grantId: null,
            purpose: null,
            professionalConsent: true,
            patientConsent: true,
            recordingStored: true,
            recordReleased: false,
          }
          : null
      ),
      deleteRecording: async (account: string, id: string) => (
        account === patientId && id === attendanceId
          ? {
            id,
            professionalAccountId: professionalId,
            patientAccountId: patientId,
            grantId: null,
            purpose: null,
            professionalConsent: true,
            patientConsent: true,
            recordingStored: false,
            recordReleased: false,
          }
          : null
      ),
      readForProfessional: async (_pro: string, id: string) => (
        id === attendanceId
          ? {
            id,
            professionalAccountId: professionalId,
            patientAccountId: patientId,
            grantId: null,
            purpose: null,
            professionalConsent: true,
            patientConsent: true,
            recordingStored: true,
            recordReleased: false,
          }
          : null
      ),
    } as unknown as PostgresAttendanceStore;
    const patient = new AttendanceController(store, gate(patientId), operators(), professionals());
    const professional = new AttendanceController(
      store,
      gate(professionalId),
      operators(),
      professionals(),
    );
    expect((await patient.deleteRecording(request({
      headers: { authorization: `Bearer ${patientId}` },
      params: { id: attendanceId },
    }))).status).toBe(200);
    expect((await professional.deleteRecording(request({
      headers: { authorization: `Bearer ${professionalId}` },
      params: { id: attendanceId },
    }))).status).toBe(403);
    expect((await professional.refuseProfessionalDelete(request({
      headers: { authorization: 'Bearer pro' },
      params: { id: attendanceId },
    }))).status).toBe(403);
  });

  it('lets an operator start a kyc session and a test session', async () => {
    const created: { purpose: string }[] = [];
    const store = {
      createForOperator: async (
        _operator: string,
        patient: string,
        purpose: 'kyc' | 'test',
        id: string,
      ) => {
        if (patient !== patientId) return false;
        created.push({ purpose });
        return id.length > 0;
      },
      readForOperator: async (_operator: string, id: string) => ({
        id,
        professionalAccountId: professionalId,
        patientAccountId: patientId,
        grantId: null,
        purpose: created[created.length - 1]?.purpose ?? 'kyc',
        professionalConsent: false,
        patientConsent: false,
        recordingStored: false,
        recordReleased: false,
      }),
    } as unknown as PostgresAttendanceStore;
    const controller = new AttendanceController(
      store,
      gate(patientId),
      operators(),
      professionals(),
    );
    expect((await controller.createForOperator(request({
      headers: { authorization: 'Bearer nope' },
      body: { patientAccountId: patientId, purpose: 'kyc' },
    }))).status).toBe(401);
    const kyc = await controller.createForOperator(request({
      headers: { authorization: 'Bearer op' },
      body: { patientAccountId: patientId, purpose: 'kyc' },
    }));
    expect(kyc.status).toBe(201);
    expect((kyc.body as { purpose: string }).purpose).toBe('kyc');
    const testSession = await controller.createForOperator(request({
      headers: { authorization: 'Bearer op' },
      body: { patientAccountId: patientId, purpose: 'test' },
    }));
    expect(testSession.status).toBe(201);
    expect((testSession.body as { purpose: string }).purpose).toBe('test');
  });

  it('lets an operator read, consent, signal, record, and refuse a delete', async () => {
    const row = {
      id: attendanceId,
      professionalAccountId: professionalId,
      patientAccountId: patientId,
      grantId: null,
      purpose: 'kyc' as const,
      professionalConsent: false,
      patientConsent: true,
      recordingStored: false,
      recordReleased: false,
    };
    const signals: { kind: string }[] = [];
    const store = {
      readForOperator: async (_operator: string, id: string) => (
        id === attendanceId ? { ...row } : null
      ),
      consentForOperator: async () => {
        row.professionalConsent = true;
        return { ...row };
      },
      addSignalForOperator: async (
        _operator: string,
        _id: string,
        signal: { kind: string },
      ) => {
        signals.push(signal);
      },
      signalsForOperator: async () => signals,
      saveRecordingForOperator: async () => row.professionalConsent && row.patientConsent,
    } as unknown as PostgresAttendanceStore;
    const controller = new AttendanceController(
      store,
      gate(patientId),
      operators(),
      professionals(),
    );
    const asOp = { authorization: 'Bearer op' };
    expect((await controller.createForOperator(request({
      headers: asOp,
      body: {},
    }))).status).toBe(400);
    expect((await controller.readForOperator(request({
      headers: asOp, params: { id: 'nope' },
    }))).status).toBe(404);
    expect((await controller.readForOperator(request({
      headers: asOp, params: { id: attendanceId },
    }))).status).toBe(200);
    expect((await controller.consentForOperator(request({
      headers: asOp, params: { id: attendanceId },
    }))).status).toBe(200);
    expect((await controller.addSignalForOperator(request({
      headers: asOp, params: { id: attendanceId }, body: {},
    }))).status).toBe(400);
    expect((await controller.addSignalForOperator(request({
      headers: asOp,
      params: { id: attendanceId },
      body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(201);
    expect((await controller.signalsForOperator(request({
      headers: asOp, params: { id: attendanceId },
    }))).status).toBe(200);
    expect((await controller.recordingForOperator(request({
      headers: asOp, params: { id: attendanceId }, body: {},
    }))).status).toBe(400);
    expect((await controller.recordingForOperator(request({
      headers: asOp,
      params: { id: attendanceId },
      body: { recording: 'dGVzdGU=' },
    }))).status).toBe(200);
    expect((await controller.refuseOperatorDelete(request({
      headers: asOp, params: { id: attendanceId },
    }))).status).toBe(403);
    expect((await controller.refuseOperatorDelete(request({
      headers: asOp, params: { id: 'nope' },
    }))).status).toBe(404);
  });
});
