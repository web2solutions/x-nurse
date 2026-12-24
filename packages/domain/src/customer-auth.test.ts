import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import {
  changePassword,
  confirmEmail,
  refreshSession,
  registerEmail,
  requestPasswordRecovery,
  resetPassword,
  signInWithGoogle,
  signInWithPassword,
  signOut,
  type AuthDeps,
  type CustomerAccount,
  type CustomerStore,
  type StoredToken,
} from './customer-auth';

const password = 'correct horse battery';

class MemoryStore implements CustomerStore {
  accounts: CustomerAccount[] = [];

  tokens: StoredToken[] = [];

  async createAccount(account: CustomerAccount): Promise<void> {
    this.accounts.push(account);
  }

  async findAccountByEmail(email: string): Promise<CustomerAccount | null> {
    return this.accounts.find((account) => account.email === email) ?? null;
  }

  async findAccountById(id: string): Promise<CustomerAccount | null> {
    return this.accounts.find((account) => account.id === id) ?? null;
  }

  async findAccountByGoogleSubject(subject: string): Promise<CustomerAccount | null> {
    return this.accounts.find((account) => account.googleSubject === subject) ?? null;
  }

  async saveAccount(account: CustomerAccount): Promise<void> {
    this.accounts = this.accounts.map((current) => (
      current.id === account.id ? account : current
    ));
  }

  async saveToken(token: StoredToken): Promise<void> {
    this.tokens.push(token);
  }

  async findToken(hash: string, kind: StoredToken['kind']): Promise<StoredToken | null> {
    return this.tokens.find((token) => token.hash === hash && token.kind === kind) ?? null;
  }

  async deleteToken(hash: string): Promise<void> {
    this.tokens = this.tokens.filter((token) => token.hash !== hash);
  }

