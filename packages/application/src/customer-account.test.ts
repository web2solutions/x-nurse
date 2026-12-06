import { createHash, randomBytes } from 'node:crypto';
import {
  confirmEmail,
  registerEmail,
  type AuthDeps,
  type CustomerAccount,
  type CustomerStore,
  type StoredToken,
} from '@x-nurse/domain';
import {
  describe, expect, it,
} from 'vitest';
import AccountId from './account-id';
import type { BreachedPasswords, DisplayNames, StoredPublicAccount } from './account-types';
import AttemptLimit from './attempt-limit';
import PasswordPolicy from './password-policy';
import RegisterCustomer from './register-customer';
import SignInCustomer from './sign-in-customer';

const password = 'correct horse battery';
const accountId = '11111111-1111-4111-8111-111111111111';
const groupId = '22222222-2222-4222-8222-222222222222';

class MemoryStore implements CustomerStore, DisplayNames {
  private readonly names = new Map<string, string>();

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

  async deleteTokensForAccount(id: string, kind: StoredToken['kind']): Promise<void> {
    this.tokens = this.tokens.filter((token) => token.accountId !== id || token.kind !== kind);
  }

  async saveDisplayName(id: string, displayName: string): Promise<void> {
    this.names.set(id, displayName);
  }

  async readPublicByEmail(email: string): Promise<StoredPublicAccount | null> {
    const account = await this.findAccountByEmail(email);
    const displayName = account ? this.names.get(account.id) : undefined;
    if (!account || !displayName) {
      return null;
    }
    return { accountId: account.id, email: account.email, displayName };
  }
}

