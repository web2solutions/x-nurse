import { describe, expect, it } from 'bun:test';
import {
  enableOperatorTotp,
  signInOperator,
  type OperatorAccount,
  type OperatorDeps,
  type OperatorStore,
} from './operator-auth';
import TotpVerifier, { type HmacSha1 } from './totp';

/** Web Crypto HMAC-SHA-1: a vetted implementation for the tests; the API passes node:crypto. */
const hmacSha1: HmacSha1 = async (key, message) => {
  const { subtle } = globalThis.crypto;
  const imported = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', imported, message));
};

class MemoryOperators implements OperatorStore {
  accounts: OperatorAccount[] = [];

  async create(account: OperatorAccount): Promise<void> {
    this.accounts.push(account);
  }

  async findByEmail(email: string): Promise<OperatorAccount | null> {
    return this.accounts.find((account) => account.email === email) ?? null;
  }

  async findById(id: string): Promise<OperatorAccount | null> {
    return this.accounts.find((account) => account.id === id) ?? null;
  }

  async save(account: OperatorAccount): Promise<void> {
    this.accounts = this.accounts.map((current) => (
      current.id === account.id ? account : current
    ));
  }
}

function createDeps(now = new Date('2026-11-29T12:00:00.000Z')): OperatorDeps & {
  store: MemoryOperators;
} {
  const store = new MemoryOperators();
  return {
    store,
    clock: { now: () => now },
    verifyPassword: async (passwordHash, password) => passwordHash === `hash:${password}`,
    signAccess: (operatorId) => `admin.${operatorId}`,
    hmacSha1,
  };
}

describe('operator sign-in', () => {
  it('lets an operator without a second factor into the backoffice', async () => {
    const deps = createDeps();
    await deps.store.create({
      id: 'operator-1',
      email: 'ops@example.com',
      passwordHash: 'hash:secret',
      totpSecret: null,
    });

    const signedIn = await signInOperator(deps, {
      email: 'ops@example.com',
      password: 'secret',
    });

    expect(signedIn.status).toBe('signed_in');
  });

  it('asks for a code only after the second factor is turned on', async () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const deps = createDeps(now);
    await deps.store.create({
      id: 'operator-1',
      email: 'ops@example.com',
      passwordHash: 'hash:secret',
      totpSecret: null,
    });
    const enabled = await enableOperatorTotp(deps, 'operator-1');
    if (enabled.status !== 'enabled') {
      throw new Error('expected totp to turn on');
    }

    await expect(signInOperator(deps, {
      email: 'ops@example.com',
      password: 'secret',
    })).resolves.toEqual({ status: 'totp_required' });

    const code = await new TotpVerifier(hmacSha1).code(enabled.secret, now);
    const signedIn = await signInOperator(deps, {
      email: 'ops@example.com',
      password: 'secret',
      totpCode: code,
    });
    expect(signedIn.status).toBe('signed_in');

    const wrong = code === '000000' ? '000001' : '000000';
    await expect(signInOperator(deps, {
      email: 'ops@example.com',
      password: 'secret',
      totpCode: wrong,
    })).resolves.toEqual({ status: 'rejected' });
    await expect(signInOperator(deps, {
      email: 'nobody@example.com',
      password: 'secret',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(signInOperator(deps, {
      email: 'ops@example.com',
      password: 'wrong',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(enableOperatorTotp(deps, 'missing')).resolves.toEqual({ status: 'rejected' });
  });
});
