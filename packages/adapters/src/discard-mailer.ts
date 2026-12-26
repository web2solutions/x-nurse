import type { AuthMailer, OperatorInviteMailer, ProfessionalMailer } from '@x-nurse/application';

/**
 * Preview mail: the message is accepted and not sent.
 * The hosted preview has no Mailpit and is not the official production that
 * uses Gmail. Sign-up and operator invite still finish; nothing is delivered.
 */
export default class DiscardMailer implements AuthMailer, OperatorInviteMailer, ProfessionalMailer {
  /** How many messages were accepted and dropped. Addresses are not kept. */
  discarded = 0;

  constructor(from: string) {
    if (!from.includes('@')) {
      throw new Error('A from address is required');
    }
  }

  async sendConfirmation(to: string, link: string): Promise<void> {
    this.#discard([to, link]);
  }

  async sendSecurityAlert(to: string, alert: 'failure_burst' | 'renewal_reuse', reference: string): Promise<void> {
    this.#discard([to, alert, reference]);
  }

  async sendRecovery(to: string, link: string): Promise<void> {
    this.#discard([to, link]);
  }

  /** The notice of 002/FR-028: nothing is delivered on the preview. */
  async sendPasswordChangedNotice(to: string): Promise<void> {
    this.#discard([to]);
  }

  async sendEmailChangeConfirmation(to: string, link: string): Promise<void> {
    this.#discard([to, link]);
  }

  async sendEmailChangedNotice(to: string): Promise<void> {
    this.#discard([to]);
  }

  async sendSecondFactorNotice(to: string, action: 'enrolled' | 'removed'): Promise<void> {
    this.#discard([to, action]);
  }

  /** The operator invite of 003/FR-004: nothing is delivered on the preview. */
  async sendOperatorInvite(to: string, link: string): Promise<void> {
    this.#discard([to, link]);
  }

  async sendDeletionConfirmation(to: string, link: string): Promise<void> {
    this.#discard([to, link]);
  }

  async sendProfessionalPasswordLink(to: string, link: string): Promise<void> {
    this.#discard([to, link]);
  }

  async sendProfessionalEmailInUse(to: string): Promise<void> {
    this.#discard([to]);
  }

  /** Counts the message and drops it. The parts are not stored. */
  #discard(parts: readonly string[]): void {
    this.discarded += parts.length > 0 ? 1 : 0;
  }
}
