import { expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';

// 040/AC-008.4, decision 0068: PostgreSQL closes the links, however the query names the table.
it('AC-008.4 the login of the Data screen reads no link, and a visitor of the product does', async () => {
  const database = await dryRunDatabase();
  try {
    await migrateUp(database, migrationsDirectory);
    await database.query(`
      CREATE ROLE "xnurse-viewer" LOGIN; GRANT app_public TO "xnurse-viewer";
      INSERT INTO groups (id, group_id)
        VALUES ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000c001');
      INSERT INTO calendar_tokens (id, group_id, token)
        VALUES (gen_random_uuid(), '00000000-0000-4000-8000-00000000c001', 'a-link-of-twenty-characters');`);
    const count = async () => {
      const [rows] = await database.query('SELECT count(*)::int AS n FROM calendar_tokens');
      return (rows as { n: number }[])[0]!.n;
    };
    await database.query('SET ROLE app_public');
    expect(await count()).toBe(1);
    await database.query('RESET ROLE');
    await database.query('SET SESSION AUTHORIZATION "xnurse-viewer"');
    expect(await count()).toBe(0);
    // Another role does not change who entered.
    await database.query('SET ROLE app_public');
    expect(await count()).toBe(0);
  } finally {
    await database.close();
  }
}, 60_000);
