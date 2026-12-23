import { describe, expect, it } from 'bun:test';
import DiscardMailer from './discard-mailer';

describe('discard mailer', () => {
  it('accepts every account message and does not keep the address', async () => {
    const mailer = new DiscardMailer('no-reply@x-coach.preview');
    await mailer.sendConfirmation('person@example.com', 'https://app.example/confirm#t');
    await mailer.sendRecovery('person@example.com', 'https://app.example/recover#t');
    await mailer.sendPasswordChangedNotice('person@example.com');
    await mailer.sendEmailChangeConfirmation('person@example.com', 'https://app.example/confirmar-email#t');
    await mailer.sendEmailChangedNotice('person@example.com');
    await mailer.sendSecondFactorNotice('person@example.com', 'enrolled');
    await mailer.sendOperatorInvite('op@example.com', 'https://office.example/invite#t');
    await mailer.sendDeletionConfirmation('person@example.com', 'https://app.example/delete#t');
    await mailer.sendProfessionalPasswordLink('pro@example.com', 'https://pro.example/definir-senha#t');
    await mailer.sendProfessionalEmailInUse('pro@example.com');
    expect(mailer.discarded).toBe(10);
    expect(mailer).not.toHaveProperty('to');
  });

  it('refuses to be built without a from address', () => {
    expect(() => new DiscardMailer('nope')).toThrow('from address');
  });
});