  async deleteTokensForAccount(accountId: string, kind: StoredToken['kind']): Promise<void> {
    this.tokens = this.tokens.filter((token) => (
      token.accountId !== accountId || token.kind !== kind
    ));
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function tokenFromLink(link: string | undefined): string {
  const token = link?.split('token=')[1];
  if (!token) {
    throw new Error('missing token');
  }
  return token;
}

function createHarness(): {
  deps: AuthDeps;
  store: MemoryStore;
  sent: { kind: 'confirmation' | 'recovery'; to: string; link: string }[];
  now: Date;
  googleAccounts: { token: { subject: string; email: string } | null };
} {
  const store = new MemoryStore();
  const now = new Date('2026-11-29T12:00:00.000Z');
  const sent: { kind: 'confirmation' | 'recovery'; to: string; link: string }[] = [];
  const googleAccounts: { token: { subject: string; email: string } | null } = { token: null };
  let sequence = 0;
  const deps: AuthDeps = {
    store,
    clock: { now: () => new Date(now.getTime()) },
    ids: {
      next: () => {
        sequence += 1;
        return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
      },
    },
    hashPassword: async (value) => `hash:${value}`,
    verifyPassword: async (passwordHash, value) => passwordHash === `hash:${value}`,
    hashToken,
    newToken: () => randomBytes(16).toString('hex'),
    signAccess: (accountId, groupId, expiresAt) => (
      `${accountId}.${groupId}.${expiresAt.toISOString()}`
    ),
    mailer: {
      sendConfirmation: async (to, link) => {
        sent.push({ kind: 'confirmation', to, link });
      },
      sendRecovery: async (to, link) => {
        sent.push({ kind: 'recovery', to, link });
      },
    },
    google: {
      verify: async () => googleAccounts.token,
    },
    links: {
      confirmation: (token) => `https://app.example/confirm?token=${token}`,
      recovery: (token) => `https://app.example/recover?token=${token}`,
    },
  };
  return {
    deps, store, sent, now, googleAccounts,
  };
}

describe('customer sign-in', () => {
  it('gives an unconfirmed e-mail only the confirmation screen', async () => {
    const harness = createHarness();
    const registered = await registerEmail(harness.deps, {
      email: 'Person@Example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    });

    expect(registered).toEqual({ status: 'confirmation_required' });
    const signedIn = await signInWithPassword(harness.deps, {
      email: 'person@example.com',
      password,
    });
    expect(signedIn).toEqual({ status: 'confirmation_required' });
    expect(harness.store.tokens.some((token) => token.kind === 'refresh')).toBe(false);
    const rawConfirmation = tokenFromLink(harness.sent[0]?.link);
    expect(harness.store.tokens[0]?.hash).not.toBe(rawConfirmation);
  });

  it('rejects refresh after sign-out and renews before that', async () => {
    const harness = createHarness();
    await registerEmail(harness.deps, {
      email: 'person@example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    });
    await confirmEmail(harness.deps, tokenFromLink(harness.sent[0]?.link));
    const signedIn = await signInWithPassword(harness.deps, {
      email: 'person@example.com',
      password,
    });
    if (signedIn.status !== 'signed_in') {
      throw new Error('expected a session');
    }

    harness.now.setTime(harness.now.getTime() + (16 * 60 * 1000));
    const renewed = await refreshSession(harness.deps, signedIn.refreshToken);
    expect(renewed.status).toBe('signed_in');
    if (renewed.status !== 'signed_in') {
      throw new Error('expected a renewed session');
    }
    expect(renewed.refreshToken).not.toBe(signedIn.refreshToken);

    await signOut(harness.deps, renewed.refreshToken);
    await expect(refreshSession(harness.deps, renewed.refreshToken)).resolves.toEqual({
      status: 'rejected',
    });
    await expect(refreshSession(harness.deps, signedIn.refreshToken)).resolves.toEqual({
      status: 'rejected',
    });
  });

  it('signs Google in without the confirmation screen', async () => {
    const harness = createHarness();
    harness.googleAccounts.token = { subject: 'google-1', email: 'person@example.com' };

    const signedIn = await signInWithGoogle(harness.deps, 'token');

    expect(signedIn.status).toBe('signed_in');
    expect(harness.store.accounts[0]?.emailConfirmed).toBe(true);
  });

  it('sends recovery through the mailer and replaces the password', async () => {
    const harness = createHarness();
    await registerEmail(harness.deps, {
      email: 'person@example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    });
    await confirmEmail(harness.deps, tokenFromLink(harness.sent[0]?.link));
    await requestPasswordRecovery(harness.deps, 'person@example.com');
    const recovery = harness.sent.find((message) => message.kind === 'recovery');
    await resetPassword(harness.deps, {
      token: tokenFromLink(recovery?.link),
      password: 'new horse battery',
    });

    const signedIn = await signInWithPassword(harness.deps, {
      email: 'person@example.com',
      password: 'new horse battery',
    });
    expect(signedIn.status).toBe('signed_in');
  });

  it('changes the password and kills existing refresh', async () => {
    const harness = createHarness();
    await registerEmail(harness.deps, {
      email: 'person@example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    });
    await confirmEmail(harness.deps, tokenFromLink(harness.sent[0]?.link));
    const signedIn = await signInWithPassword(harness.deps, {
      email: 'person@example.com',
      password,
    });
    if (signedIn.status !== 'signed_in') {
      throw new Error('expected a session');
    }
    const accountId = harness.store.accounts[0]?.id;
    if (!accountId) {
      throw new Error('expected an account');
    }

    await changePassword(harness.deps, {
      accountId,
      currentPassword: password,
      nextPassword: 'new horse battery',
    });

    await expect(refreshSession(harness.deps, signedIn.refreshToken)).resolves.toEqual({
      status: 'rejected',
    });
  });

  it('rejects the empty, duplicate, expired, and missing cases', async () => {
    const harness = createHarness();
    await expect(registerEmail(harness.deps, {
      email: 'person',
      password: '',
      timeZone: '',
    })).resolves.toEqual({ status: 'rejected' });
    await registerEmail(harness.deps, {
      email: 'person@example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    });
    await expect(registerEmail(harness.deps, {
      email: 'person@example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(confirmEmail(harness.deps, 'missing')).resolves.toEqual({ status: 'rejected' });
    harness.store.tokens.push({
      hash: hashToken('orphan'),
      accountId: 'missing-account',
      kind: 'confirmation',
      expiresAt: new Date(harness.now.getTime() + 60_000),
    });
    await expect(confirmEmail(harness.deps, 'orphan')).resolves.toEqual({ status: 'rejected' });
    await expect(signInWithPassword(harness.deps, {
      email: 'nobody@example.com',
      password,
    })).resolves.toEqual({ status: 'rejected' });
    await expect(signInWithPassword(harness.deps, {
      email: 'person@example.com',
      password: 'wrong horse battery',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(signInWithGoogle(harness.deps, 'token')).resolves.toEqual({ status: 'rejected' });
    const accountId = harness.store.accounts[0]?.id;
    if (!accountId) {
      throw new Error('expected an account');
    }
    harness.store.tokens.push({
      hash: hashToken('early-refresh'),
      accountId,
      kind: 'refresh',
      expiresAt: new Date(harness.now.getTime() + 60_000),
    });
    await expect(refreshSession(harness.deps, 'early-refresh')).resolves.toEqual({
      status: 'rejected',
    });
    await expect(requestPasswordRecovery(harness.deps, 'nobody@example.com')).resolves.toBeUndefined();
    await expect(resetPassword(harness.deps, {
      token: 'missing',
      password: '',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(resetPassword(harness.deps, {
      token: 'missing',
      password: 'new horse battery',
    })).resolves.toEqual({ status: 'rejected' });
    harness.store.tokens.push({
      hash: hashToken('orphan-recovery'),
      accountId: 'missing-account',
      kind: 'recovery',
      expiresAt: new Date(harness.now.getTime() + 60_000),
    });
    await expect(resetPassword(harness.deps, {
      token: 'orphan-recovery',
      password: 'new horse battery',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(changePassword(harness.deps, {
      accountId,
      currentPassword: password,
      nextPassword: '',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(changePassword(harness.deps, {
      accountId: 'missing-account',
      currentPassword: password,
      nextPassword: 'new horse battery',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(changePassword(harness.deps, {
      accountId,
      currentPassword: 'wrong horse battery',
      nextPassword: 'new horse battery',
    })).resolves.toEqual({ status: 'rejected' });
  });

  it('links Google to the e-mail account that already exists', async () => {
    const harness = createHarness();
    await registerEmail(harness.deps, {
      email: 'person@example.com',
      password,
      timeZone: 'America/Sao_Paulo',
    });
    harness.googleAccounts.token = { subject: 'google-1', email: 'person@example.com' };

    const signedIn = await signInWithGoogle(harness.deps, 'token');

    expect(signedIn.status).toBe('signed_in');
    expect(harness.store.accounts).toHaveLength(1);
    expect(harness.store.accounts[0]?.googleSubject).toBe('google-1');
    expect(harness.store.accounts[0]?.passwordHash).toBeNull();
  });
});
