import type { OperatorRole } from '@x-nurse/domain';

export type DeskOperator = {
  id: string;
  email: string;
  roles: OperatorRole[];
  active: boolean;
};

export const operatorDesk = 'operators';

export function createOperators(seed: DeskOperator[]) {
  let rows = seed.map((row) => ({ ...row, roles: [...row.roles] }));

  function isLastSuperAdmin(id: string): boolean {
    const supers = rows.filter((row) => row.roles.includes('super admin'));
    return supers.length === 1 && supers[0]?.id === id;
  }

  return {
    list: () => rows,
    invite(email: string) {
      rows = [...rows, {
        id: email,
        email,
        roles: [],
        active: true,
      }];
    },
    grant(id: string, role: OperatorRole) {
      rows = rows.map((row) => (
        row.id === id ? { ...row, roles: [...row.roles, role] } : row
      ));
    },
    removeRole(id: string, role: OperatorRole): string | null {
      if (role === 'super admin' && isLastSuperAdmin(id)) {
        return 'last_super_admin';
      }
      rows = rows.map((row) => (
        row.id === id ? { ...row, roles: row.roles.filter((item) => item !== role) } : row
      ));
      return null;
    },
    remove(id: string): string | null {
      if (isLastSuperAdmin(id)) {
        return 'last_super_admin';
      }
      rows = rows.filter((row) => row.id !== id);
      return null;
    },
    deactivate(id: string) {
      rows = rows.map((row) => (row.id === id ? { ...row, active: false } : row));
    },
  };
}
