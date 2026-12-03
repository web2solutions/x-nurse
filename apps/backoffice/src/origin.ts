import { authorize, type AccessClaims } from '@x-nurse/domain';

export const adminOrigin = 'https://backoffice.example';

export const customerOrigin = 'https://app.example';

export const adminCookie = {
  name: 'xn_admin',
  domain: null as string | null,
};

export const customerCookie = {
  name: 'xn_session',
  domain: 'app.example',
};

export const vpnRequired = false;

export function allowsAddress(address: string): boolean {
  return address.length > 0;
}

export function customerAtAdminGate(now: Date): { status: 'rejected' | 'authorized' } {
  const claims: AccessClaims = {
    accountId: 'customer-1',
    audience: 'app',
    expiresAt: new Date(now.getTime() + 60_000),
  };
  return authorize(claims, 'admin', now);
}
