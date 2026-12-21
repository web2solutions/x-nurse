// Spec 023: the operator marks a control stack and stores a harm-control context.
// The patient releases a record for one attendance. No context row is seeded.

const statements = [
  'ALTER TABLE attendances ADD COLUMN record_released boolean NOT NULL DEFAULT false',
  `CREATE TABLE harm_control_contexts (
     id uuid PRIMARY KEY,
     product_slug text NOT NULL,
     collateral text NOT NULL CHECK (char_length(collateral) BETWEEN 1 AND 160),
     cycle text CHECK (cycle IS NULL OR char_length(cycle) BETWEEN 1 AND 160),
     complaint text CHECK (complaint IS NULL OR char_length(complaint) BETWEEN 1 AND 160),
     sex text CHECK (sex IS NULL OR sex IN ('female', 'male')),
     mitigation text CHECK (mitigation IS NULL OR char_length(mitigation) BETWEEN 1 AND 400),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'GRANT SELECT ON harm_control_contexts TO app_public',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON harm_control_contexts TO app_operator',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE harm_control_contexts');
    await context.sequelize.query('ALTER TABLE attendances DROP COLUMN record_released');
  },
};
