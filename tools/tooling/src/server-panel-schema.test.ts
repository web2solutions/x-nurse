import { Database } from 'bun:sqlite';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import {
  mkdtempSync, readdirSync, rmSync, statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PanelSchema from '../../../infra/server/panel/schema.ts';

const directories: string[] = [];
afterEach(() => {
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true }));
});

describe('040/AC-019.2 versioned panel schema recovery', () => {
  it('makes a consistent private backup and applies an additive migration only once', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'panel-schema-'));
    directories.push(directory);
    const file = new Database(path.join(directory, 'panel.db'), { strict: true });
    file.exec('PRAGMA journal_mode = WAL; CREATE TABLE evidence (id INTEGER PRIMARY KEY); INSERT INTO evidence VALUES (7)');
    const schema = new PanelSchema(file);
    schema.migrate('test-evidence', 1, () => file.exec('ALTER TABLE evidence ADD COLUMN note TEXT'));
    const copy = readdirSync(directory).find((name) => name.endsWith('.before-test-evidence-1-recovery.sqlite'));
    if (!copy) throw new Error('Expected a pre-migration backup.');
    expect(statSync(path.join(directory, copy)).mode.toString(8).slice(-3)).toBe('600');
    const backup = new Database(path.join(directory, copy), { readonly: true });
    expect(backup.query('SELECT * FROM evidence').all()).toEqual([{ id: 7 }]);
    expect(backup.query('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    backup.close();
    schema.migrate('test-evidence', 1, () => { throw new Error('Must not run twice.'); });
    expect(file.query('SELECT * FROM evidence').all()).toEqual([{ id: 7, note: null }]);
    file.close();
  });

  it('rolls back a failed schema change and refuses an application downgrade', () => {
    const file = new Database(':memory:', { strict: true });
    file.exec('CREATE TABLE evidence (id INTEGER PRIMARY KEY); INSERT INTO evidence VALUES (1)');
    const schema = new PanelSchema(file);
    expect(() => schema.migrate('test-evidence', 1, () => {
      file.exec('ALTER TABLE evidence ADD COLUMN note TEXT');
      throw new Error('Interrupted migration.');
    })).toThrow('Interrupted migration.');
    expect(file.query('SELECT * FROM evidence').all()).toEqual([{ id: 1 }]);
    schema.migrate('test-evidence', 2, () => file.exec('ALTER TABLE evidence ADD COLUMN note TEXT'));
    expect(() => schema.migrate('test-evidence', 1, () => {})).toThrow('newer application');
    file.close();
  });
});
