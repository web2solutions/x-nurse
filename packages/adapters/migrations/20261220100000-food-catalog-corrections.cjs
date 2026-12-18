// Spec 015 (XNU-187): food catalog corrections from a published table.
//
// - The values come from packages/adapters/data/food-corrections.json, built by hand-chosen
//   matches from USDA FoodData Central, SR Legacy, April 2018 (public domain). Each value names
//   its row; a row marked closest stands for a food the table does not list, with the reason.
// - published_nutrients is shared reference data, keyed by the stable source id of the catalog
//   import, like published_measures. The import reads it, so a later import keeps the values
//   (015/FR-007).
// - The working value of a food takes the published value, except a field an operator
//   confirmed. The snapshot keeps the imported number, which is what undo puts back.
// - USDA household portions join published_measures. They have no page, so the table gains a
//   reference column (015/FR-005, FR-006).

const corrections = require('../data/food-corrections.json');

const nutrients = corrections.foods.flatMap((food) => (
  Object.entries(food.values).map(([nutrient, entry]) => ({
    source_id: food.sourceId,
    nutrient,
    value: entry.value,
    reference: `FDC ${entry.fdcId}: ${entry.description}`,
    closest: entry.closest,
    note: entry.closest ? food.closest ?? `the row of ${entry.description}` : null,
  }))
));

const measures = corrections.foods.flatMap((food) => food.measures.map((measure) => ({
  source_id: food.sourceId,
  label: measure.label,
  grams: measure.grams,
  reference: `FDC ${food.fdcId}: ${measure.portion}`,
})));

const notConfirmed = `NOT EXISTS (SELECT 1 FROM food_confirmations c
       WHERE c.food_id = n.food_id AND c.field = n.nutrient)`;

const statements = [
  `CREATE TABLE published_nutrients (
     source_id text NOT NULL,
     nutrient text NOT NULL,
     value numeric NOT NULL CHECK (value >= 0),
     source text NOT NULL,
     reference text NOT NULL,
     closest boolean NOT NULL,
     note text,
     PRIMARY KEY (source_id, nutrient)
   )`,
  'GRANT SELECT ON published_nutrients TO app_customer, app_public, app_operator',
  'ALTER TABLE published_nutrients ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY published_nutrients_read ON published_nutrients FOR SELECT
     TO app_customer, app_public, app_operator USING (true)`,
  [`INSERT INTO published_nutrients (source_id, nutrient, value, source, reference, closest, note)
     SELECT source_id, nutrient, value, :source, reference, closest, note
     FROM json_to_recordset(CAST(:rows AS json)) AS r (
       source_id text, nutrient text, value numeric, reference text, closest boolean, note text
     )`, { rows: JSON.stringify(nutrients), source: corrections.source }],

  'ALTER TABLE published_measures ALTER COLUMN page DROP NOT NULL',
  'ALTER TABLE published_measures ADD COLUMN reference text',
  `ALTER TABLE published_measures ADD CONSTRAINT published_measures_cited
     CHECK (page IS NOT NULL OR reference IS NOT NULL)`,
  [`INSERT INTO published_measures (source_id, label, grams, source, page, reference)
     SELECT source_id, label, grams, :source, NULL, reference
     FROM json_to_recordset(CAST(:rows AS json)) AS r (
       source_id text, label text, grams numeric, reference text
     )
     ON CONFLICT (source_id, label) DO NOTHING`,
  { rows: JSON.stringify(measures), source: corrections.source }],

  // Foods already imported take the published values, except confirmed fields.
  `UPDATE food_nutrients n SET working = p.value
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE n.food_id = s.food_id AND n.nutrient = p.nutrient AND ${notConfirmed}`,
  `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
     SELECT DISTINCT ON (s.food_id, p.nutrient) s.food_id, p.nutrient, NULL, p.value
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE NOT EXISTS (SELECT 1 FROM food_nutrients n
       WHERE n.food_id = s.food_id AND n.nutrient = p.nutrient)
     ORDER BY s.food_id, p.nutrient, p.source_id`,
];

const undo = [
  // A row with no snapshot that still holds the published value came from the
  // published table. A row an operator wrote by hand holds another value and stays.
  `DELETE FROM food_nutrients n
     USING published_nutrients p, food_source_ids s
     WHERE s.source_id = p.source_id AND n.food_id = s.food_id
       AND n.nutrient = p.nutrient AND n.snapshot IS NULL AND n.working = p.value
       AND ${notConfirmed}`,
  `UPDATE food_nutrients n SET working = n.snapshot
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE n.food_id = s.food_id AND n.nutrient = p.nutrient AND n.working = p.value
       AND ${notConfirmed}`,
  'DELETE FROM published_measures WHERE page IS NULL',
  'ALTER TABLE published_measures DROP CONSTRAINT published_measures_cited',
  'ALTER TABLE published_measures DROP COLUMN reference',
  'ALTER TABLE published_measures ALTER COLUMN page SET NOT NULL',
  'DROP TABLE published_nutrients',
];

async function run(context, list) {
  await list.reduce(async (previous, statement) => {
    await previous;
    const [sql, replacements] = Array.isArray(statement) ? statement : [statement, undefined];
    await context.sequelize.query(sql, { replacements });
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
