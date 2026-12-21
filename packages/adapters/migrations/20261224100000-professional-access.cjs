// Spec 021, delivery 3 (XNU-188): the professional account and the access a member gives it.
//
// - professional_accounts and professional_sessions belong to app_auth, like the operators. They
//   never hold nutrition data.
// - nutrition_grants is one invitation and the access it turns into. It copies the name and the
//   registration of the professional, so the history keeps them after that account is deleted.
// - nutrition_grant_reads is the history. The professional only inserts, the member only reads.
// - app_professional is the role of every read by a professional. It has SELECT on the five
//   sections and nothing else, and each policy asks professional_may_read for the grant in force
//   (021/FR-024, NFR-001).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";
const professionalScope = "NULLIF(current_setting('app.professional_id', true), '')::uuid";
const sections = "ARRAY['diary', 'body', 'plan', 'record', 'assessment']::text[]";

/** Each table a section opens, with the columns the professional can read. */
const opened = [
  ['diary', 'diary_entries', 'id, account_id, local_day, food_name, grams, nutrients, meal_slot, eaten_at, created_at'],
  ['diary', 'recorded_targets', 'account_id, effective_day, calories, protein_grams, carbohydrate_grams, fat_grams'],
  ['body', 'weight_records', 'account_id, local_day, weight_kg'],
  ['body', 'measurements', `account_id, local_day, waist_cm, neck_cm, hip_cm, chest_mm, midaxillary_mm,
     triceps_mm, subscapular_mm, abdomen_mm, suprailiac_mm, thigh_mm, manual_body_fat_percent`],
  ['plan', 'plan_items', 'id, account_id, local_day, meal_slot, position, food_name, grams'],
  ['plan', 'plan_outcomes', 'account_id, local_day, meal_slot, outcome'],
  ['record', 'day_check_ins', 'account_id, local_day, answers_sealed'],
  ['assessment', 'nutrition_assessments', 'account_id, answers_sealed, updated_on'],
];

const forced = (table) => [
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
];

