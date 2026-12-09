// XNU-114 through XNU-119 and the items the owner pulled in on 2026-12-08:
// protocol frequencies, draft deletion already uses the protocols row, calorie rows stay
// on food_nutrients, and the new tables hold citations, member cycle estimates,
// exercise video records, member posts, and the supplement catalog link.

const frequencies = `('daily', 'twice_a_day', 'weekly', 'every_two_weeks', 'alternate_days',
  'every_n_days', 'as_needed', '2_per_week', '3_per_week', '4_per_week', '5_per_week', '6_per_week')`;

const weekdayFrequencies = `('weekly', 'every_two_weeks', '2_per_week', '3_per_week', '4_per_week',
  '5_per_week', '6_per_week')`;

const statements = [
  'ALTER TABLE protocols DROP CONSTRAINT IF EXISTS protocols_frequency_check',
  `ALTER TABLE protocols ADD CONSTRAINT protocols_frequency_check
     CHECK (frequency IN ${frequencies})`,
  'ALTER TABLE protocols DROP CONSTRAINT IF EXISTS protocols_weekly_day',
  `ALTER TABLE protocols ADD CONSTRAINT protocols_weekday_required
     CHECK (frequency NOT IN ${weekdayFrequencies} OR weekday IS NOT NULL)`,
  `ALTER TABLE protocols ADD COLUMN weekdays text NOT NULL DEFAULT ''`,
  `ALTER TABLE protocols ADD COLUMN interval_days integer
     CHECK (interval_days IS NULL OR interval_days >= 1)`,
  `ALTER TABLE protocols ADD CONSTRAINT protocols_interval_required
     CHECK (frequency IS DISTINCT FROM 'every_n_days' OR interval_days >= 1)`,
  `UPDATE protocols SET weekdays = weekday::text
     WHERE frequency = 'weekly' AND weekday IS NOT NULL AND weekdays = ''`,

  `ALTER TABLE foods ADD COLUMN catalog_product_id uuid REFERENCES products (id)`,
  `CREATE TABLE food_catalog_links (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     food_id uuid NOT NULL REFERENCES foods (id),
     product_id uuid NOT NULL REFERENCES products (id),
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (account_id, food_id, product_id)
   )`,
  'GRANT SELECT, INSERT ON food_catalog_links TO app_customer',
  'ALTER TABLE food_catalog_links ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE food_catalog_links FORCE ROW LEVEL SECURITY',
  `CREATE POLICY food_catalog_links_account ON food_catalog_links
     USING (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)
     WITH CHECK (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)`,

  `CREATE TABLE member_cycle_estimates (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     product_id uuid REFERENCES products (id),
     amount_mg text NOT NULL,
     vials integer NOT NULL CHECK (vials >= 0 AND vials <= 800),
     cost_usd text NOT NULL,
     price_used text NOT NULL CHECK (price_used IN ('primary', 'second')),
     high_amount_mg text NOT NULL,
     high_vials integer NOT NULL CHECK (high_vials >= 0 AND high_vials <= 800),
     high_cost_usd text NOT NULL,
     high_price_used text NOT NULL CHECK (high_price_used IN ('primary', 'second')),
     notice text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'GRANT SELECT, INSERT ON member_cycle_estimates TO app_customer',
  'ALTER TABLE member_cycle_estimates ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE member_cycle_estimates FORCE ROW LEVEL SECURITY',
  `CREATE POLICY member_cycle_estimates_account ON member_cycle_estimates
     USING (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)
     WITH CHECK (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)`,

  `CREATE TABLE product_citations (
     id uuid PRIMARY KEY,
     product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
     chemical_key text NOT NULL CHECK (length(chemical_key) BETWEEN 1 AND 200),
     citation_class text NOT NULL CHECK (citation_class IN ('pubchem', 'pubmed', 'publication', 'community')),
     title text NOT NULL DEFAULT '',
     journal text,
     year integer,
     public_id text,
     fact text NOT NULL CHECK (length(fact) BETWEEN 1 AND 2000),
     pubchem_cid text,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'GRANT SELECT, INSERT ON product_citations TO app_operator',
  'GRANT SELECT ON product_citations TO app_customer, app_public',
  'ALTER TABLE product_citations ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY product_citations_operator ON product_citations TO app_operator USING (true) WITH CHECK (true)',
  `CREATE FUNCTION product_is_published(product uuid) RETURNS boolean
     LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
       SELECT EXISTS (
         SELECT 1 FROM products WHERE id = product AND lifecycle = 'published'
       )
     $$`,
  'GRANT EXECUTE ON FUNCTION product_is_published(uuid) TO app_customer, app_public',
  `CREATE POLICY product_citations_read ON product_citations FOR SELECT TO app_customer, app_public
     USING (product_is_published(product_id))`,

  `CREATE TABLE exercise_videos (
     exercise_id uuid PRIMARY KEY REFERENCES library_exercises (id) ON DELETE CASCADE,
     content_type text NOT NULL CHECK (content_type IN ('video/mp4', 'video/webm')),
     byte_length integer NOT NULL CHECK (byte_length > 0),
     sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
     body bytea NOT NULL,
     stored_at timestamptz NOT NULL DEFAULT now()
   )`,
  'GRANT SELECT ON exercise_videos TO app_customer, app_public',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON exercise_videos TO app_operator',
  'ALTER TABLE exercise_videos ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY exercise_videos_read ON exercise_videos FOR SELECT TO app_customer, app_public USING (true)',
  'CREATE POLICY exercise_videos_operator ON exercise_videos TO app_operator USING (true) WITH CHECK (true)',

  `CREATE TABLE member_posts (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     area text NOT NULL CHECK (area IN ('looksmaxxing', 'blog')),
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
     body text NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'GRANT SELECT, INSERT, DELETE ON member_posts TO app_customer',
  'ALTER TABLE member_posts ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE member_posts FORCE ROW LEVEL SECURITY',
  `CREATE POLICY member_posts_account ON member_posts
     USING (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)
     WITH CHECK (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)`,
  'CREATE POLICY member_posts_read ON member_posts FOR SELECT TO app_customer USING (true)',
  'CREATE POLICY member_posts_public_read ON member_posts FOR SELECT TO app_public USING (true)',
  'GRANT SELECT ON member_posts TO app_public',

  `CREATE FUNCTION training_public_rank()
   RETURNS TABLE (
     account_id uuid,
     display_name text,
     completed_sessions integer,
     reaction_count integer
   )
   LANGUAGE sql
   STABLE
   SECURITY DEFINER
   SET search_path = public
   AS $$
     SELECT a.id,
       COALESCE((
         SELECT m.name FROM members m
         WHERE m.account_id = a.id
         ORDER BY m.created_at
         LIMIT 1
       ), ''),
       (SELECT count(*)::int FROM training_sessions s
         WHERE s.account_id = a.id AND s.status = 'completed'),
       (SELECT count(*)::int FROM session_reactions r
         JOIN session_posts p ON p.id = r.post_id
         WHERE p.author_id = a.id)
     FROM accounts a
     WHERE (SELECT count(*) FROM training_sessions s
         WHERE s.account_id = a.id AND s.status = 'completed') > 0
        OR (SELECT count(*) FROM session_reactions r
         JOIN session_posts p ON p.id = r.post_id
         WHERE p.author_id = a.id) > 0
     ORDER BY 3 DESC, 4 DESC, a.id
   $$`,
  'GRANT EXECUTE ON FUNCTION training_public_rank() TO app_customer, app_public',
];

const undo = [
  'DROP FUNCTION IF EXISTS training_public_rank()',
  'DROP POLICY IF EXISTS member_posts_public_read ON member_posts',
  'DROP TABLE IF EXISTS member_posts',
  'DROP TABLE IF EXISTS exercise_videos',
  'DROP TABLE IF EXISTS product_citations',
  'DROP FUNCTION IF EXISTS product_is_published(uuid)',
  'DROP TABLE IF EXISTS member_cycle_estimates',
  'DROP TABLE IF EXISTS food_catalog_links',
  'ALTER TABLE foods DROP COLUMN IF EXISTS catalog_product_id',
  'ALTER TABLE protocols DROP CONSTRAINT IF EXISTS protocols_interval_required',
  'ALTER TABLE protocols DROP COLUMN IF EXISTS interval_days',
  'ALTER TABLE protocols DROP COLUMN IF EXISTS weekdays',
  'ALTER TABLE protocols DROP CONSTRAINT IF EXISTS protocols_weekday_required',
  `ALTER TABLE protocols ADD CONSTRAINT protocols_weekly_day
     CHECK (frequency IS DISTINCT FROM 'weekly' OR weekday IS NOT NULL)`,
  'ALTER TABLE protocols DROP CONSTRAINT IF EXISTS protocols_frequency_check',
  `ALTER TABLE protocols ADD CONSTRAINT protocols_frequency_check
     CHECK (frequency IN ('daily', 'weekly'))`,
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
