// 008/T-123, T-124, 015/T-007, 017/T-006 and 023/T-021.
// The upgrade and all subsequent imports use the same transaction-scoped rules.
// Keep historical references (e.g. diary snapshots) on the original food ID.

const keto = require('../data/keto-food-sources.json');
const SourcedNutrientFill = require('../../../tools/seed/src/sourced-nutrient-fill.ts').default;
const ownRows = SourcedNutrientFill.load(require('../data/sourced-nutrient-fills-3.json'));

const foodIdentity = [
  // IDs, never product names, distinguish a legacy supplement from a food.
  'CREATE TABLE supplement_source_ids (source_id text PRIMARY KEY)',
  'GRANT SELECT ON supplement_source_ids TO app_public, app_customer, app_operator',
  'GRANT INSERT ON supplement_source_ids TO app_operator',
  'ALTER TABLE supplement_source_ids ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY supplement_source_read ON supplement_source_ids FOR SELECT TO app_public, app_customer, app_operator USING (true)',
  'CREATE POLICY supplement_source_write ON supplement_source_ids FOR INSERT TO app_operator WITH CHECK (true)',
  `ALTER TABLE foods
     ADD COLUMN glycemic_rank text CHECK (glycemic_rank IN ('table', 'study', 'community')),
     ADD COLUMN glycemic_publication text,
     ADD COLUMN glycemic_choices jsonb NOT NULL DEFAULT '[]',
     ADD COLUMN glycemic_hold boolean NOT NULL DEFAULT false`,
  `UPDATE foods SET glycemic_rank = 'table',
     glycemic_publication = substring(glycemic_source FROM ', ([0-9]{4}),')
     WHERE glycemic_index IS NOT NULL AND glycemic_source LIKE 'Atkinson et al., %'`,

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

  // An operator confirmation wins as a complete record, including its original rank.
  // An imprecise date is an interval. Overlapping intervals cannot break a tie.
  `CREATE FUNCTION resolve_food_index(target uuid, members uuid[], incoming jsonb)
     RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
     DECLARE choice record;
     BEGIN
       -- Existing manual confirmations can predate the imported source rows.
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

       WITH candidates AS (
         SELECT f.glycemic_index AS val, f.glycemic_source AS source, f.glycemic_rank AS rank,
                f.glycemic_publication AS published, c.food_id IS NOT NULL AS confirmed,
                c.confirmed_at, c.confirmed_by
           FROM foods f LEFT JOIN food_confirmations c
             ON c.food_id = f.id AND c.field = 'glycemicIndex'
          WHERE f.id = ANY(members) AND f.glycemic_index IS NOT NULL
         UNION ALL
         SELECT r.val, r.source, r.rank, r.published, false, NULL, NULL
           FROM jsonb_to_recordset(incoming)
              AS r(val numeric, source text, rank text, published text)
       ), preferred AS (
         SELECT *, CASE rank WHEN 'table' THEN 3 WHEN 'study' THEN 2 ELSE 1 END AS priority,
           CASE WHEN length(published) = 4 THEN published || '-01-01' ELSE published END AS start_on,
           CASE WHEN length(published) = 4 THEN published || '-12-31' ELSE published END AS end_on
         FROM candidates
         WHERE confirmed OR NOT EXISTS (SELECT 1 FROM candidates WHERE confirmed)
       ), contenders AS (
         SELECT * FROM preferred p WHERE confirmed OR (
           priority = (SELECT max(priority) FROM preferred)
           AND NOT EXISTS (SELECT 1 FROM preferred n WHERE n.priority = p.priority
                            AND n.start_on > p.end_on)
         )
       )
       SELECT *, (SELECT jsonb_agg(jsonb_build_object(
         'value', val, 'source', source, 'rank', rank, 'published', published
       )) FROM contenders) AS options, (SELECT count(DISTINCT val) > 1 FROM contenders)
         OR EXISTS (SELECT 1 FROM foods WHERE id = ANY(members) AND glycemic_hold) AS held
       INTO choice FROM contenders
       ORDER BY priority DESC, start_on DESC NULLS LAST, confirmed_at, source LIMIT 1;

       IF NOT FOUND THEN
         UPDATE foods SET glycemic_hold = true,
           glycemic_choices = coalesce((SELECT jsonb_agg(DISTINCT elem)
             FROM foods f CROSS JOIN LATERAL jsonb_array_elements(f.glycemic_choices) elem
             WHERE f.id = ANY(members)), '[]'::jsonb)
           WHERE id = target AND EXISTS (
             SELECT 1 FROM foods WHERE id = ANY(members) AND glycemic_hold
           );
         RETURN;
       END IF;
       UPDATE foods SET
         glycemic_index = CASE WHEN NOT choice.held THEN choice.val END,
         glycemic_rank = CASE WHEN NOT choice.held THEN choice.rank END,
         glycemic_publication = CASE WHEN NOT choice.held THEN choice.published END,
         glycemic_source = CASE WHEN NOT choice.held THEN choice.source END,
         glycemic_choices = CASE WHEN choice.held THEN coalesce((
           SELECT jsonb_agg(DISTINCT elem)
           FROM foods f CROSS JOIN LATERAL jsonb_array_elements(f.glycemic_choices) elem
           WHERE f.id = ANY(members)
         ), choice.options) ELSE '[]'::jsonb END,
         glycemic_hold = choice.held
       WHERE id = target;
       IF choice.held THEN
         DELETE FROM food_confirmations WHERE food_id = target AND field = 'glycemicIndex';
       ELSIF choice.confirmed THEN
         INSERT INTO food_confirmations (food_id, field, confirmed_by, confirmed_at)
         VALUES (target, 'glycemicIndex', choice.confirmed_by, choice.confirmed_at)
         ON CONFLICT (food_id, field) DO UPDATE SET confirmed_by = EXCLUDED.confirmed_by,
           confirmed_at = EXCLUDED.confirmed_at;
       END IF;
     END $$`,
  'REVOKE ALL ON FUNCTION resolve_food_index(uuid,uuid[],jsonb) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION resolve_food_index(uuid,uuid[],jsonb) TO app_operator',

  // Only imported, non-leftover foods participate. The oldest record retains
  // its address. An absent nutrient and a stored NULL have the same signature.
  `CREATE FUNCTION reconcile_food_twins()
     RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
     DECLARE twins record;
     DECLARE survivor uuid;
     DECLARE removed uuid[];
     BEGIN
       FOR twins IN
         WITH imported AS (
           SELECT f.id, f.created_at,
             trim(regexp_replace(lower(replace(f.name_pt, '-', ' ')), '[[:space:]]+', ' ', 'g')) AS name,
             f.flags
           FROM foods f
           WHERE NOT f.retired AND f.name_pt IS NOT NULL
             AND EXISTS (SELECT 1 FROM food_source_ids s WHERE s.food_id = f.id)
             AND NOT EXISTS (SELECT 1 FROM food_source_ids s
                              WHERE s.food_id = f.id AND (s.source_id LIKE 'api-i-%'
                                OR s.source_id IN (SELECT source_id FROM supplement_source_ids)))
         ), names AS (
           SELECT name FROM imported WHERE name <> ''
           GROUP BY name HAVING count(*) > 1 OR bool_or('duplicate-name' = ANY(flags))
         ), signatures AS (
           SELECT i.*, (SELECT jsonb_object_agg(n.nutrient, n.working) FROM food_nutrients n
                         WHERE n.food_id = i.id AND n.working IS NOT NULL) AS nutrients
           FROM imported i JOIN names USING (name)
         )
         SELECT array_agg(id ORDER BY created_at, id) AS ids,
                count(*) OVER (PARTITION BY name) > 1 AS ambiguous
         FROM signatures GROUP BY name, nutrients
       LOOP
         survivor := twins.ids[1];
         IF cardinality(twins.ids) > 1 THEN
           removed := twins.ids[2:];
           PERFORM resolve_food_index(survivor, twins.ids, '[]'::jsonb);
           INSERT INTO food_confirmations (food_id, field, confirmed_by, confirmed_at)
             SELECT DISTINCT ON (field) survivor, field, confirmed_by, confirmed_at
             FROM food_confirmations WHERE food_id = ANY(removed) AND field <> 'glycemicIndex'
             ORDER BY field, confirmed_at, food_id
             ON CONFLICT (food_id, field) DO NOTHING;
           INSERT INTO food_aliases (id, food_id, name)
             SELECT gen_random_uuid(), survivor, alias FROM (
               SELECT name_en AS alias FROM foods WHERE id = ANY(removed)
               UNION SELECT name FROM food_aliases WHERE food_id = ANY(removed)
               EXCEPT SELECT name_en FROM foods WHERE id = survivor
               EXCEPT SELECT name FROM food_aliases WHERE food_id = survivor
             ) all_names WHERE alias IS NOT NULL;
           UPDATE food_source_ids SET food_id = survivor WHERE food_id = ANY(removed);
           UPDATE foods SET retired = true WHERE id = ANY(removed);
         END IF;
         UPDATE foods SET flags = CASE WHEN twins.ambiguous
           THEN array_append(array_remove(flags, 'duplicate-name'), 'duplicate-name')
           ELSE array_remove(flags, 'duplicate-name') END
         WHERE id = survivor AND twins.ambiguous <> ('duplicate-name' = ANY(flags));
       END LOOP;
     END $$`,
  'REVOKE ALL ON FUNCTION reconcile_food_twins() FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION reconcile_food_twins() TO app_operator',
];

