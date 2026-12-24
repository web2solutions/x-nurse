// Spec 008/017 sourced catalog fill: publish a nutrient that a later accepted
// table declared for the same food and the same preparation, and that the
// snapshot had left empty. The snapshot file stays the imported number.
// Closest rows stay out. Collagen stays empty.
// Undo restores only the keys in this file, so an earlier later-table fill stays.
// A later import keeps the published value (015/FR-007).
// Migrate refuses the file unless SourcedNutrientFill.load accepts it.

const SourcedNutrientFill = require('../../../tools/seed/src/sourced-nutrient-fill.ts').default;

const fills = {
  fills: SourcedNutrientFill.load(require('../data/sourced-nutrient-fills-2.json')),
};

const nutrients = fills.fills.map((entry) => ({
  source_id: entry.sourceId,
  nutrient: entry.nutrient,
  value: entry.value,
  source: entry.source,
  reference: entry.reference,
  closest: entry.closest,
}));

const notConfirmed = `NOT EXISTS (SELECT 1 FROM food_confirmations c
       WHERE c.food_id = n.food_id AND c.field = n.nutrient)`;

const thisFill = `EXISTS (
         SELECT 1 FROM json_to_recordset(CAST(:rows AS json)) AS r (
           source_id text, nutrient text
         )
         WHERE r.source_id = p.source_id AND r.nutrient = p.nutrient
       )`;

const statements = [
  [`INSERT INTO published_nutrients (source_id, nutrient, value, source, reference, closest, note)
     SELECT source_id, nutrient, value, source, reference, closest, NULL
     FROM json_to_recordset(CAST(:rows AS json)) AS r (
       source_id text, nutrient text, value numeric, source text, reference text, closest boolean
     )
     ON CONFLICT (source_id, nutrient) DO NOTHING`,
  { rows: JSON.stringify(nutrients) }],
  [`UPDATE food_nutrients n SET working = p.value
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE n.food_id = s.food_id AND n.nutrient = p.nutrient AND ${notConfirmed}
       AND n.snapshot IS NULL
       AND ${thisFill}`,
  { rows: JSON.stringify(nutrients) }],
  [`INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
     SELECT DISTINCT ON (s.food_id, p.nutrient) s.food_id, p.nutrient, NULL, p.value
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE NOT EXISTS (SELECT 1 FROM food_nutrients n
       WHERE n.food_id = s.food_id AND n.nutrient = p.nutrient)
       AND ${thisFill}
     ORDER BY s.food_id, p.nutrient, p.source_id`,
  { rows: JSON.stringify(nutrients) }],
];

const undo = [
  [`DELETE FROM food_nutrients n
     USING published_nutrients p, food_source_ids s
     WHERE s.source_id = p.source_id AND n.food_id = s.food_id
       AND n.nutrient = p.nutrient AND n.snapshot IS NULL AND n.working = p.value
       AND ${thisFill}
       AND ${notConfirmed}`,
  { rows: JSON.stringify(nutrients) }],
  [`UPDATE food_nutrients n SET working = n.snapshot
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE n.food_id = s.food_id AND n.nutrient = p.nutrient AND n.working = p.value
       AND ${thisFill}
       AND ${notConfirmed}`,
  { rows: JSON.stringify(nutrients) }],
  [`DELETE FROM published_nutrients p
     WHERE ${thisFill}`,
  { rows: JSON.stringify(nutrients) }],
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
