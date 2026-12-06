import {
  OperatorGate,
  RoleMatrix,
  type OperatorRole,
} from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

const matrix = new RoleMatrix();
const gate = new OperatorGate(async () => undefined, matrix);

export const revealAction = 'health:reveal' as const;

export function showsReveal(role: OperatorRole): boolean {
  return matrix.allows([role], revealAction);
}

export function showsCatalog(role: OperatorRole): boolean {
  return matrix.allows([role], 'catalog:read');
}

export async function callReveal(role: OperatorRole, locale: Locale): Promise<{
  code: string | null;
}> {
  const result = await gate.authorize({
    operatorId: 'op-1',
    roles: [role],
    active: true,
    action: revealAction,
    target: 'account-1',
    from: '203.0.113.5',
    at: new Date('2026-11-29T12:00:00.000Z'),
    locale,
  });
  return { code: result.status === 'rejected' ? result.error.code : null };
}

export async function callCatalog(role: OperatorRole, locale: Locale): Promise<{
  code: string | null;
}> {
  const result = await gate.authorize({
    operatorId: 'op-2',
    roles: [role],
    active: true,
    action: 'catalog:read',
    target: 'catalog',
    from: '203.0.113.5',
    at: new Date('2026-11-29T12:00:00.000Z'),
    locale,
  });
  return { code: result.status === 'rejected' ? result.error.code : null };
}
