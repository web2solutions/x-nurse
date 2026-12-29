import { createHmac, timingSafeEqual } from 'node:crypto';
import { BackendError } from '@x-nurse/domain';

type GrantBody = {
  groupId: string;
  path: string;
  exp: number;
};

export function signFileGrant(input: {
  groupId: string;
  path: string;
  expiresAt: Date;
  secret: string;
}): string {
  if (input.secret.length === 0) {
    throw new BackendError('internal', 'config.invalid', 'File secret is required');
  }
  const body = Buffer.from(JSON.stringify({
    groupId: input.groupId,
    path: input.path,
    exp: input.expiresAt.getTime(),
  })).toString('base64url');
  const signature = createHmac('sha256', input.secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function readFileGrant(
  token: string,
  groupId: string,
  secret: string,
  now: Date,
): { status: 'allowed'; path: string } | { status: 'rejected' } {
  const [body, signature] = token.split('.');
  if (!body || !signature || secret.length === 0) {
    return { status: 'rejected' };
  }
  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  const actual = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) {
    return { status: 'rejected' };
  }
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<GrantBody>;
  if (!payload.groupId || !payload.path || !payload.exp) {
    return { status: 'rejected' };
  }
  if (payload.groupId !== groupId || payload.exp <= now.getTime()) {
    return { status: 'rejected' };
  }
  return { status: 'allowed', path: payload.path };
}
