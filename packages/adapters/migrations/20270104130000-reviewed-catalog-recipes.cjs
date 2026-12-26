// Spec 029 (T-021): a recipe that leaves the catalog file is marked, not deleted, so an old
// link still opens it. The person who reviewed a recipe and the day are kept with it.
// The steps keep their jsonb column: the reader accepts the text form and `{ text, minutes }`.

const statements = [
  'ALTER TABLE catalog_recipes ADD COLUMN retired boolean NOT NULL DEFAULT false',
  `ALTER TABLE catalog_recipes ADD COLUMN reviewed_by text
     CHECK (reviewed_by IS NULL OR length(btrim(reviewed_by)) BETWEEN 1 AND 120)`,
  'ALTER TABLE catalog_recipes ADD COLUMN reviewed_on date',
  `ALTER TABLE catalog_recipes ADD CONSTRAINT catalog_recipes_review
     CHECK ((reviewed_by IS NULL) = (reviewed_on IS NULL))`,
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query(
      'ALTER TABLE catalog_recipes DROP CONSTRAINT IF EXISTS catalog_recipes_review',
    );
    for (const column of ['reviewed_on', 'reviewed_by', 'retired']) {
      await context.sequelize.query(
        `ALTER TABLE catalog_recipes DROP COLUMN IF EXISTS ${column}`,
      );
    }
  },
};
