import { Database } from 'bun:sqlite';
import {
  chmodSync, closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync,
  readFileSync, readdirSync,
  renameSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';

type Manifest = { name: string; createdAt: number; expiresAt: number };
const day = 86_400_000;
const retained = [
  ['request', 'at', 180], ['origin_event', 'at', 180],
  ['minute', 'at', 90], ['hour', 'at', 90], ['mark', 'at', 90], ['period', 'until', 90],
  ['fault', 'lastAt', 180], ['occurrence', 'at', 30],
] as const;

/** A recovery point is private, consistent and bounded by both age and the data it contains. */
export default class SchemaBackup {
  static readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();

  readonly #file: Database;

  readonly #now: () => number;

  readonly #prefix: string;

  readonly #directory: string;

  constructor(file: Database, now: () => number) {
    this.#file = file;
    this.#now = now;
    this.#directory = path.dirname(file.filename);
    this.#prefix = `${path.basename(file.filename)}.before-`;
  }

  #disk = () => this.#file.filename !== ':memory:' && this.#file.filename !== '';

  cleanup(now: number): void {
    if (!this.#disk()) return;
    if (!existsSync(this.#directory)) return;
    readdirSync(this.#directory).filter((name) => this.#owned(name)).forEach((name) => {
      const filename = path.join(this.#directory, name);
      const stat = lstatSync(filename, { throwIfNoEntry: false });
      if (!stat) return;
      if (stat.isSymbolicLink()) { unlinkSync(filename); return; }
      if (name.includes('.tmp-')) { rmSync(filename, { recursive: true, force: true }); return; }
      if (!stat.isFile() || name.endsWith('.manifest.json')) return;
      chmodSync(filename, 0o600);
      let manifest: Manifest | null;
      try { manifest = this.#manifest(filename); } catch {
        unlinkSync(filename);
        this.#write(`${filename}.manifest.json`, { name, createdAt: 0, expiresAt: 0 });
        return;
      }
      if (manifest) {
        if (manifest.expiresAt <= now) unlinkSync(filename);
        return;
      }
      // Old copies have no manifest. Inspect a read-only snapshot or remove it; never ignore it.
      const stamped = /-(\d{13})(?:-\d+)?$/u.exec(name)?.[1];
      const times = [Number(stamped ?? Infinity), stat.birthtimeMs || stat.mtimeMs, stat.mtimeMs];
      const createdAt = Math.min(...times);
      try {
        const copy = new Database(filename, { readonly: true });
        let expiry: number;
        try {
          const deadline = SchemaBackup.#deadline(copy);
          expiry = Math.min(createdAt + day, deadline);
        } finally { copy.close(); }
        this.#write(`${filename}.manifest.json`, { name, createdAt, expiresAt: expiry });
        if (expiry <= now) unlinkSync(filename);
      } catch {
        unlinkSync(filename);
        this.#write(`${filename}.manifest.json`, { name, createdAt: 0, expiresAt: 0 });
      }
    });
    this.#schedule();
  }

  prepare(component: string, version: number): void {
    if (!this.#disk()) return;
    const now = this.#now();
    this.cleanup(now);
    const filename = this.#name(component, version);
    const existing = this.#manifest(filename);
    if (existing && existing.expiresAt <= now) {
      throw new Error('The recovery point expired. Follow docs/runbooks/panel-schema-recovery.md before retrying.');
    }
    this.#prune(now);
    if (existing && existsSync(filename)) { SchemaBackup.#verify(filename); return; }
    const temporary = `${filename}.tmp-${crypto.randomUUID()}`;
    mkdirSync(temporary, { mode: 0o700 });
    const snapshot = path.join(temporary, 'snapshot.sqlite');
    try {
      this.#file.query('VACUUM main INTO ?').run(snapshot);
      chmodSync(snapshot, 0o600);
      SchemaBackup.#sync(snapshot);
      const copy = new Database(snapshot, { readonly: true });
      let expiresAt: number;
      try {
        SchemaBackup.#check(copy);
        expiresAt = Math.min(existing?.expiresAt ?? now + day, SchemaBackup.#deadline(copy));
      } finally { copy.close(); }
      if (expiresAt <= now) throw new Error('Source evidence has expired; recovery requires retention reconciliation.');
      // Publish metadata first: a crash never leaves a final copy without a known expiry.
      this.#write(`${filename}.manifest.json`, {
        name: path.basename(filename), createdAt: existing?.createdAt ?? now, expiresAt,
      });
      renameSync(snapshot, filename);
      SchemaBackup.#sync(this.#directory);
      this.#schedule();
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }

  beginRecovery(component: string, version: number): void {
    if (!this.#disk()) return;
    const filename = this.#name(component, version);
    const old = this.#manifest(filename);
    if (!old || old.expiresAt > this.#now()) {
      throw new Error('Only an expired recovery attempt can be deliberately restarted.');
    }
    SchemaBackup.#check(this.#file);
    this.#prune(this.#now());
    if (SchemaBackup.#deadline(this.#file) <= this.#now()) {
      throw new Error('Source evidence has expired; recovery requires retention reconciliation.');
    }
    if (existsSync(filename)) unlinkSync(filename);
    unlinkSync(`${filename}.manifest.json`);
    this.prepare(component, version);
  }

  #name(component: string, version: number): string {
    if (!/^[a-z][a-z\d-]{0,63}$/u.test(component) || !Number.isSafeInteger(version) || version < 1) {
      throw new Error('Invalid schema recovery component or version.');
    }
    return `${this.#file.filename}.before-${component}-${version}-recovery.sqlite`;
  }

  #owned(name: string): boolean {
    return name.startsWith(this.#prefix)
      && /^[a-z][a-z\d-]{0,63}-[1-9]\d*-(?:\d{13}(?:-\d+)?|recovery\.sqlite)(?:\.manifest\.json)?(?:\.tmp-[a-z\d-]+)?$/u
        .test(name.slice(this.#prefix.length));
  }

  #manifest(filename: string): Manifest | null {
    if (!this.#owned(path.basename(filename))) return null;
    const target = `${filename}.manifest.json`;
    if (!existsSync(target)) return null;
    if (lstatSync(target).isSymbolicLink()) { unlinkSync(target); return null; }
    const value = JSON.parse(readFileSync(target, 'utf8')) as Partial<Manifest>;
    const { createdAt, expiresAt } = value;
    if (value.name !== path.basename(filename) || typeof createdAt !== 'number'
      || typeof expiresAt !== 'number' || !Number.isFinite(createdAt)
      || !Number.isFinite(expiresAt) || expiresAt > createdAt + day) {
      throw new Error('Recovery metadata is invalid; reconcile it before retrying.');
    }
    return { name: path.basename(filename), createdAt, expiresAt };
  }

  #write(filename: string, value: Manifest): void {
    const temporary = `${filename}.tmp-${crypto.randomUUID()}`;
    writeFileSync(temporary, `${JSON.stringify(value)}\n`, { mode: 0o600, flag: 'wx' });
    SchemaBackup.#sync(temporary);
    renameSync(temporary, filename);
    SchemaBackup.#sync(this.#directory);
  }

  static #sync(filename: string): void {
    const fd = openSync(filename, 'r');
    try { fsyncSync(fd); } finally { closeSync(fd); }
  }

  #schedule(): void {
    // Injected clocks make recovery tests deterministic; real agents also clean at the deadline.
    if (this.#now !== Date.now) return;
    const key = this.#file.filename;
    clearTimeout(SchemaBackup.#timers.get(key));
    SchemaBackup.#timers.delete(key);
    const expiries = readdirSync(this.#directory)
      .filter((name) => this.#owned(name) && name.endsWith('.manifest.json'))
      .flatMap((name) => {
        try {
          const copy = path.join(this.#directory, name.replace(/\.manifest\.json$/u, ''));
          const manifest = this.#manifest(copy);
          return manifest && manifest.expiresAt > this.#now() ? [manifest.expiresAt] : [];
        } catch { return []; } // cleanup has already invalidated unsafe recovery copies.
      });
    const next = Math.min(...expiries);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => {
      SchemaBackup.#timers.delete(key);
      try { this.cleanup(this.#now()); } catch {
        process.stderr.write('Panel recovery cleanup failed; scheduled pruning must retry.\n');
      }
    }, Math.max(1, next - this.#now()));
    timer.unref();
    SchemaBackup.#timers.set(key, timer);
  }

  static #verify(filename: string): void {
    const copy = new Database(filename, { readonly: true });
    try { SchemaBackup.#check(copy); } finally { copy.close(); }
  }

  static #check(file: Database): void {
    if (file.query<{ integrity_check: string }, []>('PRAGMA integrity_check').get()?.integrity_check !== 'ok') {
      throw new Error('The recovery database failed its integrity check.');
    }
  }

  static #table(file: Database, name: string): boolean {
    return file.query("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name) !== null;
  }

  #prune(now: number): void {
    this.#file.transaction(() => {
      retained.forEach(([name, column, days]) => {
        if (SchemaBackup.#table(this.#file, name)) {
          this.#file.query(`DELETE FROM ${name} WHERE ${column} <= ?`).run(now - days * day);
        }
      });
      if (SchemaBackup.#table(this.#file, 'origin')) {
        this.#file.query('DELETE FROM origin WHERE lastAt <= ? AND coalesce(until,0) <= ? AND coalesce(ownerAt,0) <= ?')
          .run(now - 90 * day, now, now - 30 * day);
        if (SchemaBackup.#table(this.#file, 'country_lookup')) {
          this.#file.exec('DELETE FROM country_lookup WHERE network NOT IN (SELECT network FROM origin)');
        }
      }
    })();
  }

  static #deadline(file: Database): number {
    const bounds: readonly (readonly [string, string, number, string?])[] = [
      ...retained,
      ['origin', 'lastAt', 90,
        `max(lastAt + ${90 * day}, coalesce(until,0), coalesce(ownerAt + ${30 * day},0))`],
    ];
    let deadline = Infinity;
    bounds.forEach(([name, column, days, expression]) => {
      if (!SchemaBackup.#table(file, name)) return;
      const invalid = file.query<{ n: number }, []>(
        `SELECT count(*) AS n FROM ${name} WHERE ${column} IS NULL OR typeof(${column}) NOT IN ('integer','real')`,
      ).get()?.n;
      if (invalid) throw new Error('Source retention timestamps are invalid.');
      const expiry = expression ?? `${column} + ${days * day}`;
      const first = file.query<{ first: number | null }, []>(`SELECT min(${expiry}) AS first FROM ${name}`).get()?.first;
      if (first !== null && first !== undefined) {
        if (typeof first !== 'number' || !Number.isFinite(first)) {
          throw new Error('Source retention timestamps are invalid.');
        }
        deadline = Math.min(deadline, first);
      }
    });
    return deadline;
  }
}
