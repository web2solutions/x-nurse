// Spec 037 (T-003): the review of the catalog recipes. The member tables keep the version that
// members see. These tables hold every version, the state of each recipe, and each decision.
//
// - No table names catalog_recipes by a foreign key: a recipe that never could be published has
//   a review and no row there.
// - app_customer and app_public get no grant, so no member query reaches a note or a reviewer.
// - `versionOf` writes what packages/adapters/src/recipe-version.ts writes; a test compares them.

const { createHash } = require('node:crypto');

const states = "('waiting', 'reread', 'approved', 'correct', 'refused', 'retired')";
const news = 'recipe_versions, recipe_reviews, recipe_decisions, diet_menu_replacements';
const written = 'catalog_recipes, catalog_recipe_items, catalog_recipe_diets, diet_menus';

const statements = [
  `CREATE TABLE recipe_versions (
     id uuid PRIMARY KEY,
     recipe_id uuid NOT NULL,
     fingerprint text NOT NULL CHECK (length(fingerprint) = 64),
     content jsonb NOT NULL,
     written_by uuid REFERENCES operators (id),
     first_seen_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (recipe_id, fingerprint)
   )`,
  `CREATE TABLE recipe_reviews (
     recipe_id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 80),
     state text NOT NULL CHECK (state IN ${states}),
     version_id uuid NOT NULL REFERENCES recipe_versions (id),
     shown_version_id uuid REFERENCES recipe_versions (id),
     file_version_id uuid REFERENCES recipe_versions (id),
     file_review text CHECK (file_review IN ('one-by-one', 'bulk')),
     in_file boolean NOT NULL,
     notes jsonb NOT NULL DEFAULT '[]',
     revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
     CHECK (state NOT IN ('refused', 'retired') OR shown_version_id IS NULL)
   )`,
  `CREATE TABLE recipe_decisions (
     id uuid PRIMARY KEY,
     recipe_id uuid NOT NULL REFERENCES recipe_reviews (recipe_id),
     version_id uuid NOT NULL REFERENCES recipe_versions (id),
     decision text NOT NULL CHECK (decision IN ('approve', 'correct', 'refuse', 'undo')),
     note text CHECK (length(note) BETWEEN 3 AND 1000),
     operator_id uuid NOT NULL REFERENCES operators (id),
     decided_at timestamptz NOT NULL,
     revision integer NOT NULL,
     undoes uuid UNIQUE REFERENCES recipe_decisions (id),
     before jsonb NOT NULL,
     UNIQUE (recipe_id, revision),
     CHECK ((decision = 'undo') = (undoes IS NOT NULL)),
     CHECK (decision NOT IN ('correct', 'refuse') OR note IS NOT NULL)
   )`,
  `CREATE TABLE diet_menu_replacements (
     diet_slug text NOT NULL REFERENCES diet_pages (slug) ON DELETE CASCADE,
     day_kind text NOT NULL CHECK (day_kind IN ('training', 'rest')),
     occasion text NOT NULL,
     refused_recipe_id uuid NOT NULL REFERENCES catalog_recipes (id),
     recipe_id uuid NOT NULL REFERENCES catalog_recipes (id),
     PRIMARY KEY (diet_slug, day_kind, occasion)
   )`,
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${written} TO app_operator`,
  'GRANT SELECT ON diet_pages TO app_operator',
  'GRANT SELECT, INSERT ON recipe_versions, recipe_decisions TO app_operator',
  'GRANT SELECT, INSERT, UPDATE ON recipe_reviews TO app_operator',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON diet_menu_replacements TO app_operator',
];

const stepOf = (step) => (typeof step === 'string'
  ? { text: step, minutes: null }
  : { text: step.text, minutes: step.minutes ?? null });

function versionOf(recipeId, content) {
  const fingerprint = createHash('sha256').update(JSON.stringify([
    content.name, content.occasion, content.yieldPortions, content.diets, content.phase,
    content.items.map(({ foodName, grams }) => [foodName, grams]),
    content.steps.map(({ text, minutes }) => [text, minutes]),
  ])).digest('hex');
  const hex = createHash('sha256').update(`${recipeId} ${fingerprint}`).digest('hex');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  return { id, fingerprint };
}

async function fill(sequelize) {
  const [recipes] = await sequelize.query(
    `SELECT r.id, r.slug, r.name, r.occasion, r.yield_portions::float8 AS yield, r.phase, r.retired,
            r.reviewed_by IS NOT NULL AS reviewed, r.steps::text AS steps,
            (SELECT COALESCE(json_agg(d.diet_slug ORDER BY d.diet_slug), '[]')::text
             FROM catalog_recipe_diets d WHERE d.recipe_id = r.id) AS diets,
            (SELECT COALESCE(json_agg(json_build_object(
               'foodName', i.food_name, 'grams', i.grams::float8) ORDER BY i.position), '[]')::text
             FROM catalog_recipe_items i WHERE i.recipe_id = r.id) AS items
     FROM catalog_recipes r`,
  );
  for (const row of recipes) {
    const content = {
      name: row.name,
      occasion: row.occasion,
      yieldPortions: Number(row.yield),
      diets: JSON.parse(row.diets).sort(),
      phase: row.phase,
      items: JSON.parse(row.items),
      steps: JSON.parse(row.steps).map(stepOf),
    };
    const { id, fingerprint } = versionOf(row.id, content);
    const listed = row.reviewed ? 'reread' : 'waiting';
    const replacements = {
      id,
      fingerprint,
      recipe: row.id,
      slug: row.slug,
      content: JSON.stringify(content),
      state: row.retired ? 'retired' : listed,
      shown: row.retired ? null : id,
      inFile: !row.retired,
    };
    await sequelize.query(
      `INSERT INTO recipe_versions (id, recipe_id, fingerprint, content)
       VALUES (:id, :recipe, :fingerprint, CAST(:content AS jsonb))`,
      { replacements },
    );
    await sequelize.query(
      `INSERT INTO recipe_reviews
         (recipe_id, slug, state, version_id, shown_version_id, file_version_id, in_file)
       VALUES (:recipe, :slug, :state, :id, CAST(:shown AS uuid), :id, :inFile)`,
      { replacements },
    );
  }
}

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
    await fill(context.sequelize);
  },

  /** The code before this migration works beside the tables, so they go only when empty of work. */
  async down({ context }) {
    const [[{ kept }]] = await context.sequelize.query(
      `SELECT EXISTS (SELECT 1 FROM recipe_decisions)
           OR EXISTS (SELECT 1 FROM recipe_versions WHERE written_by IS NOT NULL) AS kept`,
    );
    if (kept) {
      throw new Error('Operators already reviewed recipes. Keep these tables, or back them up and empty them first.');
    }
    await context.sequelize.query(`REVOKE ALL ON ${written}, diet_pages FROM app_operator`);
    for (const table of news.split(', ').reverse()) {
      await context.sequelize.query(`DROP TABLE ${table}`);
    }
  },
};
