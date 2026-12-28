import type { AccountLanguage } from '@x-nurse/application';
import { languageRequestSchema } from '@x-nurse/contracts';
import type { AccessReader } from './auth-controller';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/** GET and PUT of the signed-in account language (032/FR-002). */
export default class AccountLanguageController {
  readonly #language: AccountLanguage;

  readonly #readAccess: AccessReader;

  constructor(language: AccountLanguage, readAccess: AccessReader) {
    this.#language = language;
    this.#readAccess = readAccess;
  }

  async read(request: ApiRequest): Promise<ApiResponse> {
    const accountId = this.#account(request);
    if (!accountId) {
      return fail(401, 'unauthorized');
    }
    const result = await this.#language.read(accountId);
    if (result.status === 'ok') {
      return { status: 200, body: { language: result.language } };
    }
    return result.status === 'missing'
      ? { status: 200, body: { language: 'pt' as const } }
      : fail(401, 'unauthorized');
  }

  async write(request: ApiRequest): Promise<ApiResponse> {
    const accountId = this.#account(request);
    if (!accountId) {
      return fail(401, 'unauthorized');
    }
    const input = languageRequestSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['language']);
    }
    const result = await this.#language.write(accountId, input.data.language);
    if (result.status === 'invalid') {
      return fail(400, 'validation_failed', ['language']);
    }
    return result.status === 'ok'
      ? { status: 200, body: { language: result.language } }
      : fail(401, 'unauthorized');
  }

  #account(request: ApiRequest): string | null {
    const header = request.headers.authorization ?? '';
    return header.startsWith('Bearer ') ? this.#readAccess(header.slice(7)) : null;
  }
}
