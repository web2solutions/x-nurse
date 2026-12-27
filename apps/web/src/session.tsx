import {
  createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { GoogleSignInRequest, SessionResponse, SignInRequest } from '@x-nurse/contracts';
import { api } from './api';
import { PageSkeleton } from './skeletons';
import { LegalGate } from './legal-gate';
import ReturnPath from './return-path';
import SessionRenewal from './session-renewal';
import { say } from './say';

type SessionState =
  | { status: 'checking' }
  | { status: 'signed_out'; exit: boolean }
  | { status: 'signed_in'; session: SessionResponse };

type SessionApi = {
  state: SessionState;
  signIn(input: SignInRequest): Promise<void>;
  signInWithGoogle(input: GoogleSignInRequest): Promise<void>;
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
      // The CSRF cookie lives on the API host, so a reload cannot read it from this origin
      // (decision 0030). The session probe returns the marker without rotating the credential.
      // Concurrent StrictMode mounts share one renewal so the family is not revoked.
      setState({ status: 'signed_in', session: await SessionRenewal.run() });
    } catch {
      setState((current) => ({
        status: 'signed_out',
        exit: current.status === 'signed_in',
      }));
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
    async signInWithGoogle(input) {
      setState({ status: 'signed_in', session: await api.signInWithGoogle(input) });
    },
    async signOut() {
      await api.signOut();
      setState({ status: 'signed_out', exit: true });
    },
  }), [state]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const session = useContext(SessionContext);
  if (!session) {
    throw new Error(say('useSession needs SessionProvider'));
  }
  return session;
}

/**
 * Routes behind sign-in: waits for the renewal check, sends signed-out people to /entrar, and
 * holds the app until the current terms and privacy versions are accepted (003/FR-024).
 */
export function RequireSession() {
  const { state, signOut } = useSession();
  const { pathname, search } = useLocation();
  if (state.status === 'checking') {
    return <PageSkeleton />;
  }
  if (state.status === 'signed_out') {
    // A visit that never held a session keeps the return path (005/AC-006.2).
    // Sign-out and a lost signed-in session leave the private area and open /entrar.
    // The exit flag lives on session state so StrictMode can render twice (XNU-256).
    if (state.exit) {
      return <Navigate to="/entrar" replace />;
    }
    const from = `${pathname}${search}`;
    return <Navigate to={ReturnPath.entrar(from)} replace state={{ from }} />;
  }
  return (
    <LegalGate token={state.session.accessToken} onSignOut={() => { void signOut(); }}>
      <Outlet />
    </LegalGate>
  );
}
