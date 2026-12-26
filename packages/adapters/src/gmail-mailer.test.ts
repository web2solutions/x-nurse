import { describe, expect, it } from 'bun:test';
import {
  confirmationMessage, deletionConfirmationMessage, operatorInviteMessage,
  emailChangeConfirmationMessage, emailChangedNoticeMessage, passwordChangedNoticeMessage,
  ProfessionalMailMessages, recoveryMessage, secondFactorNoticeMessage,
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
    await mailer.sendEmailChangeConfirmation('person@example.com', 'https://app.example/confirmar-email#t');
    await mailer.sendEmailChangedNotice('person@example.com');
    await mailer.sendSecondFactorNotice('person@example.com', 'enrolled');
    await mailer.sendOperatorInvite('op@example.com', 'https://office.example/convite#t');
    await mailer.sendDeletionConfirmation('op@example.com', 'https://office.example/convite#t');
    await mailer.sendProfessionalPasswordLink(
      'pro@example.com',
      'https://pro.example/definir-senha#t',
    );
    await mailer.sendProfessionalEmailInUse('pro@example.com');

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
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'person@example.com',
      ...emailChangeConfirmationMessage('https://app.example/confirmar-email#t'),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'person@example.com',
      ...emailChangedNoticeMessage(),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'person@example.com',
      ...secondFactorNoticeMessage('enrolled'),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'op@example.com',
      ...operatorInviteMessage('https://office.example/convite#t', 7),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'op@example.com',
      ...deletionConfirmationMessage('https://office.example/convite#t', 7),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'pro@example.com',
      ...ProfessionalMailMessages.password('https://pro.example/definir-senha#t'),
    }, {
      from: 'no-reply@x-nurse.app',
      to: 'pro@example.com',
      ...ProfessionalMailMessages.emailInUse(),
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

it('002/T-141 sends only the event type and reference to the operational owner', async () => {
  const sent: string[] = [];
  const mailer = new GmailMailer('alias@example.test', {
    sendMail: async (message) => { sent.push(message.to, message.subject, message.text); },
  });
  await mailer.sendSecurityAlert('owner@example.test', 'renewal_reuse', 'event-reference');
  expect(sent).toEqual(['owner@example.test', 'Reutilização de sessão', 'Referência do evento: event-reference']);
});
