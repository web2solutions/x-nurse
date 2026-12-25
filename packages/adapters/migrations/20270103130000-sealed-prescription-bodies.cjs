// 025/NFR-004, decision 0040 (XNU-315): suggestion bodies are sealed by the application.
// SQL has no key, so this only adds the column. The API seals the older readable rows, and a
// later migration drops `body` once no row uses it. The partial index keeps that search cheap.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE prescription_suggestions
         ADD COLUMN body_sealed text,
         ALTER COLUMN body DROP NOT NULL,
         ADD CONSTRAINT prescription_suggestions_has_body
           CHECK (body IS NOT NULL OR body_sealed IS NOT NULL)`,
    );
    await context.sequelize.query(
      `CREATE INDEX prescription_suggestions_readable ON prescription_suggestions (created_at)
         WHERE body IS NOT NULL`,
    );
  },

  async down({ context }) {
    // A sealed body cannot return to the readable column, so its row goes with the column.
    await context.sequelize.query('DELETE FROM prescription_suggestions WHERE body IS NULL');
    await context.sequelize.query('DROP INDEX prescription_suggestions_readable');
    await context.sequelize.query(
      `ALTER TABLE prescription_suggestions
         DROP CONSTRAINT prescription_suggestions_has_body,
         DROP COLUMN body_sealed,
         ALTER COLUMN body SET NOT NULL`,
    );
  },
};
