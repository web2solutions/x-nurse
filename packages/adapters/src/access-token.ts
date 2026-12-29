import { createHmac, timingSafeEqual } from 'node:crypto';
import { BackendError, authorize, type Audience } from '@x-nurse/domain';

type TokenInput = {
  accountId: string;
  audience: Audience;
  expiresAt: Date;
  secret: string;
};

function encode(value: string): string {
  return Buffer.from(value).toString('base64url');
}

export function signAccessToken(input: TokenInput): string {
  if (input.secret.length === 0) {
    throw new BackendError('internal', 'config.invalid', 'Access token secret is required');
  }
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encode(JSON.stringify({
    sub: input.accountId,
    aud: input.audience,
    exp: Math.floor(input.expiresAt.getTime() / 1000),
  }));
  const signature = createHmac('sha256', input.secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function readClaims(token: string, secret: string): {
  accountId: string;
  audience: Audience;
  expiresAt: Date;
} | null {
  const [header, body, signature] = token.split('.');
  if (!header || !body || !signature || secret.length === 0) {
    return null;
  }
  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  const actual = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) {
    return null;
  }
  let payload: { sub?: string; aud?: string; exp?: number };
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as typeof payload;
  } catch {
    // Expected: the caller sent a token that is not ours.
    return null;
  }
  if ((payload.aud !== 'app' && payload.aud !== 'admin') || !payload.sub || !payload.exp) {
    return null;
  }
  return {
    accountId: payload.sub,
    audience: payload.aud,
    expiresAt: new Date(payload.exp * 1000),
  };
}

export function authorizeAccess(
  token: string,
  expected: Audience,
  secret: string,
  now: Date,
): { status: 'authorized'; accountId: string } | { status: 'rejected' } {
  return authorize(readClaims(token, secret), expected, now);
}
