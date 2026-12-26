import type { ReactNode } from 'react';
/** Professional modules sit inside the customer shell (027/FR-008). */
export function ProfessionalFrame({ children }: { children: ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}
