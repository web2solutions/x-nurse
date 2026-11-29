type TokenInfo = {
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: string;
};

type FetchResponse = {
  ok: boolean;
  json(): Promise<TokenInfo>;
};

export type GoogleIdentity = { subject: string; email: string };

export async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  fetchImpl: (url: string) => Promise<FetchResponse>,
): Promise<GoogleIdentity | null> {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const response = await fetchImpl(url);
  if (!response.ok) {
    return null;
  }
  const payload = await response.json();
  if (payload.aud !== clientId || payload.email_verified !== 'true') {
    return null;
  }
  if (!payload.sub || !payload.email) {
    return null;
  }
  return { subject: payload.sub, email: payload.email };
}
