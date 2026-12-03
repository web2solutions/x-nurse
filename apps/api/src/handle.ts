import { adminRoutes, parseBody } from '@x-nurse/contracts';
import { authorize, type Audience } from '@x-nurse/domain';
import { ruleErrorMessage, type Locale } from '@x-nurse/i18n';

export const apiLayer = 'v1';

export type ApiRequest = {
  method: string;
  path: string;
  body: unknown;
  audience: Audience | null;
  locale: Locale;
  now: Date;
};

export type ApiResponse = {
  status: number;
  body: unknown;
};

function denied(locale: Locale): ApiResponse {
  return {
    status: 403,
    body: {
      code: 'role_denied',
      message: ruleErrorMessage(locale, 'role_denied'),
      fields: [],
    },
  };
}

function answer(path: string, data: Record<string, unknown>): unknown {
  if (path === '/v1/admin/accounts') {
    return { accounts: [{ id: 'account-1' }] };
  }
  if (path === '/v1/admin/catalog') {
    return { id: String(data.productId ?? ''), state: 'published' };
  }
  if (path === '/v1/admin/audit') {
    return { rows: [{ id: 'audit-1' }] };
  }
  if (path === '/v1/admin/payouts') {
    return { id: String(data.payoutId ?? ''), state: String(data.decision ?? '') };
  }
  return { accounts: 0, groups: 0 };
}

export function handleApi(request: ApiRequest): ApiResponse {
  const method = request.method.toLowerCase();
  const route = adminRoutes.find((item) => item.method === method && item.path === request.path);
  if (!route) {
    return {
      status: 404,
      body: { code: 'not_found', message: 'not found', fields: [] },
    };
  }
  const claims = request.audience === null ? null : {
    accountId: 'operator-1',
    audience: request.audience,
    expiresAt: new Date(request.now.getTime() + 60000),
  };
  if (authorize(claims, 'admin', request.now).status === 'rejected') {
    return denied(request.locale);
  }
  const parsed = parseBody(route.input, request.body, request.locale);
  if (!parsed.ok) {
    return { status: 400, body: parsed.error };
  }
  return { status: 200, body: answer(request.path, parsed.data as Record<string, unknown>) };
}
