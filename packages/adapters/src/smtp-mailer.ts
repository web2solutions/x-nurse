import {
  deletionConfirmDays, operatorInviteDays, type AuthMailer, type OperatorInviteMailer,
  type ProfessionalMailer,
} from '@x-nurse/application';
import nodemailer from 'nodemailer';
import { BackendError } from '@x-nurse/domain';
import {
  confirmationMessage, deletionConfirmationMessage, emailChangeConfirmationMessage,
  emailChangedNoticeMessage, operatorInviteMessage, passwordChangedNoticeMessage,
  ProfessionalMailMessages, recoveryMessage, secondFactorNoticeMessage,
} from './auth-mail-messages';
import SecurityMailMessages from './security-mail-messages';

/** The one nodemailer surface this mailer needs; tests inject a fake. */
export interface SmtpTransport {
  sendMail(message: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

/**
 * Gives account mail to the SMTP queue of the same host, the production transport of
 * 002/FR-028 (035/FR-009, decision 0057). The queue keeps the relay password and tries again
 * when the relay fails (035/FR-015). The transport is injected; the container passes a real one.
 */
export default class SmtpMailer implements AuthMailer, OperatorInviteMailer, ProfessionalMailer {
  readonly #from: string;

  readonly #transport: SmtpTransport;

  constructor(from: string, transport: SmtpTransport) {
    if (!from.includes('@')) {
      throw new BackendError('internal', 'config.invalid', 'A from address is required');
    }
    this.#from = from;
    this.#transport = transport;
  }

  /**
   * The connection to the local queue. It never leaves the host (ApiConfig refuses any other
   * address), so it has no password, and it does not follow an offer of STARTTLS: the queue's
   * own certificate is self-signed and the message would fail. The relay leg always uses TLS.
   */
  static transport(host: string, port: number): SmtpTransport {
    return nodemailer.createTransport({
      host,
      port,
      secure: false,
      ignoreTLS: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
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

  async #send(to: string, message: { subject: string; text: string }): Promise<void> {
    await this.#transport.sendMail({ from: this.#from, to, ...message });
  }
}
