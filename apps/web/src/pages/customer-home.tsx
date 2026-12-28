import { Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import ProfessionalLanding from '../professional-landing';
import ReturnPath from '../return-path';
import { useSession } from '../session';

/** Signed-in root: professional dashboard when approved, otherwise Hoje (028/FR-001). */
export function CustomerHome() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const me = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    enabled: token !== '',
    retry: false,
  });
  if (token === '' || me.isPending) {
    return null;
  }
  const approved = me.data?.status === 'approved';
  return <Navigate to={approved ? ProfessionalLanding.dashboard : ReturnPath.home} replace />;
}
