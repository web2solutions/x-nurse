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

type Row = {
  professionalConsent: boolean;
  patientConsent: boolean;
};

describe('attendance controller (021/FR-014, FR-015)', () => {
  it('refuses a non-professional, one consent, and a bad id', async () => {
    const rows = new Map<string, Row>();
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
      };
    };
    const store = {
      isProfessional: async (id: string) => id === professionalId,
      grantProfessional: async (id: string) => id === professionalId,
      create: async (row: { id: string }) => {
        rows.set(row.id, { professionalConsent: false, patientConsent: false });
      },
      read: async (_account: string, id: string) => readRow(id),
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

    const professional = new AttendanceController(store, gate(professionalId), operators());
    const patient = new AttendanceController(store, gate(patientId), operators());
    const asPatient = { authorization: `Bearer ${patientId}` };

    expect((await professional.create(request({ body: {} }))).status).toBe(400);
    expect((await patient.create(request({
      headers: asPatient,
      body: { patientAccountId: professionalId },
    }))).status).toBe(403);
    expect((await professional.create(request({
      body: { patientAccountId: professionalId },
    }))).status).toBe(400);

    const created = await professional.create(request({
      body: { patientAccountId: patientId },
    }));
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };

    expect((await professional.read(request({ params: { id: 'nope' } }))).status).toBe(404);
    expect((await professional.read(request({ params: { id: attendanceId } }))).status)
      .toBe(404);
    const opened = await professional.read(request({ params: { id } }));
    expect(opened.status).toBe(200);
    expect((opened.body as { viewerRole: string }).viewerRole).toBe('professional');

    expect((await professional.consent(request({ params: { id: 'nope' } }))).status).toBe(404);
    expect((await professional.consent(request({ params: { id: attendanceId } }))).status)
      .toBe(404);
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
      params: { id: attendanceId },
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
      params: { id: attendanceId },
      body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(404);
    expect((await professional.addSignal(request({
      params: { id },
      body: { kind: 'offer', payload: '{}' },
    }))).status).toBe(201);

    expect((await professional.signals(request({ params: { id: 'nope' } }))).status).toBe(404);
    expect((await professional.signals(request({ params: { id: attendanceId } }))).status)
      .toBe(404);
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
});
