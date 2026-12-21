// 005/FR-026 (XNU-263): the public read uses the recommendation set captured with the
// owner's publication. A later draft stays on the working copy until the next publish.
// Restore copies that captured set back into the working copy.

const statements = [
  `CREATE TABLE guide_recommendation_sets (
     owner_kind text NOT NULL CHECK (owner_kind IN ('product', 'article')),
     owner_id uuid NOT NULL,
     version integer NOT NULL CHECK (version > 0),
     PRIMARY KEY (owner_kind, owner_id, version)
   )`,
  `CREATE TABLE guide_recommendation_publications (
     owner_kind text NOT NULL,
     owner_id uuid NOT NULL,
     version integer NOT NULL,
     recommendation_id uuid NOT NULL,
     text_pt text NOT NULL,
     text_en text NOT NULL,
     population_pt text NOT NULL,
     population_en text NOT NULL,
     evidence_kind_pt text NOT NULL,
     evidence_kind_en text NOT NULL,
     citation_id uuid,
     citation_class text,
     title text,
     journal text,
     year integer,
     public_id text,
     position integer NOT NULL,
     PRIMARY KEY (owner_kind, owner_id, version, recommendation_id),
     FOREIGN KEY (owner_kind, owner_id, version)
       REFERENCES guide_recommendation_sets (owner_kind, owner_id, version)
       ON DELETE CASCADE
   )`,
  'GRANT SELECT, INSERT, DELETE ON guide_recommendation_sets TO app_operator',
  'GRANT SELECT, INSERT, DELETE ON guide_recommendation_publications TO app_operator',
  'GRANT SELECT ON guide_recommendation_sets TO app_public',
  'GRANT SELECT ON guide_recommendation_publications TO app_public',
  'ALTER TABLE guide_recommendation_sets ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE guide_recommendation_publications ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY guide_recommendation_sets_operator ON guide_recommendation_sets
     TO app_operator USING (true) WITH CHECK (true)`,
  `CREATE POLICY guide_recommendation_publications_operator ON guide_recommendation_publications
     TO app_operator USING (true) WITH CHECK (true)`,
  `CREATE POLICY guide_recommendation_sets_public ON guide_recommendation_sets
     FOR SELECT TO app_public
     USING (
       (owner_kind = 'product' AND product_is_published(owner_id))
       OR (
         owner_kind = 'article'
         AND EXISTS (
           SELECT 1 FROM guide_articles
           WHERE id = owner_id AND state = 'published'
         )
       )
     )`,
  `CREATE POLICY guide_recommendation_publications_public ON guide_recommendation_publications
     FOR SELECT TO app_public
     USING (
       (owner_kind = 'product' AND product_is_published(owner_id))
       OR (
         owner_kind = 'article'
         AND EXISTS (
           SELECT 1 FROM guide_articles
           WHERE id = owner_id AND state = 'published'
         )
       )
     )`,
  'REVOKE SELECT ON guide_recommendations FROM app_public',
  'DROP POLICY IF EXISTS guide_recommendations_public ON guide_recommendations',
];

const undo = [
  `CREATE POLICY guide_recommendations_public ON guide_recommendations FOR SELECT TO app_public
     USING (
       published = true
       AND (
         (product_id IS NOT NULL AND product_is_published(product_id))
         OR (
           article_id IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM guide_articles
             WHERE id = article_id AND state = 'published'
           )
         )
       )
     )`,
  'GRANT SELECT ON guide_recommendations TO app_public',
  'DROP TABLE IF EXISTS guide_recommendation_publications',
  'DROP TABLE IF EXISTS guide_recommendation_sets',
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