// Keep rejected provenance private. It still identifies fields that must stay
// empty on re-import, even when the original snapshot says zero.
const correctOwnRows = [
  `WITH copied AS (
     SELECT n.food_id, n.nutrient
     FROM food_nutrients n JOIN food_source_ids s ON s.food_id = n.food_id
     JOIN published_nutrients p ON p.source_id = s.source_id AND p.nutrient = n.nutrient
     WHERE p.closest AND p.value = n.working AND NOT EXISTS (
       SELECT 1 FROM published_nutrients own JOIN food_source_ids other
         ON own.source_id = other.source_id
       WHERE other.food_id = n.food_id AND own.nutrient = n.nutrient
         AND NOT own.closest AND own.value = n.working
     )
   ), cleared AS (
     UPDATE food_nutrients n SET working = NULL FROM copied c
       WHERE c.food_id = n.food_id AND c.nutrient = n.nutrient
       RETURNING n.food_id, n.nutrient
   )
   DELETE FROM food_confirmations c USING cleared
     WHERE c.food_id = cleared.food_id AND c.field = cleared.nutrient`,
  // Only the rejected attribution is replaced. A previously verified own row wins.
  `INSERT INTO published_nutrients (source_id, nutrient, value, source, reference, closest, note)
     SELECT "sourceId", nutrient, value, source, reference, false, NULL
     FROM jsonb_to_recordset(CAST(:ownRows AS jsonb)) AS r (
       "sourceId" text, nutrient text, value numeric, source text, reference text
     )
     ON CONFLICT (source_id, nutrient) DO UPDATE SET
       value = EXCLUDED.value, source = EXCLUDED.source, reference = EXCLUDED.reference,
       closest = false, note = NULL
     WHERE published_nutrients.closest`,
  `UPDATE food_nutrients n SET working = p.value
     FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
     WHERE s.food_id = n.food_id AND p.nutrient = n.nutrient AND NOT p.closest
       AND n.working IS NULL AND NOT EXISTS (
         SELECT 1 FROM food_confirmations c WHERE c.food_id = n.food_id AND c.field = n.nutrient
       )`,
  // Evaluate each batch source independently, never counting a second leaving
  // source as an owner. Manual foods and earlier saved meals are left intact.
  'CREATE TABLE ineligible_keto_sources (source_id text PRIMARY KEY)',
  'GRANT SELECT ON ineligible_keto_sources TO app_operator',
  'ALTER TABLE ineligible_keto_sources ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY ineligible_keto_read ON ineligible_keto_sources FOR SELECT TO app_operator USING (true)',
  `WITH batch AS (
     SELECT source_id, fat FROM jsonb_to_recordset(CAST(:batch AS jsonb))
         AS r(source_id text, fat boolean)
   ), eligibility AS (
     SELECT b.source_id, b.fat,
       max(p.value) FILTER (WHERE nutrient = 'carbohydrate') AS carb,
       max(p.value) FILTER (WHERE nutrient = 'fiber') AS fiber
     FROM batch b LEFT JOIN published_nutrients p ON b.source_id = p.source_id AND NOT p.closest
     GROUP BY b.source_id, b.fat
   )
   INSERT INTO ineligible_keto_sources (source_id)
   SELECT source_id FROM eligibility
       WHERE carb IS NULL OR fiber IS NULL OR carb - fiber > 10 OR (fat AND carb > 1)`,
  `CREATE FUNCTION detach_ineligible_keto_sources()
     RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
     WITH detached AS (
       DELETE FROM food_source_ids s USING ineligible_keto_sources l
        WHERE s.source_id = l.source_id RETURNING s.food_id
     )
     UPDATE foods SET retired = true
       WHERE id IN (SELECT food_id FROM detached) AND NOT EXISTS (
         SELECT 1 FROM food_source_ids s WHERE s.food_id = foods.id
           AND s.source_id NOT IN (SELECT source_id FROM ineligible_keto_sources)
       )
     $$`,
  'REVOKE ALL ON FUNCTION detach_ineligible_keto_sources() FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION detach_ineligible_keto_sources() TO app_operator',
  'SELECT detach_ineligible_keto_sources()',
  'SELECT reconcile_food_twins()',
];

