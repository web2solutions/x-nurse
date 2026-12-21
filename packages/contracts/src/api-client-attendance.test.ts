import { describe, expect, it } from 'bun:test';
import ApiClient, { type FetchLike } from './api-client';

const view = {
  id: '44444444-4444-4444-8444-444444444444',
  professionalAccountId: '22222222-2222-4222-8222-222222222222',
  patientAccountId: '33333333-3333-4333-8333-333333333333',
  professionalConsent: false,
  patientConsent: false,
  recordingStored: false,
  recordReleased: false,
  viewerRole: 'professional' as const,
};

describe('attendance client (023/FR-014, FR-015)', () => {
  it('reads and writes one attendance through the customer routes', async () => {
    const seen: string[] = [];
    const fetchLike: FetchLike = async (input, init) => {
      seen.push(`${init?.method ?? 'GET'} ${input}`);
      if (String(input).endsWith('/signals') && (init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify({
          signals: [{
            id: '55555555-5555-4555-8555-555555555555',
            senderAccountId: view.professionalAccountId,
            kind: 'offer',
            payload: '{}',
          }],
        }), { status: 200 });
      }
      if (
        (String(input).endsWith('/signals') || String(input).endsWith('/recording'))
        && (init?.method ?? 'GET') === 'POST'
      ) {
        return new Response(JSON.stringify({ stored: true }), { status: 201 });
      }
      return new Response(JSON.stringify(view), { status: 200 });
    };
    const client = new ApiClient('http://api.test', fetchLike);
    await expect(client.createAttendance('t', view.patientAccountId)).resolves.toEqual(view);
    await expect(client.readAttendance('t', view.id)).resolves.toEqual(view);
    await expect(client.consentAttendance('t', view.id)).resolves.toEqual(view);
    await client.sendAttendanceSignal('t', view.id, 'offer', '{}');
    await expect(client.attendanceSignals('t', view.id)).resolves.toHaveLength(1);
    await client.saveAttendanceRecording('t', view.id, 'dGVzdGU=');
    await expect(client.releaseAttendanceRecord('t', view.id)).resolves.toEqual(view);
    await expect(client.deleteAttendanceRecording('t', view.id)).resolves.toEqual(view);
    expect(seen).toEqual([
      'POST http://api.test/v1/app/attendances',
      `GET http://api.test/v1/app/attendances/${view.id}`,
      `POST http://api.test/v1/app/attendances/${view.id}/consent`,
      `POST http://api.test/v1/app/attendances/${view.id}/signals`,
      `GET http://api.test/v1/app/attendances/${view.id}/signals`,
      `POST http://api.test/v1/app/attendances/${view.id}/recording`,
      `POST http://api.test/v1/app/attendances/${view.id}/release`,
      `DELETE http://api.test/v1/app/attendances/${view.id}/recording`,
    ]);
  });

  it('reads and writes one attendance through the professional routes', async () => {
    const seen: string[] = [];
    const professionalView = {
      ...view,
      patientAccountId: undefined,
      grantId: '55555555-5555-4555-8555-555555555555',
    };
    const fetchLike: FetchLike = async (input, init) => {
      seen.push(`${init?.method ?? 'GET'} ${input}`);
      if (String(input).endsWith('/v1/app/attendances') && (init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify({ attendances: [view] }), { status: 200 });
      }
      if (String(input).endsWith('/signals') && (init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify({
          signals: [{
            id: '55555555-5555-4555-8555-555555555555',
            senderAccountId: view.professionalAccountId,
            kind: 'offer',
            payload: '{}',
          }],
        }), { status: 200 });
      }
      if (String(input).endsWith('/signals') || String(input).endsWith('/recording')) {
        return new Response(JSON.stringify({ stored: true }), { status: 201 });
      }
      if (String(input).endsWith('/record')) {
        return new Response(JSON.stringify({ released: true }), { status: 200 });
      }
      return new Response(JSON.stringify(professionalView), { status: 200 });
    };
    const client = new ApiClient('http://api.test', fetchLike);
    await expect(client.listAttendances('t')).resolves.toHaveLength(1);
    await expect(client.createProfessionalAttendance('t', professionalView.grantId))
      .resolves.toEqual(professionalView);
    await expect(client.readProfessionalAttendance('t', view.id)).resolves.toEqual(professionalView);
    await expect(client.consentProfessionalAttendance('t', view.id))
      .resolves.toEqual(professionalView);
    await client.sendProfessionalAttendanceSignal('t', view.id, 'offer', '{}');
    await expect(client.professionalAttendanceSignals('t', view.id)).resolves.toHaveLength(1);
    await client.saveProfessionalAttendanceRecording('t', view.id, 'dGVzdGU=');
    await expect(client.readProfessionalAttendanceRecord('t', view.id))
      .resolves.toEqual({ released: true });
    expect(seen).toEqual([
      'GET http://api.test/v1/app/attendances',
      'POST http://api.test/v1/professional/attendances',
      `GET http://api.test/v1/professional/attendances/${view.id}`,
      `POST http://api.test/v1/professional/attendances/${view.id}/consent`,
      `POST http://api.test/v1/professional/attendances/${view.id}/signals`,
      `GET http://api.test/v1/professional/attendances/${view.id}/signals`,
      `POST http://api.test/v1/professional/attendances/${view.id}/recording`,
      `GET http://api.test/v1/professional/attendances/${view.id}/record`,
    ]);
  });

  it('reads and writes one attendance through the operator routes', async () => {
    const seen: string[] = [];
    const operatorView = {
      ...view,
      purpose: 'kyc' as const,
    };
    const fetchLike: FetchLike = async (input, init) => {
      seen.push(`${init?.method ?? 'GET'} ${input}`);
      if (String(input).endsWith('/signals') && (init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify({
          signals: [{
            id: '55555555-5555-4555-8555-555555555555',
            senderAccountId: view.professionalAccountId,
            kind: 'offer',
            payload: '{}',
          }],
        }), { status: 200 });
      }
      if (String(input).endsWith('/signals') || String(input).endsWith('/recording')) {
        return new Response(JSON.stringify({ stored: true }), { status: 201 });
      }
      return new Response(JSON.stringify(operatorView), { status: 200 });
    };
    const client = new ApiClient('http://api.test', fetchLike);
    await expect(client.createOperatorAttendance('t', view.patientAccountId, 'kyc'))
      .resolves.toEqual(operatorView);
    await expect(client.readOperatorAttendance('t', view.id)).resolves.toEqual(operatorView);
    await expect(client.consentOperatorAttendance('t', view.id)).resolves.toEqual(operatorView);
    await client.sendOperatorAttendanceSignal('t', view.id, 'offer', '{}');
    await expect(client.operatorAttendanceSignals('t', view.id)).resolves.toHaveLength(1);
    await client.saveOperatorAttendanceRecording('t', view.id, 'dGVzdGU=');
    expect(seen).toEqual([
      'POST http://api.test/v1/admin/attendances',
      `GET http://api.test/v1/admin/attendances/${view.id}`,
      `POST http://api.test/v1/admin/attendances/${view.id}/consent`,
      `POST http://api.test/v1/admin/attendances/${view.id}/signals`,
      `GET http://api.test/v1/admin/attendances/${view.id}/signals`,
      `POST http://api.test/v1/admin/attendances/${view.id}/recording`,
    ]);
  });
});
