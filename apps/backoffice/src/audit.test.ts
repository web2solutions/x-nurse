import { describe, expect, it } from 'bun:test';
import { exportAudit, queryAudit, type AuditEntry } from './audit';

const rows: AuditEntry[] = [
  {
    operatorId: 'ana', action: 'catalog:write', target: 'product-1', at: '2026-11-29',
  },
  {
    operatorId: 'bia', action: 'accounts:read', target: 'account-1', at: '2026-11-29',
  },
];

describe('audit', () => {
  it('filters by operator and announces a background export when it is ready', async () => {
    expect(queryAudit(rows, 'ana').map((row) => row.operatorId)).toEqual(['ana']);
    const heard: string[] = [];
    const exported = await exportAudit(rows, (message) => {
      heard.push(message);
    });
    expect(heard).toEqual(['ready']);
    expect(exported).toHaveLength(2);
  });
});
