// Injection sites with member ownership (001/FR-044, 001/§8 "Injection site"; decision 0019
// item 18; XNU-175). The eight initial sites belong to the system (member_id NULL) and are the
// same for everyone. A site a person adds belongs to that member, because site rotation follows
// one body. A dose confirmation may record the site it used on its usage log entry, so the
// rotation can suggest the next site of the sequence per substance (001/FR-022, AC-044.1).
//
// - member_id NULL names a system site; a member site keeps its owner and dies with the member
//   (ON DELETE CASCADE), the same lifetime the membership has.
// - The unique index scopes the code per owner: COALESCE gives the system sites the shared
//   owner id 00000000-0000-0000-0000-000000000000, which no member row can hold.
// - usage_logs.site_id stays NULL for entries that recorded no site (ad-hoc uses, batches,
//   assume-mode closes). It settles to NULL when a site row disappears, keeping the history.

const SYSTEM_OWNER = '00000000-0000-0000-0000-000000000000';

const initialSites = [
  ['00000000-0000-4000-8000-0000000000c1', 'abdomen-left', 'Abdômen esquerdo', 0],
  ['00000000-0000-4000-8000-0000000000c2', 'abdomen-right', 'Abdômen direito', 1],
  ['00000000-0000-4000-8000-0000000000c3', 'thigh-left', 'Coxa esquerda', 2],
  ['00000000-0000-4000-8000-0000000000c4', 'thigh-right', 'Coxa direita', 3],
  ['00000000-0000-4000-8000-0000000000c5', 'deltoid-left', 'Deltóide esquerdo', 4],
  ['00000000-0000-4000-8000-0000000000c6', 'deltoid-right', 'Deltóide direito', 5],
  ['00000000-0000-4000-8000-0000000000c7', 'glute-left', 'Glúteo esquerdo', 6],
  ['00000000-0000-4000-8000-0000000000c8', 'glute-right', 'Glúteo direito', 7],
];

const statements = [
  `CREATE TABLE injection_sites (
     id uuid PRIMARY KEY,
     code text NOT NULL,
     label text NOT NULL,
     member_id uuid REFERENCES members (id) ON DELETE CASCADE,
     position int NOT NULL,
     created_at timestamptz NOT NULL
   )`,
  `CREATE UNIQUE INDEX injection_sites_owner_code
     ON injection_sites (COALESCE(member_id, '${SYSTEM_OWNER}'::uuid), code)`,
  'GRANT SELECT, INSERT ON injection_sites TO app_customer',
  `ALTER TABLE usage_logs
     ADD COLUMN site_id uuid REFERENCES injection_sites (id) ON DELETE SET NULL`,
  ...initialSites.map(([id, code, label, position]) => (
    `INSERT INTO injection_sites (id, code, label, member_id, position, created_at)
       VALUES ('${id}', '${code}', '${label}', NULL, ${position}, '2026-12-16 00:00:00+00')`
  )),
];

const undo = [
  'ALTER TABLE usage_logs DROP COLUMN site_id',
  'DROP TABLE injection_sites',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
