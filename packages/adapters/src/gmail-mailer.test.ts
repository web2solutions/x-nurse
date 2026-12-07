import { describe, expect, it } from 'vitest';
import {
  confirmationMessage, passwordChangedNoticeMessage, recoveryMessage,
} from './auth-mail-messages';
import GmailMailer, { createGmailTransport } from './gmail-mailer';

describe('gmail mailer', () => {
  it('sends confirmation, recovery, and the FR-028 notice through the injected transport', async () => {
    const sent: { from: string; to: string; subject: string; text: string }[] = [];
    const mailer = new GmailMailer('no-reply@x-nurse.app', {
      sendMail: async (message) => {
        sent.push(message);
      },
    });

    await mailer.sendConfirmation('person@example.com', 'https://app.example/confirm?token=abc');
    await mailer.sendRecovery('person@example.com', 'https://app.example/recover?token=abc');
    await mailer.sendPasswordChangedNotice('person@example.com');

    expect(sent).toEqual([{
      from: 'no-reply@x-nurse.app',
      to: 'person@example.com',
      ...confirmationMessage('https://app.example/confirm?token=abc'),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'person@example.com',
      ...recoveryMessage('https://app.example/recover?token=abc'),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'person@example.com',
      ...passwordChangedNoticeMessage(),
    }]);
  });

  it('builds the real Gmail transport without connecting', () => {
    const transport = createGmailTransport('ops.xnurse@gmail.com', 'abcdefghijklmnop');
    expect(typeof transport.sendMail).toBe('function');
  });

  it('keeps the FR-028 notice free of secrets and sign-in links', () => {
    const notice = passwordChangedNoticeMessage();
    expect(notice.text).not.toMatch(/https?:\/\//u);
    expect(notice.text + notice.subject).not.toMatch(/token|senha temporária/i);
  });
});
