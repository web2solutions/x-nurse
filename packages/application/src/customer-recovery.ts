import { PasswordPolicy } from '@x-nurse/domain';
import type { AuthPorts, EmailToken } from './ports';

export type ResetResult =
  | { status: 'reset' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'invalid_token' };

/**
 * Recovery links live one hour: shorter than the 24-hour confirmation link, long enough for
 * a delayed mailbox. The token is random, hashed at rest, and consumed on first use.
 */
const tokenMs = 60 * 60 * 1000;

/**
 * Customer password recovery (002/FR-004, FR-028, FR-030): a recovery link travels by e-mail,
 * sets a new password once, ends every session of the account, and triggers the security
 * notice of AC-028.1.
 */
export default class CustomerRecovery {
  readonly #ports: AuthPorts;

  readonly #passwords = new PasswordPolicy();

  constructor(ports: AuthPorts) {
    this.#ports = ports;
  }

  /**
   * Sends the recovery link when the address has a password account. The caller answers the
   * same way either way, so recovery does not reveal who is a customer; an account without a
   * password (Google) has nothing to recover.
   */
  async request(email: string): Promise<void> {
    const account = await this.#ports.store.findAccountByEmail(email.trim().toLowerCase());
    if (!account?.passwordHash) {
      return;
    }
    const { token, record } = this.#newToken();
    await this.#ports.store.saveEmailToken(account.id, record);
    await this.#ports.mailer.sendRecovery(account.email, this.#ports.links.recovery(token));
  }

  /**
   * Sets the new password of a valid recovery token. The store consumes the token and ends
   * every session in the same transaction; then the notice of 002/FR-028 goes out.
   */
  async reset(input: { token: string; password: string }): Promise<ResetResult> {
    if (input.token.length === 0 || input.token.length > 256) {
      return { status: 'invalid_token' };
    }
    if (!this.#passwords.accepts(input.password)) {
      return { status: 'invalid', fields: ['password'] };
    }
    const account = await this.#ports.store.resetPassword(
      this.#ports.tokens.hash(input.token),
      await this.#ports.hasher.hash(input.password),
      this.#ports.clock.now(),
    );
    if (!account) {
      return { status: 'invalid_token' };
    }
    await this.#ports.mailer.sendPasswordChangedNotice(account.email);
    return { status: 'reset' };
  }

  #newToken(): { token: string; record: EmailToken } {
    const token = this.#ports.tokens.newToken();
    return {
      token,
      record: {
        hash: this.#ports.tokens.hash(token),
        kind: 'recovery',
        expiresAt: new Date(this.#ports.clock.now().getTime() + tokenMs),
      },
    };
  }
}
