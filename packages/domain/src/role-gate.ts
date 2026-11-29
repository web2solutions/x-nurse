import {
  ruleErrorMessage,
  type Locale,
  type RuleCode,
} from '@x-nurse/i18n';
import type { RuleResult } from './rules';

export const operatorRoles = [
  'super admin',
  'catalog editor',
  'support',
  'affiliate finance',
] as const;

export type OperatorRole = (typeof operatorRoles)[number];

export const operatorActions = [
  'operators:write',
  'catalog:write',
  'catalog:read',
  'news:write',
  'news:read',
  'accounts:read',
  'health:reveal',
  'deletion:write',
  'feedback:write',
  'affiliates:write',
  'audit:read-all',
  'audit:read-own',
  'operations:write',
  'terms:write',
  'dashboard:read',
] as const;

export type OperatorAction = (typeof operatorActions)[number];

const grants: Record<OperatorAction, readonly OperatorRole[]> = {
  'operators:write': ['super admin'],
  'catalog:write': ['super admin', 'catalog editor'],
  'catalog:read': ['super admin', 'catalog editor', 'support'],
  'news:write': ['super admin', 'catalog editor'],
  'news:read': ['super admin', 'catalog editor', 'support'],
  'accounts:read': ['super admin', 'support'],
  'health:reveal': ['super admin', 'support'],
  'deletion:write': ['super admin', 'support'],
  'feedback:write': ['super admin', 'support'],
  'affiliates:write': ['super admin', 'affiliate finance'],
  'audit:read-all': ['super admin'],
  'audit:read-own': operatorRoles,
  'operations:write': ['super admin'],
  'terms:write': ['super admin'],
  'dashboard:read': operatorRoles,
};

export type AuditRow = {
  operatorId: string;
  roles: OperatorRole[];
  action: OperatorAction;
  target: string;
  before: null;
  after: null;
  at: Date;
  from: string;
  result: 'rejected' | 'allowed';
};

export type OperatorGateInput = {
  operatorId: string;
  roles: OperatorRole[];
  active: boolean;
  action: OperatorAction;
  target: string;
  from: string;
  at: Date;
  locale: Locale;
};

function reject(locale: Locale, code: RuleCode, fields: string[]): RuleResult<never> {
  return {
    status: 'rejected',
    error: {
      code,
      message: ruleErrorMessage(locale, code),
      fields,
    },
  };
}

export function roleAllows(roles: readonly OperatorRole[], action: OperatorAction): boolean {
  return roles.some((role) => grants[action].includes(role));
}

export function deniedRoleActions(): { role: OperatorRole; action: OperatorAction }[] {
  return operatorActions.flatMap((action) => (
    operatorRoles
      .filter((role) => !roleAllows([role], action))
      .map((role) => ({ role, action }))
  ));
}

function auditRow(
  input: OperatorGateInput,
  result: AuditRow['result'],
): AuditRow {
  return {
    operatorId: input.operatorId,
    roles: input.roles,
    action: input.action,
    target: input.target,
    before: null,
    after: null,
    at: input.at,
    from: input.from,
    result,
  };
}

export async function authorizeOperator(
  input: OperatorGateInput,
  saveAudit: (row: AuditRow) => Promise<void>,
): Promise<RuleResult<{ action: OperatorAction }>> {
  if (!input.active) {
    await saveAudit(auditRow(input, 'rejected'));
    return reject(input.locale, 'operator_inactive', []);
  }
  if (!roleAllows(input.roles, input.action)) {
    await saveAudit(auditRow(input, 'rejected'));
    return reject(input.locale, 'role_denied', ['action']);
  }
  await saveAudit(auditRow(input, 'allowed'));
  return { status: 'accepted', value: { action: input.action } };
}
