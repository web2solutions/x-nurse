export const operatorRoles = Object.freeze([
  'super admin',
  'catalog editor',
  'support',
  'affiliate finance',
] as const);

export type OperatorRole = (typeof operatorRoles)[number];

export const operatorActions = Object.freeze([
  'operators:write',
  'catalog:write',
  'catalog:read',
  'catalog:provenance',
  'recipes:review',
  'news:write',
  'news:read',
  'accounts:read',
  'accounts:support',
  'health:reveal',
  'deletion:write',
  'professionals:write',
  'feedback:write',
  'affiliates:write',
  'audit:read-all',
  'audit:read-own',
  'operations:write',
  'terms:write',
  'dashboard:read',
] as const);

export type OperatorAction = (typeof operatorActions)[number];

export type RoleGrants = Readonly<Record<OperatorAction, readonly OperatorRole[]>>;

/** A copy of the grants that no caller can change, at the top level or in a role list. */
function frozenGrants(grants: RoleGrants): RoleGrants {
  const entries = operatorActions.map((action) => [action, Object.freeze([...grants[action]])]);
  return Object.freeze(Object.fromEntries(entries) as RoleGrants);
}

/** Confirmed by the owner on 2026-11-29 (spec 003, section 6.1). */
export const roleGrants: RoleGrants = frozenGrants({
  'operators:write': ['super admin'],
  'catalog:write': ['super admin', 'catalog editor'],
  'catalog:read': ['super admin', 'catalog editor', 'support'],
  'catalog:provenance': ['super admin', 'catalog editor'],
  // Reading and deciding about the recipes of the catalog (037/FR-001).
  'recipes:review': ['super admin', 'catalog editor'],
  'news:write': ['super admin', 'catalog editor'],
  'news:read': ['super admin', 'catalog editor', 'support'],
  'accounts:read': ['super admin', 'support'],
  // Resending confirmation and recovery mail (003/FR-014): the "Accounts and groups" row.
  'accounts:support': ['super admin', 'support'],
  'health:reveal': ['super admin', 'support'],
  'deletion:write': ['super admin', 'support'],
  // Checking the registration of a professional account (021/FR-021).
  'professionals:write': ['super admin', 'support'],
  'feedback:write': ['super admin', 'support'],
  'affiliates:write': ['super admin', 'affiliate finance'],
  'audit:read-all': ['super admin'],
  'audit:read-own': operatorRoles,
  'operations:write': ['super admin'],
  'terms:write': ['super admin'],
  'dashboard:read': operatorRoles,
});

/** Which operator roles may perform which backoffice action (003/FR-003). */
export class RoleMatrix {
  readonly #grants: RoleGrants;

  constructor(grants: RoleGrants = roleGrants) {
    this.#grants = frozenGrants(grants);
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
