// Spec 023 (FR-017, decision 0050, XNU-329): a collateral is an entity, and a public source says
// which compound is tied to it and which item is studied or indicated for it. The rows are curated
// in the repository; the application only reads them. A path says that one collateral leads to
// another one, and an evidence row may also say what an item does not reach or must not meet.
// FR-022: an effect says where a collateral acts on the body, in men or in women, and how.
// FR-023: an effect that shows on the hair or on the skin says how it looks.
// FR-019: the point of a collateral on the drawn body of a man or of a woman is measured on the
// anatomical atlas and stored with the concepts of the Foundational Model of Anatomy of its organ; the published class of a
// product has its Portuguese name, and whether it names a plant, in a table and not in the site.

const systems = [
  'muscular', 'skeletal', 'cardiovascular', 'respiratory', 'digestive', 'urinary', 'nervous',
  'endocrine', 'reproductive',
].map((name) => `'${name}'`).join(', ');

const statements = [
  `CREATE TABLE body_places (
     slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
     name text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 80),
     system text CHECK (system IN (${systems}))
   )`,
  `CREATE TABLE body_place_points (
     place_slug text NOT NULL REFERENCES body_places (slug) ON DELETE CASCADE,
     sex text NOT NULL CHECK (sex IN ('men', 'women')),
     x numeric(5, 3) NOT NULL CHECK (x BETWEEN -1 AND 1),
     y numeric(5, 3) NOT NULL CHECK (y BETWEEN -2 AND 2),
     z numeric(5, 3) NOT NULL CHECK (z BETWEEN -1 AND 1),
     concepts text[] NOT NULL CHECK (cardinality(concepts) > 0),
     PRIMARY KEY (place_slug, sex)
   )`,
  `CREATE TABLE product_classes (
     name text PRIMARY KEY CHECK (char_length(name) BETWEEN 1 AND 160),
     label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 160),
     plant boolean NOT NULL
   )`,
  `CREATE TABLE collaterals (
     slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
     name text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 160),
     label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
     summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 200),
     care text CHECK (char_length(care) BETWEEN 1 AND 300),
     care_title text CHECK (char_length(care_title) BETWEEN 1 AND 300),
     care_url text CHECK (care_url LIKE 'https://%' AND char_length(care_url) <= 400),
     place text UNIQUE REFERENCES body_places (slug),
     position integer NOT NULL,
     CHECK ((care IS NULL) = (care_url IS NULL) AND (care IS NULL) = (care_title IS NULL))
   )`,
  `CREATE TABLE collateral_evidence (
     product_slug text NOT NULL,
     collateral_slug text NOT NULL REFERENCES collaterals (slug) ON DELETE CASCADE,
     role text NOT NULL CHECK (role IN ('cause', 'control', 'limit')),
     scope text NOT NULL CHECK (scope IN ('compound', 'class')),
     kind text NOT NULL
       CHECK (kind IN ('label', 'meta-analysis', 'trial', 'cohort', 'review', 'case-report', 'record')),
     statement text NOT NULL CHECK (char_length(statement) BETWEEN 1 AND 300),
     source_title text NOT NULL CHECK (char_length(source_title) BETWEEN 1 AND 300),
     source_url text NOT NULL CHECK (source_url LIKE 'https://%' AND char_length(source_url) <= 400),
     PRIMARY KEY (product_slug, collateral_slug, role, source_url)
   )`,
  `CREATE TABLE collateral_paths (
     cause_slug text NOT NULL REFERENCES collaterals (slug) ON DELETE CASCADE,
     effect_slug text NOT NULL REFERENCES collaterals (slug) ON DELETE CASCADE,
     statement text NOT NULL CHECK (char_length(statement) BETWEEN 1 AND 300),
     source_title text NOT NULL CHECK (char_length(source_title) BETWEEN 1 AND 300),
     source_url text NOT NULL CHECK (source_url LIKE 'https://%' AND char_length(source_url) <= 400),
     position integer NOT NULL,
     PRIMARY KEY (cause_slug, effect_slug),
     CHECK (cause_slug <> effect_slug)
   )`,
  `CREATE TABLE collateral_effects (
     collateral_slug text NOT NULL REFERENCES collaterals (slug) ON DELETE CASCADE,
     place_slug text NOT NULL REFERENCES body_places (slug),
     sex text NOT NULL CHECK (sex IN ('men', 'women', 'both')),
     what text NOT NULL CHECK (char_length(what) BETWEEN 1 AND 80),
     how text NOT NULL CHECK (char_length(how) BETWEEN 1 AND 200),
     look text CHECK (look IN ('hairline', 'crown', 'hair', 'spots')),
     source_title text NOT NULL CHECK (char_length(source_title) BETWEEN 1 AND 300),
     source_url text NOT NULL CHECK (source_url LIKE 'https://%' AND char_length(source_url) <= 400),
     position integer NOT NULL,
     PRIMARY KEY (collateral_slug, place_slug, sex)
   )`,
  `GRANT SELECT ON collaterals, collateral_evidence, collateral_paths, collateral_effects,
     body_places, body_place_points, product_classes TO app_public`,
  `GRANT SELECT, INSERT, UPDATE, DELETE
     ON collaterals, collateral_evidence, collateral_paths, collateral_effects, body_places,
     body_place_points, product_classes TO app_operator`,
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE collateral_effects');
    await context.sequelize.query('DROP TABLE collateral_paths');
    await context.sequelize.query('DROP TABLE collateral_evidence');
    await context.sequelize.query('DROP TABLE collaterals');
    await context.sequelize.query('DROP TABLE product_classes');
    await context.sequelize.query('DROP TABLE body_place_points');
    await context.sequelize.query('DROP TABLE body_places');
  },
};
