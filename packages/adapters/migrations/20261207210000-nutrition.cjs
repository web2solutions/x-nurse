// Nutrition on Postgres (008/T-101, plan section 4): the shared food catalog with
// provenance (snapshot and working nutrients, confirmations, estimates, source ids,
// aliases), the member diary, nutrition settings, measurements, and the profile inputs
// the daily target reads.
//
// Member tables carry account_id with row-level security on current_setting('app.account_id'),
// forced so not even the table owner bypasses it. diary_entries widens to a group member
// while the member turned the owner share flag of 007/FR-011 on; nutrition_settings,
// measurements, and member_profiles never widen (008/FR-015). The catalog is readable by
// app_customer and app_public and writable only by app_operator; app_operator has no
// privilege at all on the member tables (008/AC-016.2), so the operator never opens a
// diary, a setting row, or a measurement.
//
// member_profiles holds the spec 001 profile inputs 008/FR-005 and FR-006 read
// (biological sex, birth day, height, activity). S3 landed without the profile slice;
// this table is the minimal slice nutrition needs and the later members/profile work
// (XNU-56, S4) extends or replaces it. Weight stays on 007's weight_records.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";
const groupScope = "NULLIF(current_setting('app.group_id', true), '')::uuid";

const foodCategories = `('Carnes', 'Laticínios', 'Grãos', 'Frutas', 'Vegetais', 'Leguminosas',
  'Oleaginosas', 'Óleos e Gorduras', 'Bebidas', 'Doces', 'Frutos do Mar', 'Outros',
  'Suplementos')`;

// Catalog child rows follow the parent food: readable while the food is not retired.
const withFood = (table) => `EXISTS (
  SELECT 1 FROM foods f WHERE f.id = ${table}.food_id AND NOT f.retired
)`;

const memberTables = [
  'nutrition_settings',
  'measurements',
  'member_profiles',
];

