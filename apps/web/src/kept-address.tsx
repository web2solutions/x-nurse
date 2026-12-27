import { Navigate, useLocation } from 'react-router';

/** An address that moved opens the page that has its content now, with its query (029/FR-002). */
export function KeptAddress({ to, part }: { to: string; part?: string }) {
  const params = new URLSearchParams(useLocation().search);
  if (part !== undefined) {
    params.set('parte', part);
  }
  const query = params.toString();
  return <Navigate to={query === '' ? to : `${to}?${query}`} replace />;
}
