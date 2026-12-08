import { enableOperatorTotp, signInOperator, type HmacSha1 } from '@x-nurse/domain';

const idleMs = 30 * 60 * 1000;

/** Web Crypto HMAC-SHA-1 of the browser: second-factor codes use no hand-written crypto. */
const webCryptoHmacSha1: HmacSha1 = async (key, message) => {
  const { subtle } = globalThis.crypto;
  const imported = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', imported, message));
};

type OperatorRecord = {
  id: string;
  email: string;
  passwordHash: string;
  totpSecret: string | null;
};

class MemoryOperators {
  accounts: OperatorRecord[] = [];

  async create(account: OperatorRecord): Promise<void> {
    this.accounts.push(account);
  }

  async findByEmail(email: string): Promise<OperatorRecord | null> {
    return this.accounts.find((account) => account.email === email) ?? null;
  }

  async findById(id: string): Promise<OperatorRecord | null> {
    return this.accounts.find((account) => account.id === id) ?? null;
  }

  async save(account: OperatorRecord): Promise<void> {
    this.accounts = this.accounts.map((current) => (
      current.id === account.id ? account : current
    ));
  }
}

export type DeskClock = { now(): Date };

export const idleLimitMs = idleMs;

export function createOperatorDesk(clock: DeskClock) {
  const store = new MemoryOperators();
  let screen: 'sign-in' | 'home' | 'totp' = 'sign-in';
  let lastAction = 0;
  const deps = {
    store,
    clock,
    verifyPassword: async (passwordHash: string, password: string) => (
      passwordHash === `hash:${password}`
    ),
    signAccess: (operatorId: string, expiresAt: Date) => (
      `admin.${operatorId}.${expiresAt.getTime()}`
    ),
    hmacSha1: webCryptoHmacSha1,
  };

  return {
    screen: () => screen,
    async add(account: OperatorRecord) {
      await store.create(account);
    },
    async enableTotp(operatorId: string) {
      return enableOperatorTotp(deps, operatorId);
    },
    async signIn(email: string, password: string, totpCode = '') {
      const result = await signInOperator(deps, {
        email,
        password,
        ...(totpCode ? { totpCode } : {}),
      });
      if (result.status === 'signed_in') {
        screen = 'home';
        lastAction = clock.now().getTime();
        return;
      }
      screen = result.status === 'totp_required' ? 'totp' : 'sign-in';
    },
    act() {
      if (screen !== 'home') {
        return;
      }
      if (clock.now().getTime() - lastAction >= idleMs) {
        screen = 'sign-in';
        return;
      }
      lastAction = clock.now().getTime();
    },
  };
}