const statements = [
  // The profile inputs the target and the body-fat formulas read (008/FR-005, FR-006).
  `CREATE TABLE member_profiles (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     biological_sex text CHECK (biological_sex IN ('male', 'female', 'other')),
     birth_day date,
     height_cm numeric(6,2) CHECK (height_cm > 0 AND height_cm <= 300),
     activity text CHECK (activity IN ('sedentary', 'moderate', 'active', 'athlete'))
   )`,

  // The shared food catalog (008/FR-001, FR-013). A null nutrient stays null; a zero
  // stays zero; the snapshot keeps the imported number, including a negative one.
  `CREATE TABLE foods (
     id uuid PRIMARY KEY,
     name_pt text,
     name_en text,
     category text NOT NULL CHECK (category IN ${foodCategories}),
     retired boolean NOT NULL DEFAULT false,
     flags text[] NOT NULL DEFAULT '{}',
     serving_unit text CHECK (serving_unit IN ('g', 'scoop', 'unit')),
     serving_size_grams numeric(8,3) CHECK (serving_size_grams > 0),
     serving_marked_default boolean NOT NULL DEFAULT false,
     snapshot_serving_unit text,
     snapshot_serving_size_grams numeric(8,3),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE food_source_ids (
     source_id text PRIMARY KEY,
     food_id uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE
   )`,
  'CREATE INDEX food_source_ids_food ON food_source_ids (food_id)',
  `CREATE TABLE food_aliases (
     id uuid PRIMARY KEY,
     food_id uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200)
   )`,
  'CREATE INDEX food_aliases_food ON food_aliases (food_id)',
  `CREATE TABLE food_nutrients (
     food_id uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
     nutrient text NOT NULL,
     snapshot numeric,
     working numeric,
     PRIMARY KEY (food_id, nutrient)
   )`,
  `CREATE TABLE food_confirmations (
     food_id uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
     field text NOT NULL,
     confirmed_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (food_id, field)
   )`,
  // The operator estimate stays apart from snapshot and working until accepted
  // (008/FR-012).
  `CREATE TABLE nutrient_estimates (
     id uuid PRIMARY KEY,
     food_id uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
     nutrient text NOT NULL,
     value numeric NOT NULL,
     minimum numeric NOT NULL,
     maximum numeric NOT NULL,
     state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'accepted')),
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (food_id, nutrient)
   )`,

  // The diary: grams and the scaled nutrient snapshot taken at save time (008/FR-003).
  `CREATE TABLE diary_entries (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     food_id uuid NOT NULL REFERENCES foods (id),
     grams numeric(8,3) NOT NULL CHECK (grams > 0),
     nutrients jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX diary_entries_account ON diary_entries (account_id, local_day)',

  // Nutrition settings, one per member (008/FR-006, FR-007).
  `CREATE TABLE nutrition_settings (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     factor numeric(4,3) NOT NULL CHECK (factor > 0 AND factor <= 2.5),
     factor_edited boolean NOT NULL DEFAULT false,
     goal text NOT NULL CHECK (goal IN ('lose-fat', 'maintain', 'gain-muscle')),
     adjustment_kcal integer NOT NULL,
     protein_rate_per_kg numeric(4,2) NOT NULL CHECK (protein_rate_per_kg > 0),
     fat_share numeric(4,3) NOT NULL CHECK (fat_share >= 0 AND fat_share <= 1)
   )`,

  // One measurement row per member per local day (008/FR-009); empty fields stay empty.
  `CREATE TABLE measurements (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     waist_cm numeric(6,2) CHECK (waist_cm > 0 AND waist_cm <= 300),
     neck_cm numeric(6,2) CHECK (neck_cm > 0 AND neck_cm <= 300),
     hip_cm numeric(6,2) CHECK (hip_cm > 0 AND hip_cm <= 300),
     chest_mm numeric(5,1) CHECK (chest_mm > 0 AND chest_mm <= 100),
     midaxillary_mm numeric(5,1) CHECK (midaxillary_mm > 0 AND midaxillary_mm <= 100),
     triceps_mm numeric(5,1) CHECK (triceps_mm > 0 AND triceps_mm <= 100),
     subscapular_mm numeric(5,1) CHECK (subscapular_mm > 0 AND subscapular_mm <= 100),
     abdomen_mm numeric(5,1) CHECK (abdomen_mm > 0 AND abdomen_mm <= 100),
     suprailiac_mm numeric(5,1) CHECK (suprailiac_mm > 0 AND suprailiac_mm <= 100),
     thigh_mm numeric(5,1) CHECK (thigh_mm > 0 AND thigh_mm <= 100),
     manual_body_fat_percent numeric(4,1) CHECK (
       manual_body_fat_percent >= 0 AND manual_body_fat_percent <= 100),
     PRIMARY KEY (account_id, local_day)
   )`,

  // Grants: the catalog is read by members and the public pages, written by operators.
  'GRANT SELECT ON foods, food_source_ids, food_aliases, food_nutrients, food_confirmations, nutrient_estimates TO app_customer',
  'GRANT SELECT ON foods, food_source_ids, food_aliases, food_nutrients, food_confirmations, nutrient_estimates TO app_public',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON foods, food_source_ids, food_aliases, food_nutrients, food_confirmations, nutrient_estimates TO app_operator',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON diary_entries, nutrition_settings, measurements, member_profiles TO app_customer',

  // Row-level security: the catalog, operator sees every row including the retired ones.
  'ALTER TABLE foods ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY foods_operator ON foods TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY foods_read ON foods FOR SELECT TO app_customer, app_public USING (NOT retired)',
  'ALTER TABLE food_source_ids ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY food_source_ids_operator ON food_source_ids TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY food_source_ids_read ON food_source_ids FOR SELECT TO app_customer, app_public
     USING (${withFood('food_source_ids')})`,
  'ALTER TABLE food_aliases ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY food_aliases_operator ON food_aliases TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY food_aliases_read ON food_aliases FOR SELECT TO app_customer, app_public
     USING (${withFood('food_aliases')})`,
  'ALTER TABLE food_nutrients ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY food_nutrients_operator ON food_nutrients TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY food_nutrients_read ON food_nutrients FOR SELECT TO app_customer, app_public
     USING (${withFood('food_nutrients')})`,
  'ALTER TABLE food_confirmations ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY food_confirmations_operator ON food_confirmations TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY food_confirmations_read ON food_confirmations FOR SELECT TO app_customer, app_public
     USING (${withFood('food_confirmations')})`,
  'ALTER TABLE nutrient_estimates ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY nutrient_estimates_operator ON nutrient_estimates TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY nutrient_estimates_read ON nutrient_estimates FOR SELECT TO app_customer, app_public
     USING (${withFood('nutrient_estimates')})`,

  // Row-level security: member rows by account, forced so the table owner respects them.
  'ALTER TABLE diary_entries ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE diary_entries FORCE ROW LEVEL SECURITY',
  `CREATE POLICY diary_entries_account ON diary_entries TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  // The owner share path (008/FR-015): a group member reads the diary only while the
  // member's share flag of 007/FR-011 is on; the route still proves the caller owns the group.
  `CREATE POLICY diary_entries_shared ON diary_entries FOR SELECT TO app_customer
     USING (EXISTS (
       SELECT 1 FROM training_preferences tp
       JOIN accounts a ON a.id = tp.account_id
       WHERE tp.account_id = diary_entries.account_id
         AND tp.share_with_owner
         AND a.group_id = ${groupScope}
     ))`,
  ...memberTables.flatMap((table) => [
    `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
    `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
    `CREATE POLICY ${table}_account ON ${table} TO app_customer
       USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  ]),
];

const dropOrder = [
  'measurements',
  'nutrition_settings',
  'diary_entries',
  'nutrient_estimates',
  'food_confirmations',
  'food_nutrients',
  'food_aliases',
  'food_source_ids',
  'foods',
  'member_profiles',
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await dropOrder.reduce(async (previous, table) => {
      await previous;
      await context.sequelize.query(`DROP TABLE ${table}`);
    }, Promise.resolve());
  },
};
