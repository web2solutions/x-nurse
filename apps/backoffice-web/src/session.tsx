import {
  createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { AdminSession } from '@x-nurse/contracts';
import { api, onApiActivity } from './api';
import { sessionEndedToast } from './toasts';

/** The server ends an operator session after 30 minutes without action (003/FR-002). */
export const SESSION_LIFETIME_MS = 30 * 60 * 1000;

type OfficeSession = {
  session: AdminSession | null;
  /** Epoch ms when the session dies without further action; null when signed out. */
  expiresAt: number | null;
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
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  // Every accepted API answer, not only adminMe, proves action: the server just slid the
  // 30-minute window forward, so the countdown follows the real expiry (003/FR-002).
  useEffect(() => onApiActivity(() => {
    setExpiresAt((current) => (current === null ? null : Date.now() + SESSION_LIFETIME_MS));
  }), []);
  const token = session?.token;
  const start = useCallback((next: AdminSession) => {
    setSession(next);
    setExpiresAt(Date.now() + SESSION_LIFETIME_MS);
  }, []);
  const signOut = useCallback(async () => {
    if (token) {
      await api.adminSignOut(token).catch(() => undefined);
      sessionEndedToast(false);
    }
    setSession(null);
    setExpiresAt(null);
  }, [token]);
  // Countdown activity must not change the route guard's callback and trigger another read.
  const check = useCallback(async () => {
    if (!token) {
      return false;
    }
    try {
      await api.adminMe(token);
      return true;
    } catch {
      setSession(null);
      setExpiresAt(null);
      sessionEndedToast(true);
      return false;
    }
  }, [token]);
  const value = useMemo<OfficeSession>(() => ({
    session,
    expiresAt,
    start,
    signOut,
    check,
  }), [session, expiresAt, start, signOut, check]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useOfficeSession(): OfficeSession {
  const value = useContext(Context);
  if (!value) {
    throw new Error('useOfficeSession needs OfficeSessionProvider');
  }
  return value;
}

/** Without a session, signing in comes first, and then the address that was asked (037/FR-003). */
export function RequireOperator() {
  const { session } = useOfficeSession();
  const { pathname, search } = useLocation();
  return session
    ? <Outlet />
    : <Navigate to="/entrar" replace state={{ from: `${pathname}${search}` }} />;
}
