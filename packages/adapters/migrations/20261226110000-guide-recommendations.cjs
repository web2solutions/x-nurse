// 005/FR-026: a clinical recommendation links to a stored scientific publication.
// The public role reads a recommendation only while its owner is published.

const statements = [
  `CREATE TABLE guide_recommendations (
     id uuid PRIMARY KEY,
     product_id uuid REFERENCES products (id) ON DELETE CASCADE,
     article_id uuid REFERENCES guide_articles (id) ON DELETE CASCADE,
     text_pt text NOT NULL CHECK (length(text_pt) BETWEEN 1 AND 2000),
     text_en text NOT NULL CHECK (length(text_en) BETWEEN 1 AND 2000),
     population_pt text NOT NULL CHECK (length(population_pt) BETWEEN 1 AND 500),
     population_en text NOT NULL CHECK (length(population_en) BETWEEN 1 AND 500),
     evidence_kind_pt text NOT NULL CHECK (length(evidence_kind_pt) BETWEEN 1 AND 500),
     evidence_kind_en text NOT NULL CHECK (length(evidence_kind_en) BETWEEN 1 AND 500),
     citation_id uuid REFERENCES product_citations (id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     CHECK (
       (product_id IS NOT NULL AND article_id IS NULL)
       OR (product_id IS NULL AND article_id IS NOT NULL)
     )
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON guide_recommendations TO app_operator',
  'GRANT SELECT ON guide_recommendations TO app_public',
  'ALTER TABLE guide_recommendations ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY guide_recommendations_operator ON guide_recommendations TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY guide_recommendations_public ON guide_recommendations FOR SELECT TO app_public
     USING (
       (product_id IS NOT NULL AND product_is_published(product_id))
       OR (
         article_id IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM guide_articles
           WHERE id = article_id AND state = 'published'
         )
       )
     )`,
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE IF EXISTS guide_recommendations');
  },
};
