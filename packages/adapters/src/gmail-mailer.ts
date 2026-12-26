import {
  deletionConfirmDays, operatorInviteDays, type AuthMailer, type OperatorInviteMailer,
  type ProfessionalMailer,
} from '@x-nurse/application';
import type { Transporter } from 'nodemailer';
import nodemailer from 'nodemailer';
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
 * Sends account mail through Gmail SMTP, the production transport of 002/FR-028.
 * The transport is injected so tests stay offline; the container passes a real one.
 */
export default class GmailMailer implements AuthMailer, OperatorInviteMailer, ProfessionalMailer {
  readonly #from: string;

  readonly #transport: SmtpTransport;

  constructor(from: string, transport: SmtpTransport) {
    if (!from.includes('@')) {
      throw new Error('A from address is required');
    }
    this.#from = from;
    this.#transport = transport;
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

/** Real Gmail transport: TLS on 465 with an app password; the account password is never used. */
export function createGmailTransport(user: string, appPassword: string): Transporter {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass: appPassword },
  });
}
