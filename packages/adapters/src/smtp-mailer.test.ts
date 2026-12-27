import { describe, expect, it } from 'bun:test';
import {
  confirmationMessage, deletionConfirmationMessage, operatorInviteMessage,
  emailChangeConfirmationMessage, emailChangedNoticeMessage, passwordChangedNoticeMessage,
  ProfessionalMailMessages, recoveryMessage, secondFactorNoticeMessage,
} from './auth-mail-messages';
import SmtpMailer from './smtp-mailer';
import SmtpSink from '../../../tools/e2e/src/smtp-sink';

describe('smtp mailer', () => {
  it('sends confirmation, recovery, and the FR-028 notice through the injected transport', async () => {
    const sent: { from: string; to: string; subject: string; text: string }[] = [];
    const mailer = new SmtpMailer('no-reply@x-nurse.app', {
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

  it('035/FR-009 delivers over a real SMTP connection, without a password or an upgrade', async () => {
    const sink = await SmtpSink.open();
    try {
      const mailer = new SmtpMailer('no-reply@x-nurse.app', SmtpMailer.transport('127.0.0.1', sink.port));
      await mailer.sendConfirmation('person@example.com', 'https://app.example/confirmar#abc');
      expect(sink.messages).toHaveLength(1);
      expect(sink.messages[0]).toMatchObject({ from: 'no-reply@x-nurse.app', to: ['person@example.com'] });
      expect(sink.messages[0]!.data).toContain('https://app.example/confirmar#abc');
      expect(sink.commands.some((line) => /^(AUTH|STARTTLS)/iu.test(line))).toBe(false);
    } finally {
      await sink.close();
    }
  });

  it('035/FR-015 reports a queue that refuses the message or does not answer', async () => {
    const sink = await SmtpSink.open({ refuse: true });
    const { port } = sink;
    try {
      const mailer = new SmtpMailer('no-reply@x-nurse.app', SmtpMailer.transport('127.0.0.1', port));
      await expect(mailer.sendRecovery('person@example.com', 'https://app.example/x#y')).rejects.toThrow();
    } finally {
      await sink.close();
    }
    const gone = new SmtpMailer('no-reply@x-nurse.app', SmtpMailer.transport('127.0.0.1', port));
    await expect(gone.sendRecovery('person@example.com', 'https://app.example/x#y')).rejects.toThrow();
  });

  it('keeps the FR-028 notice free of secrets and sign-in links', () => {
    const notice = passwordChangedNoticeMessage();
    expect(notice.text).not.toMatch(/https?:\/\//u);
    expect(notice.text + notice.subject).not.toMatch(/token|senha temporária/i);
  });
});

it('002/T-141 sends only the event type and reference to the operational owner', async () => {
  const sent: string[] = [];
  const mailer = new SmtpMailer('alias@example.test', {
    sendMail: async (message) => { sent.push(message.to, message.subject, message.text); },
  });
  await mailer.sendSecurityAlert('owner@example.test', 'renewal_reuse', 'event-reference');
  expect(sent).toEqual(['owner@example.test', 'Reutilização de sessão', 'Referência do evento: event-reference']);
});
