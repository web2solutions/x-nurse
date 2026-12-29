import type { GoogleIdentity, GoogleIdTokenVerifier } from '@x-nurse/application';

type TokenInfo = {
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: string;
  iat?: unknown;
};

type FetchResponse = {
  ok: boolean;
  json(): Promise<unknown>;
};

export type { GoogleIdentity };

const defaultTokenInfo = 'https://oauth2.googleapis.com/tokeninfo';
const verifyTimeoutMs = 5_000;

function isTokenInfo(value: unknown): value is TokenInfo {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return ['aud', 'sub', 'email', 'email_verified'].every((key) => (
    record[key] === undefined || typeof record[key] === 'string'
  ));
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  fetchImpl: (url: string) => Promise<FetchResponse>,
  tokenInfoUrl = defaultTokenInfo,
): Promise<GoogleIdentity | null> {
  const url = `${tokenInfoUrl}?id_token=${encodeURIComponent(idToken)}`;
  const response = await fetchImpl(url);
  if (!response.ok) {
    return null;
  }
  const payload = await response.json();
  if (!isTokenInfo(payload)) {
    return null;
  }
  if (payload.aud !== clientId || payload.email_verified !== 'true') {
    return null;
  }
  if (!payload.sub || !payload.email) {
    return null;
  }
  const identity = { subject: payload.sub, email: payload.email };
  const issued = typeof payload.iat === 'string' && /^\d+$/u.test(payload.iat)
    ? Number(payload.iat) : payload.iat;
  if (typeof issued !== 'number' || !Number.isSafeInteger(issued) || issued <= 0) return identity;
  return { ...identity, issuedAtSeconds: issued };
}

/** Production Google ID-token check (001/FR-001, decision 0038). */
export default class HttpGoogleIdTokenVerifier implements GoogleIdTokenVerifier {
  readonly #clientId: string;

  readonly #tokenInfoUrl: string;

  readonly #fetch: typeof fetch;

  constructor(clientId: string, tokenInfoUrl: string, fetchImpl: typeof fetch = fetch) {
    this.#clientId = clientId;
    this.#tokenInfoUrl = tokenInfoUrl;
    this.#fetch = fetchImpl;
  }

  async verify(idToken: string): Promise<GoogleIdentity | null> {
    if (idToken.length === 0 || idToken.length > 4096) {
      return null;
    }
    try {
      return await verifyGoogleIdToken(
        idToken,
        this.#clientId,
        async (url) => this.#fetch(url, { signal: AbortSignal.timeout(verifyTimeoutMs) }),
        this.#tokenInfoUrl,
      );
    } catch {
      // Expected: a token that Google refuses. A call without an answer is kept by its step.
      return null;
    }
  }
}
