import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import HmacAccessIssuer from './access-issuer';
import { authorizeAccess } from './access-token';
import MailpitMailer from './mailpit-mailer';
import SystemClock from './system-clock';

describe('mailpit mailer', () => {
  it('posts the confirmation link to the Mailpit send API and fails on an error answer', async () => {
    const calls: { url: string; body: string }[] = [];
    const mailer = new MailpitMailer('http://mail.test/', 'no-reply@x.test', async (url, init) => {
      calls.push({ url, body: String(init.body) });
      return new Response('{}', { status: calls.length === 1 ? 200 : 500 });
    });
    await mailer.sendConfirmation('ana@example.com', 'http://app.test/confirmar#abc');
    expect(calls[0]!.url).toBe('http://mail.test/api/v1/send');
    expect(JSON.parse(calls[0]!.body)).toMatchObject({
      From: { Email: 'no-reply@x.test' },
      To: [{ Email: 'ana@example.com' }],
    });
    expect(calls[0]!.body).toContain('http://app.test/confirmar#abc');
    await expect(mailer.sendConfirmation('ana@example.com', 'l')).rejects.toThrow('HTTP 500');
  });

  it('posts the recovery link and a notice without secret or sign-in link (002/FR-028)', async () => {
    const bodies: string[] = [];
    const mailer = new MailpitMailer('http://mail.test', 'no-reply@x.test', async (_url, init) => {
      bodies.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    await mailer.sendRecovery('ana@example.com', 'http://app.test/recuperar-senha#tok-1');
    const recovery = JSON.parse(bodies[0]!) as { Subject: string; Text: string };
    expect(recovery.Text).toContain('http://app.test/recuperar-senha#tok-1');

    await mailer.sendPasswordChangedNotice('ana@example.com');
    const notice = JSON.parse(bodies[1]!) as { Subject: string; Text: string };
    expect(notice.Text).not.toContain('http');
    expect(notice.Text).not.toContain('#');

    await mailer.sendEmailChangedNotice('ana@example.com');
    const changed = JSON.parse(bodies[2]!) as { Text: string };
    expect(changed.Text).not.toContain('http');
    await mailer.sendSecondFactorNotice('ana@example.com', 'removed');
    const factor = JSON.parse(bodies[3]!) as { Text: string };
    expect(factor.Text).not.toContain('http');
  });

  it('posts the operator invite link with its expiry (003/FR-004)', async () => {
    const bodies: string[] = [];
    const mailer = new MailpitMailer('http://mail.test', 'no-reply@x.test', async (_url, init) => {
      bodies.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    await mailer.sendOperatorInvite('op@example.com', 'http://office.test/convite#tok-9');
    await mailer.sendDeletionConfirmation('op@example.com', 'http://office.test/convite#tok-9');
    const invite = JSON.parse(bodies[0]!) as { Subject: string; Text: string };
    expect(invite.Subject).toBe('Convite para o backoffice do x-nurse');
    expect(invite.Text).toContain('http://office.test/convite#tok-9');
    expect(invite.Text).toContain('7 dias');
  });
});

describe('access issuer', () => {
  it('refuses a short secret and rejects a signed token whose body is not JSON', () => {
    expect(() => new HmacAccessIssuer('short', 'app')).toThrow('32 characters');
    const secret = 'test-only-access-secret-0123456789abcdef';
    const token = new HmacAccessIssuer(secret, 'app').sign('a', new Date(Date.now() + 60_000));
    const [header] = token.split('.');
    const body = Buffer.from('not json').toString('base64url');
    const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    expect(authorizeAccess(`${header}.${body}.${signature}`, 'app', secret, new SystemClock().now()))
      .toEqual({ status: 'rejected' });
  });
});
