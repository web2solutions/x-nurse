import { createHash, randomBytes } from 'node:crypto';
import {
  confirmEmail,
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
} from '@x-nurse/domain';
import type { ClientScreen } from './copy';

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

export type ClientAccount = {
  screen(): ClientScreen;
  groupId(): string | null;
  register(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  confirm(): Promise<void>;
  signInWithGoogle(subject: string, email: string): Promise<void>;
  recover(email: string): Promise<void>;
  reset(password: string): Promise<void>;
  signOut(): Promise<void>;
};

export const confirmationScreen = 'confirm-email' as const;

export function createClientAccount(timeZone: string): ClientAccount {
  const store = new MemoryStore();
  const sent: string[] = [];
  let screen: ClientScreen = 'sign-in';
  let activeGroup: string | null = null;
  let refreshToken = '';
  let sequence = 0;
  const google = { subject: '', email: '' };
  const deps: AuthDeps = {
    store,
    clock: { now: () => new Date('2026-11-29T12:00:00.000Z') },
    ids: {
      next: () => {
        sequence += 1;
        return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
      },
    },
    hashPassword: async (value) => `hash:${value}`,
    verifyPassword: async (passwordHash, value) => passwordHash === `hash:${value}`,
    hashToken: (token) => createHash('sha256').update(token).digest('hex'),
    newToken: () => randomBytes(16).toString('hex'),
    signAccess: (accountId, groupId, expiresAt) => (
      `${accountId}.${groupId}.${expiresAt.getTime()}`
    ),
    mailer: {
      sendConfirmation: async (to, link) => {
        const tokenLink = `${to} ${link}`.split(' ').find((part) => part.includes('token='));
        if (tokenLink) {
          sent.push(tokenLink);
        }
      },
      sendRecovery: async (to, link) => {
        sent.push(`${to} ${link}`);
      },
    },
    google: {
      verify: async () => (
        google.subject === '' ? null : { subject: google.subject, email: google.email }
      ),
    },
    links: {
      confirmation: (token) => `https://app.example/confirm?token=${token}`,
      recovery: (token) => `https://app.example/recover?token=${token}`,
    },
  };

  function remember(next: ClientScreen, groupId: string | null, refresh = ''): void {
    screen = next;
    activeGroup = groupId;
    refreshToken = refresh;
  }

  return {
    screen: () => screen,
    groupId: () => activeGroup,
    async register(email, password) {
      const result = await registerEmail(deps, { email, password, timeZone });
      remember(result.status === 'confirmation_required' ? confirmationScreen : 'sign-in', null);
    },
    async signIn(email, password) {
      const result = await signInWithPassword(deps, { email, password });
      if (result.status === 'signed_in') {
        const account = store.accounts.find((row) => row.email === email.trim().toLowerCase());
        remember('home', account?.groupId ?? null, result.refreshToken);
        return;
      }
      remember(result.status === 'confirmation_required' ? confirmationScreen : 'sign-in', null);
    },
    async confirm() {
      const link = sent[sent.length - 1];
      const token = link?.split('token=')[1];
      if (!token) {
        return;
      }
      const result = await confirmEmail(deps, token);
      remember(result.status === 'confirmed' ? 'sign-in' : confirmationScreen, null);
    },
    async signInWithGoogle(subject, email) {
      google.subject = subject;
      google.email = email;
      const result = await signInWithGoogle(deps, 'google-token');
      if (result.status !== 'signed_in') {
        remember('sign-in', null);
        return;
      }
      const account = store.accounts.find((row) => row.email === email.trim().toLowerCase());
      remember('home', account?.groupId ?? null, result.refreshToken);
    },
    async recover(email) {
      await requestPasswordRecovery(deps, email);
    },
    async reset(password) {
      const link = sent[sent.length - 1];
      const token = link?.split('token=')[1];
      if (!token) {
        return;
      }
      await resetPassword(deps, { token, password });
    },
    async signOut() {
      if (refreshToken) {
        await signOut(deps, refreshToken);
      }
      remember('sign-in', null);
    },
  };
}
