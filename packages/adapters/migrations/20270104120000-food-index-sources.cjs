// 003/FR-031 and 008/T-124. Extend the existing resolver without changing
// the ordering and hold rules in the original food-identity migration.
const createHistory = [
  // 003/FR-031. The public working value is separate from its private history.
  // A legacy citation without a known import time must not acquire a fabricated date.
  `CREATE TABLE food_index_sources (
     source_key uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     food_id uuid NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
     value numeric NOT NULL,
     rank text NOT NULL CHECK (rank IN ('table', 'study', 'community')),
     source text,
     published text,
     imported_at timestamptz,
     UNIQUE NULLS NOT DISTINCT (food_id, value, rank, source, published)
   )`,
  'REVOKE ALL ON food_index_sources FROM PUBLIC, app_public, app_customer',
  'GRANT SELECT, INSERT, DELETE ON food_index_sources TO app_operator',
  'ALTER TABLE food_index_sources ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY food_index_sources_operator ON food_index_sources
     TO app_operator USING (true) WITH CHECK (true)`,
  `INSERT INTO food_index_sources (food_id, value, rank, source, published)
   SELECT id, glycemic_index, glycemic_rank, glycemic_source, glycemic_publication
   FROM foods WHERE glycemic_index IS NOT NULL AND glycemic_rank IS NOT NULL`,
  `INSERT INTO food_index_sources (food_id, value, rank, source, published)
   SELECT f.id, r.value, r.rank, r.source, r.published
   FROM foods f CROSS JOIN LATERAL jsonb_to_recordset(f.glycemic_choices)
     AS r(value numeric, rank text, source text, published text)
   WHERE r.rank IS NOT NULL AND r.value IS NOT NULL
   ON CONFLICT DO NOTHING`,
  'ALTER FUNCTION resolve_food_index(uuid,uuid[],jsonb) RENAME TO resolve_food_index_value',
  `CREATE FUNCTION resolve_food_index(target uuid, members uuid[], incoming jsonb)
     RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
     BEGIN
       -- Preserve older working values introduced outside the import.
       INSERT INTO food_index_sources (food_id, value, rank, source, published)
       SELECT id, glycemic_index, glycemic_rank, glycemic_source, glycemic_publication
       FROM foods WHERE id = ANY(members) AND glycemic_index IS NOT NULL AND glycemic_rank IS NOT NULL
       ON CONFLICT DO NOTHING;
       -- Keep keys when exact twins collapse. The survivor wins on exact replay.
       IF cardinality(members) > 1 THEN
         WITH moved AS (
           DELETE FROM food_index_sources WHERE food_id = ANY(members) AND food_id <> target
           RETURNING source_key, value, rank, source, published, imported_at
         )
         INSERT INTO food_index_sources (source_key, food_id, value, rank, source, published, imported_at)
         SELECT source_key, target, value, rank, source, published, imported_at
         FROM moved ORDER BY imported_at NULLS LAST, source_key
         ON CONFLICT DO NOTHING;
       END IF;
       INSERT INTO food_index_sources (food_id, value, rank, source, published, imported_at)
       SELECT target, val, rank, source, published, transaction_timestamp()
       FROM jsonb_to_recordset(incoming) AS r(val numeric, source text, rank text, published text)
       ON CONFLICT DO NOTHING;
       PERFORM resolve_food_index_value(target, members, incoming);
     END $$`,
  'REVOKE ALL ON FUNCTION resolve_food_index(uuid,uuid[],jsonb) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION resolve_food_index(uuid,uuid[],jsonb) TO app_operator',
];

const removeHistory = [
  'DROP FUNCTION resolve_food_index(uuid,uuid[],jsonb)',
  'ALTER FUNCTION resolve_food_index_value(uuid,uuid[],jsonb) RENAME TO resolve_food_index',
  'DROP TABLE food_index_sources',
];

async function applyStatements(context, statements) {
  await context.sequelize.transaction(async (transaction) => {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql, { transaction });
    }, Promise.resolve());
  });
}

module.exports = {
  up: ({ context }) => applyStatements(context, createHistory),
  down: ({ context }) => applyStatements(context, removeHistory),
};
