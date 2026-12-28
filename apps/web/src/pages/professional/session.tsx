import {
  createContext, useContext, useMemo,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiFailure, type ProfessionalMe } from '@x-nurse/contracts';
import { api } from '../../api';
import { useSession } from '../../session';
import { say } from '../../say';

type ProfessionalApi = {
  token: string;
  me: ProfessionalMe | null;
};

const ProfessionalContext = createContext<ProfessionalApi | null>(null);

/**
 * Professional modules ride the customer session (032/FR-001). A reload renews that session.
 */
export function ProfessionalArea() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const me = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    enabled: token !== '',
    retry: false,
  });
  const value = useMemo(() => ({
    token,
    me: me.data ?? null,
  }), [token, me.data]);
  if (state.status !== 'signed_in') {
    return <Navigate to="/entrar" replace />;
  }
  if (me.isPending) {
    return null;
  }
  const missing = me.error instanceof ApiFailure && me.error.code === 'not_found';
  if (missing) {
    return <Navigate to="/hoje" replace />;
  }
  return <ProfessionalContext.Provider value={value}><Outlet /></ProfessionalContext.Provider>;
}

export function useProfessional(): ProfessionalApi {
  const value = useContext(ProfessionalContext);
  if (!value) {
    throw new Error(say('useProfessional needs ProfessionalArea'));
  }
  return value;
}

export function RequireProfessional() {
  const { token } = useProfessional();
  const { pathname } = useLocation();
  const pending = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    enabled: token !== '',
    retry: false,
  });
  if (pending.isPending) {
    return null;
  }
  if (pending.data?.status !== 'approved') {
    const home = pathname === '/profissional' || pathname.startsWith('/profissional/')
      ? '/hoje'
      : '/pacientes';
    return <Navigate to={home} replace />;
  }
  return <Outlet />;
}

/** The people of the grants in force, and nobody else (021/FR-028). */
export function usePeople() {
  const { token, me } = useProfessional();
  return useQuery({
    queryKey: ['professional', 'people', token],
    queryFn: () => api.grantedPeople(token),
    enabled: token !== '' && me?.status === 'approved',
    retry: false,
  });
}

/** The code of a refused call. */
export const codeOf = (error: unknown): string => (
  error instanceof ApiFailure ? error.code : 'unexpected'
);
