import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import {
  access, mkdir, mkdtemp, readFile, rm, symlink, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import LocalCustomerCustody from './local-customer-custody';

const hashName = `${'a'.repeat(64)}.sealed`;

describe('034/T-009 local customer custody (decision 0084)', () => {
  let base: string;
  let root: string;
  let custody: LocalCustomerCustody;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'x-nurse-custody-'));
    root = join(base, 'private');
    custody = new LocalCustomerCustody(root);
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const initialize = async () => {
    let identity = '';
    await custody.withLease(async (lease) => {
      identity = lease.authority.identity;
      await mkdir(join(root, 'exports', 'export-current'), { recursive: true });
      await mkdir(join(root, 'customer-zone'), { recursive: true });
      await lease.writeEnvelope(
        join(root, 'exports', 'export-current'),
        new Uint8Array([1, 2, 3]),
      );
      await writeFile(join(root, 'customer-zone', hashName), new Uint8Array([1, 2, 3]));
    }, { initialize: true });
    return identity;
  };

  it('erases current and legacy aggregates while preserving public catalog files', async () => {
    const identity = await initialize();
    const current = join(root, 'exports', 'export-current');
    const legacy = join(root, 'exports', 'export-legacy');
    await mkdir(legacy);
    await writeFile(join(current, 'products.jsonl'), '{"slug":"catalog"}\n');
    await writeFile(join(current, 'demo.sealed'), 'sealed-demo');
    await writeFile(join(legacy, 'customer.sealed'), 'legacy-ciphertext');

    await custody.withLease((lease) => lease.revoke(async () => {
      expect(lease.authority.identity).toBe(identity);
      const during = JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as {
        blocked: boolean; generation: string;
      };
      expect(during).toMatchObject({ blocked: true, generation: lease.authority.generation });
      await expect(access(join(current, 'customer.sealed'))).rejects.toThrow();
      await expect(access(join(legacy, 'customer.sealed'))).rejects.toThrow();
      await expect(access(join(root, 'customer-zone', hashName))).rejects.toThrow();
    }, () => true), { allowBlocked: true });

    await expect(readFile(join(current, 'products.jsonl'), 'utf8'))
      .resolves.toBe('{"slug":"catalog"}\n');
    await expect(readFile(join(current, 'demo.sealed'), 'utf8')).resolves.toBe('sealed-demo');
    await expect(access(join(current, 'customer-receipt.json'))).rejects.toThrow();
    const authority = JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as {
      blocked: boolean;
    };
    expect(authority.blocked).toBe(false);
  });

  it('refuses concurrent or interrupted leases without breaking them', async () => {
    let release = () => {};
    let entered = () => {};
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    const acquired = new Promise<void>((resolve) => { entered = resolve; });
    const first = custody.withLease(() => {
      entered();
      return waiting;
    }, { initialize: true });
    await acquired;
    await expect(custody.withLease(async () => undefined, { initialize: true }))
      .rejects.toThrow('busy or has an interrupted lease');
    release();
    await first;
    await custody.withLease(async () => undefined);
  });

  it('keeps a failed mutation blocked and permits an idempotent erasure retry', async () => {
    await initialize();
    await expect(custody.withLease((lease) => lease.revoke(async () => {
      throw new Error('database rollback');
    }, () => true), { allowBlocked: true })).rejects.toThrow('database rollback');
    await expect(custody.withLease(async () => undefined)).rejects.toThrow('blocked');
    await expect(custody.withLease((lease) => lease.revoke(
      async () => 'retried',
      (result) => result === 'retried',
    ), {
      allowBlocked: true,
    })).resolves.toBe('retried');
    await custody.withLease(async (lease) => {
      expect(lease.authority.blocked).toBe(false);
    });
  });

  it('keeps a refused database result blocked and preserves its response', async () => {
    await initialize();
    await expect(custody.withLease((lease) => lease.revoke(
      async () => false,
      (committed) => committed,
    ), { allowBlocked: true })).resolves.toBe(false);
    const refused = JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as {
      blocked: boolean;
    };
    expect(refused.blocked).toBe(true);
    await expect(custody.withLease(async () => undefined)).rejects.toThrow('blocked');

    await expect(custody.withLease((lease) => lease.revoke(
      async () => true,
      (committed) => committed,
    ), { allowBlocked: true })).resolves.toBe(true);
    const committed = JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as {
      blocked: boolean;
    };
    expect(committed.blocked).toBe(false);
  });

  it('rejects path escape and blocks publication', async () => {
    await custody.withLease(async (lease) => {
      await mkdir(join(root, 'exports'), { recursive: true });
      await expect(lease.writeEnvelope(join(root, 'outside'), new Uint8Array([1])))
        .rejects.toThrow('outside the managed export root');
    }, { initialize: true });
    await expect(custody.withLease(async () => undefined)).rejects.toThrow('blocked');
  });

  it('prevalidates every target and never follows a symlink', async () => {
    await initialize();
    const outside = join(base, 'outside.sealed');
    await writeFile(outside, 'keep');
    await rm(join(root, 'exports', 'export-current', 'customer.sealed'));
    await symlink(outside, join(root, 'exports', 'export-current', 'customer.sealed'));
    await expect(custody.withLease((lease) => lease.revoke(async () => undefined, () => true), {
      allowBlocked: true,
    })).rejects.toThrow('regular file');
    await expect(readFile(outside, 'utf8')).resolves.toBe('keep');
    await expect(readFile(join(root, 'customer-zone', hashName)))
      .resolves.toEqual(Buffer.from([1, 2, 3]));
  });

  it('never recreates an erased authority from its initialization marker', async () => {
    await initialize();
    await rm(join(root, 'authority.json'));
    await expect(custody.withLease(async () => undefined, { initialize: true }))
      .rejects.toThrow('refusing to recreate');
  });

  it('rejects unexpected customer-zone entries before erasing anything', async () => {
    await initialize();
    await writeFile(join(root, 'customer-zone', 'unexpected.txt'), 'unknown');
    await expect(custody.withLease((lease) => lease.revoke(async () => undefined, () => true), {
      allowBlocked: true,
    })).rejects.toThrow('Unexpected customer-zone entry');
    await expect(access(join(root, 'exports', 'export-current', 'customer.sealed')))
      .resolves.toBeNull();
  });

  it('writes identity, current generation and ciphertext digest in the receipt', async () => {
    await custody.withLease(async (lease) => {
      const dir = join(root, 'exports', 'export-receipt');
      await mkdir(dir, { recursive: true });
      await lease.writeEnvelope(dir, new Uint8Array([4, 5, 6]));
      const receipt = JSON.parse(await readFile(join(dir, 'customer-receipt.json'), 'utf8')) as {
        identity: string;
        generation: string;
        sha256: string;
      };
      expect(receipt.identity).toBe(lease.authority.identity);
      expect(receipt.generation).toBe(lease.authority.generation);
      expect(receipt.sha256).toBe('787c798e39a5bc1910355bae6d0cd87a36b2e10fd0202a83e3bb6b005da83472');
    }, { initialize: true });
  });

  it('refuses relative and filesystem-root configuration', () => {
    expect(() => new LocalCustomerCustody('relative')).toThrow('absolute');
    expect(() => new LocalCustomerCustody('/')).toThrow('non-root');
  });
});
