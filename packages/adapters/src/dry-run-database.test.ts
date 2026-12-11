import { describe, expect, it } from 'vitest';
import { splitSql } from './dry-run-database';

describe('splitSql', () => {
  it('splits on semicolons outside quoted literals and dollar bodies', () => {
    expect(splitSql("SELECT 'a;b'; SELECT 'it''s; fine'; DO $$ BEGIN; END $$;")).toEqual([
      "SELECT 'a;b'",
      "SELECT 'it''s; fine'",
      'DO $$ BEGIN; END $$',
    ]);
  });
});
