// 008/T-113. Exercise the same use case as import:foods in independent Bun processes.
// Only the SQLSTATE crosses the test boundary on failure, never SQL, data or credentials.
import { readFile } from 'node:fs/promises';
import ImportFoodsFromFile from '../packages/application/src/import-foods-from-file.ts';
import { createSequelize } from '../packages/adapters/src/migrate.ts';
import PostgresFoodImportStore from '../packages/adapters/src/postgres-food-import-store.ts';

const database = createSequelize(process.env.DATABASE_URL);
try {
  const file = { read: (path) => readFile(path, 'utf8') };
  const importer = new ImportFoodsFromFile(file, new PostgresFoodImportStore(database));
  const { upserts } = await importer.run(process.argv[2]);
  process.stdout.write(`upserts=${upserts}`);
} catch (error) {
  const code = error?.original?.code;
  process.stdout.write(typeof code === 'string' && /^[A-Z0-9]{5}$/u.test(code)
    ? `SQLSTATE=${code}` : 'import failed');
} finally {
  await database.close();
}
