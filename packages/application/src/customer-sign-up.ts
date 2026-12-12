import { LocalCalendar, PasswordPolicy, writeOperationalLog } from '@x-nurse/domain';
import type { AuthPorts, EmailToken } from './ports';

export type SignUpInput = {
  email: string; password: string; timeZone: string; ref?: string | undefined;
};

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
   * not reveal who is a customer. A mail outage is logged, never surfaced: a 500 for a created
   * account while a taken address still gets its 202 would reveal which addresses are
   * registered — an enumeration oracle (002/FR-004).
   */
  async register(input: SignUpInput): Promise<SignUpResult> {
    const email = input.email.trim().toLowerCase();
    const fields = [
      ...(emailPattern.test(email) && email.length <= 254 ? [] : ['email']),
      ...(this.#passwords.accepts(input.password) ? [] : ['password']),
      ...(LocalCalendar.knows(input.timeZone) ? [] : ['timeZone']),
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
      memberId: ids.next(),
      email,
      timeZone: input.timeZone,
      passwordHash: await hasher.hash(input.password),
      referralCode: CustomerSignUp.#referral(input.ref),
    }, record);
    if (created === 'created') {
      try {
        await this.#ports.mailer.sendConfirmation(email, this.#ports.links.confirmation(token));
      } catch {
        this.#log('confirmation mail delivery failed');
      }
    }
    return { status: 'confirmation_required' };
  }

  /** A link code that could name an affiliate, or null; a bad code never blocks sign-up. */
  static #referral(ref: string | undefined): string | null {
    const code = (ref ?? '').trim().toLowerCase();
    return code.length >= 3 && code.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/u.test(code)
      ? code
      : null;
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

  /**
   * Sends a fresh confirmation link to an account that is not confirmed yet. The caller (sign-in)
   * answers the same whether the address exists or not; a mail outage is logged, never surfaced,
   * so a lost confirmation mail never becomes a 500 that confirms the password (002/FR-004).
   */
  async resend(accountId: string, email: string): Promise<void> {
    const { token, record } = this.#newToken();
    await this.#ports.store.saveEmailToken(accountId, record);
    try {
      await this.#ports.mailer.sendConfirmation(email, this.#ports.links.confirmation(token));
    } catch {
      this.#log('confirmation mail delivery failed', accountId);
    }
  }

  #log(message: string, accountId?: string): void {
    this.#ports.logs.write(writeOperationalLog({
      correlationId: this.#ports.ids.next(),
      message,
      fields: { ...(accountId ? { accountId } : {}), useCase: 'customer-sign-up' },
    }));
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
}
