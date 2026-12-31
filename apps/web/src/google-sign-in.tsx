import { useEffect, useRef } from 'react';
import { FormatLocale } from './format';

type GisCredential = { credential?: string };

type GoogleAccounts = {
  id: {
    initialize(options: {
      client_id: string;
      callback: (response: GisCredential) => void;
    }): void;
    renderButton(
      parent: HTMLElement,
      options: { theme: string; size: string; text: string; width: number; locale: string },
    ): void;
  };
};

declare global {
  interface Window {
    google?: { accounts: GoogleAccounts };
  }
}

const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';
/** Whether this build offers Google at all. */
export const googleOffered = clientId !== '';
const gisUrl = (import.meta.env.VITE_GOOGLE_GIS_URL as string | undefined)
  ?? 'https://accounts.google.com/gsi/client';

/**
 * Google reads the origin of the page from the referrer of its button, and it refuses a request
 * that has none (001/T-137). The server sends the app with `no-referrer`, so a screen that offers
 * Google asks for the origin only: never a path, a query, or a token. Other screens keep the
 * header.
 */
function sendOriginToGoogle(): void {
  if (document.querySelector('meta[name="referrer"]')) {
    return;
  }
  const meta = document.createElement('meta');
  meta.name = 'referrer';
  meta.content = 'strict-origin';
  document.head.append(meta);
}

function loadGis(): Promise<void> {
  if (window.google?.accounts.id) {
    return Promise.resolve();
  }
  const existing = document.querySelector(`script[src="${gisUrl}"]`);
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('gis')));
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = gisUrl;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('gis'));
    document.head.append(script);
  });
}

/**
 * Google Identity Services button (001/FR-001, decision 0038). Hidden without a client id.
 * While `disabled`, the button of Google is inert and a credential that still arrives is dropped.
 */
export function GoogleSignIn({
  onToken, onError, disabled = false,
}: {
  onToken(idToken: string): void;
  onError?(): void;
  disabled?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const tokenHandler = useRef(onToken);
  tokenHandler.current = onToken;
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const blocked = useRef(disabled);
  blocked.current = disabled;

  useEffect(() => {
    if (clientId === '') {
      return undefined;
    }
    let cancelled = false;
    sendOriginToGoogle();
    void loadGis().then(() => {
      if (cancelled || !host.current || !window.google?.accounts.id) {
        return;
      }
      host.current.replaceChildren();
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential && !cancelled && !blocked.current) {
            tokenHandler.current(response.credential);
          }
        },
      });
      window.google.accounts.id.renderButton(host.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        width: 320,
        locale: FormatLocale.current() === 'en' ? 'en' : 'pt-BR',
      });
    }).catch(() => {
      errorHandler.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (clientId === '') {
    return null;
  }
  return <div ref={host} inert={disabled} className={`${'flex justify-center'}${disabled ? ' opacity-50' : ''}`} />;
}
