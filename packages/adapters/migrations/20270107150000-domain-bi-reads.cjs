// 009/FR-020. Domain BI reads aggregate household use of catalog records.
// The operator receives stock columns and aggregate functions only.
// Diary rows, sessions, account, house, grams, load, and dose values stay ungranted.

const grants = [
  'GRANT SELECT (product_id) ON inventory_items TO app_operator',
  'GRANT SELECT (product_id) ON protocols TO app_operator',
  `CREATE OR REPLACE FUNCTION bi_nutrition_totals()
     RETURNS TABLE(records integer, accounts integer, days integer)
     LANGUAGE sql
     STABLE
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$
       SELECT count(d.id)::int, count(DISTINCT d.account_id)::int, count(DISTINCT d.local_day)::int
       FROM public.diary_entries d
     $$`,
  `CREATE OR REPLACE FUNCTION bi_nutrition_foods()
     RETURNS TABLE(id uuid, records integer)
     LANGUAGE sql
     STABLE
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$
       SELECT d.food_id, count(d.id)::int
       FROM public.diary_entries d
       WHERE d.food_id IS NOT NULL
       GROUP BY d.food_id
       ORDER BY count(d.id) DESC, d.food_id
     $$`,
  `CREATE OR REPLACE FUNCTION bi_sports_totals()
     RETURNS TABLE(completed integer, routines integer, programs integer, sets integer)
     LANGUAGE sql
     STABLE
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$
       SELECT
         (SELECT count(id)::int FROM public.training_sessions WHERE status = 'completed'),
         (SELECT count(id)::int FROM public.routines),
         (SELECT count(id)::int FROM public.routine_activations),
         (SELECT count(session_id)::int FROM public.training_sets)
     $$`,
  `CREATE OR REPLACE FUNCTION bi_sports_exercises()
     RETURNS TABLE(name text, sets integer)
     LANGUAGE sql
     STABLE
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$
       SELECT s.exercise_name, count(s.session_id)::int
       FROM public.training_sets s
       JOIN public.training_sessions sess ON sess.id = s.session_id
       WHERE sess.status = 'completed'
       GROUP BY s.exercise_name
       ORDER BY count(s.session_id) DESC, s.exercise_name
     $$`,
  `CREATE OR REPLACE FUNCTION bi_peptide_reconstitutions()
     RETURNS integer
     LANGUAGE sql
     STABLE
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$
       SELECT count(u.id)::int
       FROM public.usage_logs u
       JOIN public.inventory_items i ON i.id = u.item_id
       JOIN public.products p ON p.id = i.product_id
       WHERE p.type = 'peptide' AND u.kind = 'reconstitution'
     $$`,
  'REVOKE ALL ON FUNCTION bi_nutrition_totals() FROM PUBLIC',
  'REVOKE ALL ON FUNCTION bi_nutrition_foods() FROM PUBLIC',
  'REVOKE ALL ON FUNCTION bi_sports_totals() FROM PUBLIC',
  'REVOKE ALL ON FUNCTION bi_sports_exercises() FROM PUBLIC',
  'REVOKE ALL ON FUNCTION bi_peptide_reconstitutions() FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION bi_nutrition_totals() TO app_operator',
  'GRANT EXECUTE ON FUNCTION bi_nutrition_foods() TO app_operator',
  'GRANT EXECUTE ON FUNCTION bi_sports_totals() TO app_operator',
  'GRANT EXECUTE ON FUNCTION bi_sports_exercises() TO app_operator',
  'GRANT EXECUTE ON FUNCTION bi_peptide_reconstitutions() TO app_operator',
];

const drops = [
  'REVOKE EXECUTE ON FUNCTION bi_peptide_reconstitutions() FROM app_operator',
  'REVOKE EXECUTE ON FUNCTION bi_sports_exercises() FROM app_operator',
  'REVOKE EXECUTE ON FUNCTION bi_sports_totals() FROM app_operator',
  'REVOKE EXECUTE ON FUNCTION bi_nutrition_foods() FROM app_operator',
  'REVOKE EXECUTE ON FUNCTION bi_nutrition_totals() FROM app_operator',
  'DROP FUNCTION IF EXISTS bi_peptide_reconstitutions()',
  'DROP FUNCTION IF EXISTS bi_sports_exercises()',
  'DROP FUNCTION IF EXISTS bi_sports_totals()',
  'DROP FUNCTION IF EXISTS bi_nutrition_foods()',
  'DROP FUNCTION IF EXISTS bi_nutrition_totals()',
  'REVOKE SELECT (product_id) ON protocols FROM app_operator',
  'REVOKE SELECT (product_id) ON inventory_items FROM app_operator',
];

module.exports = {
  async up({ context }) {
    await grants.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
  async down({ context }) {
    await drops.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
