'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiFailure } from '@x-nurse/contracts';
import { browserApi } from '../lib/browser-api';

export type SessionView =
  | { status: 'checking' }
  | { status: 'anonymous' }
  | { status: 'signed_in'; email: string };

export type SiteSession = { session: SessionView; signOut: () => Promise<void> };

const SESSION_EVENT = 'xn-session';

async function probeSession(): Promise<SessionView> {
  try {
    const probe = await browserApi.session();
    return { status: 'signed_in', email: probe.email };
  } catch {
    return { status: 'anonymous' };
  }
}

async function endSession(): Promise<void> {
  await browserApi.session();
  try {
    await browserApi.signOut();
  } catch (failure) {
    if (!(failure instanceof ApiFailure) || failure.code !== 'csrf_mismatch') {
      throw failure;
    }
    await browserApi.session();
    await browserApi.signOut();
  }
}

/** The live customer session, read again on focus and after a sign-out (005/FR-033). */
export function useSiteSession(): SiteSession {
  const [session, setSession] = useState<SessionView>({ status: 'checking' });
  const probeGeneration = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      const current = probeGeneration.current + 1;
      probeGeneration.current = current;
      probeSession().then((next) => {
        if (!cancelled && current === probeGeneration.current) setSession(next);
      });
    };
    refresh();
    window.addEventListener(SESSION_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const signOut = async () => {
    await endSession();
    probeGeneration.current += 1;
    setSession({ status: 'anonymous' });
    window.dispatchEvent(new Event(SESSION_EVENT));
  };

  return { session, signOut };
}
