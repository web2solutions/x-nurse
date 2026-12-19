import { pathToFileURL } from 'node:url';
import type { Sequelize } from 'sequelize';
import DietCatalogImport from './diet-catalog-import';
import { createSequelize } from './migrate';

/** Owner tool that writes the committed diet catalog (020/FR-014). */
export default class DietCatalogCli {
  readonly #open: (url: string) => Sequelize;

  readonly #close: (sequelize: Sequelize) => Promise<void>;

  constructor(
    open: (url: string) => Sequelize,
    close: (sequelize: Sequelize) => Promise<void> = (sequelize) => sequelize.close(),
  ) {
    this.#open = open;
    this.#close = close;
  }

  async run(
    env: Record<string, string | undefined>,
    diets: string | undefined,
    recipes: string | undefined,
    menus: string | undefined,
  ): Promise<{ code: number; out: string }> {
    const url = env.MIGRATION_DATABASE_URL ?? env.DATABASE_URL;
    if (!diets || !recipes || !menus || !url) {
      return {
        code: 2,
        out: 'diet catalog: diets, recipes, menus, and a database URL are required.\n',
      };
    }
    const database = this.#open(url);
    try {
      const report = await new DietCatalogImport(database).apply({ diets, recipes, menus });
      return { code: 0, out: `${JSON.stringify(report)}\n` };
    } finally {
      await this.#close(database);
    }
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const result = await new DietCatalogCli(createSequelize).run(
    process.env,
    process.argv[2],
    process.argv[3],
    process.argv[4],
  );
  process.stderr.write(result.out);
  process.exitCode = result.code;
}
