import type { AccessIssuer } from '@x-nurse/application';
import type { Audience } from '@x-nurse/domain';
import { BackendError } from '@x-nurse/domain';
import { signAccessToken } from './access-token';

/** Signs short-lived access tokens for one audience. */
export default class HmacAccessIssuer implements AccessIssuer {
  readonly #secret: string;

  readonly #audience: Audience;

  constructor(secret: string, audience: Audience) {
    if (secret.length < 32) {
      throw new BackendError('internal', 'config.invalid', 'ACCESS_TOKEN_SECRET must be at least 32 characters.');
    }
    this.#secret = secret;
    this.#audience = audience;
  }

  sign(accountId: string, expiresAt: Date): string {
    return signAccessToken({
      accountId, audience: this.#audience, expiresAt, secret: this.#secret,
    });
  }
}
