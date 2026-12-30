/* eslint-disable max-classes-per-file */
import { createHash, randomUUID } from 'node:crypto';
import {
  lstat, mkdir, readFile, readdir, rename, rm, rmdir, unlink, writeFile,
} from 'node:fs/promises';
import {
  basename, dirname, isAbsolute, join, resolve, sep,
} from 'node:path';
import type { Sequelize, Transaction } from 'sequelize';
import { BackendError } from '@x-nurse/domain';

const authorityName = 'authority.json';
const markerName = '.custody-initialized';
const exportName = /^export-[A-Za-z0-9]+$/u;
const sealedName = /^[0-9a-f]{64}\.sealed$/u;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const catalogFiles = new Set(['demo.sealed', 'seeds.json', 'complete.json']);

export type CustomerAuthority = {
  readonly version: 1;
  readonly identity: string;
  readonly generation: string;
  readonly blocked: boolean;
};

type LeaseOptions = {
  readonly initialize?: boolean;
  readonly allowBlocked?: boolean;
};

type BindingRow = { identity: string };

function failure(name: string, message: string): BackendError {
  return new BackendError('internal', `lake_custody.${name}`, message);
}

function code(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code) : '';
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (code(error) === 'ENOENT') return false;
    throw error;
  }
}

async function directory(path: string): Promise<void> {
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw failure('invalid_directory', `Lake custody requires a real directory: ${path}`);
  }
}

async function regular(path: string): Promise<void> {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw failure('invalid_file', `Lake custody requires a regular file: ${path}`);
  }
}

