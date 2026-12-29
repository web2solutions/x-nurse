import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ProgramImporter,
  type ChangeSet,
  type NameGuard,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import PostgresExerciseStore from './postgres-exercise-store';
import PostgresProgramStore from './postgres-program-store';
import SystemClock from './system-clock';
import UuidSource from './uuid-source';

export type ImportCliEnv = Record<string, string | undefined>;

/** The deny-list of constitution IX, from the CI secret or a file outside the repository. */
export function loadGuard(env: ImportCliEnv, home: string): NameGuard | null {
  const inline = env.NAME_GUARD_PATTERNS;
  const file = env.NAME_GUARD_FILE ?? path.join(home, '.config/x-nurse/name-guard');
  let raw: string[] | null = null;
  if (inline && inline.trim()) {
    raw = inline.split(/[\n,]/);
  } else if (existsSync(file)) {
    raw = readFileSync(file, 'utf8').split('\n');
  }
  const patterns = raw?.map((pattern) => pattern.trim().toLowerCase()).filter(Boolean) ?? [];
  if (patterns.length === 0) {
    return null;
  }
  return { denied: (text) => patterns.some((pattern) => text.toLowerCase().includes(pattern)) };
}

/**
 * Owner tool `bun run import:programs <file>` (007/T-107): applies a program change set as the
 * app_operator database role. A deny-list hit anywhere in the file stops before any write and
 * exits non-zero; the report names the counts, never the matched text (constitution IX).
 */
export default class ImportProgramsCli {
  readonly #open: (url: string) => Sequelize;

  readonly #close: (sequelize: Sequelize) => Promise<void>;

  constructor(
    open: (url: string) => Sequelize,
    close: (sequelize: Sequelize) => Promise<void> = (sequelize) => sequelize.close(),
  ) {
    this.#open = open;
    this.#close = close;
  }

  /** Returns the process exit code: 0 applied, 2 refused before any write. */
  async run(env: ImportCliEnv, file: string | undefined): Promise<{ code: number; out: string }> {
    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) {
      return { code: 2, out: 'import:programs: DATABASE_URL is required.\n' };
    }
    const guard = loadGuard(env, os.homedir());
    if (!guard) {
      return { code: 2, out: 'import:programs: no blocked-name list (constitution IX).\n' };
    }
    if (!file || !existsSync(file)) {
      return { code: 2, out: 'import:programs: give the change-set file path.\n' };
    }
    let changeSet: ChangeSet;
    try {
      changeSet = JSON.parse(readFileSync(file, 'utf8')) as ChangeSet;
    } catch {
      // Expected: the command says it and ends with a code.
      return { code: 2, out: 'import:programs: the change-set file is not valid JSON.\n' };
    }
    if (!Array.isArray(changeSet?.programs)) {
      return { code: 2, out: 'import:programs: the change set needs a programs array.\n' };
    }
    const sequelize = this.#open(databaseUrl);
    try {
      const importer = new ProgramImporter(
        new PostgresProgramStore(sequelize),
        new PostgresExerciseStore(sequelize),
        guard,
        new SystemClock(),
        new UuidSource(),
      );
      const result = await importer.apply(changeSet);
      if (result.status === 'denied') {
        return { code: 2, out: `import:programs: blocked name at ${result.field}; nothing written.\n` };
      }
      const { report } = result;
      const summary = {
        applied: report.applied,
        updated: report.updated,
        retired: report.retired,
        skipped: report.skipped.length,
        rejected: report.rejected.length,
      };
      return { code: 0, out: `${JSON.stringify(summary)}\n` };
    } finally {
      await this.#close(sequelize);
    }
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const { createSequelize } = await import('./migrate');
  const result = await new ImportProgramsCli(createSequelize).run(process.env, process.argv[2]);
  process.stderr.write(result.out);
  process.exitCode = result.code;
}
