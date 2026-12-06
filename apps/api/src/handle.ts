import { adminRoutes, parseBody } from '@x-nurse/contracts';
import { ruleErrorMessage, type Locale } from '@x-nurse/i18n';

export const apiLayer = 'v1';

export type ApiRequest = {
  method: string;
  path: string;
  body: unknown;
  audience: 'admin' | 'app' | null;
  locale: Locale;
  now: Date;
};

export type ApiResponse = {
  status: number;
  body: unknown;
};

const notImplemented = {
  code: 'not_implemented',
  message: 'not implemented',
  fields: [],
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

export type CustomerActions = {
  register(body: unknown, locale: Locale, rateKey: string, now: Date): Promise<ApiResponse>;
  signIn(body: unknown, locale: Locale, rateKey: string, now: Date): Promise<ApiResponse>;
};

export class ApiRouter {
  private readonly customers: CustomerActions;

  constructor(customers: CustomerActions) {
    this.customers = customers;
  }

  async handle(request: ApiRequest, rateKey: string): Promise<ApiResponse> {
    const method = request.method.toLowerCase();
    if (method === 'post' && request.path === '/v1/customer/register') {
      return this.customers.register(request.body, request.locale, rateKey, request.now);
    }
    if (method === 'post' && request.path === '/v1/customer/sign-in') {
      return this.customers.signIn(request.body, request.locale, rateKey, request.now);
    }
    const route = adminRoutes.find((item) => item.method === method && item.path === request.path);
    if (!route) {
      return {
        status: 404,
        body: { code: 'not_found', message: 'not found', fields: [] },
      };
    }
    if (request.audience !== 'admin') {
      return denied(request.locale);
    }
    const parsed = parseBody(route.input, request.body, request.locale);
    if (!parsed.ok) {
      return { status: 400, body: parsed.error };
    }
    return { status: 501, body: notImplemented };
  }
}
