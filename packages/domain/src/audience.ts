export type Audience = 'app' | 'admin';

export const audiences = ['app', 'admin'] as const;

export type AccessClaims = {
  accountId: string;
  audience: Audience;
  expiresAt: Date;
};

export function authorize(
  claims: AccessClaims | null,
  expected: Audience,
  now: Date,
): { status: 'authorized'; accountId: string } | { status: 'rejected' } {
  if (!claims || claims.audience !== expected || claims.expiresAt.getTime() <= now.getTime()) {
    return { status: 'rejected' };
  }
  return { status: 'authorized', accountId: claims.accountId };
}
