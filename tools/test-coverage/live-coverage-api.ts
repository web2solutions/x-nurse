import { createECDH, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ImportFoodsFromFile from '../../packages/application/src/import-foods-from-file.ts';
import {
  DietCatalogImport,
  PostgresFoodImportStore,
  hashPassword,
  migrateUp,
  migrationsDirectory,
} from '../../packages/adapters/src/index.ts';
import { dryRunDatabase } from '../../packages/adapters/src/dry-run-database.ts';
import type { Sequelize } from '../../packages/adapters/node_modules/sequelize';
import { Application } from '../../apps/api/src/index.ts';
import listenForTest from '../../apps/api/src/listen-for-test.ts';
import handleRefresh, { type RefreshPages } from '../../apps/site/src/app/internal/refresh/refresh-handler.ts';
import FrontEndCoverage from './front-end-coverage.ts';

const env = {
  DATABASE_URL: 'postgres://unused',
  // 024/T-007. Exercise guarded products even on a clean CI host with no private files.
  PUBLIC_NAME_GUARD_PATTERNS: 'restricted-coverage-name',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176,http://127.0.0.1:5177,http://127.0.0.1:3100',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  BACKOFFICE_ORIGIN: 'http://127.0.0.1:5177',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

type PhotoFood = {
  name: string;
  grams?: number;
  confidence?: boolean;
  calories?: number;
};

/** In-process API on PGlite so front-end coverage talks to real contract answers. */
export default class LiveCoverageApi {
  origin = '';

  memberToken = '';

  operatorToken = '';

  operatorSecret = '';

  professionalToken = '';

  professionalSecret = '';

  private readonly lastTotpStep = { operator: -1, professional: -1 };

  professionalEmail = 'nutri@example.test';

  grantId = '';

  catalogFoodId = '00000000-0000-4000-8000-000000000803';

  articleSlug = 'preparo-cobertura';

  attendanceId = '';

  memberId = '';

  sessionId = '';

  routineId = '';

  dayId = '';

  recipeId = '';

  private application: Application | undefined;

  private database: Sequelize | undefined;

  private readonly sent: string[] = [];

  private readonly nativeFetch = globalThis.fetch;

  private cookies = '';

  private refreshUrl: URL | undefined;

  /** What the generated search index of the site holds, in each language (039/FR-005). */
  searchIndex: unknown[] = [];

  labelReader: ((image: unknown) => Response) | undefined;

  /** Ephemeral browser keys, with no running delivery job or external photo requests. */
  private static careConfig() {
    const keys = createECDH('prime256v1');
    keys.generateKeys();
    // About 1 key in 256 starts with a zero byte, which ECDH drops; VAPID needs all 32 bytes.
    const privateKey = Buffer.from(keys.getPrivateKey('hex').padStart(64, '0'), 'hex');
    return {
      PUSH_VAPID_PUBLIC_KEY: keys.getPublicKey('base64url'),
      PUSH_VAPID_PRIVATE_KEY: privateKey.toString('base64url'),
      PUSH_VAPID_SUBJECT: 'mailto:coverage@example.test',
      LABEL_READER_URL: 'http://reader.test/label',
      LABEL_READER_KEY: 'test-label-key',
    };
  }

  async start(
    scenario: 'catalog' | 'member' | 'nutrition' | 'care' | 'google' = 'member',
    mealPhoto?: readonly PhotoFood[],
  ): Promise<void> {
    const database = await dryRunDatabase();
    this.database = database;
    await migrateUp(database, migrationsDirectory);
    await this.seedCatalog();
    if (scenario === 'care') {
      await database.query(
        "UPDATE products SET reference_unit_price_usd = 50 WHERE slug = 'bpc-157'",
      );
      await database.query(
        `INSERT INTO product_import_profiles (product_id, dose_frequency)
         SELECT id, '2–3x/week' FROM products WHERE slug = 'tb-500'`,
      );
    }
    if (scenario === 'nutrition') {
      await this.importPublishedFoods();
      await this.importDietCatalog();
    }
    await this.confirmFoodFields();
    // Supply the external model and Google token service only in their respective scenarios.
    const reader = {
      MEAL_READER_FREE_URL: 'http://reader.test/meal', MEAL_READER_FREE_KEY: 'test-key',
    };
    const care = scenario === 'care' ? LiveCoverageApi.careConfig() : null;
    const google = scenario === 'google' ? {
      GOOGLE_CLIENT_ID: 'test-google-client', GOOGLE_TOKENINFO_URL: 'http://google.test/tokeninfo',
    } : null;
    const config = {
      ...env, ...(mealPhoto ? reader : {}), ...care, ...google,
    };
    this.application = new Application(config, {
      open: () => database,
      fetch: async (url, init) => {
        if (this.refreshUrl && url === `${env.SITE_URL}/internal/refresh`) {
          return this.nativeFetch(this.refreshUrl, init);
        }
        if (google && String(url).startsWith(`${google.GOOGLE_TOKENINFO_URL}?`)) {
          const token = new URL(String(url)).searchParams.get('id_token');
          if (token !== 'appointment-test-credential') return new Response(null, { status: 400 });
          return Response.json({
            aud: google.GOOGLE_CLIENT_ID,
            sub: 'appointment-google',
            email_verified: 'true',
            iat: Math.floor(Date.now() / 1000),
            email: 'appointment-google@example.test',
          });
        }
        if (care && url === care.LABEL_READER_URL) {
          const image: unknown = JSON.parse(String(init?.body));
          return this.labelReader?.(image) ?? new Response(null, { status: 503 });
        }
        if (mealPhoto && url === reader.MEAL_READER_FREE_URL) {
          const text = JSON.stringify({ foods: mealPhoto });
          return Response.json({ choices: [{ message: { content: text } }] });
        }
        this.sent.push(String(init?.body ?? ''));
        return new Response('{}', { status: 200 });
      },
    });
    this.origin = await listenForTest(this.application);
    this.operatorToken = await this.signInOperator();
    await this.seedEditorial();
    if (scenario !== 'catalog') {
      this.memberToken = await this.signInMember();
      await this.seedMemberDay();
      await this.seedFormula();
      await this.seedAttendance();
      await this.seedProfessional();
    }
    process.env.API_ORIGIN = this.origin;
    process.env.VITE_API_URL = this.origin;
  }

  /** Drop the browser cookies so the next mount starts signed out (032/FR-002). */
  clearBrowserCookies(): void {
    this.cookies = '';
  }

  /** Keeps the member browser jar while a harness sign-in must not rotate it. */
  snapshotBrowserCookies(): string {
    return this.cookies;
  }

  restoreBrowserCookies(jar: string): void {
    this.cookies = jar;
  }

  /** Send requests only to this suite's loopback server, retaining the API's own cookies. */
  connectBrowser(mode: 'live' | 'refuse-reads' = 'live'): void {
    const answer = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const original = input instanceof Request ? input : undefined;
      const url = new URL(original?.url ?? String(input), this.origin);
      const method = init?.method ?? original?.method ?? 'GET';
      const { pathname, search } = url;
      if (pathname.endsWith('/busca.json')) return Response.json(this.searchIndex);
      if (mode === 'refuse-reads' && method === 'GET' && !pathname.includes('/auth/')
        && pathname !== '/v1/app/legal/pending') {
        return Response.json({ code: 'unexpected', fields: [] }, { status: 500 });
      }
      const headers = new Headers(init?.headers ?? original?.headers);
      if (this.cookies && pathname.startsWith('/v1/app/')) headers.set('cookie', this.cookies);
      const body = init?.body ?? original?.body;
      const response = await this.nativeFetch(`${this.origin}${pathname}${search}`, {
        ...init, method, headers, ...(body ? { body } : {}),
      });
      if (pathname.startsWith('/v1/app/auth/')) this.readCookies(response);
      return response;
    };
    const request = (input: RequestInfo | URL, init?: RequestInit) => (
      FrontEndCoverage.track(() => answer(input, init)));
    globalThis.fetch = Object.assign(request, { preconnect: this.nativeFetch.preconnect });
  }

  private readCookies(response: Response): void {
    const cookies = response.headers.getSetCookie();
    if (cookies.length) this.cookies = cookies.map((cookie) => cookie.split(';')[0]).join('; ');
  }

  private async seedCatalog(): Promise<void> {
    const category = '00000000-0000-4000-8000-000000000801';
    const product = '00000000-0000-4000-8000-000000000802';
    const food = '00000000-0000-4000-8000-000000000803';
    await this.database?.query(
      `INSERT INTO product_categories (id, slug, name_en, name_pt)
       VALUES (:category, 'peptideos', 'Peptides', 'Peptídeos')`,
      { replacements: { category } },
    );
    await this.database?.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at, visibility)
       VALUES (:product, 'bpc-157', 'BPC-157', 'peptide', :category, 'published', now(), 'public')`,
      { replacements: { product, category } },
    );
    const sibling = '00000000-0000-4000-8000-000000000806';
    await this.database?.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at, visibility)
       VALUES (:sibling, 'tb-500', 'TB-500', 'peptide', :category, 'published', now(), 'public')`,
      { replacements: { sibling, category } },
    );
    await this.database?.query(
      `INSERT INTO product_texts (product_id, kind, language, body)
       VALUES (:sibling, 'summary', 'pt', 'Segundo peptídeo publicado.'),
              (:sibling, 'summary', 'en', 'Second published peptide.')`,
      { replacements: { sibling } },
    );
    await this.database?.query(
      `INSERT INTO library_exercises (id, name, normalized_name, primary_muscle, muscle_confirmed)
       VALUES ('00000000-0000-4000-8000-000000000805', 'Supino reto', 'supino reto', 'peito', true)
       ON CONFLICT (normalized_name) DO NOTHING`,
    );
    await this.database?.query(
      `INSERT INTO product_texts (product_id, kind, language, body)
       VALUES (:product, 'summary', 'pt', 'Resumo publicado.'),
              (:product, 'summary', 'en', 'Published summary.')`,
      { replacements: { product } },
    );
    await this.database?.query(
      `INSERT INTO foods (id, name_pt, name_en, category, retired, serving_unit, serving_size_grams)
       VALUES (:food, 'Arroz branco', 'White rice', 'Grãos', false, 'g', 100)`,
      { replacements: { food } },
    );
    await this.database?.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES (:food, 'calories', 130, 130),
              (:food, 'protein', 2.7, 2.7),
              (:food, 'carbohydrate', 28, 28),
              (:food, 'fat', 0.3, 0.3),
              (:food, 'fiber', 0.4, 0.4),
              (:food, 'sodium', 1, 1),
              (:food, 'iron', 0.2, 0.2),
              (:food, 'vitaminC', 0, 0)`,
      { replacements: { food } },
    );
    await this.database?.query(
      `INSERT INTO stacks (id, slug, name, categories, risk, summary, published, created_at, updated_at)
       VALUES ('00000000-0000-4000-8000-000000000804', 'base-diaria', 'Base diária',
               ARRAY['peptideos'], 'Low', 'Pilha publicada.', true, now(), now())`,
    );
    await this.database?.query(
      'UPDATE products SET guide = :guide::jsonb WHERE id = :product',
      { replacements: { product, guide: JSON.stringify(LiveCoverageApi.publishedGuide()) } },
    );
    await this.seedOtherCatalogs();
    await this.database?.query(
      `INSERT INTO stack_phases (id, stack_id, position, label, week_from, week_to, span)
       VALUES ('00000000-0000-4000-8000-000000000807',
               '00000000-0000-4000-8000-000000000804', 0, 'Base', 1, 4, 'week')`,
    );
    await this.database?.query(
      `INSERT INTO stack_members (id, stack_id, position, compound_slug, compound_name,
                                  week_from, week_to, span, dose_min, dose_max, unit, frequency, note)
       VALUES ('00000000-0000-4000-8000-000000000808',
               '00000000-0000-4000-8000-000000000804', 0, 'bpc-157', 'BPC-157',
               1, 4, 'week', 250, 500, 'mcg', 'diária', 'Com o estômago vazio.')`,
    );
    await this.database?.query(
      'UPDATE product_launch SET launched = true, changed_at = now() WHERE id = true',
    );
    await this.database?.query(
      `INSERT INTO programs (id, title, source_key, external_id, confirmed_fields)
       VALUES ('00000000-0000-4000-8000-000000000809', 'Força de cobertura',
               'coverage', 'coverage-program', ARRAY['title', 'days'])
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database?.query(
      `INSERT INTO program_days (id, program_id, position, label)
       VALUES ('00000000-0000-4000-8000-000000000810',
               '00000000-0000-4000-8000-000000000809', 1, 'Dia A')
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database?.query(
      `INSERT INTO program_exercises
         (id, day_id, position, exercise_name, set_count, rep_low, rep_high, rest_seconds)
       VALUES ('00000000-0000-4000-8000-000000000811',
               '00000000-0000-4000-8000-000000000810', 1, 'Supino reto', 3, 6, 8, 90)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database?.query(
      `UPDATE library_exercises
       SET muscle_confirmed = true, primary_muscle = COALESCE(primary_muscle, 'peito')
       WHERE normalized_name = 'supino reto'`,
    );
    await this.database?.query(
      `UPDATE foods SET scientific_name = 'Oryza sativa', glycemic_index = 73
       WHERE id = :food`,
      { replacements: { food } },
    );
  }

  /** Date an API-completed workout without changing its sets or replacing a history response. */
  async backdateTrainingSession(sessionId: string, days: number): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    if (!Number.isSafeInteger(days) || days <= 0) throw new Error('Expected a positive day count.');
    const [records] = await this.database.query(
      `UPDATE training_sessions SET
         local_day = local_day - :days,
         updated_at = updated_at - :days * interval '1 day',
         completed_at = completed_at - :days * interval '1 day'
       WHERE id = :sessionId AND status = 'completed'
       RETURNING id`,
      { replacements: { sessionId, days } },
    );
    if (records.length !== 1) throw new Error('Completed training session not found.');
  }

  /** Two competing source names and one citation for the product editor. */
  async seedProductEvidence(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const sibling = '00000000-0000-4000-8000-000000000806';
    await this.database.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
          fact_kind)
       VALUES
         ('00000000-0000-4000-8000-0000000000f1', :sibling, 'name', 'TB-500',
          'import', 'src-a', now(), true, false, 'name'),
         ('00000000-0000-4000-8000-0000000000f2', :sibling, 'name', 'TB-500 revisto',
          'import', 'src-b', now(), false, false, 'name')`,
      { replacements: { sibling } },
    );
    await this.database.query(
      `INSERT INTO product_citations
         (id, product_id, chemical_key, citation_class, title, journal, year, public_id, fact)
       VALUES ('00000000-0000-4000-8000-0000000000f3', :sibling, 'tb-500', 'community',
               'Referência editorial de teste', 'Boletim de teste', 2026, 'ref-024',
               'Cobertura editorial')`,
      { replacements: { sibling } },
    );
    await this.database.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
          fact_kind, citation_cid, citation_title, citation_journal, citation_year,
          citation_public_id)
       VALUES
         ('00000000-0000-4000-8000-0000000000f4', :sibling, 'halfLife',
          '48–60HR (plasma); ~184D (adipose)', 'pubchem', 'pubchem-cid', now(), true, false,
          'combined-half-life', '9999', NULL, NULL, NULL, NULL),
         ('00000000-0000-4000-8000-0000000000f5', :sibling, 'halfLife',
          '48–60HR (plasma); ~184D (adipose)', 'catalog', 'src-catalog', now(), true, false,
          'combined-half-life', NULL, 'https://example.test', NULL, NULL, NULL),
         ('00000000-0000-4000-8000-0000000000f6', :sibling, 'primaryRoute', 'IM',
          'community', 'src-community', now(), false, false, 'primaryRoute',
          NULL, NULL, NULL, NULL, NULL)`,
      { replacements: { sibling } },
    );
    await this.database.query(
      `INSERT INTO catalog_identity_pairs
         (id, left_slug, right_slug, reason, status, recorded_at)
       VALUES
         ('00000000-0000-4000-8000-0000000000f7', 'tb-500', 'tb-500-alt',
          'no shared chemical key', 'open', now())`,
    );
  }

  /** Backoffice edge cases kept out of the shared default catalog and operator history. */
  async seedOfficeHistory(): Promise<void> {
    if (!this.database) throw new Error('Start the coverage API first.');
    await this.database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone)
       SELECT gen_random_uuid(), a.group_id, 'history-' || n || '@example.test', a.time_zone
       FROM accounts a CROSS JOIN generate_series(1, 26) AS n
       WHERE a.email = 'member@example.test';
       INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
       VALUES (date_trunc('hour', now()), 'automatic', 5.125, now());
       INSERT INTO library_exercises
         (id, name, normalized_name, primary_muscle, muscle_confirmed, conflicting_muscle, retired_at)
       VALUES (gen_random_uuid(), 'Flexão fechada', 'flexao fechada', 'peito', false, 'tríceps', NULL);
       INSERT INTO audit_events
         (id, operator_id, roles, action, target, before_values, after_values,
          occurred_at, origin, result, correlation_id)
       SELECT gen_random_uuid(), id, '["super admin"]', 'catalog:write', 'catalog-history',
              '{"state":"draft"}', '{"state":"published"}', now(), 'backoffice', 'allowed',
              gen_random_uuid()
       FROM operators WHERE email = 'root@example.test'`,
    );
  }

  /** Run the site's signed handler over loopback for the duration of a publication. */
  async withSiteRefresh(
    exercise: (tags: ReadonlySet<string>) => Promise<void>,
    pages: RefreshPages | null = null,
  ): Promise<void> {
    const previous = process.env.SITE_REFRESH_SECRET;
    const tags = new Set<string>();
    const site = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: (request) => handleRefresh(request, {
        revalidate: (tag) => { tags.add(tag); }, pages,
      }),
    });
    this.refreshUrl = new URL('/internal/refresh', site.url);
    process.env.SITE_REFRESH_SECRET = env.SITE_REFRESH_SECRET;
    try {
      await exercise(tags);
    } finally {
      this.refreshUrl = undefined;
      if (previous === undefined) delete process.env.SITE_REFRESH_SECRET;
      else process.env.SITE_REFRESH_SECRET = previous;
      await site.stop(true);
    }
  }

  async retrySiteRefresh(): Promise<void> {
    const response = await this.call('POST', '/v1/jobs/site-refresh', env.JOB_SECRET);
    if (!response.ok) throw new Error(`Site refresh failed: ${response.status}`);
  }

  /** Complete a pending catalog refresh in this test database (003/AC-029.1). */
  async completeCatalogRefresh(): Promise<void> {
    await this.database?.query(
      `UPDATE site_refresh_queue SET status = 'succeeded', succeeded_at = now(),
       last_error = NULL, updated_at = now() WHERE scope = 'catalog' AND status = 'pending'`,
    );
  }

  /**
   * Records one import run and one imported product with a name conflict and a
   * publication citation, so the catalog list and the editor can show those rows
   * (003/FR-031).
   */
  async seedCatalogCoverageLists(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const category = '00000000-0000-4000-8000-000000000801';
    const product = '00000000-0000-4000-8000-0000000008c1';
    await this.database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at,
                             visibility, content_origin)
       VALUES (:product, 'cobertura-importado', 'Importado de cobertura', 'peptide',
               :category, 'published', now(), 'public', 'import')
       ON CONFLICT (id) DO NOTHING`,
      { replacements: { product, category } },
    );
    await this.database.query(
      `INSERT INTO catalog_import_runs
         (id, started_at, finished_at, status, created_count, updated_count,
          skipped_count, failed_count)
       VALUES
         ('00000000-0000-4000-8000-0000000008c2', now(), now(), 'succeeded', 1, 2, 3, 0)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
          fact_kind, citation_title, citation_journal, citation_year, citation_public_id)
       VALUES
         ('00000000-0000-4000-8000-0000000008c3', :product, 'name', 'Importado de cobertura',
          'import', 'src-cover-a', now(), true, false, 'name', NULL, NULL, NULL, NULL),
         ('00000000-0000-4000-8000-0000000008c4', :product, 'name', 'Importado revisto',
          'import', 'src-cover-b', now(), false, false, 'name', NULL, NULL, NULL, NULL),
         ('00000000-0000-4000-8000-0000000008c5', :product, 'halfLife', '12 HR',
          'publication', 'src-cover-pub', now(), true, false, 'halfLife',
          'Estudo de cobertura', 'Revista de cobertura', 2026, 'cov-031')
       ON CONFLICT (id) DO NOTHING`,
      { replacements: { product } },
    );
  }

  /** Makes an open confirmation stale by moving the displayed revision (003/FR-031). */
  async bumpProvenanceRevision(productId: string, sourceKey: string): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    await this.database.query(
      `UPDATE product_field_values
          SET revision = revision + 1
        WHERE product_id = :productId AND source_key = :sourceKey AND field = 'name'`,
      { replacements: { productId, sourceKey } },
    );
  }

  private async seedOtherCatalogs(): Promise<void> {
    const rows = [
      {
        category: '00000000-0000-4000-8000-000000000811',
        product: '00000000-0000-4000-8000-000000000812',
        categorySlug: 'esteroides',
        nameEn: 'Steroids',
        namePt: 'Esteroides',
        slug: 'cobertura-esteroide',
        name: 'Esteroide de cobertura',
        type: 'steroid',
        halfLife: 'Propionate: 2–3D; Enanthate: 7–10D',
      },
      {
        category: '00000000-0000-4000-8000-000000000813',
        product: '00000000-0000-4000-8000-000000000814',
        categorySlug: 'sarms',
        nameEn: 'SARMs',
        namePt: 'SARMs',
        slug: 'cobertura-sarm',
        name: 'SARM de cobertura',
        type: 'SARM',
        halfLife: '24 HR',
      },
      {
        category: '00000000-0000-4000-8000-000000000815',
        product: '00000000-0000-4000-8000-000000000816',
        categorySlug: 'suplementos',
        nameEn: 'Supplements',
        namePt: 'Suplementos',
        slug: 'cobertura-suplemento',
        name: 'Suplemento de cobertura',
        type: 'supplement',
        halfLife: null,
      },
      {
        category: '00000000-0000-4000-8000-000000000817',
        product: '00000000-0000-4000-8000-000000000818',
        categorySlug: 'controle-de-danos',
        nameEn: 'Harm control',
        namePt: 'Controle de danos',
        slug: 'cobertura-insumo',
        name: 'Insumo de cobertura',
        type: 'supply',
        halfLife: null,
      },
    ];
    await rows.reduce(async (previous, row) => {
      await previous;
      await this.database?.query(
        `INSERT INTO product_categories (id, slug, name_en, name_pt)
         VALUES (:category, :categorySlug, :nameEn, :namePt)`,
        { replacements: row },
      );
      await this.database?.query(
        `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at,
                               visibility, half_life, evidence_grade, primary_route)
         VALUES (:product, :slug, :name, :type, :category, 'published', now(),
                 'public', :halfLife, 'B', 'oral')`,
        { replacements: row },
      );
      if (row.type === 'supplement') {
        await this.database?.query(
          `INSERT INTO product_import_profiles
             (product_id, synonyms, product_class, dose_frequency, strength_score, recovery_score)
           VALUES (:product, ARRAY['Suplemento de teste'], 'Recuperação', 'daily', 7, 9)`,
          { replacements: row },
        );
      }
      await this.database?.query(
        `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES (:product, 'summary', 'pt', 'Resumo publicado de cobertura.'),
                (:product, 'summary', 'en', 'Published coverage summary.')`,
        { replacements: row },
      );
    }, Promise.resolve());
    await this.database?.query(
      `INSERT INTO collaterals (slug, name, label, summary, care, care_title, care_url, position)
       VALUES ('colesterol', 'Colesterol', 'Colesterol', 'O HDL cai e o LDL sobe.',
               'Medir HDL e LDL periodicamente.', 'Oxandrolone: FDA label (DailyMed)',
               'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=oxandrolone', 1),
              ('acne', 'Acne', 'Acne', 'A pele pode inflamar.', NULL, NULL, NULL, 2)
       ON CONFLICT (slug) DO NOTHING`,
    );
  }

  private async seedProgressPhotos(): Promise<void> {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const shots = [
      { day: '2026-12-20', angle: 'front' },
      { day: '2026-12-18', angle: 'side' },
    ];
    await shots.reduce(async (previous, shot) => {
      await previous;
      const saved = await this.call(
        'POST',
        `/v1/app/progress/${shot.day}/photos`,
        this.memberToken,
        {
          memberId: this.memberId,
          angle: shot.angle,
          file: { contentType: 'image/png', dataBase64: png },
        },
      );
      if (saved.status !== 201 && saved.status !== 200) {
        throw new Error(`Coverage progress photo seed failed: ${saved.status}`);
      }
    }, Promise.resolve());
  }

  private async seedNutritionProfile(): Promise<void> {
    const profile = await this.call('PUT', '/v1/app/nutrition/profile', this.memberToken, {
      biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 180, activity: 'moderate',
    });
    if (profile.status !== 200) {
      throw new Error(`Coverage nutrition profile seed failed: ${profile.status}`);
    }
    const measured = await this.call('PUT', '/v1/app/nutrition/measurements', this.memberToken, {
      values: { waistCm: 84, neckCm: 38, hipCm: 96 },
    });
    if (measured.status !== 200) {
      throw new Error(`Coverage measurement seed failed: ${measured.status}`);
    }
  }

  /** A published combination, two durations and an editorial control record for the public site. */
  async seedSiteDetails(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const combination = '00000000-0000-4000-8000-000000000840';
    const longer = '00000000-0000-4000-8000-000000000841';
    const entries = {
      scalars: {},
      texts: {},
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    };
    const guide = {
      ...entries,
      scalars: { routePt: 'Subcutânea' },
      texts: {
        titrationProtocol: {
          pt: JSON.stringify([{ title: 'Fase inicial', text: 'Etapa publicada.' }]),
          en: JSON.stringify([{ title: 'First phase', text: 'Published stage.' }]),
        },
      },
      blendComponents: [
        { slug: 'bpc-157', name: 'BPC-157' },
        { slug: 'tb-500', name: 'TB-500' },
      ],
    };
    await this.database.query(
      `INSERT INTO products
         (id, slug, name, type, category_id, lifecycle, published_at, visibility,
          guide, half_life, sealed_shelf_days, reconstituted_shelf_days)
       SELECT :combination, 'mistura-publicada', 'Mistura publicada', 'peptide', category_id,
              'published', now(), 'public', :guide::jsonb, '4 HR', 120, 14
       FROM products WHERE slug = 'bpc-157'`,
      { replacements: { combination, guide: JSON.stringify(guide) } },
    );
    await this.database.query(
      `INSERT INTO product_texts (product_id, kind, language, body)
       VALUES (:combination, 'summary', 'pt', 'Combinação publicada.'),
              (:combination, 'summary', 'en', 'Published combination.')`,
      { replacements: { combination } },
    );
    await this.database.query(
      `INSERT INTO product_import_profiles
         (product_id, synonyms, product_class, dose_frequency, cycle_min_weeks, cycle_max_weeks)
       VALUES (:combination, ARRAY['Combinação'], 'Mistura', 'daily', 4, 6)`,
      { replacements: { combination } },
    );
    const compound = {
      ...entries,
      insights: {
        cycles: [
          { label: 'Curto', weeksMin: 4, weeksMax: 4 },
          { label: 'Longo', weeksMin: 8, weeksMax: 12 },
        ],
        sideEffects: [{ name: 'Efeito publicado', tier: 'rare', mitigation: null }],
      },
    };
    await this.database.query(
      "UPDATE products SET guide = :guide::jsonb WHERE slug = 'cobertura-esteroide'",
      { replacements: { guide: JSON.stringify(compound) } },
    );
    await this.database.query(
      "UPDATE products SET guide = :guide::jsonb WHERE slug = 'cobertura-insumo'",
      { replacements: { guide: JSON.stringify(compound) } },
    );
    await this.database.query(
      `INSERT INTO product_import_profiles (product_id, pct_required, ancillary_required)
       SELECT id, true, true FROM products WHERE slug = 'cobertura-esteroide'`,
    );
    await this.database.query(
      `INSERT INTO product_import_profiles
         (product_id, pct_required, ancillary_required, product_class)
       SELECT id, true, true, 'Thiazide Diuretic'
         FROM products WHERE slug = 'cobertura-insumo'`,
    );
    await this.database.query(
      `INSERT INTO stacks (id, slug, name, categories, risk, summary, control_stack)
       VALUES (:longer, 'sequencia-publicada', 'Sequência publicada', ARRAY['controle'],
               'High', 'Duas fases publicadas.', true)`,
      { replacements: { longer } },
    );
    await this.database.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to,
          span, dose_min, dose_max, unit)
       VALUES ('00000000-0000-4000-8000-000000000842', :longer, 0,
               'bpc-157', 'BPC-157', 1, 9, 'week', 0, 0, 'mg'),
              ('00000000-0000-4000-8000-000000000843', :longer, 1,
               'tb-500', 'TB-500', 7, 12, 'week', 0, 0, 'mg'),
              ('00000000-0000-4000-8000-000000000845', :longer, 2,
               'cobertura-insumo', 'Insumo de cobertura', 10, 12, 'week', 0, 0, 'mg')`,
      { replacements: { longer } },
    );
    await this.database.query(
      `INSERT INTO harm_control_contexts (id, product_slug, collateral)
       VALUES ('00000000-0000-4000-8000-000000000846', 'cobertura-insumo', 'Contexto gravado')`,
    );
    await this.database.query(
      `INSERT INTO collaterals (slug, name, label, summary, care, care_title, care_url, position)
       VALUES ('colesterol', 'Colesterol', 'Colesterol', 'O HDL cai e o LDL sobe.',
               'Medir HDL e LDL periodicamente.', 'Oxandrolone: FDA label (DailyMed)',
               'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=oxandrolone', 1),
              ('acne', 'Acne', 'Acne', 'A pele pode inflamar.', NULL, NULL, NULL, 2)
       ON CONFLICT (slug) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO programs (id, title, source_key, external_id, confirmed_fields)
       VALUES ('00000000-0000-4000-8000-000000000844', 'Programa sem estrutura',
               'coverage', 'no-days', ARRAY['title'])`,
    );
  }

  async seedFoodComparisons(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const rice = '00000000-0000-4000-8000-000000000803';
    const recipe = '00000000-0000-4000-8000-000000000832';
    await this.database.query(
      `INSERT INTO foods (id, name_pt, name_en, category, retired, serving_unit, serving_size_grams)
       VALUES ('00000000-0000-4000-8000-000000000830', 'Milho', 'Corn', 'Grãos', false, 'g', 100),
              ('00000000-0000-4000-8000-000000000831', 'Quinoa', 'Quinoa', 'Grãos', false, 'g', 100)`,
    );
    await this.database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       SELECT f.id, n.name, n.amount, n.amount FROM foods f
       CROSS JOIN (VALUES ('calories', 100), ('protein', 4), ('carbohydrate', 20), ('fat', 1))
         AS n(name, amount)
       WHERE f.id IN ('00000000-0000-4000-8000-000000000830', '00000000-0000-4000-8000-000000000831')`,
    );
    await this.database.query(
      "UPDATE foods SET diets = ARRAY['vegana', 'mediterranea', 'dash', 'detox'] WHERE id = :rice",
      { replacements: { rice } },
    );
    await this.confirmFoodFields();
    await this.database.query(
      `INSERT INTO food_ingredient_scientific_names (food_id, ingredient, scientific_name, source)
       VALUES (:rice, 'arroz', 'Oryza sativa', 'Kew Plants of the World')`,
      { replacements: { rice } },
    );
    await this.database.query(
      `INSERT INTO diet_pages (slug, name, summary, body, sort)
       VALUES ('mediterranea', 'Mediterrânea', 'Resumo', 'Texto', 1),
              ('vegana', 'Vegana', 'Resumo', 'Texto', 2),
              ('iifym', 'IIFYM', 'Resumo', 'Texto', 3),
              ('dash', 'DASH', 'Resumo', 'Texto', 4)`,
    );
    await this.database.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES (:recipe, 'arroz', 'Arroz', 'meal', 1, '["Cozinhe o arroz."]'::jsonb)`,
      { replacements: { recipe } },
    );
    await this.database.query(
      'INSERT INTO catalog_recipe_diets (recipe_id, diet_slug) SELECT :recipe, slug FROM diet_pages',
      { replacements: { recipe } },
    );
    await this.database.query(
      `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
       VALUES (:recipe, 1, :rice, 'Arroz branco', 100)`,
      { replacements: { recipe, rice } },
    );
    await this.seedCoverageRecipes();
  }

  /** One dish with two occasions, so the catalog card lists both ways in. */
  async seedCoverageRecipes(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const rice = '00000000-0000-4000-8000-000000000803';
    const morning = '00000000-0000-4000-8000-0000000008d1';
    const lunch = '00000000-0000-4000-8000-0000000008d2';
    await this.database.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES (:morning, 'prato-cobertura-manha', 'Prato cobertura', 'breakfast', 1, '["Sirva."]'::jsonb),
              (:lunch, 'prato-cobertura-almoco', 'Prato cobertura', 'meal', 1, '["Sirva."]'::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      { replacements: { morning, lunch } },
    );
    await this.database.query(
      `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug)
       SELECT recipe.id, page.slug
         FROM catalog_recipes recipe
         CROSS JOIN diet_pages page
        WHERE recipe.id IN ('00000000-0000-4000-8000-0000000008d1',
                            '00000000-0000-4000-8000-0000000008d2')
       ON CONFLICT DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
       VALUES (:morning, 1, :rice, 'Arroz branco', 100),
              (:lunch, 1, :rice, 'Arroz branco', 100)
       ON CONFLICT DO NOTHING`,
      { replacements: { morning, lunch, rice } },
    );
  }

  private async importPublishedFoods(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const importer = new ImportFoodsFromFile(
      { read: (file) => readFile(file, 'utf8') },
      new PostgresFoodImportStore(this.database),
    );
    const root = process.cwd();
    await importer.run(path.join(root, 'tools/seed/data/foods.json'));
    await importer.run(path.join(root, 'tools/seed/data/keto-foods.json'));
  }

  private async confirmFoodFields(): Promise<void> {
    await this.database?.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT food_id, nutrient FROM food_nutrients
       ON CONFLICT (food_id, field) DO NOTHING`,
    );
  }

  private async importDietCatalog(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const root = process.cwd();
    await new DietCatalogImport(this.database).apply({
      diets: path.join(root, 'tools/seed/data/diets.json'),
      recipes: path.join(root, 'tools/seed/data/diet-recipes.json'),
      menus: path.join(root, 'tools/seed/data/diet-menus.json'),
    });
    const queried = await this.database.query(
      'SELECT id FROM catalog_recipes ORDER BY name LIMIT 1',
    );
    const rows = Array.isArray(queried) ? queried[0] : undefined;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string') {
      throw new Error('Coverage diet catalog wrote no recipe.');
    }
    this.recipeId = row.id;
  }

  private static publishedGuide(): Record<string, unknown> {
    const root = process.cwd();
    const catalog = LiveCoverageApi.readObject(path.join(root, 'seed/peptide-guide.json'));
    const { guides } = catalog;
    if (!Array.isArray(guides)) throw new Error('Coverage guide seed has no guides.');
    const record = guides.find((row) => (
      typeof row === 'object' && row !== null && 'slug' in row && row.slug === 'bpc-157'
    ));
    if (!record || typeof record !== 'object') {
      throw new Error('Coverage guide seed has no bpc-157 record.');
    }
    const insights = LiveCoverageApi.readObject(path.join(root, 'seed/peptide-guide-insights.json'));
    const scalars = typeof record.scalars === 'object' && record.scalars !== null
      ? record.scalars as Record<string, unknown>
      : {};
    // The published blend line is not a readable chain; coverage needs the 3D sequence path.
    return {
      ...record,
      scalars: {
        ...scalars,
        aminoAcidSequence: 'Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val',
      },
      insights: insights['bpc-157'] ?? null,
    };
  }

  private static readObject(file: string): Record<string, unknown> {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(`Coverage seed is not an object: ${file}`);
    }
    return parsed as Record<string, unknown>;
  }

  private async seedMemberDay(): Promise<void> {
    await this.acceptLegal();
    const food = '00000000-0000-4000-8000-000000000803';
    const logged = await this.call('POST', '/v1/app/nutrition/diary', this.memberToken, {
      foodId: food, quantity: 100, unit: 'g',
    });
    if (logged.status !== 201) {
      throw new Error(`Coverage diary seed failed: ${logged.status}`);
    }
    const added = await this.call('POST', '/v1/app/inventory', this.memberToken, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 201) {
      throw new Error(`Coverage inventory seed failed: ${added.status}`);
    }
    const item = await added.json() as { id?: string };
    if (!item.id) throw new Error('Coverage inventory seed returned no item.');
    const mixed = await this.call(
      'POST',
      `/v1/app/inventory/${item.id}/reconstitute`,
      this.memberToken,
      { volumeMl: 2 },
    );
    if (mixed.status !== 200) {
      throw new Error(`Coverage reconstitution seed failed: ${mixed.status}`);
    }
    const listed = await this.call('GET', '/v1/app/protocols', this.memberToken);
    const protocols = await listed.json() as { protocols?: { id?: string }[] };
    const protocolId = protocols.protocols?.[0]?.id;
    if (listed.status !== 200 || !protocolId) {
      throw new Error(`Coverage protocol list failed: ${listed.status}`);
    }
    const scheduled = await this.call('PATCH', `/v1/app/protocols/${protocolId}`, this.memberToken, {
      itemId: item.id,
      doseMg: 0.25,
      frequency: 'daily',
      weekday: null,
      weekdays: [],
      intervalDays: null,
      times: ['08:00'],
    });
    if (scheduled.status !== 200) {
      throw new Error(`Coverage protocol schedule failed: ${scheduled.status}`);
    }
    const progress = await this.call('GET', '/v1/app/progress', this.memberToken);
    const progressBody = await progress.json() as { memberId?: string };
    if (progress.status !== 200 || !progressBody.memberId) {
      throw new Error(`Coverage progress read failed: ${progress.status}`);
    }
    this.memberId = progressBody.memberId;
    const weighed = await this.call('PUT', '/v1/app/progress/2026-12-20', this.memberToken, {
      memberId: this.memberId, weightKg: 78.4, note: 'coverage',
    });
    if (weighed.status !== 200) {
      throw new Error(`Coverage weight seed failed: ${weighed.status}`);
    }
    const earlier = await this.call('PUT', '/v1/app/progress/2026-12-18', this.memberToken, {
      memberId: this.memberId, weightKg: 79.1, note: 'coverage earlier',
    });
    if (earlier.status !== 200) {
      throw new Error(`Coverage earlier weight seed failed: ${earlier.status}`);
    }
    const trained = await this.call('POST', '/v1/app/training/weight', this.memberToken, {
      weightKg: 78.4,
    });
    if (trained.status !== 201) {
      throw new Error(`Coverage training weight seed failed: ${trained.status}`);
    }
    await this.seedProgressPhotos();
    await this.seedNutritionProfile();
    await this.seedAffiliate();
    const exam = await this.call('POST', '/v1/app/exams', this.memberToken, {
      memberId: this.memberId,
      collectedOn: '2026-12-18',
      source: 'typed',
      values: [{ analyte: 'Testosterona total', value: '612', unit: 'ng/dL' }],
    });
    if (exam.status !== 201) {
      throw new Error(`Coverage exam seed failed: ${exam.status}`);
    }
    await this.seedTraining();
    await this.seedNutritionDay();
    await this.call('POST', '/v1/app/cycle-estimate', this.memberToken, {
      doseText: '500 mcg',
      frequencyText: 'diária',
      durationText: '28 dias',
      vialText: '10 mg',
      reconstitutedText: '2 ml',
      priceUsd: 50,
      secondPriceUsd: null,
      compoundName: 'BPC-157',
      productId: '00000000-0000-4000-8000-000000000802',
    });
  }

  private async seedNutritionDay(): Promise<void> {
    const assessed = await this.call('PUT', '/v1/app/nutrition/assessment', this.memberToken, {
      reason: 'Correr 10 km', history: '', allergies: 'Amendoim', restrictions: '', routine: '',
    });
    if (assessed.status !== 200) {
      throw new Error(`Coverage assessment seed failed: ${assessed.status}`);
    }
    if (this.recipeId) {
      const chosen = await this.call('PUT', '/v1/app/nutrition/diets/choice', this.memberToken, {
        dietSlug: 'cetogenica', fastingWindow: null, fastingLowDays: [],
      });
      if (chosen.status !== 200) {
        throw new Error(`Coverage diet choice seed failed: ${chosen.status}`);
      }
    }
    const water = await this.call('POST', '/v1/app/nutrition/water', this.memberToken, {
      localDay: new Date().toISOString().slice(0, 10), millilitres: 250,
    });
    if (water.status !== 201) {
      throw new Error(`Coverage water seed failed: ${water.status}`);
    }
  }

  private async acceptLegal(): Promise<void> {
    const pending = await this.call('GET', '/v1/app/legal/pending', this.memberToken);
    const body = await pending.json() as { documents?: { kind: string; version: number }[] };
    if (pending.status !== 200) {
      throw new Error(`Coverage legal pending failed: ${pending.status}`);
    }
    const documents = body.documents ?? [];
    await documents.reduce(async (previous, document) => {
      await previous;
      const accepted = await this.call('POST', '/v1/app/legal/accept', this.memberToken, {
        kind: document.kind, version: document.version,
      });
      if (accepted.status !== 200) {
        throw new Error(`Coverage legal accept failed: ${accepted.status}`);
      }
    }, Promise.resolve());
  }

  private async seedTraining(): Promise<void> {
    const created = await this.call('POST', '/v1/app/training/routines', this.memberToken, {
      title: 'Rotina de cobertura',
      days: [{
        label: 'Dia A',
        lines: [{
          exerciseName: 'Supino reto', setCount: 3, repLow: 6, repHigh: 8, restSeconds: 90,
        }],
      }],
    });
    const routine = await created.json() as {
      id?: string; days?: { id?: string }[];
    };
    if (created.status !== 201 || !routine.id || !routine.days?.[0]?.id) {
      throw new Error(`Coverage routine seed failed: ${created.status}`);
    }
    this.routineId = routine.id;
    this.dayId = routine.days[0].id;
    const session = await this.call('POST', '/v1/app/training/sessions', this.memberToken, {
      routineDayId: this.dayId,
    });
    const draft = await session.json() as { id?: string };
    if (session.status !== 201 || !draft.id) {
      throw new Error(`Coverage session seed failed: ${session.status}`);
    }
    this.sessionId = draft.id;
    const logged = await this.call(
      'POST',
      `/v1/app/training/sessions/${this.sessionId}/sets`,
      this.memberToken,
      {
        exerciseName: 'Supino reto', loadKg: 80, reps: 6, kind: 'work',
      },
    );
    if (logged.status !== 201) {
      throw new Error(`Coverage set seed failed: ${logged.status}`);
    }
    const finished = await this.call('POST', '/v1/app/training/sessions', this.memberToken, {});
    const done = await finished.json() as { id?: string };
    if (finished.status !== 201 || !done.id) {
      throw new Error(`Coverage finished session seed failed: ${finished.status}`);
    }
    const finishedSet = await this.call(
      'POST',
      `/v1/app/training/sessions/${done.id}/sets`,
      this.memberToken,
      {
        exerciseName: 'Supino reto', loadKg: 82.5, reps: 5, kind: 'work',
      },
    );
    if (finishedSet.status !== 201) {
      throw new Error(`Coverage finished set seed failed: ${finishedSet.status}`);
    }
    const completed = await this.call(
      'POST',
      `/v1/app/training/sessions/${done.id}/complete`,
      this.memberToken,
      {},
    );
    if (completed.status !== 200) {
      throw new Error(`Coverage session complete failed: ${completed.status}`);
    }
    const plan = await this.call('POST', '/v1/app/training/plan', this.memberToken, {
      answers: {
        goal: 'hypertrophy', daysPerWeek: 4, sessionMinutes: 60, equipment: 'gym', level: 'beginner',
      },
      swaps: [],
    });
    if (plan.status !== 201 && plan.status !== 200) {
      throw new Error(`Coverage training plan seed failed: ${plan.status}`);
    }
  }

  private async seedEditorial(): Promise<void> {
    const category = await this.call('POST', '/v1/admin/content/categories/guide', this.operatorToken, {
      slug: 'preparo', nameEn: 'Preparation', namePt: 'Preparo',
    });
    const categoryBody = await category.json() as { id?: string };
    if (category.status !== 201 || !categoryBody.id) {
      throw new Error(`Coverage guide category seed failed: ${category.status}`);
    }
    await this.publishEditorial('term', {
      slug: 'meia-vida',
      fields: {
        termPt: 'Meia-vida',
        termEn: 'Half-life',
        definitionPt: 'Tempo para a quantidade cair pela metade.',
        definitionEn: 'Time for the amount to fall by half.',
      },
    });
    await this.publishEditorial('article', {
      slug: this.articleSlug,
      fields: {
        categoryId: categoryBody.id,
        titlePt: 'Preparo da cobertura',
        titleEn: 'Coverage preparation',
        summaryPt: 'Resumo publicado para a cobertura.',
        summaryEn: 'Published summary for coverage.',
        bodyPt: 'Corpo publicado do artigo de cobertura.',
        bodyEn: 'Published body of the coverage article.',
        articleDate: '2026-12-20',
        relatedProducts: ['00000000-0000-4000-8000-000000000802'],
        relatedTerms: [],
      },
    });
    await this.publishEditorial('news', {
      slug: 'noticia-cobertura',
      fields: {
        titlePt: 'Notícia de cobertura',
        titleEn: 'Coverage news',
        summaryPt: 'Resumo da notícia publicada.',
        summaryEn: 'Summary of the published news.',
        source: 'Coverage desk',
        destination: 'https://example.test/coverage-news',
        newsDate: '2026-12-20',
      },
    });
  }

  private async publishEditorial(
    kind: string,
    draft: { slug: string; fields: Record<string, unknown> },
  ): Promise<void> {
    const created = await this.call('POST', `/v1/admin/editorial/${kind}`, this.operatorToken, draft);
    const body = await created.json() as { id?: string };
    if (created.status !== 201 || !body.id) {
      throw new Error(`Coverage ${kind} seed failed: ${created.status}`);
    }
    const saved = await this.call(
      'PUT',
      `/v1/admin/editorial/${kind}/${body.id}`,
      this.operatorToken,
      draft,
    );
    if (saved.status !== 200) {
      throw new Error(`Coverage ${kind} save failed: ${saved.status}`);
    }
    const published = await this.call(
      'POST',
      `/v1/admin/editorial/${kind}/${body.id}/publish`,
      this.operatorToken,
      {},
    );
    if (published.status !== 200) {
      throw new Error(`Coverage ${kind} publish failed: ${published.status}`);
    }
  }

  private async seedProfessional(): Promise<void> {
    const registration = {
      name: 'Clara Lima',
      council: 'CRN',
      region: 'BR',
      registration: '12345',
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
    };
    const invited = await this.call(
      'POST',
      '/v1/admin/professional-invitations',
      this.operatorToken,
      { email: this.professionalEmail, ...registration },
    );
    if (invited.status !== 202) {
      throw new Error(`Coverage professional invite failed: ${invited.status}`);
    }
    const credentials = {
      email: this.professionalEmail,
      password: 'correct horse battery',
      timeZone: 'UTC',
    };
    const before = this.sent.length;
    const signedUp = await this.call('POST', '/v1/app/auth/sign-up', undefined, credentials);
    if (signedUp.status !== 202) {
      throw new Error(`Coverage professional sign-up failed: ${signedUp.status}`);
    }
    const confirmMail = JSON.parse(this.sent[before] ?? '{}') as { Text?: string };
    const confirmLink = /confirmar#([\w-]+)/u.exec(confirmMail.Text ?? '');
    if (!confirmLink?.[1]) throw new Error('Coverage professional confirm mail had no token.');
    const emailConfirmed = await this.call(
      'POST',
      '/v1/app/auth/confirm',
      undefined,
      { token: confirmLink[1] },
    );
    if (emailConfirmed.status !== 200) {
      throw new Error(`Coverage professional confirm failed: ${emailConfirmed.status}`);
    }
    await this.database?.query(
      `UPDATE professional_accounts AS p
          SET account_id = a.id,
              status = 'approved',
              decided_at = now()
         FROM accounts AS a
        WHERE a.email = p.email AND p.email = :email`,
      { replacements: { email: this.professionalEmail } },
    );
    const approved = await this.database?.query(
      'SELECT status FROM professional_accounts WHERE email = :email',
      { replacements: { email: this.professionalEmail } },
    );
    const row = (approved?.[0] as { status: string }[] | undefined)?.[0];
    if (row?.status !== 'approved') {
      throw new Error('Coverage professional approval link failed.');
    }
    const signed = await this.call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    const body = await signed.json() as { accessToken?: string };
    if (!body.accessToken) throw new Error('Coverage professional sign-in returned no access token.');
    this.professionalToken = body.accessToken;
    const grant = await this.call('POST', '/v1/app/nutrition/professionals', this.memberToken, {
      sections: ['diary', 'plan', 'record'], periodDays: 90,
    });
    const invitation = await grant.json() as { token?: string; grant?: { id?: string } };
    if ((grant.status !== 201 && grant.status !== 200)
      || !invitation.token
      || !invitation.grant?.id) {
      throw new Error(`Coverage grant invite failed: ${grant.status}`);
    }
    const accepted = await this.call(
      'POST',
      '/v1/professional/invitations',
      this.professionalToken,
      { token: invitation.token },
    );
    if (accepted.status !== 204) {
      throw new Error(`Coverage grant accept failed: ${accepted.status}`);
    }
    const confirmed = await this.call(
      'PUT',
      `/v1/app/nutrition/professionals/${invitation.grant.id}/confirmation`,
      this.memberToken,
      {},
    );
    if (confirmed.status >= 300) {
      throw new Error(`Coverage grant confirmation failed: ${confirmed.status}`);
    }
    const people = await this.call('GET', '/v1/professional/people', this.professionalToken);
    const granted = await people.json() as { people?: { id?: string }[] } | { id?: string }[];
    const rows = Array.isArray(granted) ? granted : granted.people;
    const grantId = rows?.[0]?.id;
    if (people.status !== 200 || !grantId) {
      throw new Error(`Coverage granted people failed: ${people.status}`);
    }
    this.grantId = grantId;
  }

  private async seedFormula(): Promise<void> {
    const created = await this.call('POST', '/v1/app/products', this.memberToken, {
      name: 'Fórmula de cobertura',
      components: [
        { name: 'BPC-157', quantity: 5, unit: 'mg' },
        { name: 'TB-500', quantity: 2, unit: 'mg' },
      ],
    });
    if (created.status !== 201 && created.status !== 200) {
      throw new Error(`Coverage formula seed failed: ${created.status}`);
    }
  }

  private async seedAttendance(): Promise<void> {
    const patientAccountId = await this.accountId('member@example.test');
    const created = await this.call('POST', '/v1/admin/attendances', this.operatorToken, {
      patientAccountId,
      purpose: 'kyc',
    });
    const body = await created.json() as { id?: string };
    if (created.status !== 201 || !body.id) {
      throw new Error(`Coverage attendance seed failed: ${created.status}`);
    }
    const consented = await this.call(
      'POST',
      `/v1/app/attendances/${body.id}/consent`,
      this.memberToken,
      {},
    );
    if (consented.status !== 200) {
      throw new Error(`Coverage attendance consent failed: ${consented.status}`);
    }
    this.attendanceId = body.id;
  }

  private async seedAffiliate(): Promise<void> {
    const activated = await this.call('POST', '/v1/app/affiliate', this.memberToken, {
      code: 'coverage-aff',
    });
    if (activated.status !== 200 && activated.status !== 201) {
      throw new Error(`Coverage affiliate seed failed: ${activated.status}`);
    }
    const commission = '00000000-0000-4000-8000-000000000805';
    const requested = '00000000-0000-4000-8000-000000000806';
    const approved = '00000000-0000-4000-8000-000000000807';
    const stored = await this.database?.query(
      'SELECT id FROM affiliates WHERE code = \'coverage-aff\'',
    );
    const rows = Array.isArray(stored) ? stored[0] : undefined;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string') {
      throw new Error('Coverage affiliate was not stored.');
    }
    const { id } = row;
    await this.database?.query(
      `INSERT INTO affiliate_clicks (id, affiliate_id, clicked_at)
         VALUES ('00000000-0000-4000-8000-000000000808', :id, now()),
                ('00000000-0000-4000-8000-000000000809', :id, now())`,
      { replacements: { id } },
    );
    await this.database?.query(
      `INSERT INTO affiliate_commissions (id, affiliate_id, amount_cents, created_at)
         VALUES (:commission, :id, 2000, now())`,
      { replacements: { commission, id } },
    );
    await this.database?.query(
      `INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at, state)
         VALUES (:requested, :id, 1500, now(), 'requested'),
                (:approved, :id, 3000, now(), 'approved')`,
      { replacements: { requested, approved, id } },
    );
  }

  private async accountId(email: string): Promise<string> {
    const queried = await this.database?.query(
      'SELECT id FROM accounts WHERE email = :email',
      { replacements: { email } },
    );
    const rows = Array.isArray(queried) ? queried[0] : undefined;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string') {
      throw new Error('Coverage member account was not stored.');
    }
    return row.id;
  }

  /** Signs up, confirms, and signs in a second member against the live coverage API. */
  async registerMember(email: string): Promise<string> {
    const credentials = {
      email,
      password: 'correct horse battery',
      timeZone: 'UTC',
    };
    const before = this.sent.length;
    const created = await this.call('POST', '/v1/app/auth/sign-up', undefined, credentials);
    if (created.status !== 202) {
      throw new Error(`Coverage member sign-up failed: ${created.status}`);
    }
    const mail = JSON.parse(this.sent[before] ?? '{}') as { Text?: string };
    const link = /confirmar#([\w-]+)/u.exec(mail.Text ?? '');
    if (!link?.[1]) throw new Error('Coverage member confirmation mail had no token.');
    const confirmed = await this.call('POST', '/v1/app/auth/confirm', undefined, { token: link[1] });
    if (confirmed.status !== 200) {
      throw new Error(`Coverage member confirm failed: ${confirmed.status}`);
    }
    const signed = await this.call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    const body = await signed.json() as { accessToken?: string };
    if (!body.accessToken) throw new Error('Coverage member sign-in returned no access token.');
    return body.accessToken;
  }

  professionalCode(): Promise<string> {
    return this.nextCode('professional', this.professionalSecret);
  }

  async stop(): Promise<void> {
    globalThis.fetch = this.nativeFetch;
    await this.application?.stop();
    await this.database?.close();
  }

  private async signInMember(): Promise<string> {
    const credentials = {
      email: 'member@example.test',
      password: 'correct horse battery',
      timeZone: 'UTC',
    };
    const before = this.sent.length;
    const created = await this.call('POST', '/v1/app/auth/sign-up', undefined, credentials);
    if (created.status !== 202) {
      throw new Error(`Coverage member sign-up failed: ${created.status}`);
    }
    const mail = JSON.parse(this.sent[before] ?? '{}') as { Text?: string };
    const link = /confirmar#([\w-]+)/u.exec(mail.Text ?? '');
    if (!link?.[1]) throw new Error('Coverage member confirmation mail had no token.');
    const confirmed = await this.call('POST', '/v1/app/auth/confirm', undefined, { token: link[1] });
    if (confirmed.status !== 200) {
      throw new Error(`Coverage member confirm failed: ${confirmed.status}`);
    }
    const signed = await this.call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    this.readCookies(signed);
    const body = await signed.json() as { accessToken?: string };
    if (!body.accessToken) throw new Error('Coverage member sign-in returned no access token.');
    return body.accessToken;
  }

  private async signInOperator(): Promise<string> {
    const password = 'operator long password';
    await this.database?.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES ('00000000-0000-4000-8000-00000000000a', 'root@example.test', :hash, ARRAY['super admin'])`,
      { replacements: { hash: await hashPassword(password) } },
    );
    const started = await this.call('POST', '/v1/admin/auth/sign-in', undefined, {
      email: 'root@example.test',
      password,
    });
    const enroll = await started.json() as { status?: string; ticket?: string; secret?: string };
    if (enroll.status !== 'enroll' || !enroll.ticket || !enroll.secret) {
      throw new Error('Coverage operator sign-in did not start enrollment.');
    }
    this.operatorSecret = enroll.secret;
    const enrolled = await this.call('POST', '/v1/admin/auth/enroll', undefined, {
      ticket: enroll.ticket,
      code: await this.operatorCode(),
    });
    const session = await enrolled.json() as { token?: string };
    if (!session.token) throw new Error('Coverage operator enrollment returned no token.');
    return session.token;
  }

  operatorCode(): Promise<string> {
    return this.nextCode('operator', this.operatorSecret);
  }

  private async nextCode(account: 'operator' | 'professional', secret: string): Promise<string> {
    const step = Math.floor(Date.now() / 30_000);
    if (this.lastTotpStep[account] === step) {
      await new Promise((resolve) => {
        setTimeout(resolve, (step + 1) * 30_000 - Date.now() + 50);
      });
    }
    const at = new Date();
    this.lastTotpStep[account] = Math.floor(at.getTime() / 30_000);
    return LiveCoverageApi.totp(secret, at);
  }

  private call(
    method: string,
    requestPath: string,
    token?: string,
    body?: unknown,
  ): Promise<Response> {
    return fetch(`${this.origin}${requestPath}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  /** A real unresolved 023/FR-003 conflict for the editor's retry path. */
  async seedGlycemicConflict(): Promise<string> {
    if (!this.database) throw new Error('The coverage database is unavailable.');
    const id = '00000000-0000-4000-8000-000000000984';
    await this.database.query(
      `INSERT INTO foods (id, name_pt, name_en, category, serving_unit, serving_size_grams)
       VALUES (:id, 'Arroz em revisão', 'Rice under review', 'Grãos', 'g', 100)`,
      { replacements: { id } },
    );
    const rows = [
      { val: 47, rank: 'community', source: 'Report 1' },
      { val: 47, rank: 'community', source: 'Report 2' },
      { val: 52, rank: 'community', source: 'Report 3' },
    ];
    await this.database.query(
      'SELECT resolve_food_index(:id, ARRAY[:id]::uuid[], CAST(:rows AS jsonb))',
      { replacements: { id, rows: JSON.stringify(rows) } },
    );
    return id;
  }

  async seedCalorieMismatch(): Promise<string> {
    const id = '00000000-0000-4000-8000-000000000983';
    if (!this.database) throw new Error('The coverage database is unavailable.');
    await this.database.query(
      `INSERT INTO foods
         (id, name_pt, name_en, category, flags, serving_unit, serving_size_grams, retired)
       VALUES (:id, 'Alimento importado', 'Imported food', 'Outros',
         ARRAY['calorie-mismatch'], 'g', 100, false)`,
      { replacements: { id } },
    );
    await this.database.query(
      "INSERT INTO food_source_ids (source_id, food_id) VALUES ('coverage-import', :id)",
      { replacements: { id } },
    );
    await this.database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES (:id, 'calories', 10, 10), (:id, 'protein', 20, 20),
              (:id, 'carbohydrate', 0, 0), (:id, 'fat', 0, 0)`,
      { replacements: { id } },
    );
    return id;
  }

  /** Approve the seeded commission, leaving 5500 cents after existing payout requests. */
  async seedAvailableCommission(): Promise<void> {
    if (!this.database) throw new Error('Start the coverage API first.');
    const [rows] = await this.database.query(
      `UPDATE affiliate_commissions SET state = 'approved', amount_cents = 10000
       WHERE id = '00000000-0000-4000-8000-000000000805'
         AND affiliate_id = (SELECT id FROM affiliates WHERE code = 'coverage-aff')
       RETURNING id`,
    );
    if (!rows.length) throw new Error('Coverage affiliate has no seeded commission.');
  }

  /** Apply the Google-only account shape to this instance's isolated member. */
  async seedGoogleOnlyMember(): Promise<void> {
    const accountId = await this.accountId('member@example.test');
    const { database } = this;
    if (!database) throw new Error('Start the coverage API first.');
    await database.transaction(async (transaction) => {
      const options = { replacements: { accountId }, transaction };
      await database.query(
        "UPDATE accounts SET google_subject = 'coverage-member' WHERE id = :accountId",
        options,
      );
      await database.query('DELETE FROM account_credentials WHERE account_id = :accountId', options);
    });
  }

  latestMailText(): string {
    const mail = JSON.parse(this.sent.at(-1) ?? '{}') as { Text?: string };
    if (!mail.Text) throw new Error('Coverage API sent no email text.');
    return mail.Text;
  }

  inviteToken(): string {
    const base = `${env.BACKOFFICE_ORIGIN}/convite#`;
    const latest = [...this.sent].reverse().find((raw) => raw.includes(base));
    const mail = JSON.parse(latest ?? '{}') as { Text?: string };
    const token = mail.Text?.split(base)[1]?.match(/^[\w-]+/u)?.[0];
    if (!token) throw new Error('Coverage operator invite had no token.');
    return token;
  }

  static totp(secret: string, at = new Date()): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
    const chunks = bits.match(/.{8}/gu) ?? [];
    const key = Buffer.from(chunks.map((byte) => Number.parseInt(byte, 2)));
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
    const digest = createHmac('sha1', key).update(counter).digest();
    const offset = digest[digest.length - 1] ?? 0;
    return String((digest.readUInt32BE(offset % 16) % 0x80000000) % 1_000_000).padStart(6, '0');
  }

  /** Named desk records the FR-030 checks read. Isolated from the review database. */
  async seedDesk030(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const category = '00000000-0000-4000-8000-000000000817';
    await this.database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at,
                             visibility, content_origin, half_life, primary_route)
       VALUES
         ('00000000-0000-4000-8000-000000000901', 'atorvastatin', 'Atorvastatin', 'supply',
          :category, 'published', now(), 'public', 'import', NULL, 'oral'),
         ('00000000-0000-4000-8000-000000000902', 'coq10', 'CoQ10', 'supply',
          :category, 'published', now(), 'public', 'import', NULL, 'oral'),
         ('00000000-0000-4000-8000-000000000903', 'serenoa', 'Serenoa', 'supply',
          :category, 'published', now(), 'public', 'import', NULL, 'oral'),
         ('00000000-0000-4000-8000-000000000904', 'clascoterone', 'Clascoterone', 'supply',
          :category, 'published', now(), 'public', 'import', NULL, 'Topical'),
         ('00000000-0000-4000-8000-000000000905', 'acetic-acid-water', 'Acetic acid water', 'peptide',
          '00000000-0000-4000-8000-000000000801', 'published', now(), 'public', 'import', NULL, NULL)
       ON CONFLICT (id) DO NOTHING`,
      { replacements: { category } },
    );
    await this.database.query(
      'UPDATE products SET vial_size = \'10 mL\' WHERE slug = \'acetic-acid-water\'',
    );
    await this.database.query(
      `INSERT INTO product_import_profiles (product_id, product_class)
       VALUES ('00000000-0000-4000-8000-000000000904', 'Topical Androgen Receptor Inhibitor')
       ON CONFLICT (product_id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed, fact_kind)
       VALUES
         ('00000000-0000-4000-8000-000000000951', '00000000-0000-4000-8000-000000000904',
          'name', 'Clascoterone', 'import', 'desk-clascoterone', now(), true, false, 'name'),
         ('00000000-0000-4000-8000-000000000952', '00000000-0000-4000-8000-000000000904',
          'primaryRoute', 'Topical', 'import', 'desk-clascoterone', now(), true, false, 'primaryRoute'),
         ('00000000-0000-4000-8000-000000000953', '00000000-0000-4000-8000-000000000904',
          'summary.pt', 'Inibidor tópico do receptor de andrógeno.', 'import', 'desk-clascoterone',
          now(), true, false, 'summary.pt'),
         ('00000000-0000-4000-8000-000000000954', '00000000-0000-4000-8000-000000000904',
          'summary.en', 'Topical androgen receptor inhibitor.', 'import', 'desk-clascoterone',
          now(), true, false, 'summary.en'),
         ('00000000-0000-4000-8000-000000000955', '00000000-0000-4000-8000-000000000904',
          'description.pt', 'Uso tópico gravado.', 'import', 'desk-clascoterone',
          now(), true, false, 'description.pt'),
         ('00000000-0000-4000-8000-000000000956', '00000000-0000-4000-8000-000000000904',
          'description.en', 'Stored topical use.', 'import', 'desk-clascoterone',
          now(), true, false, 'description.en')
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO harm_control_contexts
         (id, product_slug, collateral, cycle, complaint, sex, mitigation)
       VALUES
         ('00000000-0000-4000-8000-000000000911', 'atorvastatin', 'Colesterol', NULL, NULL, NULL, NULL),
         ('00000000-0000-4000-8000-000000000912', 'coq10', 'Colesterol', 'Durante o ciclo', NULL, NULL, NULL),
         ('00000000-0000-4000-8000-000000000913', 'serenoa', 'DHT', NULL, 'Próstata', NULL, NULL),
         ('00000000-0000-4000-8000-000000000914', 'serenoa', 'Virilização', NULL, NULL, 'female', NULL)`,
    );
    await this.database.query(
      `INSERT INTO collaterals (slug, name, label, summary, position)
       VALUES ('dht', 'DHT', 'DHT', 'O DHT age no folículo e na próstata.', 3),
              ('virilizacao', 'Virilização', 'Virilização', 'Sinais de virilização.', 4)
       ON CONFLICT (slug) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO stacks (id, slug, name, categories, risk, summary, published)
       VALUES ('00000000-0000-4000-8000-000000000921', 'aesthetic-lean-bulk-sarm-stack',
               'Aesthetic Lean Bulk SARM Stack', ARRAY['aesthetics'], 'Moderate',
               'Lean bulk com SARMs.', true)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO stack_phases (id, stack_id, position, label, week_from, week_to, span)
       VALUES
         ('00000000-0000-4000-8000-000000000922', '00000000-0000-4000-8000-000000000921', 0, 'Semanas 1–8', 1, 8, 'week'),
         ('00000000-0000-4000-8000-000000000923', '00000000-0000-4000-8000-000000000921', 1, 'Semanas 1–12', 1, 12, 'week'),
         ('00000000-0000-4000-8000-000000000924', '00000000-0000-4000-8000-000000000921', 2, 'Semanas 9–12', 9, 12, 'week')
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to,
          span, dose_min, dose_max, unit, frequency, note)
       VALUES
         ('00000000-0000-4000-8000-000000000925', '00000000-0000-4000-8000-000000000921', 0,
          'rad-140', 'RAD-140', 1, 8, 'week', 15, 15, 'mg', 'AM daily',
          'Take with food for best GI tolerance.'),
         ('00000000-0000-4000-8000-000000000926', '00000000-0000-4000-8000-000000000921', 1,
          'tudca', 'TUDCA', 1, 12, 'week', 500, 500, 'mg', 'AM & PM', NULL)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO foods (id, name_pt, name_en, category, retired, serving_unit, serving_size_grams)
       VALUES
         ('00000000-0000-4000-8000-000000000931', 'Abacate', 'Avocado', 'Frutas', false, 'g', 100),
         ('00000000-0000-4000-8000-000000000932', NULL, 'ADHAKI (Root)', 'Leguminosas', false, 'g', 100)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES
         ('00000000-0000-4000-8000-000000000931', 'calories', 160, 160),
         ('00000000-0000-4000-8000-000000000931', 'protein', 2, 2),
         ('00000000-0000-4000-8000-000000000931', 'carbohydrate', 9, 9),
         ('00000000-0000-4000-8000-000000000931', 'fat', 15, 15),
         ('00000000-0000-4000-8000-000000000931', 'fiber', 6.7, 6.7)
       ON CONFLICT (food_id, nutrient) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO library_exercises
         (id, name, normalized_name, primary_muscle, muscle_confirmed, equipment)
       VALUES ('00000000-0000-4000-8000-000000000941', 'Agachamento', 'agachamento',
               'legs', false, 'barbell')
       ON CONFLICT (normalized_name) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO programs (id, title, source_key, external_id, confirmed_fields)
       VALUES ('00000000-0000-4000-8000-000000000942', 'Força base 5×5',
               'desk', 'forca-base', ARRAY['title'])
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO program_days (id, program_id, position, label)
       VALUES
         ('00000000-0000-4000-8000-000000000943', '00000000-0000-4000-8000-000000000942', 1, 'Dia A'),
         ('00000000-0000-4000-8000-000000000944', '00000000-0000-4000-8000-000000000942', 2, 'Dia B')
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO program_exercises
         (id, day_id, position, exercise_name, set_count, rep_low, rep_high, rest_seconds)
       VALUES ('00000000-0000-4000-8000-000000000945',
               '00000000-0000-4000-8000-000000000943', 1, 'Agachamento', 5, 5, 5, 90)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `UPDATE library_exercises
          SET muscle_confirmed = false, primary_muscle = 'legs'
        WHERE normalized_name = 'agachamento'`,
    );
    await this.database.query(
      `UPDATE products SET half_life = 'rat 2 days', primary_route = 'subcutaneous',
              vial_size = COALESCE(vial_size, '5 mg')
        WHERE slug = 'bpc-157'`,
    );
    await this.database.query(
      `UPDATE products
          SET primary_route = COALESCE(primary_route, 'oral'),
              half_life = COALESCE(half_life, '24 HR')
        WHERE slug IN ('cobertura-esteroide', 'cobertura-sarm', 'cobertura-insumo', 'atorvastatin')`,
    );
    await this.database.query(
      `INSERT INTO product_import_profiles
         (product_id, product_class, dose_frequency, cycle_min_weeks, cycle_max_weeks)
       VALUES
         ('00000000-0000-4000-8000-000000000812', 'Androgen', 'daily', 8, 12),
         ('00000000-0000-4000-8000-000000000814', 'SARM', 'daily', 6, 8),
         ('00000000-0000-4000-8000-000000000818', 'Supply', NULL, NULL, NULL)
       ON CONFLICT (product_id) DO UPDATE
         SET product_class = EXCLUDED.product_class,
             dose_frequency = COALESCE(EXCLUDED.dose_frequency, product_import_profiles.dose_frequency),
             cycle_min_weeks = COALESCE(EXCLUDED.cycle_min_weeks, product_import_profiles.cycle_min_weeks),
             cycle_max_weeks = COALESCE(EXCLUDED.cycle_max_weeks, product_import_profiles.cycle_max_weeks)`,
    );
    await this.database.query(
      `INSERT INTO programs (id, title, source_key, external_id, confirmed_fields)
       VALUES ('00000000-0000-4000-8000-000000000946', 'Programa sem confirmação',
               'desk', 'sem-confirmacao', ARRAY[]::text[])
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO foods (id, name_pt, name_en, category, retired, serving_unit, serving_size_grams)
       VALUES ('00000000-0000-4000-8000-000000000933', NULL, NULL, 'Frutas', false, 'g', NULL)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      'UPDATE products SET storage_temperature = \'2–8 °C\' WHERE slug = \'cobertura-insumo\'',
    );
    await this.database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at,
                             visibility, scientific_name, half_life)
       VALUES ('00000000-0000-4000-8000-0000000008b3', 'monografia-cobertura',
               'Monografia de cobertura', 'supplement',
               '00000000-0000-4000-8000-000000000815', 'published', now(), 'public',
               'Coverage monograph', NULL)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO catalog_import_runs
         (id, started_at, finished_at, status, created_count, updated_count,
          skipped_count, failed_count)
       VALUES
         ('00000000-0000-4000-8000-0000000008c6', now(), NULL, 'running', 0, 0, 0, 0)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO catalog_identity_pairs
         (id, left_slug, right_slug, reason, status, recorded_at)
       VALUES
         ('00000000-0000-4000-8000-0000000008c7', 'bpc-157', 'bpc-157-alt',
          'no shared chemical key', 'open', now())
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO stacks (id, slug, name, categories, risk, summary, published)
       VALUES ('00000000-0000-4000-8000-000000000927', 'stack-sem-semanas',
               'Stack sem semanas', ARRAY['aesthetics'], NULL, 'Stack sem semanas gravadas.', true)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to,
          span, dose_min, dose_max, unit, frequency, note)
       VALUES
         ('00000000-0000-4000-8000-000000000928', '00000000-0000-4000-8000-000000000927', 0,
          'bpc-157', 'BPC-157', NULL, NULL, 'week', 200, 400, 'mcg', NULL, NULL)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      'UPDATE stack_members SET dose_max = 600 WHERE id = \'00000000-0000-4000-8000-000000000926\'',
    );
  }

  /** One published blend with an empty formula, so the blend desk and stock panel can open. */
  async seedCoverageBlend(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    await this.database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, published_at, visibility)
       VALUES
         ('00000000-0000-4000-8000-0000000008b1', 'blend-cobertura', 'Blend de cobertura',
          'blend', '00000000-0000-4000-8000-000000000801', 'published', now(), 'public'),
         ('00000000-0000-4000-8000-0000000008b2', 'blend-formula', 'Blend com fórmula',
          'blend', '00000000-0000-4000-8000-000000000801', 'published', now(), 'public')
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO product_formula_components (product_id, position, name, quantity, unit)
       VALUES ('00000000-0000-4000-8000-0000000008b2', 0, 'BPC-157', 5, 'mg')
       ON CONFLICT (product_id, position) DO NOTHING`,
    );
  }

  /** Publish the rice index and mark the name as shared, for the public food sheet. */
  async seedPublicFoodPage(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const food = '00000000-0000-4000-8000-000000000803';
    await this.database.query(
      `UPDATE foods
          SET glycemic_index = 73,
              glycemic_rank = 'community',
              scientific_name = 'Oryza sativa',
              flags = COALESCE(flags, '{}'::text[]) || ARRAY['duplicate-name']::text[]
        WHERE id = :food`,
      { replacements: { food } },
    );
    await this.database.query(
      `INSERT INTO food_confirmations (food_id, field)
       VALUES (:food, 'glycemicIndex')
       ON CONFLICT (food_id, field) DO NOTHING`,
      { replacements: { food } },
    );
  }

  /** Catalog level, member protocol, and a stack line the estimate cannot finish. */
  async seedEstimateCoverage(): Promise<void> {
    if (!this.database) throw new Error('Coverage database is missing.');
    const bpc = '00000000-0000-4000-8000-000000000802';
    await this.database.query(
      `UPDATE products
          SET guide = COALESCE(guide, '{}'::jsonb) || jsonb_build_object(
            'protocolTiers', jsonb_build_array(jsonb_build_object(
              'name', 'Cobertura',
              'dose', '500 mcg',
              'frequency', 'daily',
              'duration', '28 days'
            ))
          )
        WHERE id = :bpc`,
      { replacements: { bpc } },
    );
    if (this.memberId !== '') {
      await this.database.query(
        `UPDATE protocols
            SET product_id = :bpc,
                dose_mg = 0.5,
                frequency = 'daily',
                state = 'active',
                started_on = CURRENT_DATE,
                planned_end = CURRENT_DATE + 27
          WHERE member_id = :memberId`,
        { replacements: { bpc, memberId: this.memberId } },
      );
    }
    await this.database.query(
      `INSERT INTO stacks (id, slug, name, categories, risk, summary, published)
       VALUES ('00000000-0000-4000-8000-000000000929', 'stack-bpc-cobertura',
               'Stack BPC cobertura', ARRAY['coverage'], 'Low', 'Cobertura.', true)
       ON CONFLICT (id) DO NOTHING`,
    );
    await this.database.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to,
          span, dose_min, dose_max, unit, frequency, note)
       VALUES ('00000000-0000-4000-8000-00000000092a', '00000000-0000-4000-8000-000000000929', 0,
               'bpc-157', 'BPC-157', 1, 4, 'week', 500, 500, 'mcg', 'never', NULL)
       ON CONFLICT (id) DO NOTHING`,
    );
  }
}
