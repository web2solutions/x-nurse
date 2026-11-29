import type { AuthDeps } from '@x-nurse/domain';

export type OutboundMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
};

export function createGmailMailer(
  user: string,
  send: (message: OutboundMail) => Promise<void>,
): AuthDeps['mailer'] {
  if (!user.includes('@')) {
    throw new Error('Gmail account is required');
  }
  return {
    sendConfirmation: (to, link) => send({
      from: user,
      to,
      subject: 'Confirm your email',
      text: link,
    }),
    sendRecovery: (to, link) => send({
      from: user,
      to,
      subject: 'Reset your password',
      text: link,
    }),
  };
}
