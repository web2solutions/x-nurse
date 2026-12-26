import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'bun:test';
import { SequelizeStorage, Umzug } from 'umzug';
import { insertAuditEvent } from './audit-log';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresEditorialStore from './postgres-editorial-store';

const migration = '20270104130000-news-withdrawn-version.cjs';
const day = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * day);

it('keeps a version withdrawn before the upgrade private, and a public one public (003/AC-010.2)', async () => {
  const database = await dryRunDatabase();
  await migrateUp(database, migrationsDirectory);
  try {
    const steps = new Umzug({
      migrations: { glob: ['*.cjs', { cwd: fileURLToPath(migrationsDirectory) }] },
      context: database.getQueryInterface(),
      storage: new SequelizeStorage({ sequelize: database }),
      logger: undefined,
    });
    await steps.down({ to: migration });

    /** One entry as the version before the upgrade left it: its versions, and its audit trail. */
    const legacy = async (
      slug: string,
      state: string,
      versions: [published: number, visible: number][],
      trail: [action: 'publish' | 'withdraw', days: number, result?: 'allowed' | 'rejected'][],
    ) => {
      const id = randomUUID();
      await database.query(
        'INSERT INTO news_items (id, slug, state, created_at, updated_at) VALUES (:id, :slug, :state, now(), now())',
        { replacements: { id, slug, state } },
      );
      await Promise.all(versions.map(([published, visible], index) => database.query(
        `INSERT INTO publications (id, kind, entry_id, version, snapshot, published_at, visible_from)
         VALUES (:own, 'news', :id, :version, CAST(:snapshot AS jsonb), :published, :visible)`,
        {
          replacements: {
            own: randomUUID(),
            id,
            version: index + 1,
            snapshot: JSON.stringify({ slug, fields: {} }),
            published: at(published),
            visible: at(visible),
          },
        },
      )));
      await Promise.all(trail.map(([action, days, result = 'allowed']) => insertAuditEvent(database, {
        id: randomUUID(),
        operatorId: 'operator',
        roles: ['content'],
        action: 'catalog:write',
        target: `news:${id}:${action}`,
        before: null,
        after: null,
        at: at(days),
        from: 'test',
        result,
        correlationId: 'test',
        justification: null,
      } as unknown as Parameters<typeof insertAuditEvent>[1])));
    };
    const again: [number, number][] = [[-5, -5], [-1, 3]];
    await legacy('retirada', 'withdrawn', [[-5, -5]], [['publish', -5], ['withdraw', -4]]);
    await legacy('retirada-e-agendada', 'scheduled', again, [['publish', -5], ['withdraw', -4], ['publish', -1]]);
    await legacy('publica-e-agendada', 'scheduled', again, [['publish', -5], ['publish', -1]]);
    // An operator without the role tried to withdraw it, so nothing was withdrawn.
    await legacy('tentativa-recusada', 'scheduled', again, [['publish', -5], ['withdraw', -4, 'rejected'], ['publish', -1]]);
    await legacy('voltou-ao-ar', 'published', [[-5, -5], [-1, -1]], [['publish', -5], ['withdraw', -4], ['publish', -1]]);
    await legacy('sem-historico', 'scheduled', again, []);
    await legacy('sem-historico-publica', 'published', [[-5, -5], [-1, -1]], []);

    await steps.up();
    const shown = (await new PostgresEditorialStore(database).visible('news'))
      .map(({ slug, version }) => `${slug} ${version}`).sort();
    expect(shown).toEqual([
      'publica-e-agendada 1', 'sem-historico-publica 2', 'tentativa-recusada 1', 'voltou-ao-ar 2',
    ]);
    const [rows] = await database.query('SELECT slug, withdrawn_version AS held FROM news_items ORDER BY slug');
    const held = (rows as { slug: string; held: number }[]).map((row) => [row.slug, row.held]);
    expect(Object.fromEntries(held)).toEqual({
      'publica-e-agendada': 0,
      retirada: 1,
      'retirada-e-agendada': 1,
      'sem-historico': 1,
      'sem-historico-publica': 0,
      'tentativa-recusada': 0,
      'voltou-ao-ar': 1,
    });
  } finally {
    await database.close();
  }
}, 120_000);
