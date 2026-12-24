import { describe, expect, it } from 'bun:test';
import { ruleErrorMessage } from '@x-nurse/i18n';
import OperatorGate, { type AuditRow, type OperatorGateInput } from './operator-gate';
import {
  RoleMatrix, roleGrants, type OperatorAction, type OperatorRole, type RoleGrants,
} from './role-gate';

const at = new Date('2026-11-29T12:00:00.000Z');
const auditKeys = [
  'action',
  'after',
  'at',
  'before',
  'from',
  'justification',
  'operatorId',
  'result',
  'roles',
  'target',
];

function gate(
  roles: OperatorRole[],
  action: OperatorAction,
  active = true,
): OperatorGateInput {
  return {
    operatorId: 'operator-1',
    roles,
    active,
    action,
    target: 'account-1',
    from: '203.0.113.5',
    at,
    locale: 'en',
  };
}

function journal(): { rows: AuditRow[]; save: (row: AuditRow) => Promise<void> } {
  const rows: AuditRow[] = [];
  return {
    rows,
    save: async (row) => {
      rows.push(row);
    },
  };
}

describe('role gate', () => {
  it('rejects every denied role and writes an audit row', async () => {
    const denied = new RoleMatrix().deniedPairs();
    expect(denied).toHaveLength(34);
    expect(denied).toContainEqual({ role: 'support', action: 'catalog:write' });
    expect(denied).toContainEqual({ role: 'support', action: 'catalog:provenance' });
    expect(denied).toContainEqual({ role: 'affiliate finance', action: 'catalog:read' });

    await Promise.all(denied.map(async ({ role, action }) => {
      const book = journal();
      const result = await new OperatorGate(book.save).authorize(gate([role], action));
      expect(result).toEqual({
        status: 'rejected',
        error: {
          code: 'role_denied',
          message: ruleErrorMessage('en', 'role_denied'),
          fields: ['action'],
        },
      });
      expect(book.rows).toEqual([{
        operatorId: 'operator-1',
        roles: [role],
        action,
        target: 'account-1',
        before: null,
        after: null,
        at,
        from: '203.0.113.5',
        result: 'rejected',
        justification: null,
      }]);
      expect(Object.keys(book.rows[0] ?? {}).sort()).toEqual(auditKeys);
    }));
  });

  it('allows a granted role and still records the attempt', async () => {
    const book = journal();
    const result = await new OperatorGate(book.save).authorize(gate(['super admin'], 'operators:write'));
    expect(result).toEqual({ status: 'accepted', value: { action: 'operators:write' } });
    expect(book.rows[0]?.result).toBe('allowed');
  });

  it('allows the action when a second role grants it', async () => {
    const book = journal();
    const result = await new OperatorGate(book.save).authorize(gate(['affiliate finance', 'catalog editor'], 'catalog:write'));
    expect(result.status).toBe('accepted');
    expect(book.rows).toHaveLength(1);
  });

  it('rejects a deactivated operator and records that', async () => {
    const book = journal();
    const result = await new OperatorGate(book.save).authorize({
      ...gate(['super admin'], 'dashboard:read', false),
      locale: 'pt',
    });
    expect(result).toEqual({
      status: 'rejected',
      error: {
        code: 'operator_inactive',
        message: ruleErrorMessage('pt', 'operator_inactive'),
        fields: [],
      },
    });
    expect(book.rows[0]?.result).toBe('rejected');
  });

  it('keeps the confirmed grants immutable for every importer (003/FR-003)', () => {
    expect(Object.isFrozen(roleGrants)).toBe(true);
    expect(Object.isFrozen(roleGrants['catalog:write'])).toBe(true);
    expect(() => (roleGrants['catalog:write'] as OperatorRole[]).push('support')).toThrow(TypeError);
    expect(new RoleMatrix().allows(['support'], 'catalog:write')).toBe(false);
  });

  it('copies custom grants so a later change by the caller has no effect', () => {
    const custom = { ...roleGrants, 'catalog:write': ['super admin'] } as Record<
    OperatorAction,
    OperatorRole[]
    >;
    const matrix = new RoleMatrix(custom as RoleGrants);
    custom['catalog:write'].push('support');
    expect(matrix.allows(['support'], 'catalog:write')).toBe(false);
  });
});
