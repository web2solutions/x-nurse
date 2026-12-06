import {
  createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { SessionResponse, SignInRequest } from '@x-nurse/contracts';
import { api } from './api';

type SessionState =
  | { status: 'checking' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; session: SessionResponse };

type SessionApi = {
  state: SessionState;
  signIn(input: SignInRequest): Promise<void>;
  signOut(): Promise<void>;
};

const SessionContext = createContext<SessionApi | null>(null);

/**
 * Holds the access credential in memory only (002/FR-026). On load, and one minute before the
 * access credential expires, it renews from the HttpOnly cookie, which scripts never read.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'checking' });
  const started = useRef(false);

  const renew = useCallback(async () => {
    try {
      setState({ status: 'signed_in', session: await api.renew() });
    } catch {
      setState({ status: 'signed_out' });
    }
  }, []);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void renew();
    }
  }, [renew]);

  const expiresAt = state.status === 'signed_in' ? state.session.accessExpiresAt : null;
  useEffect(() => {
    if (!expiresAt) {
      return undefined;
    }
    const wait = Math.max(5_000, new Date(expiresAt).getTime() - Date.now() - 60_000);
    const timer = window.setTimeout(() => { void renew(); }, wait);
    return () => window.clearTimeout(timer);
  }, [expiresAt, renew]);

  const value = useMemo<SessionApi>(() => ({
    state,
    async signIn(input) {
      setState({ status: 'signed_in', session: await api.signIn(input) });
    },
    async signOut() {
      await api.signOut();
      setState({ status: 'signed_out' });
    },
  }), [state]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const session = useContext(SessionContext);
  if (!session) {
    throw new Error('useSession needs SessionProvider');
  }
  return session;
}

/** Routes behind sign-in: waits for the renewal check, then sends signed-out people to /entrar. */
export function RequireSession() {
  const { state } = useSession();
  const { pathname } = useLocation();
  if (state.status === 'checking') {
    return <p role="status" className="p-8 text-center text-sm text-subtle">Carregando…</p>;
  }
  if (state.status === 'signed_out') {
    return <Navigate to="/entrar" replace state={{ from: pathname }} />;
  }
  return <Outlet />;
}