module.exports = {
  async up({ context }) {
    const batch = keto.foods.map((food) => ({
      source_id: food.sourceId, fat: food.category === 'Óleos e Gorduras',
    }));
    await context.sequelize.transaction(async (transaction) => {
      await [...foodIdentity, ...correctOwnRows].reduce(async (previous, sql) => {
        await previous;
        await context.sequelize.query(sql, {
          transaction, replacements: { batch: JSON.stringify(batch), ownRows: JSON.stringify(ownRows) },
        });
      }, Promise.resolve());
    });
  },

  async down({ context }) {
    // Never reattach a rejected source, resurrect a retired food or forge an
    // operator confirmation. Reverting the schema preserves the corrected data.
    await context.sequelize.query('DROP FUNCTION detach_ineligible_keto_sources()');
    await context.sequelize.query('DROP TABLE ineligible_keto_sources');
    await context.sequelize.query('DROP TABLE supplement_source_ids');
    await context.sequelize.query('DROP FUNCTION reconcile_food_twins()');
    await context.sequelize.query('DROP TABLE food_index_sources');
    await context.sequelize.query('DROP FUNCTION resolve_food_index(uuid,uuid[],jsonb)');
    await context.sequelize.query(
      'ALTER TABLE foods DROP COLUMN glycemic_rank, DROP COLUMN glycemic_publication, DROP COLUMN glycemic_choices, DROP COLUMN glycemic_hold',
    );
  },
};