function listedPasswords(banned: Set<string>): BreachedPasswords {
  return {
    contains(value: string) {
      return banned.has(value);
    },
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function createDeps(store: CustomerStore, ids: { next(): string }): {
  deps: AuthDeps;
  sent: { link: string }[];
} {
  const sent: { link: string }[] = [];
  const deps: AuthDeps = {
    store,
    clock: { now: () => new Date('2026-12-06T12:00:00.000Z') },
    ids,
    hashPassword: async (value) => `hash:${value}`,
    verifyPassword: async (passwordHash, value) => passwordHash === `hash:${value}`,
    hashToken,
    newToken: () => randomBytes(8).toString('hex'),
    signAccess: (id, group, expiresAt) => `${id}.${group}.${expiresAt.toISOString()}`,
    mailer: {
      sendConfirmation: async (to, link) => {
        if (to.length === 0) {
          return;
        }
        sent.push({ link });
      },
      sendRecovery: async () => undefined,
    },
    google: { verify: async () => null },
    links: {
      confirmation: (token) => `https://app.example/confirm?token=${token}`,
      recovery: (token) => `https://app.example/recover?token=${token}`,
    },
  };
  return { deps, sent };
}

function idsFrom(values: string[]): { next(): string } {
  let index = 0;
  return {
    next() {
      const value = values[index];
      index += 1;
      if (!value) {
        throw new Error('missing id');
      }
      return value;
    },
  };
}

describe('password policy', () => {
  const policy = new PasswordPolicy(listedPasswords(new Set(['password1234'])));

  it('refuses a short, a long, and a breached password, and keeps a long unique one', () => {
    expect(policy.refusal('short-pass')).toBe('length');
    expect(policy.refusal('a'.repeat(129))).toBe('length');
    expect(policy.refusal('password1234')).toBe('breached');
    expect(policy.refusal('a'.repeat(128))).toBeNull();
    expect(policy.refusal('correct horse battery')).toBeNull();
  });
});

describe('attempt limit', () => {
  it('blocks a key inside the window and allows it after the window', () => {
    const limit = new AttemptLimit(1);
    const start = new Date('2026-12-06T12:00:00.000Z');
    expect(limit.allow('ana', start)).toBe(true);
    expect(limit.allow('ana', start)).toBe(false);
    expect(limit.allow('bia', start)).toBe(true);
    const later = new Date(start.getTime() + (15 * 60 * 1000));
    expect(limit.allow('ana', later)).toBe(true);
  });
});

describe('account id', () => {
  it('accepts a uuid and refuses a canned id', () => {
    expect(new AccountId(accountId).text()).toBe(accountId);
    expect(() => new AccountId('account-1')).toThrow('Stored account id is not a UUID');
  });
});

describe('customer registration', () => {
  it('returns the stored account id and refuses invalid or duplicate input', async () => {
    const store = new MemoryStore();
    const { deps } = createDeps(store, idsFrom([accountId, groupId, accountId, groupId]));
    const registration = new RegisterCustomer(
      deps,
      store,
      new PasswordPolicy(listedPasswords(new Set(['password1234']))),
    );
    const created = await registration.execute({
      email: ' Person@Example.com ',
      password,
      displayName: ' Ana ',
      timeZone: 'America/Sao_Paulo',
    });
    expect(created).toEqual({
      status: 'ready',
      account: {
        accountId,
        email: 'person@example.com',
        displayName: 'Ana',
        status: 'confirmation_required',
      },
    });
    expect(store.accounts[0]?.passwordHash).toBe(`hash:${password}`);
    await expect(registration.execute({
      email: 'person@example.com',
      password,
      displayName: 'Ana',
      timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({ status: 'rejected', code: 'rejected', fields: [] });
    await expect(registration.execute({
      email: 'other@example.com',
      password: 'short',
      displayName: 'Ana',
      timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({ status: 'rejected', code: 'validation_failed', fields: ['password'] });
    await expect(registration.execute({
      email: 'other@example.com',
      password: 'password1234',
      displayName: 'Ana',
      timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({ status: 'rejected', code: 'validation_failed', fields: ['password'] });
    await expect(registration.execute({
      email: 'other@example.com',
      password,
      displayName: '   ',
      timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({
      status: 'rejected',
      code: 'validation_failed',
      fields: ['displayName'],
    });
    await expect(registration.execute({
      email: 'other@example.com',
      password,
      displayName: 'Ana',
      timeZone: 'not a zone',
    })).resolves.toEqual({ status: 'rejected', code: 'validation_failed', fields: ['timeZone'] });
    await expect(registration.execute({
      email: 'not-an-email',
      password,
      displayName: 'Ana',
      timeZone: 'UTC',
    })).resolves.toEqual({ status: 'rejected', code: 'validation_failed', fields: ['email'] });
  });

  it('refuses a canned id and a read that does not match the row', async () => {
    const canned = new MemoryStore();
    const { deps } = createDeps(canned, { next: () => 'account-1' });
    const registration = new RegisterCustomer(
      deps,
      canned,
      new PasswordPolicy(listedPasswords(new Set())),
    );
    await expect(registration.execute({
      email: 'person@example.com',
      password,
      displayName: 'Ana',
      timeZone: 'UTC',
    })).rejects.toThrow('Stored account id is not a UUID');

    const store = new MemoryStore();
    const mismatched = createDeps(store, idsFrom([accountId, groupId]));
    const wrong: DisplayNames = {
      async saveDisplayName() {
        return undefined;
      },
      async readPublicByEmail() {
        return {
          accountId: '99999999-9999-4999-8999-999999999999',
          email: 'person@example.com',
          displayName: 'Ana',
        };
      },
    };
    await expect(new RegisterCustomer(
      mismatched.deps,
      wrong,
      new PasswordPolicy(listedPasswords(new Set())),
    ).execute({
      email: 'person@example.com',
      password,
      displayName: 'Ana',
      timeZone: 'UTC',
    })).rejects.toThrow('Stored account did not match the registration');

    const forgetful: CustomerStore = {
      async createAccount() {
        return undefined;
      },
      async findAccountByEmail() {
        return null;
      },
      async findAccountById() {
        return null;
      },
      async findAccountByGoogleSubject() {
        return null;
      },
      async saveAccount() {
        return undefined;
      },
      async saveToken() {
        return undefined;
      },
      async findToken() {
        return null;
      },
      async deleteToken() {
        return undefined;
      },
      async deleteTokensForAccount() {
        return undefined;
      },
    };
    const missing = createDeps(forgetful, idsFrom([accountId, groupId]));
    await expect(new RegisterCustomer(
      missing.deps,
      new MemoryStore(),
      new PasswordPolicy(listedPasswords(new Set())),
    ).execute({
      email: 'person@example.com',
      password,
      displayName: 'Ana',
      timeZone: 'UTC',
    })).rejects.toThrow('Registration did not store the account');
  });
});

describe('customer sign-in', () => {
  it('shows the stored account while confirmation is pending and after it is confirmed', async () => {
    const store = new MemoryStore();
    const { deps, sent } = createDeps(store, idsFrom([
      accountId,
      groupId,
      '33333333-3333-4333-8333-333333333333',
      '44444444-4444-4444-8444-444444444444',
    ]));
    const registration = new RegisterCustomer(
      deps,
      store,
      new PasswordPolicy(listedPasswords(new Set())),
    );
    await registration.execute({
      email: 'person@example.com',
      password,
      displayName: 'Ana',
      timeZone: 'UTC',
    });
    const signIn = new SignInCustomer(deps, store);
    const pending = await signIn.execute({ email: 'person@example.com', password });
    expect(pending).toEqual({
      status: 'ready',
      account: {
        accountId,
        email: 'person@example.com',
        displayName: 'Ana',
        status: 'confirmation_required',
      },
    });
    const wrong = await signIn.execute({ email: 'person@example.com', password: 'wrong horse battery' });
    expect(wrong).toEqual({ status: 'rejected', code: 'rejected', fields: [] });
    const link = sent[0]?.link ?? '';
    const token = link.split('token=')[1] ?? '';
    await confirmEmail(deps, token);
    const opened = await signIn.execute({ email: 'person@example.com', password });
    expect(opened).toEqual({
      status: 'ready',
      account: {
        accountId,
        email: 'person@example.com',
        displayName: 'Ana',
        status: 'signed_in',
      },
    });
    await registerEmail(deps, {
      email: 'hidden@example.com',
      password,
      timeZone: 'UTC',
    });
    const hidden = new SignInCustomer(deps, {
      async saveDisplayName() {
        return undefined;
      },
      async readPublicByEmail() {
        return null;
      },
    });
    await expect(hidden.execute({
      email: 'hidden@example.com',
      password,
    })).rejects.toThrow('Account is missing after sign-in');
  });
});
