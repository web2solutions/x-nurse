// Stacks (006/FR-024). A stack is not a product. It cites products by slug.
// app_public sees a published stack and, through the product policy, only a published member target.

const slug = "~ '^[a-z0-9]+(-[a-z0-9]+)*$'";

const statements = [
  `CREATE TABLE stacks (
     id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (slug ${slug}),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
     categories text[] NOT NULL DEFAULT '{}',
     risk text CHECK (risk IS NULL OR length(risk) BETWEEN 1 AND 40),
     summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 400),
     published boolean NOT NULL DEFAULT true,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE stack_phases (
     id uuid PRIMARY KEY,
     stack_id uuid NOT NULL REFERENCES stacks (id) ON DELETE CASCADE,
     position integer NOT NULL CHECK (position >= 0),
     label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
     week_from integer NOT NULL CHECK (week_from >= 1),
     week_to integer NOT NULL CHECK (week_to >= week_from),
     span text NOT NULL CHECK (span IN ('week', 'day')),
     UNIQUE (stack_id, position)
   )`,
  `CREATE TABLE stack_members (
     id uuid PRIMARY KEY,
     stack_id uuid NOT NULL REFERENCES stacks (id) ON DELETE CASCADE,
     position integer NOT NULL CHECK (position >= 0),
     compound_slug text NOT NULL CHECK (compound_slug ${slug}),
     compound_name text NOT NULL CHECK (length(compound_name) BETWEEN 1 AND 160),
     week_from integer CHECK (week_from IS NULL OR week_from >= 1),
     week_to integer,
     span text NOT NULL CHECK (span IN ('week', 'day')),
     dose_min numeric NOT NULL CHECK (dose_min >= 0),
     dose_max numeric NOT NULL CHECK (dose_max >= dose_min),
     unit text NOT NULL CHECK (length(unit) BETWEEN 1 AND 12),
     frequency text CHECK (frequency IS NULL OR length(frequency) BETWEEN 1 AND 120),
     note text CHECK (note IS NULL OR length(note) BETWEEN 1 AND 240),
     CHECK (week_from IS NULL AND week_to IS NULL OR week_to >= week_from),
     UNIQUE (stack_id, position)
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON stacks, stack_phases, stack_members TO app_operator',
  'GRANT SELECT ON stacks, stack_phases, stack_members TO app_public',
  'ALTER TABLE stacks ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE stack_phases ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE stack_members ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY stacks_operator ON stacks TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY stacks_public ON stacks FOR SELECT TO app_public USING (published)',
  'CREATE POLICY stack_phases_operator ON stack_phases TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY stack_phases_public ON stack_phases FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM stacks s WHERE s.id = stack_id AND s.published))`,
  'CREATE POLICY stack_members_operator ON stack_members TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY stack_members_public ON stack_members FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM stacks s WHERE s.id = stack_id AND s.published))`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE IF EXISTS stack_members');
    await context.sequelize.query('DROP TABLE IF EXISTS stack_phases');
    await context.sequelize.query('DROP TABLE IF EXISTS stacks');
  },
};
