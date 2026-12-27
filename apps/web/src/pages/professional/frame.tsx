import type { ReactNode } from 'react';
/** Professional modules sit inside the customer shell (032/FR-001, 033). */
export function ProfessionalFrame({ children }: { children: ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}
