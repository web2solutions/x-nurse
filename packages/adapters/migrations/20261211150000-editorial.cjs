// Editorial content (003/FR-009, FR-010, FR-025, FR-026; 006/FR-019). Glossary terms, guide
// articles and news share one shape:
//
// - The entry row is the editor's working copy. Publishing copies it, with the next version
//   number, into publications; the public reads only the latest publication of a published
//   entry, so editing or restoring a draft never changes what the public sees (FR-009).
// - A news publication can become visible later (visible_from); the public query applies it,
//   so scheduled news appears when its time arrives without a job (AC-010.1).
// - Withdrawing or archiving sets the entry state; publications stay as history.
// - app_operator reads and writes everything; app_public reads publications of published
//   entries that are already visible.

const common = `
     id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
     state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'archived')),
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     updated_by uuid REFERENCES operators (id),
     published_at timestamptz`;

const text = (name, max) => `${name} text CHECK (${name} IS NULL OR length(${name}) <= ${max})`;

const statements = [
  `CREATE TABLE glossary_terms (${common},
     category_id uuid REFERENCES guide_categories (id) ON DELETE RESTRICT,
     origin text NOT NULL DEFAULT 'operator' CHECK (origin IN ('operator', 'import')),
     ${text('term_pt', 120)}, ${text('term_en', 120)},
     ${text('definition_pt', 2000)}, ${text('definition_en', 2000)}
   )`,
  `CREATE TABLE guide_articles (${common},
     category_id uuid REFERENCES guide_categories (id) ON DELETE RESTRICT,
     ${text('title_pt', 200)}, ${text('title_en', 200)},
     ${text('summary_pt', 600)}, ${text('summary_en', 600)},
     ${text('body_pt', 40000)}, ${text('body_en', 40000)},
     article_date date,
     related_products uuid[] NOT NULL DEFAULT '{}',
     related_terms uuid[] NOT NULL DEFAULT '{}'
   )`,
  `CREATE TABLE news_items (${common},
     ${text('title_pt', 200)}, ${text('title_en', 200)},
     ${text('summary_pt', 600)}, ${text('summary_en', 600)},
     ${text('source', 200)},
     destination text CHECK (destination IS NULL
       OR (destination ~ '^https://[^\\s]+$' AND length(destination) <= 2000)),
     news_date date,
     scheduled_at timestamptz
   )`,
  `CREATE TABLE publications (
     id uuid PRIMARY KEY,
     kind text NOT NULL CHECK (kind IN ('term', 'article', 'news')),
     entry_id uuid NOT NULL,
     version integer NOT NULL CHECK (version >= 1),
     snapshot jsonb NOT NULL,
     published_by uuid REFERENCES operators (id),
     published_at timestamptz NOT NULL,
     visible_from timestamptz NOT NULL,
     UNIQUE (kind, entry_id, version)
   )`,
  'CREATE INDEX publications_latest ON publications (kind, entry_id, version DESC)',

  'GRANT SELECT, INSERT, UPDATE ON glossary_terms, guide_articles, news_items TO app_operator',
  'GRANT SELECT, INSERT ON publications TO app_operator',
  'GRANT SELECT (id, slug, state) ON glossary_terms, guide_articles, news_items TO app_public',
  'GRANT SELECT ON publications TO app_public',

  ...['glossary_terms', 'guide_articles', 'news_items'].flatMap((table) => [
    `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
    `CREATE POLICY ${table}_operator ON ${table} TO app_operator USING (true) WITH CHECK (true)`,
    `CREATE POLICY ${table}_public ON ${table} FOR SELECT TO app_public USING (state = 'published')`,
  ]),
  'ALTER TABLE publications ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY publications_operator ON publications TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY publications_public ON publications FOR SELECT TO app_public
     USING (visible_from <= now())`,
];

const undo = [
  'DROP TABLE publications',
  'DROP TABLE news_items',
  'DROP TABLE guide_articles',
  'DROP TABLE glossary_terms',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