/** Atomic replacement beside its destination; no partially written JSON is ever authoritative. */
async function atomic(path: string, body: string | Uint8Array): Promise<void> {
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, body, { mode: 0o600, flag: 'wx' });
    await rename(temporary, path);
  } catch (error) {
    // Expected: preserve the original failure; temporary cleanup is only best effort.
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function parseAuthority(raw: string): CustomerAuthority {
  const value = JSON.parse(raw) as Partial<CustomerAuthority>;
  if (value.version !== 1 || !uuid.test(value.identity ?? '')
    || !uuid.test(value.generation ?? '') || typeof value.blocked !== 'boolean') {
    throw failure('invalid_authority', 'Invalid lake customer authority');
  }
  return Object.freeze({
    version: 1,
    identity: value.identity!,
    generation: value.generation!,
    blocked: value.blocked,
  });
}

/** The fixed-file operations shared by the API and the product's private exporter. */
export class CustomerLease {
  readonly #root: string;

  #authority: CustomerAuthority;

  constructor(root: string, authority: CustomerAuthority) {
    this.#root = root;
    this.#authority = authority;
  }

  get authority(): CustomerAuthority {
    return this.#authority;
  }

  assert(identity: string): void {
    if (this.#authority.blocked || this.#authority.identity !== identity) {
      throw failure('authority_mismatch', 'Lake customer authority is blocked or belongs to another database');
    }
  }

  async #replace(authority: CustomerAuthority): Promise<void> {
    await atomic(join(this.#root, authorityName), `${JSON.stringify(authority)}\n`);
    this.#authority = authority;
  }

  async block(): Promise<void> {
    if (!this.#authority.blocked) {
      await this.#replace({ ...this.#authority, blocked: true });
    }
  }

  /**
   * Publishes ciphertext first and its generation receipt last. A failure blocks later copies;
   * an interrupted process also leaves the lease itself for explicit operator repair.
   */
  async writeEnvelope(dir: string, bytes: Uint8Array): Promise<void> {
    try {
      this.#assertExportDirectory(dir);
      await directory(dir);
      const sealed = join(dir, 'customer.sealed');
      await atomic(sealed, bytes);
      await atomic(join(dir, 'customer-receipt.json'), `${JSON.stringify({
        version: 1,
        identity: this.#authority.identity,
        generation: this.#authority.generation,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      })}\n`);
    } catch (error) {
      await this.block();
      throw error;
    }
  }

  #assertExportDirectory(dir: string): void {
    const parent = resolve(dir, '..');
    if (parent !== join(this.#root, 'exports') || !exportName.test(basename(dir))) {
      throw failure('export_outside_root', 'Private customer export is outside the managed export root');
    }
  }

  async #targets(): Promise<string[]> {
    const targets: string[] = [];
    const exports = join(this.#root, 'exports');
    if (await exists(exports)) {
      await directory(exports);
      const runs = await readdir(exports);
      await runs.reduce(async (previous, run) => {
        await previous;
        if (!exportName.test(run)) {
          throw failure('unexpected_export', `Unexpected private export entry: ${run}`);
        }
        const dir = join(exports, run);
        await directory(dir);
        const entries = await readdir(dir);
        await entries.reduce(async (prior, entry) => {
          await prior;
          const known = entry === 'customer.sealed' || entry === 'customer-receipt.json'
            || entry.endsWith('.jsonl') || catalogFiles.has(entry);
          if (!known) throw failure('unexpected_export_file', `Unexpected private export file: ${entry}`);
          const path = join(dir, entry);
          await regular(path);
          if (entry === 'customer.sealed' || entry === 'customer-receipt.json') targets.push(path);
        }, Promise.resolve());
      }, Promise.resolve());
    }
    const zone = join(this.#root, 'customer-zone');
    if (await exists(zone)) {
      await directory(zone);
      const entries = await readdir(zone);
      await entries.reduce(async (previous, entry) => {
        await previous;
        if (!sealedName.test(entry)) {
          throw failure('unexpected_zone_entry', `Unexpected customer-zone entry: ${entry}`);
        }
        const path = join(zone, entry);
        await regular(path);
        targets.push(path);
      }, Promise.resolve());
    }
    return targets;
  }

  /** Purge precedes the database callback; only an explicitly committed result unblocks custody. */
  async revoke<T>(work: () => Promise<T>, committed: (result: T) => boolean): Promise<T> {
    const generation = randomUUID();
    await this.#replace({
      ...this.#authority,
      generation,
      blocked: true,
    });
    const targets = await this.#targets();
    await targets.reduce(async (previous, target) => {
      await previous;
      await unlink(target);
    }, Promise.resolve());
    const result = await work();
    if (committed(result)) {
      await this.#replace({ ...this.#authority, blocked: false });
    }
    return result;
  }
}

/**
 * Filesystem custody for sealed customer aggregates (034/FR-012, decision 0084). The SQL singleton
 * contains only the authority identity. It never contains a member id, health value or ciphertext.
 */
export default class LocalCustomerCustody {
  readonly #root: string;

  constructor(root: string) {
    if (!isAbsolute(root) || resolve(root) !== root || root === sep) {
      throw failure('invalid_root', 'LAKE_CUSTOMER_ROOT must be a non-root absolute path');
    }
    this.#root = root;
  }

  get root(): string {
    return this.#root;
  }

  async withLease<T>(
    work: (lease: CustomerLease) => Promise<T>,
    options: LeaseOptions = {},
  ): Promise<T> {
    await mkdir(this.#root, { recursive: true, mode: 0o700 });
    await directory(this.#root);
    const leasePath = join(this.#root, '.lease');
    try {
      await mkdir(leasePath, { mode: 0o700 });
    } catch (error) {
      if (code(error) === 'EEXIST') {
        throw failure('lease_busy', 'Lake customer custody is busy or has an interrupted lease');
      }
      throw error;
    }
    try {
      const authority = await this.#authority(options.initialize === true);
      if (authority.blocked && options.allowBlocked !== true) {
        throw failure('authority_blocked', 'Lake customer authority is blocked; erasure retry is required');
      }
      const lease = new CustomerLease(this.#root, authority);
      try {
        return await work(lease);
      } catch (error) {
        await lease.block();
        throw error;
      }
    } finally {
      await rmdir(leasePath);
    }
  }

  async #authority(initialize: boolean): Promise<CustomerAuthority> {
    const authorityPath = join(this.#root, authorityName);
    const markerPath = join(this.#root, markerName);
    if (await exists(authorityPath)) {
      await regular(authorityPath);
      if (!await exists(markerPath)) {
        throw failure('marker_missing', 'Lake customer initialization marker is missing');
      }
      await regular(markerPath);
      return parseAuthority(await readFile(authorityPath, 'utf8'));
    }
    if (!initialize || await exists(markerPath)) {
      throw failure('authority_missing', 'Lake customer authority is missing; refusing to recreate it');
    }
    // The marker goes first: a crash before authority.json can never look like a fresh root.
    await writeFile(markerPath, 'v1\n', { mode: 0o600, flag: 'wx' });
    const authority: CustomerAuthority = {
      version: 1,
      identity: randomUUID(),
      generation: randomUUID(),
      blocked: false,
    };
    await atomic(authorityPath, `${JSON.stringify(authority)}\n`);
    return authority;
  }

  static async #binding(
    sequelize: Sequelize,
    transaction: Transaction,
  ): Promise<string | null> {
    // The filesystem lease serializes bind and erasure; no UPDATE grant is needed for FOR UPDATE.
    const [rows] = await sequelize.query(
      'SELECT identity::text AS identity FROM lake_customer_custody WHERE singleton = true',
      { transaction },
    );
    const row = (rows as BindingRow[])[0];
    return row ? String(row.identity) : null;
  }

  static async bind(
    sequelize: Sequelize,
    identity: string,
    transaction: Transaction,
  ): Promise<void> {
    const bound = await LocalCustomerCustody.#binding(sequelize, transaction);
    if (bound !== null) {
      if (bound !== identity) {
        throw failure('binding_mismatch', 'Lake customer authority belongs to another database');
      }
      return;
    }
    await sequelize.query(
      'INSERT INTO lake_customer_custody (identity) VALUES (:identity)',
      { replacements: { identity }, transaction },
    );
  }

  static async assertBinding(
    sequelize: Sequelize,
    identity: string,
    transaction: Transaction,
    required = true,
  ): Promise<void> {
    const bound = await LocalCustomerCustody.#binding(sequelize, transaction);
    if ((required && bound === null) || (bound !== null && bound !== identity)) {
      throw failure('binding_invalid', 'Lake customer database binding is missing or different');
    }
  }

  static async assertUnbound(sequelize: Sequelize, transaction: Transaction): Promise<void> {
    if (await LocalCustomerCustody.#binding(sequelize, transaction) !== null) {
      throw failure('root_required', 'LAKE_CUSTOMER_ROOT is required for this bound database');
    }
  }
}