const authOnly = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_auth`,
  ...forced(table),
  `CREATE POLICY ${table}_auth ON ${table} TO app_auth USING (true) WITH CHECK (true)`,
];

const inForce = `g.confirmed_at IS NOT NULL AND g.ended_at IS NULL AND g.expires_at > now()
         AND p.status = 'approved'`;

const statements = [
  `CREATE TABLE professional_accounts (
     id uuid PRIMARY KEY,
     email text NOT NULL UNIQUE CHECK (email = lower(email) AND position('@' in email) > 1),
     name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
     council text NOT NULL CHECK (char_length(council) BETWEEN 2 AND 20),
     region text NOT NULL CHECK (char_length(region) BETWEEN 1 AND 20),
     registration text NOT NULL CHECK (char_length(registration) BETWEEN 1 AND 30),
     status text NOT NULL DEFAULT 'pending'
       CHECK (status IN ('pending', 'approved', 'refused', 'suspended')),
     status_reason text CHECK (char_length(status_reason) <= 500),
     decided_by uuid REFERENCES operators (id) ON DELETE SET NULL,
     decided_at timestamptz,
     password_hash text,
     link_hash text UNIQUE,
     link_expires_at timestamptz,
     totp_secret_sealed text,
     totp_last_step bigint,
     pending_secret_sealed text,
     pending_ticket_hash text UNIQUE,
     pending_expires_at timestamptz,
     created_at timestamptz NOT NULL
   )`,
  ...authOnly('professional_accounts'),
  `CREATE TABLE professional_sessions (
     token_hash text PRIMARY KEY,
     professional_id uuid NOT NULL REFERENCES professional_accounts (id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL,
     last_used_at timestamptz NOT NULL,
     ended_at timestamptz
   )`,
  'CREATE INDEX professional_sessions_account ON professional_sessions (professional_id)',
  ...authOnly('professional_sessions'),

  `CREATE TABLE nutrition_grants (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     member_name text NOT NULL,
     sections text[] NOT NULL CHECK (cardinality(sections) > 0 AND sections <@ ${sections}),
     period_days integer NOT NULL CHECK (period_days IN (30, 90, 180)),
     token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
     created_at timestamptz NOT NULL DEFAULT now(),
     invite_expires_at timestamptz NOT NULL,
     professional_id uuid REFERENCES professional_accounts (id) ON DELETE SET NULL,
     professional_name text,
     council text,
     region text,
     registration text,
     accepted_at timestamptz,
     confirmed_at timestamptz,
     expires_at timestamptz,
     ended_at timestamptz,
     CHECK (accepted_at IS NULL OR professional_name IS NOT NULL),
     CHECK (confirmed_at IS NULL OR (accepted_at IS NOT NULL AND expires_at IS NOT NULL))
   )`,
  'CREATE INDEX nutrition_grants_account ON nutrition_grants (account_id, created_at)',
  'CREATE INDEX nutrition_grants_professional ON nutrition_grants (professional_id)',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON nutrition_grants TO app_customer',
  ...forced('nutrition_grants'),
  `CREATE POLICY nutrition_grants_account ON nutrition_grants TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  // Deleting a professional account ends its grants first (021, section 9).
  'GRANT SELECT (professional_id, ended_at), UPDATE (ended_at) ON nutrition_grants TO app_auth',
  'CREATE POLICY nutrition_grants_auth ON nutrition_grants TO app_auth USING (true) WITH CHECK (true)',

  `CREATE TABLE nutrition_grant_reads (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     grant_id uuid NOT NULL REFERENCES nutrition_grants (id) ON DELETE CASCADE,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     section text NOT NULL CHECK (section = ANY (${sections})),
     read_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX nutrition_grant_reads_account ON nutrition_grant_reads (account_id, read_at)',
  'CREATE INDEX nutrition_grant_reads_grant ON nutrition_grant_reads (grant_id)',
  'GRANT SELECT ON nutrition_grant_reads TO app_customer',
  ...forced('nutrition_grant_reads'),
  `CREATE POLICY nutrition_grant_reads_account ON nutrition_grant_reads FOR SELECT TO app_customer
     USING (account_id = ${accountScope})`,

  // Both functions run as their owner and look only at the professional of the transaction.
  `CREATE FUNCTION professional_may_read(grant_row uuid, owner uuid, wanted text) RETURNS boolean
     LANGUAGE sql STABLE SECURITY DEFINER
     SET search_path = public
     AS $$
       SELECT EXISTS (
         SELECT 1 FROM nutrition_grants g JOIN professional_accounts p ON p.id = g.professional_id
          WHERE p.id = ${professionalScope}
            AND (grant_row IS NULL OR g.id = grant_row)
            AND g.account_id = owner
            AND (wanted IS NULL OR wanted = ANY (g.sections))
            AND ${inForce}
       )
     $$`,
  'REVOKE ALL ON FUNCTION professional_may_read(uuid, uuid, text) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION professional_may_read(uuid, uuid, text) TO app_professional',
  `CREATE FUNCTION accept_nutrition_grant(hash text) RETURNS text
     LANGUAGE plpgsql VOLATILE SECURITY DEFINER
     SET search_path = public
     AS $$
     DECLARE
       professional professional_accounts%ROWTYPE;
     BEGIN
       SELECT * INTO professional FROM professional_accounts
        WHERE id = ${professionalScope} FOR SHARE;
       IF NOT FOUND OR professional.status <> 'approved' THEN
         RETURN 'not_approved';
       END IF;
       UPDATE nutrition_grants
          SET accepted_at = now(), professional_id = professional.id,
              professional_name = professional.name, council = professional.council,
              region = professional.region, registration = professional.registration
        WHERE token_hash = hash AND accepted_at IS NULL AND ended_at IS NULL
          AND invite_expires_at > now();
       IF NOT FOUND THEN
         RETURN 'invalid';
       END IF;
       RETURN 'accepted';
     END
     $$`,
  'REVOKE ALL ON FUNCTION accept_nutrition_grant(text) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION accept_nutrition_grant(text) TO app_professional',

  `GRANT SELECT (id, account_id, member_name, sections, professional_id, confirmed_at, expires_at)
     ON nutrition_grants TO app_professional`,
  `CREATE POLICY nutrition_grants_professional ON nutrition_grants FOR SELECT TO app_professional
     USING (professional_id = ${professionalScope} AND professional_may_read(id, account_id, NULL))`,
  'GRANT INSERT (grant_id, account_id, section) ON nutrition_grant_reads TO app_professional',
  `CREATE POLICY nutrition_grant_reads_professional ON nutrition_grant_reads
     FOR INSERT TO app_professional WITH CHECK (professional_may_read(grant_id, account_id, section))`,
  ...opened.flatMap(([section, table, columns]) => [
    `GRANT SELECT (${columns}) ON ${table} TO app_professional`,
    `CREATE POLICY ${table}_professional ON ${table} FOR SELECT TO app_professional
       USING (professional_may_read(NULL, account_id, '${section}'))`,
  ]),
];

const undo = [
  ...opened.flatMap(([, table, columns]) => [
    `DROP POLICY ${table}_professional ON ${table}`,
    `REVOKE SELECT (${columns}) ON ${table} FROM app_professional`,
  ]),
  'DROP TABLE nutrition_grant_reads',
  'DROP TABLE nutrition_grants',
  'DROP FUNCTION accept_nutrition_grant(text)',
  'DROP FUNCTION professional_may_read(uuid, uuid, text)',
  'DROP TABLE professional_sessions',
  'DROP TABLE professional_accounts',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    // Roles belong to the cluster, so another database on the server may already have it.
    const [rows] = await context.sequelize.query(
      "SELECT 1 FROM pg_roles WHERE rolname = 'app_professional'",
    );
    if (rows.length === 0) {
      await context.sequelize.query(
        'CREATE ROLE app_professional NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS',
      );
    }
    await context.sequelize.query('GRANT app_professional TO app_api WITH INHERIT FALSE');
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
