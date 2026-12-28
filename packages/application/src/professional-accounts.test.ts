import {
  beforeEach, describe, expect, it,
} from 'bun:test';
import type { AuditRow } from '@x-nurse/domain';
import ProfessionalAccounts, {
  type ProfessionalAccountsPorts, type ProfessionalListing,
} from './professional-accounts';

const now = new Date('2026-12-28T12:00:00Z');
const support = { operatorId: 'o1', roles: ['support'], origin: 'test' };
const finance = { ...support, roles: ['affiliate finance'] };
const input = {
  email: ' Clara@Example.TEST ', name: 'Clara', council: 'CRN', region: 'BR', registration: '1',
};

describe('the life of a professional account (021/FR-020, FR-021, 025/FR-015)', () => {
  let sent: string[];
  let logs: string[];
  let audit: AuditRow[];
  let asked: string[];
  let known: boolean;
  let mailWorks: boolean;
  let accounts: ProfessionalAccounts;

  beforeEach(() => {
    sent = [];
    logs = [];
    audit = [];
    asked = [];
    known = true;
    mailWorks = true;
    const mail = (kind: string) => async (to: string, more = '') => {
      if (!mailWorks) throw new Error('connection refused');
      sent.push(`${kind} ${to} ${more}`.trim());
    };
    const ports = {
      directory: {
        register: async ({ email }: { email: string }) => {
          asked.push(`register ${email}`);
          return email.startsWith('customer') ? 'customer_email' : 'registered';
        },
        resendInvitation: async (email: string, hash: string, until: Date) => {
          asked.push(`resend ${email} ${hash} ${until.toISOString()}`);
          return known;
        },
        revokeInvitation: async (email: string) => { asked.push(`revoke ${email}`); return known; },
        saveLink: async (email: string) => { asked.push(`link ${email}`); return known; },
        setPassword: async (hash: string, password: string) => {
          asked.push(`password ${hash} ${password}`);
          return known;
        },
        resetSecondFactor: async () => known,
        find: async () => ({ email: 'clara@example.test' } as ProfessionalListing),
      },
      mailer: {
        sendProfessionalPasswordLink: mail('link'),
        sendProfessionalEmailInUse: mail('in use'),
        sendSecondFactorNotice: mail('factor'),
      },
      passwordLink: (token: string) => `password#${token}`,
      customerEnterLink: () => 'enter',
      tokens: { newToken: () => 'token', hash: (token: string) => `hash-of-${token}` },
      ids: { next: () => '00000000-0000-4000-8000-000000000001' },
      clock: { now: () => now },
      hasher: { hash: async () => 'hashed' },
      breached: { isBreached: (password: string) => password === 'known long password' },
      logs: { write: (line: unknown) => { logs.push(JSON.stringify(line)); } },
      saveAudit: async (row: AuditRow) => { audit.push(row); },
    };
    accounts = new ProfessionalAccounts(ports as unknown as ProfessionalAccountsPorts);
  });

  it('invites, sends again, and revokes by the address without its case and spaces', async () => {
    expect(await accounts.invite(support, input)).toBe(true);
    expect(await accounts.resend(support, input.email)).toBe(true);
    expect(await accounts.revoke(support, input.email)).toBe(true);
    expect(asked).toEqual([
      'register clara@example.test',
      // The invitation lives for one day.
      'resend clara@example.test hash-of-token 2026-12-29T12:00:00.000Z',
      'revoke clara@example.test',
    ]);
    expect(sent).toEqual(['link clara@example.test enter', 'link clara@example.test enter']);
    expect(audit).toHaveLength(3);
  });

  it('an operator without the right changes nothing, and the attempt is audited', async () => {
    expect(await accounts.invite(finance, input)).toBe(false);
    expect(await accounts.resend(finance, input.email)).toBe(false);
    expect(await accounts.revoke(finance, input.email)).toBe(false);
    expect(await accounts.resetSecondFactor(finance, 'p1', 'Lost phone')).toEqual({ status: 'denied' });
    expect([asked, sent]).toEqual([[], []]);
    expect(audit).toHaveLength(4);
  });

  it('sends nothing to an address without a waiting invitation or account', async () => {
    known = false;
    expect(await accounts.resend(support, input.email)).toBe(false);
    expect(await accounts.revoke(support, input.email)).toBe(false);
    await accounts.requestLink(input.email);
    expect(sent).toEqual([]);
    known = true;
    await accounts.requestLink(input.email);
    expect(sent).toEqual(['link clara@example.test password#token']);
  });

  it('tells a customer that the address is in use, and never says it in the answer', async () => {
    await accounts.register({ ...input, email: 'customer@example.test' });
    expect(sent).toEqual(['in use customer@example.test']);
  });

  it('a mail that does not go out is logged without the address, and breaks nothing', async () => {
    mailWorks = false;
    expect(await accounts.invite(support, input)).toBe(true);
    expect((await accounts.resetSecondFactor(support, 'p1', 'Lost phone')).status).toBe('ok');
    expect(logs).toHaveLength(2);
    expect(logs.join('')).not.toContain('clara');
  });

  it('accepts a password only once, by its link, and refuses a weak or known one', async () => {
    expect(await accounts.setPassword('token', 'short')).toBe('invalid');
    expect(await accounts.setPassword('token', 'known long password')).toBe('breached');
    expect(asked).toEqual([]);
    expect(await accounts.setPassword('token', 'a good long password')).toBe('saved');
    expect(asked).toEqual(['password hash-of-token hashed']);
    known = false;
    expect(await accounts.setPassword('token', 'a good long password')).toBe('invalid_token');
  });
});
