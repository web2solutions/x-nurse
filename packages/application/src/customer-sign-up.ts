import { PasswordPolicy } from '@x-nurse/domain';
import type { AuthPorts, EmailToken } from './ports';

export type SignUpInput = { email: string; password: string; timeZone: string };

export type SignUpResult =
  | { status: 'confirmation_required' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'breached' };

const tokenMs = 24 * 60 * 60 * 1000;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** Customer e-mail sign-up and confirmation (001 sign-up, 002/FR-027). */
export default class CustomerSignUp {
  readonly #ports: AuthPorts;

  readonly #passwords = new PasswordPolicy();

  constructor(ports: AuthPorts) {
    this.#ports = ports;
  }

  /**
   * The answer is the same whether or not the address already has an account, so sign-up does
   * not reveal who is a customer.
   */
  async register(input: SignUpInput): Promise<SignUpResult> {
    const email = input.email.trim().toLowerCase();
    const fields = [
      ...(emailPattern.test(email) && email.length <= 254 ? [] : ['email']),
      ...(this.#passwords.accepts(input.password) ? [] : ['password']),
      ...(CustomerSignUp.#validZone(input.timeZone) ? [] : ['timeZone']),
    ];
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    if (this.#ports.breached.isBreached(input.password)) {
      return { status: 'breached' };
    }
    const { store, ids, hasher } = this.#ports;
    const { token, record } = this.#newToken();
    const created = await store.createAccount({
      id: ids.next(),
      groupId: ids.next(),
      email,
      timeZone: input.timeZone,
      passwordHash: await hasher.hash(input.password),
    }, record);
    if (created === 'created') {
      await this.#ports.mailer.sendConfirmation(email, this.#ports.links.confirmation(token));
    }
    return { status: 'confirmation_required' };
  }

  async confirm(token: string): Promise<'confirmed' | 'rejected'> {
    if (token.length === 0 || token.length > 256) {
      return 'rejected';
    }
    const confirmed = await this.#ports.store.confirmEmail(
      this.#ports.tokens.hash(token),
      this.#ports.clock.now(),
    );
    return confirmed ? 'confirmed' : 'rejected';
  }

  /** Sends a fresh confirmation link to an account that is not confirmed yet. */
  async resend(accountId: string, email: string): Promise<void> {
    const { token, record } = this.#newToken();
    await this.#ports.store.saveEmailToken(accountId, record);
    await this.#ports.mailer.sendConfirmation(email, this.#ports.links.confirmation(token));
  }

  #newToken(): { token: string; record: EmailToken } {
    const token = this.#ports.tokens.newToken();
    return {
      token,
      record: {
        hash: this.#ports.tokens.hash(token),
        kind: 'confirmation',
        expiresAt: new Date(this.#ports.clock.now().getTime() + tokenMs),
      },
    };
  }

  static #validZone(zone: string): boolean {
    try {
      return zone.length > 0 && new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone.length > 0;
    } catch {
      return false;
    }
  }
}
