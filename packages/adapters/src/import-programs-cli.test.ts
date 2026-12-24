import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import ImportProgramsCli, { loadGuard } from './import-programs-cli';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresExerciseStore from './postgres-exercise-store';
import PostgresProgramStore from './postgres-program-store';

const changeSet = {
  programs: [{
    sourceKey: 'seed',
    externalId: 'p1',
    title: 'Força 5x5',
    days: [{
      label: 'Dia A',
      exercises: [{
        name: 'Supino', sets: 5, repLow: 5, repHigh: 5, rest: 180, primaryMuscle: 'peito',
      }],
    }],
  }],
};

function fileOf(contents: unknown): { dir: string; file: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'import-programs-'));
  const file = path.join(dir, 'change-set.json');
  writeFileSync(file, JSON.stringify(contents));
  return { dir, file };
}

describe('import:programs CLI (007/T-107)', () => {
  it('applies a change set as app_operator and adds new exercises to the library', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, file } = fileOf(changeSet);
    try {
      const cli = new ImportProgramsCli(() => database, async () => {});
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
      );
      expect(result.code).toBe(0);
      expect(JSON.parse(result.out)).toEqual({
        applied: 1, updated: 0, retired: 0, skipped: 0, rejected: 0,
      });
      const programs = new PostgresProgramStore(database);
      const stored = await programs.findBySource('seed', 'p1');
      expect(stored).toMatchObject({ title: 'Força 5x5' });
      const exercises = new PostgresExerciseStore(database);
      const supino = await exercises.findByNormalized('supino');
      expect(supino).toMatchObject({ primaryMuscle: 'peito', muscleConfirmed: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('refuses a file with a blocked name before any write, exiting non-zero', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const denied = {
      programs: [{ ...changeSet.programs[0], title: 'the blocked-name program' }],
    };
    const { dir, file } = fileOf(denied);
    try {
      const cli = new ImportProgramsCli(() => database, async () => {});
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
      );
      expect(result.code).toBe(2);
      expect(result.out).toContain('programs[0].title');
      expect(result.out).not.toContain('blocked-name program');
      const programs = new PostgresProgramStore(database);
      expect(await programs.findBySource('seed', 'p1')).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('fails closed without a database, a guard, or a file', async () => {
    const cli = new ImportProgramsCli(() => {
      throw new Error('must not open');
    });
    expect((await cli.run({}, 'x.json')).code).toBe(2);
    expect((await cli.run({ DATABASE_URL: 'postgres://x' }, 'x.json')).code).toBe(2);
    const guarded = { DATABASE_URL: 'postgres://x', NAME_GUARD_PATTERNS: 'blocked-name' };
    expect((await cli.run(guarded, '/no/such/file.json')).code).toBe(2);
    const { dir, file } = fileOf({ nope: true });
    try {
      expect((await cli.run(guarded, file)).code).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads the guard from the env list or a file outside the repository', () => {
    expect(loadGuard({}, '/no/home')).toBeNull();
    expect(loadGuard({ NAME_GUARD_PATTERNS: ' alpha , beta ' }, '/no/home')).toMatchObject({});
    const guard = loadGuard({ NAME_GUARD_PATTERNS: 'alpha' }, '/no/home');
    expect(guard?.denied('An ALPHA appears')).toBe(true);
    expect(guard?.denied('clean text')).toBe(false);
  });
});

it('024/FR-006 007/T-107 reads a file guard and refuses truncated JSON before connecting', async () => {
  const { file, dir } = fileOf(changeSet);
  try {
    const guardFile = path.join(dir, 'guard');
    writeFileSync(guardFile, '  blocked-name\n\n');
    const env = { DATABASE_URL: 'postgres://unused', NAME_GUARD_FILE: guardFile };
    const guard = loadGuard(env, dir);
    expect(guard?.denied('A BLOCKED-Name title')).toBe(true);
    expect(guard?.denied('permitted')).toBe(false);
    writeFileSync(file, '{"programs":[');
    const cli = new ImportProgramsCli(() => {
      throw new Error('database opened for invalid JSON');
    });
    expect(await cli.run(env, file)).toEqual({
      code: 2, out: 'import:programs: the change-set file is not valid JSON.\n',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
