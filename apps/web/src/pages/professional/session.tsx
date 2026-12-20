import {
  createContext, useCallback, useContext, useLayoutEffect, useMemo, useState,
} from 'react';
import { Navigate, Outlet } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiFailure, type AdminSession } from '@x-nurse/contracts';
import { api } from '../../api';

type ProfessionalApi = {
  session: AdminSession | null;
  /** The token of an invitation that waits for the sign-in. */
  invitation: string | null;
  start: (session: AdminSession) => void;
  end: () => void;
  keepInvitation: (token: string | null) => void;
};

const ProfessionalContext = createContext<ProfessionalApi | null>(null);

/**
 * The session of a professional account, in memory only: a reload asks for the sign-in again, and
 * what was read leaves the memory with the session (021/FR-020, FR-028).
 */
export function ProfessionalArea() {
  const client = useQueryClient();
  const [session, setSession] = useState<AdminSession | null>(null);
  const [invitation, keepInvitation] = useState<string | null>(null);
  const end = useCallback(() => {
    client.removeQueries({ queryKey: ['professional'] });
    setSession(null);
  }, [client]);
  // The area is in English (decision 0027), and the shared controls follow the page language.
  useLayoutEffect(() => {
    const page = document.documentElement;
    const before = page.lang;
    page.lang = 'en';
    return () => { page.lang = before; };
  }, []);
  const value = useMemo(() => ({
    session, invitation, start: setSession, end, keepInvitation,
  }), [session, invitation, end]);
  return <ProfessionalContext.Provider value={value}><Outlet /></ProfessionalContext.Provider>;
}

export function useProfessional(): ProfessionalApi {
  const value = useContext(ProfessionalContext);
  if (!value) {
    throw new Error('useProfessional needs ProfessionalArea');
  }
  return value;
}

export function RequireProfessional() {
  const { session } = useProfessional();
  return session === null ? <Navigate to="/profissional/entrar" replace /> : <Outlet />;
}

/** The people of the grants in force, and nobody else (021/FR-028). */
export function usePeople() {
  const token = useProfessional().session?.token ?? '';
  return useQuery({
    queryKey: ['professional', 'people', token],
    queryFn: () => api.grantedPeople(token),
    retry: false,
  });
}

/** The code of a refused call. */
export const codeOf = (error: unknown): string => (
  error instanceof ApiFailure ? error.code : 'unexpected'
);
