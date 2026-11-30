import { describe, expect, it } from 'vitest';
import { createGmailMailer } from './gmail-mailer';
import { verifyGoogleIdToken } from './google-id-token';

describe('Gmail and Google', () => {
  it('sends recovery from the Gmail account', async () => {
    const sent: { from: string; text: string }[] = [];
    const mailer = createGmailMailer('owner@gmail.com', async (message) => {
      sent.push(message);
    });

    await mailer.sendConfirmation('person@example.com', 'https://app.example/confirm?token=abc');
    await mailer.sendRecovery('person@example.com', 'https://app.example/recover?token=abc');

    expect(sent).toEqual([{
      from: 'owner@gmail.com',
      to: 'person@example.com',
      subject: 'Confirm your email',
      text: 'https://app.example/confirm?token=abc',
    }, {
      from: 'owner@gmail.com',
      to: 'person@example.com',
      subject: 'Reset your password',
      text: 'https://app.example/recover?token=abc',
    }]);
  });

  it('refuses to build a mailer without a Gmail account', () => {
    expect(() => createGmailMailer('', async () => undefined)).toThrow('Gmail account is required');
  });

  it('accepts a Google token only for this client', async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({
        aud: 'client-id',
        sub: 'google-1',
        email: 'person@example.com',
        email_verified: 'true',
      }),
    });

    await expect(verifyGoogleIdToken('token', 'client-id', fetchImpl)).resolves.toEqual({
      subject: 'google-1',
      email: 'person@example.com',
    });
    await expect(verifyGoogleIdToken('token', 'other-client', fetchImpl)).resolves.toBeNull();
    await expect(verifyGoogleIdToken('token', 'client-id', async () => ({
      ok: false,
      json: async () => ({}),
    }))).resolves.toBeNull();
    await expect(verifyGoogleIdToken('token', 'client-id', async () => ({
      ok: true,
      json: async () => ({ aud: 'client-id', email_verified: 'true' }),
    }))).resolves.toBeNull();
  });
});
