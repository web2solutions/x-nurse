import { Database } from 'bun:sqlite';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import {
  existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PanelSchema from '../../../infra/server/panel/schema.ts';

const day = 86_400_000;
const directories: string[] = [];
afterEach(() => {
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true }));
});
const world = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'schema-retention-'));
  directories.push(directory);
  const file = new Database(path.join(directory, 'panel.db'), { strict: true });
  file.exec('PRAGMA journal_mode=WAL; CREATE TABLE request (at INTEGER); CREATE TABLE evidence (id INTEGER); INSERT INTO evidence VALUES (7)');
  return { directory, file };
};

describe('040/AC-019.2 T-011: migration backup expiry and deliberate recovery', () => {
  it('expires exactly at the earliest row deadline and keeps a nonrenewable tombstone', () => {
    const { directory, file } = world();
    let now = Date.now();
    file.query('INSERT INTO request VALUES (?)').run(now - 180 * day + 1000);
    const schema = new PanelSchema(file, () => now);
    expect(() => schema.migrate('privacy', 1, () => { throw new Error('interrupted'); })).toThrow('interrupted');
    const copy = path.join(directory, 'panel.db.before-privacy-1-recovery.sqlite');
    const manifest = `${copy}.manifest.json`;
    const first = readFileSync(manifest, 'utf8');
    expect(statSync(copy).mode.toString(8).slice(-3)).toBe('600');
    const backup = new Database(copy, { readonly: true });
    expect(backup.query('SELECT * FROM evidence').all()).toEqual([{ id: 7 }]);
    backup.close();
    now += 999;
    schema.cleanup(now);
    expect(existsSync(copy)).toBe(true);
    now += 1;
    schema.cleanup(now);
    expect(existsSync(copy)).toBe(false);
    expect(readFileSync(manifest, 'utf8')).toBe(first);
    expect(() => schema.migrate('privacy', 1, () => {})).toThrow('expired');
    schema.beginRecovery('privacy', 1);
    schema.migrate('privacy', 1, () => file.exec('ALTER TABLE evidence ADD COLUMN note TEXT'));
    expect(file.query('SELECT count(*) AS n FROM request').get()).toEqual({ n: 0 });
    file.close();
  });

  it('reuses one private WAL-consistent copy without renewing its manifest on retries', () => {
    const { directory, file } = world();
    let now = Date.now();
    const schema = new PanelSchema(file, () => now);
    expect(() => schema.migrate('retry', 1, () => { throw new Error('interrupted'); })).toThrow();
    const manifest = path.join(directory, 'panel.db.before-retry-1-recovery.sqlite.manifest.json');
    const before = readFileSync(manifest, 'utf8');
    now += 60_000;
    expect(() => schema.migrate('retry', 1, () => { throw new Error('interrupted'); })).toThrow();
    expect(readdirSync(directory).filter((name) => name.endsWith('-recovery.sqlite'))).toHaveLength(1);
    expect(readFileSync(manifest, 'utf8')).toBe(before);
    now += day;
    expect(() => new PanelSchema(file, () => now).migrate('retry', 1, () => {})).toThrow('expired');
    file.close();
  });

  it('removes expired legacy copies and unlinks only the symlink, never its target', () => {
    const { directory, file } = world();
    const now = Date.now();
    const legacy = path.join(directory, `panel.db.before-legacy-1-${now - 2 * day}`);
    file.query('VACUUM INTO ?').run(legacy);
    const link = path.join(directory, 'panel.db.before-link-1-recovery.sqlite');
    symlinkSync(file.filename, link);
    new PanelSchema(file, () => now).cleanup(now);
    expect(existsSync(legacy)).toBe(false);
    expect(existsSync(link)).toBe(false);
    expect(existsSync(file.filename)).toBe(true);
    expect(file.query('SELECT * FROM evidence').all()).toEqual([{ id: 7 }]);
    file.close();
  });

  it('recovers a manifest-first interruption without extending the original expiry', () => {
    const { directory, file } = world();
    let now = Date.now();
    const schema = new PanelSchema(file, () => now);
    expect(() => schema.migrate('interrupted', 1, () => { throw new Error('stop'); })).toThrow();
    const copy = path.join(directory, 'panel.db.before-interrupted-1-recovery.sqlite');
    const before = readFileSync(`${copy}.manifest.json`, 'utf8');
    renameSync(copy, `${copy}.tmp-orphan`);
    now += 60_000;
    schema.migrate('interrupted', 1, () => file.exec('ALTER TABLE evidence ADD COLUMN note TEXT'));
    expect(existsSync(copy)).toBe(true);
    expect(existsSync(`${copy}.tmp-orphan`)).toBe(false);
    expect(readFileSync(`${copy}.manifest.json`, 'utf8')).toBe(before);
    file.close();
  });

  it('prunes expired source requests before copying and respects the earliest metric expiry', () => {
    const { directory, file } = world();
    let now = Date.now();
    file.query('INSERT INTO request VALUES (?)').run(now - 180 * day);
    file.exec('CREATE TABLE minute (at INTEGER)');
    file.query('INSERT INTO minute VALUES (?)').run(now - 90 * day + 500);
    const schema = new PanelSchema(file, () => now);
    schema.migrate('bounded', 1, () => {});
    const copy = path.join(directory, 'panel.db.before-bounded-1-recovery.sqlite');
    const backup = new Database(copy, { readonly: true });
    expect(backup.query('SELECT count(*) AS n FROM request').get()).toEqual({ n: 0 });
    backup.close();
    now += 500;
    schema.cleanup(now);
    expect(existsSync(copy)).toBe(false);
    file.close();
  });

  it('uses canonical event retention and the effective origin hold before deleting lookup data', () => {
    const { directory, file } = world();
    let now = Date.now();
    file.exec(`CREATE TABLE origin (network TEXT, lastAt INTEGER, until INTEGER, ownerAt INTEGER);
      CREATE TABLE country_lookup (network TEXT);
      CREATE TABLE origin_event (at INTEGER);
      CREATE TABLE occurrence (at INTEGER);
      CREATE TABLE fault (lastAt INTEGER);
      CREATE TABLE mark (at INTEGER);
      CREATE TABLE period (until INTEGER);`);
    file.query('INSERT INTO origin VALUES (?, ?, ?, ?)').run('held', now - 91 * day, now + 2000, null);
    file.query('INSERT INTO origin VALUES (?, ?, ?, ?)').run('expired', now - 91 * day, null, null);
    file.exec("INSERT INTO country_lookup VALUES ('held'), ('expired')");
    file.query('INSERT INTO origin_event VALUES (?)').run(now - 180 * day + 1000);
    [['occurrence', 'at', 30], ['fault', 'lastAt', 180], ['mark', 'at', 90], ['period', 'until', 90]]
      .forEach(([table, column, days]) => {
        file.query(`INSERT INTO ${table} (${column}) VALUES (?)`).run(now - Number(days) * day);
      });
    const schema = new PanelSchema(file, () => now);
    schema.migrate('holds', 1, () => {});
    const copy = path.join(directory, 'panel.db.before-holds-1-recovery.sqlite');
    const backup = new Database(copy, { readonly: true });
    expect(backup.query('SELECT network FROM origin').all()).toEqual([{ network: 'held' }]);
    expect(backup.query('SELECT network FROM country_lookup').all()).toEqual([{ network: 'held' }]);
    expect(backup.query('SELECT count(*) AS n FROM occurrence').get()).toEqual({ n: 0 });
    backup.close();
    now += 1000;
    schema.cleanup(now);
    expect(existsSync(copy)).toBe(false);
    file.close();
  });

  it('removes the copy at its real deadline while the agent process remains alive', async () => {
    const { directory, file } = world();
    file.query('INSERT INTO request VALUES (?)').run(Date.now() - 180 * day + 1200);
    const schema = new PanelSchema(file);
    schema.migrate('timer', 1, () => {});
    const copy = path.join(directory, 'panel.db.before-timer-1-recovery.sqlite');
    expect(existsSync(copy)).toBe(true);
    await Bun.sleep(1450);
    expect(existsSync(copy)).toBe(false);
    expect(existsSync(`${copy}.manifest.json`)).toBe(true);
    expect(() => schema.beginRecovery('timer', 1)).toThrow('already applied');
    file.close();
  });
});
