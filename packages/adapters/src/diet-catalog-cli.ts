import { createSequelize } from './migrate';
import DietCatalogImport from './diet-catalog-import';

const diets = process.argv[2];
const recipes = process.argv[3];
const menus = process.argv[4];
const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!diets || !recipes || !menus || !url) {
  process.stderr.write('diet catalog: diets, recipes, menus, and a database URL are required.\n');
  process.exitCode = 2;
} else {
  const database = createSequelize(url);
  try {
    const report = await new DietCatalogImport(database).apply({ diets, recipes, menus });
    process.stderr.write(`${JSON.stringify(report)}\n`);
  } finally {
    await database.close();
  }
}
