import { describe, expect, it } from 'bun:test';
import { sanitizeAuditEvent, writeOperationalLog } from './audit-log';

describe('operational logs', () => {
  it('keeps a correlation code and drops health, password, and token fields', () => {
    const line = writeOperationalLog({
      correlationId: ' corr-1 ',
      message: 'sign-in failed',
      fields: {
        operatorId: 'operator-1',
        healthNotes: 'private note',
        password: 'secret-value',
        token: 'raw-token',
      },
    });

    expect(line).toEqual({
      correlationId: 'corr-1',
      message: 'sign-in failed',
      fields: { operatorId: 'operator-1' },
    });
    expect(JSON.stringify(line)).toBe(
      '{"correlationId":"corr-1","message":"sign-in failed","fields":{"operatorId":"operator-1"}}',
    );
  });

  it('drops health content from the audit payload', () => {
    const event = sanitizeAuditEvent({
      id: '99999999-9999-4999-8999-999999999999',
      operatorId: 'operator-1',
      roles: ['support'],
      action: 'catalog:write',
      target: 'product-1',
      before: { halfLife: '2 h', healthNotes: 'private note' },
      after: { halfLife: '3 h', password: 'secret-value', token: 'raw-token' },
      at: new Date('2026-11-29T12:00:00.000Z'),
      from: '203.0.113.5',
      result: 'rejected',
      correlationId: 'corr-1',
    });

    expect(event.before).toEqual({ halfLife: '2 h' });
    expect(event.after).toEqual({ halfLife: '3 h' });
    expect(() => writeOperationalLog({
      correlationId: '   ',
      message: 'sign-in failed',
      fields: {},
    })).toThrow('Correlation code is required');
  });
});
