import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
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
});
