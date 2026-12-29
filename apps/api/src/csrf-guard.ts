import { csrfCookieName, csrfHeaderName, operatorCsrfCookieName } from '@x-nurse/contracts';
import { operatorRenewCookie } from './admin-auth-controller';
import { renewCookie } from './auth-controller';

/** The routes that act on the HttpOnly renewal cookie (002/FR-026). */
const cookieRoutes = new Set([
  '/v1/app/auth/renew',
  '/v1/app/auth/sign-out',
  '/v1/app/auth/change-password',
]);

const operatorCookieRoutes = new Set([
  '/v1/admin/auth/renew',
  '/v1/admin/auth/sign-out',
]);

/** Parses a cookie header into name/value pairs. */
const jar = (header: string | undefined): Map<string, string> => {
  const pairs = new Map<string, string>();
  (header ?? '').split(';').forEach((entry) => {
    const [name, value] = entry.trim().split('=');
    if (name && value) {
      pairs.set(name, value);
    }
  });
  return pairs;
};

/**
 * CSRF double-submit guard (XNU-42, 002/plan §4): a request to a cookie route that carries
 * the renewal credential must echo the readable `__Host-xn_csrf` marker in the
 * `x-csrf-token` header. A cross-site form cannot read the marker, and the JSON content type
 * already keeps simple requests away; this header closes the remaining race for the cookie
 * routes now that the cookie is SameSite=None (decision 0030). Requests without the renewal
 * credential pass through and meet the usual 401/204 of the controller.
 */
export default class CsrfGuard {
  /** True when the request may proceed to the router. */
  static allows(method: string, path: string, headers: Record<string, string>): boolean {
    if (method.toUpperCase() !== 'POST') {
      return true;
    }
    const cookies = jar(headers.cookie);
    if (operatorCookieRoutes.has(path)) {
      if (!cookies.has(operatorRenewCookie)) {
        return true;
      }
      const marker = cookies.get(operatorCsrfCookieName);
      return marker !== undefined && headers[csrfHeaderName] === marker;
    }
    if (!CsrfGuard.#cookieRoute(path)) {
      return true;
    }
    if (!cookies.has(renewCookie)) {
      return true;
    }
    const marker = cookies.get(csrfCookieName);
    return marker !== undefined && headers[csrfHeaderName] === marker;
  }

  static #cookieRoute(path: string): boolean {
    return cookieRoutes.has(path)
      || path === '/v1/app/auth/sessions/end-all'
      || /^\/v1\/app\/auth\/sessions\/[^/]+\/end$/u.test(path);
  }
}
