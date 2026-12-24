// Email change, group export, import runs, and product field provenance
// (002/FR-028, FR-029, FR-031; 003/FR-030, FR-031).

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'ALTER TABLE accounts ADD COLUMN IF NOT EXISTS pending_email text',
    );
    await context.sequelize.query(
      'ALTER TABLE account_tokens DROP CONSTRAINT IF EXISTS account_tokens_kind_check',
    );
    await context.sequelize.query(
      `ALTER TABLE account_tokens
         ADD CONSTRAINT account_tokens_kind_check
         CHECK (kind IN ('confirmation', 'recovery', 'email_change'))`,
    );
    await context.sequelize.query(
      `CREATE TABLE IF NOT EXISTS group_exports (
         id uuid PRIMARY KEY,
         group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
         account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
         token_hash text NOT NULL UNIQUE,
         payload jsonb NOT NULL,
         expires_at timestamptz NOT NULL,
         used_at timestamptz,
         created_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON group_exports TO app_customer',
    );
    await context.sequelize.query(
      'GRANT SELECT, UPDATE ON group_exports TO app_auth',
    );
    await context.sequelize.query('ALTER TABLE group_exports ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query(
      `CREATE POLICY group_exports_customer ON group_exports
         TO app_customer
         USING (group_id = current_setting('app.group_id', true)::uuid)
         WITH CHECK (group_id = current_setting('app.group_id', true)::uuid)`,
    );
    await context.sequelize.query(
      `CREATE POLICY group_exports_auth ON group_exports
         TO app_auth USING (true) WITH CHECK (true)`,
    );
    await context.sequelize.query(
      `CREATE TABLE IF NOT EXISTS catalog_import_runs (
         id uuid PRIMARY KEY,
         started_at timestamptz NOT NULL,
         finished_at timestamptz,
         status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
         created_count integer NOT NULL DEFAULT 0,
         updated_count integer NOT NULL DEFAULT 0,
         skipped_count integer NOT NULL DEFAULT 0,
         failed_count integer NOT NULL DEFAULT 0
       )`,
    );
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE ON catalog_import_runs TO app_operator',
    );
    await context.sequelize.query('ALTER TABLE catalog_import_runs ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query(
      `CREATE POLICY catalog_import_runs_operator ON catalog_import_runs
         TO app_operator USING (true) WITH CHECK (true)`,
    );
    await context.sequelize.query(
      `CREATE TABLE IF NOT EXISTS product_field_values (
         id uuid PRIMARY KEY,
         product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
         field text NOT NULL,
         value text NOT NULL,
         class text NOT NULL,
         source_key text NOT NULL,
         imported_at timestamptz NOT NULL,
         chosen boolean NOT NULL DEFAULT false,
         confirmed boolean NOT NULL DEFAULT false,
         UNIQUE (product_id, field, source_key)
       )`,
    );
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON product_field_values TO app_operator',
    );
    await context.sequelize.query('ALTER TABLE product_field_values ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query(
      `CREATE POLICY product_field_values_operator ON product_field_values
         TO app_operator USING (true) WITH CHECK (true)`,
    );
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE IF EXISTS product_field_values');
    await context.sequelize.query('DROP TABLE IF EXISTS catalog_import_runs');
    await context.sequelize.query('DROP TABLE IF EXISTS group_exports');
    await context.sequelize.query(
      'ALTER TABLE account_tokens DROP CONSTRAINT IF EXISTS account_tokens_kind_check',
    );
    await context.sequelize.query(
      `ALTER TABLE account_tokens
         ADD CONSTRAINT account_tokens_kind_check
         CHECK (kind IN ('confirmation', 'recovery'))`,
    );
    await context.sequelize.query('ALTER TABLE accounts DROP COLUMN IF EXISTS pending_email');
  },
};
