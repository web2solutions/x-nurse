import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { QueryTypes, type Sequelize } from 'sequelize';
import { createSequelize } from './migrate';

const mark = 'xnurse-seeds:';
const adapters = 'packages/adapters/src';
const tool = 'tools/seed/src';
const sources = [
  tool, 'tools/lake/src', adapters, 'packages/application/src', 'packages/domain/src', 'packages/contracts/src',
];
const declaration = /^(?:export )?(?:default )?(?:abstract |async )?(?:class|function|const) (\w+)/gmu;
const folders = ['seed', 'tools/seed'];
const loaders = [
  'tools/seed/src/seed-cli.ts',
  `${adapters}/import-guides-cli.ts`, `${adapters}/import-glossary-cli.ts`,
];

/**
 * 019/FR-013: loads the committed seeds during a release, only when they are not the ones that this
 * database already has. The answer is a comment on the table of the migrations, so it is copied and
 * restored with the data. `--always` loads them in any case.
 */
export default class ReleaseSeedsCli {
  readonly #root: string;

  readonly #open: (url: string) => Sequelize;

  readonly #load: () => Promise<number>;

  constructor(root: string, open: (url: string) => Sequelize, load: () => Promise<number>) {
    this.#root = root;
    this.#open = open;
    this.#load = load;
  }

  /** One value for the data, the tool that loads it, and the code that writes it. */
  fingerprint(): string {
    const digest = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');
    const lines = this.#files().map((file) => (
      `${file} ${digest(readFileSync(path.join(this.#root, file)))}\n`
    ));
    return digest(lines.join(''));
  }

  async run(
    env: Record<string, string | undefined>,
    always = false,
  ): Promise<{ code: number; out: string }> {
    const url = env.MIGRATION_DATABASE_URL;
    if (!url) return { code: 2, out: 'seed:release: MIGRATION_DATABASE_URL is required.\n' };
    const wanted = `${mark}${this.fingerprint()}`;
    const database = this.#open(url);
    try {
      if (!always && await ReleaseSeedsCli.#loaded(database) === wanted) {
        return { code: 0, out: 'seed:release: the database already has these seeds.\n' };
      }
      // A load that stops in the middle leaves no mark, so the next release loads again.
      await database.query('COMMENT ON TABLE "SequelizeMeta" IS NULL');
      const code = await this.#load();
      if (code !== 0) return { code, out: 'seed:release: the seeds were not loaded.\n' };
      await database.query(`COMMENT ON TABLE "SequelizeMeta" IS '${wanted}'`);
      return { code: 0, out: 'seed:release: the seeds were loaded.\n' };
    } finally {
      await database.close();
    }
  }

  static async #loaded(database: Sequelize): Promise<string | null> {
    const rows = await database.query<{ mark: string | null }>(
      'SELECT obj_description(\'"SequelizeMeta"\'::regclass, \'pg_class\') AS mark',
      { type: QueryTypes.SELECT },
    );
    return rows[0]?.mark ?? null;
  }

  #files(): string[] {
    const data = folders.flatMap((folder) => (
      readdirSync(path.join(this.#root, folder), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(this.#root, path.join(entry.parentPath, entry.name)))
    ));
    // A package has no tests and installs its dependencies, so neither may change the value.
    return [...new Set([...data, ...this.#importers()])]
      .filter((file) => !/(?:^|\/)node_modules\/|\.test\.tsx?$/u.test(file))
      .sort();
  }

  /**
   * The files of the tool, the loaders, and each file whose class, function, or value they reach
   * by name. A package has one entry for all its files, so an import does not say which it uses.
   */
  #importers(): string[] {
    const exported = new Map<string, string[]>();
    const contents = new Map<string, string>();
    const reached = new Set(loaders);
    const read = (file: string) => {
      const content = contents.get(file) ?? readFileSync(path.join(this.#root, file), 'utf8');
      contents.set(file, content);
      return content;
    };
    sources.filter((folder) => existsSync(path.join(this.#root, folder))).forEach((folder) => {
      readdirSync(path.join(this.#root, folder), { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
        .forEach((name) => {
          const file = path.join(folder, name);
          if (folder === tool) reached.add(file);
          Array.from(read(file).matchAll(declaration)).forEach(([, found]) => (
            exported.set(found!, [...exported.get(found!) ?? [], file])));
        });
    });
    // A set also gives the members that it receives while it is read.
    reached.forEach((file) => {
      new Set(read(file).match(/\b[A-Za-z]\w+\b/gu)).forEach((name) => (
        exported.get(name)?.forEach((next) => reached.add(next))));
    });
    return [...reached];
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const load = () => new Promise<number>((resolve, reject) => {
    spawn(process.execPath, ['run', 'seed'], { cwd: root, stdio: 'inherit' })
      .once('error', reject)
      .once('exit', (code) => resolve(code ?? 1));
  });
  const { code, out } = await new ReleaseSeedsCli(root, createSequelize, load)
    .run(process.env, process.argv.includes('--always'));
  process.stderr.write(out);
  process.exitCode = code;
}
