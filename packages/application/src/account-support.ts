import {
  OperatorGate, writeOperationalLog, type AuditRow, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { AuthPorts, EmailToken } from './ports';

/** The confirmation link lives as long as at sign-up; the recovery link as long as on request. */
const confirmationMs = 24 * 60 * 60 * 1000;
const recoveryMs = 60 * 60 * 1000;

export type AccountSupportResult =
  | { status: 'sent'; mailSent: boolean }
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'conflict'; code: 'already_confirmed' | 'no_password' };

/**
 * Support mail for a customer account (003/FR-014): resend the confirmation link or send a
 * password-recovery link. Support never sees or sets a password; the customer follows the link.
 * Every call passes the role gate, which audits it against the account.
 */
export default class AccountSupport {
  readonly #ports: Pick<AuthPorts, 'store' | 'mailer' | 'links' | 'tokens' | 'clock' | 'ids' | 'logs'>;

  readonly #gate: OperatorGate;

  constructor(
    ports: Pick<AuthPorts, 'store' | 'mailer' | 'links' | 'tokens' | 'clock' | 'ids' | 'logs'>,
    saveAudit: (row: AuditRow) => Promise<void>,
  ) {
    this.#ports = ports;
    this.#gate = new OperatorGate(saveAudit);
  }

  /** A new confirmation link for an account whose e-mail is not confirmed yet. */
  async resendConfirmation(
    operator: OperatorContext,
    accountId: string,
  ): Promise<AccountSupportResult> {
    if (!await this.#allowed(operator, accountId)) {
      return { status: 'denied' };
    }
    const account = await this.#ports.store.findAccountById(accountId);
    if (!account) {
      return { status: 'not_found' };
    }
    if (account.emailConfirmedAt !== null) {
      return { status: 'conflict', code: 'already_confirmed' };
    }
    const token = await this.#token(account.id, 'confirmation', confirmationMs);
    const mailSent = await this.#deliver(account.id, 'confirmation', () => this.#ports.mailer
      .sendConfirmation(account.email, this.#ports.links.confirmation(token)));
    return { status: 'sent', mailSent };
  }

  /** A password-recovery link for an account that signs in with a password. */
  async sendRecovery(operator: OperatorContext, accountId: string): Promise<AccountSupportResult> {
    if (!await this.#allowed(operator, accountId)) {
      return { status: 'denied' };
    }
    const account = await this.#ports.store.findAccountById(accountId);
    if (!account) {
      return { status: 'not_found' };
    }
    if (account.passwordHash === null) {
      return { status: 'conflict', code: 'no_password' };
    }
    const token = await this.#token(account.id, 'recovery', recoveryMs);
    const mailSent = await this.#deliver(account.id, 'recovery', () => this.#ports.mailer
      .sendRecovery(account.email, this.#ports.links.recovery(token)));
    return { status: 'sent', mailSent };
  }

  async #token(accountId: string, kind: EmailToken['kind'], lifeMs: number): Promise<string> {
    const token = this.#ports.tokens.newToken();
    await this.#ports.store.saveEmailToken(accountId, {
      hash: this.#ports.tokens.hash(token),
      kind,
      expiresAt: new Date(this.#ports.clock.now().getTime() + lifeMs),
    });
    return token;
  }

  /** Sends the mail; an outage is logged and reported to the operator, never thrown. */
  async #deliver(accountId: string, kind: string, send: () => Promise<void>): Promise<boolean> {
    try {
      await send();
      return true;
    } catch {
      this.#ports.logs.write(writeOperationalLog({
        correlationId: this.#ports.ids.next(),
        message: `support ${kind} mail delivery failed`,
        fields: { accountId, useCase: 'account-support' },
      }));
      return false;
    }
  }

  async #allowed(operator: OperatorContext, accountId: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'accounts:support',
      target: `account:${accountId}`,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
