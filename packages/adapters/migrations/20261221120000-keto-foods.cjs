// Spec 017: ketogenic-cuisine foods from the same published table as 015.
//
// The 015 migration has already run on a database that has the catalog, so this batch
// cannot ride along inside that file. It writes the same published_nutrients and
// published_measures rows, keyed by usda-sr-legacy-<fdc id>, and a later import keeps
// them (015/FR-007, 017/FR-009). ON CONFLICT leaves a row that 015 already inserted.

const sources = require('../data/keto-food-sources.json');

const nutrients = sources.foods.flatMap((food) => (
  Object.entries(food.values).map(([nutrient, entry]) => ({
    source_id: food.sourceId,
    nutrient,
    value: entry.value,
    reference: `FDC ${entry.fdcId}: ${entry.description}`,
    closest: entry.closest,
    note: entry.closest ? food.closest : null,
  }))
));

const measures = sources.foods.flatMap((food) => food.measures.map((measure) => ({
  source_id: food.sourceId,
  label: measure.label,
  grams: measure.grams,
  reference: `FDC ${food.fdcId}: ${measure.portion}`,
})));

const ids = sources.foods.map((food) => ({ source_id: food.sourceId }));

const statements = [
  [`INSERT INTO published_nutrients (source_id, nutrient, value, source, reference, closest, note)
     SELECT source_id, nutrient, value, :source, reference, closest, note
     FROM json_to_recordset(CAST(:rows AS json)) AS r (
       source_id text, nutrient text, value numeric, reference text, closest boolean, note text
     )
     ON CONFLICT (source_id, nutrient) DO NOTHING`,
  { rows: JSON.stringify(nutrients), source: sources.source }],
  [`INSERT INTO published_measures (source_id, label, grams, source, page, reference)
     SELECT source_id, label, grams, :source, NULL, reference
     FROM json_to_recordset(CAST(:rows AS json)) AS r (
       source_id text, label text, grams numeric, reference text
     )
     ON CONFLICT (source_id, label) DO NOTHING`,
  { rows: JSON.stringify(measures), source: sources.source }],
];

const undo = [
  [`DELETE FROM published_measures WHERE source_id IN (
     SELECT source_id FROM json_to_recordset(CAST(:rows AS json)) AS r (source_id text)
   )`, { rows: JSON.stringify(ids) }],
  [`DELETE FROM published_nutrients WHERE source_id IN (
     SELECT source_id FROM json_to_recordset(CAST(:rows AS json)) AS r (source_id text)
   )`, { rows: JSON.stringify(ids) }],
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
