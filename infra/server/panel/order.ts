import { createPublicKey, verify, type webcrypto } from 'node:crypto';

/** The identity that GitHub signs for a job (035/AC-017.17, decision 0065). */
type Claims = Readonly<Record<string, unknown>>;
export type Key = webcrypto.JsonWebKey & { kid?: string };
export type Order =
  | { status: 'accepted'; id: string; ends: number; run: string }
  | { status: 'refused' }
  /** GitHub changed its keys, and the new ones are not here yet. */
  | { status: 'unknown-key' };

const audience = 'https://painel.x-coach.app';
/** The number stays the same repository if its name is ever taken by another. */
const expected: Claims = {
  iss: 'https://token.actions.githubusercontent.com',
  aud: audience,
  repository_id: '1476119336',
  workflow_ref: 'web2solutions/x-nurse/.github/workflows/stress.yml@refs/heads/main',
  event_name: 'workflow_dispatch',
};
/** The clock of GitHub and the one of this server may differ a little. */
const driftSeconds = 30;

const read = (part: string): Claims => {
  try {
    return Object(JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))) as Claims;
  } catch {
    return {};
  }
};

function signed(text: string, signature: string, key: Key): boolean {
  try {
    return verify(
      'RSA-SHA256',
      Buffer.from(text),
      createPublicKey({ key, format: 'jwk' }),
      Buffer.from(signature, 'base64url'),
    );
  } catch {
    return false;
  }
}

/** Nothing of the token is used before its signature is right. */
export function orderOf(token: string, keys: readonly Key[], now: number): Order {
  const [head = '', body = '', signature = '', ...more] = token.split('.');
  const { alg, kid } = read(head);
  if (alg !== 'RS256' || typeof kid !== 'string' || !signature || more.length > 0) {
    return { status: 'refused' };
  }
  const key = keys.find((each) => each.kid === kid && each.kty === 'RSA');
  if (!key) {
    return { status: 'unknown-key' };
  }
  if (!signed(`${head}.${body}`, signature, key)) {
    return { status: 'refused' };
  }
  const claims = read(body);
  const {
    exp, nbf, jti, run_id: run,
  } = claims;
  const seconds = now / 1000;
  const right = Object.entries(expected).every(([name, value]) => claims[name] === value)
    && typeof exp === 'number' && exp > seconds
    && typeof nbf === 'number' && nbf <= seconds + driftSeconds
    && typeof jti === 'string' && jti !== ''
    && typeof run === 'string' && /^\d{1,20}$/u.test(run);
  return right ? {
    status: 'accepted', id: jti, ends: exp * 1000, run,
  } : { status: 'refused' };
}

/** What the job may choose. Everything else of the load is fixed here. */
export const mostVisitors = [40, 80, 160, 320] as const;
export const stepSeconds = [10, 20, 60] as const;
export type LoadSize = { visitors: number; seconds: number };

export function sizeOf(value: unknown): LoadSize | null {
  const { visitors, seconds } = Object(value) as Partial<LoadSize>;
  return (mostVisitors as readonly unknown[]).includes(visitors)
    && (stepSeconds as readonly unknown[]).includes(seconds)
    ? { visitors: visitors!, seconds: seconds! } : null;
}
