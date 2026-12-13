// Bilingual product guide editor (003/FR-007, XNU-155): operator edits of every product guide
// text of the catalog model (006 §8) live in product_texts, so the kind check widens from the
// two original kinds (summary, description) to the full guide list. The refusal of a publish
// with a text in one language only keeps naming each missing text (005/FR-023, AC-007.1).

const guideKinds = [
  'summary',
  'description',
  'mechanism',
  'usageOverview',
  'usageProtocol',
  'dosingByObjective',
  'dosingProtocol',
  'titrationProtocol',
  'cycleInfo',
  'benefits',
  'risks',
  'contraindications',
  'timeline',
  'expectationTimeline',
  'applicationTechnique',
  'administrationSteps',
  'storageInstructions',
  'importantNotes',
  'combinations',
  'stacks',
  'faq',
  'reconstitutionSteps',
  'requiredMaterials',
  'drugInteractions',
  'foodTiming',
  'consensus',
];

const statements = [
  'ALTER TABLE product_texts DROP CONSTRAINT product_texts_kind_check',
  `ALTER TABLE product_texts ADD CONSTRAINT product_texts_kind_check CHECK (kind IN (${guideKinds
    .map((kind) => `'${kind}'`)
    .join(', ')}))`,
];

const undo = [
  'ALTER TABLE product_texts DROP CONSTRAINT product_texts_kind_check',
  "ALTER TABLE product_texts ADD CONSTRAINT product_texts_kind_check CHECK (kind IN ('summary', 'description'))",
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
