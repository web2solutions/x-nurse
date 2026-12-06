import type { OperatorRole } from './role-gate';

/**
 * Operator sign-in rules of 003/FR-002: super admins and support must use a second factor at
 * every sign-in; a session ends after 30 minutes without action.
 */
export default class OperatorPolicy {
  static readonly idleMs = 30 * 60 * 1000;

  readonly #idleMs = OperatorPolicy.idleMs;

  readonly #secondFactorRoles: readonly OperatorRole[] = ['super admin', 'support'];

  requiresSecondFactor(roles: readonly string[]): boolean {
    return roles.some((role) => (this.#secondFactorRoles as readonly string[]).includes(role));
  }

  idle(lastUsedAt: Date, now: Date): boolean {
    return now.getTime() - lastUsedAt.getTime() >= this.#idleMs;
  }
}
