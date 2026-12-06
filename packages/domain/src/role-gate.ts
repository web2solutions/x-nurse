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

export type RoleGrants = Record<OperatorAction, readonly OperatorRole[]>;

/** Confirmed by the owner on 2026-11-29 (spec 003, section 6.1). */
export const roleGrants: RoleGrants = {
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

/** Which operator roles may perform which backoffice action (003/FR-003). */
export class RoleMatrix {
  readonly #grants: RoleGrants;

  constructor(grants: RoleGrants = roleGrants) {
    this.#grants = grants;
  }

  allows(roles: readonly OperatorRole[], action: OperatorAction): boolean {
    return roles.some((role) => this.#grants[action].includes(role));
  }

  /** Every role and action pair the matrix refuses, for the deny-by-default test. */
  deniedPairs(): { role: OperatorRole; action: OperatorAction }[] {
    return operatorActions.flatMap((action) => (
      operatorRoles
        .filter((role) => !this.allows([role], action))
        .map((role) => ({ role, action }))
    ));
  }
}
