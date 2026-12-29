import {
  deletionConfirmDays, operatorInviteDays, type AuthMailer, type OperatorInviteMailer,
  type ProfessionalMailer,
} from '@x-nurse/application';
import { BackendError } from '@x-nurse/domain';
import {
  confirmationMessage, deletionConfirmationMessage, emailChangeConfirmationMessage,
  emailChangedNoticeMessage, operatorInviteMessage, passwordChangedNoticeMessage,
  ProfessionalMailMessages, recoveryMessage, secondFactorNoticeMessage,
} from './auth-mail-messages';
import SecurityMailMessages from './security-mail-messages';
import type { AuthMailMessage } from './auth-mail-messages';

export type HttpPost = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Delivers mail to Mailpit, the mail server of local development and CI (docker-compose.yml).
 * Production refuses to start with this transport (ApiConfig).
 */
export default class MailpitMailer implements AuthMailer, OperatorInviteMailer, ProfessionalMailer {
  readonly #endpoint: string;

  readonly #from: string;

  readonly #post: HttpPost;

  constructor(baseUrl: string, from: string, post: HttpPost) {
    this.#endpoint = `${baseUrl.replace(/\/$/u, '')}/api/v1/send`;
    this.#from = from;
    this.#post = post;
  }

  async sendConfirmation(to: string, link: string): Promise<void> {
    await this.#send(to, confirmationMessage(link));
  }

  async sendSecurityAlert(to: string, alert: 'failure_burst' | 'renewal_reuse', reference: string): Promise<void> {
    await this.#send(to, SecurityMailMessages.alert(alert, reference));
  }

  async sendRecovery(to: string, link: string): Promise<void> {
    await this.#send(to, recoveryMessage(link));
  }

  /** The notice of 002/FR-028: it carries no secret and no link that signs anyone in. */
  async sendPasswordChangedNotice(to: string): Promise<void> {
    await this.#send(to, passwordChangedNoticeMessage());
  }

  async sendEmailChangeConfirmation(to: string, link: string): Promise<void> {
    await this.#send(to, emailChangeConfirmationMessage(link));
  }

  async sendEmailChangedNotice(to: string): Promise<void> {
    await this.#send(to, emailChangedNoticeMessage());
  }

  async sendSecondFactorNotice(to: string, action: 'enrolled' | 'removed'): Promise<void> {
    await this.#send(to, secondFactorNoticeMessage(action));
  }

  /** The operator invite of 003/FR-004. */
  async sendOperatorInvite(to: string, link: string): Promise<void> {
    await this.#send(to, operatorInviteMessage(link, operatorInviteDays));
  }

  async sendDeletionConfirmation(to: string, link: string): Promise<void> {
    await this.#send(to, deletionConfirmationMessage(link, deletionConfirmDays));
  }

  async sendProfessionalPasswordLink(to: string, link: string): Promise<void> {
    await this.#send(to, ProfessionalMailMessages.password(link));
  }

  async sendProfessionalEmailInUse(to: string): Promise<void> {
    await this.#send(to, ProfessionalMailMessages.emailInUse());
  }

  async #send(to: string, message: AuthMailMessage): Promise<void> {
    const response = await this.#post(this.#endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        From: { Email: this.#from, Name: 'x-nurse' },
        To: [{ Email: to }],
        Subject: message.subject,
        Text: message.text,
      }),
    });
    if (!response.ok) {
      throw new BackendError('dependency', 'mail.refused', `Mail delivery failed with HTTP ${response.status}`);
    }
  }
}
