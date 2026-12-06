import {
  createContext, type ReactNode, useContext, useMemo, useState,
} from 'react';
import { Navigate, Outlet } from 'react-router';
import type { AdminSession } from '@x-nurse/contracts';
import { api } from './api';

type OfficeSession = {
  session: AdminSession | null;
  start(session: AdminSession): void;
  signOut(): Promise<void>;
  /** Asks the API whether the session still lives; it ends after 30 minutes without action. */
  check(): Promise<boolean>;
};

const Context = createContext<OfficeSession | null>(null);

/**
 * The operator session token lives in memory only: a reload or 30 minutes without action means
 * signing in again (003/FR-002).
 */
export function OfficeSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AdminSession | null>(null);
  const value = useMemo<OfficeSession>(() => ({
    session,
    start: setSession,
    async signOut() {
      if (session) {
        await api.adminSignOut(session.token).catch(() => undefined);
      }
      setSession(null);
    },
    async check() {
      if (!session) {
        return false;
      }
      try {
        await api.adminMe(session.token);
        return true;
      } catch {
        setSession(null);
        return false;
      }
    },
  }), [session]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useOfficeSession(): OfficeSession {
  const value = useContext(Context);
  if (!value) {
    throw new Error('useOfficeSession needs OfficeSessionProvider');
  }
  return value;
}

export function RequireOperator() {
  const { session } = useOfficeSession();
  return session ? <Outlet /> : <Navigate to="/entrar" replace />;
}
