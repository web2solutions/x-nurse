// Spec 012 (012/T-001): the coming-soon modules' tables. Protocols gain the detail fields of
// FR-001; dose adjustments record FR-004; member weight records, progress photos, lab results,
// purchase orders, protocol links, calendar tokens, and sealed group files land behind the group
// row-level security policy of 20261208020000. The two token tables also get a public
// active-only SELECT policy so the public routes of FR-040/FR-041 resolve a token without a
// session; everything else they show is read group-scoped and filtered in the controller.

const groupPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_group ON ${table}
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
];

const publicActivePolicy = (table) => [
  `GRANT SELECT ON ${table} TO app_public`,
  `CREATE POLICY ${table}_public ON ${table} FOR SELECT TO app_public USING (active)`,
];

const statements = [
  `ALTER TABLE protocols
     ADD COLUMN description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
     ADD COLUMN notes text CHECK (char_length(notes) <= 4000),
     ADD COLUMN planned_end date`,

  `CREATE TABLE dose_adjustments (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     protocol_id uuid NOT NULL REFERENCES protocols (id) ON DELETE CASCADE,
     previous_dose_mg numeric CHECK (previous_dose_mg > 0),
     new_dose_mg numeric CHECK (new_dose_mg > 0),
     previous_frequency text,
     new_frequency text,
     reason text NOT NULL CHECK (reason IN
       ('titration_up', 'titration_down', 'side_effect', 'tolerance', 'optimization', 'manual')),
     note text CHECK (char_length(note) <= 1000),
     effective_on date NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX dose_adjustments_protocol ON dose_adjustments (protocol_id, created_at)',
  ...groupPolicy('dose_adjustments'),

  `CREATE TABLE group_files (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     kind text NOT NULL CHECK (kind IN ('lab_result', 'progress_photo')),
     content_type text NOT NULL CHECK (content_type IN
       ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
     size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
     sealed text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  ...groupPolicy('group_files'),

  `CREATE TABLE member_weights (
     group_id uuid NOT NULL REFERENCES groups (id),
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     weight_kg numeric(5,2) NOT NULL CHECK (weight_kg > 0 AND weight_kg <= 700),
     note text CHECK (char_length(note) <= 1000),
     updated_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (member_id, local_day)
   )`,
  ...groupPolicy('member_weights'),

  `CREATE TABLE progress_photos (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     angle text NOT NULL CHECK (angle IN ('front', 'side', 'back')),
     file_id uuid NOT NULL REFERENCES group_files (id) ON DELETE CASCADE,
     note text CHECK (char_length(note) <= 1000),
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (member_id, local_day, angle)
   )`,
  ...groupPolicy('progress_photos'),

  `CREATE TABLE lab_results (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     collected_on date NOT NULL,
     source text NOT NULL CHECK (source IN ('photo', 'pdf', 'typed')),
     file_id uuid REFERENCES group_files (id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX lab_results_member ON lab_results (member_id, collected_on)',
  ...groupPolicy('lab_results'),

  `CREATE TABLE lab_result_values (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     result_id uuid NOT NULL REFERENCES lab_results (id) ON DELETE CASCADE,
     position integer NOT NULL CHECK (position >= 0),
     analyte text NOT NULL CHECK (char_length(analyte) BETWEEN 1 AND 80),
     value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 1000),
     unit text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
     UNIQUE (result_id, position)
   )`,
  ...groupPolicy('lab_result_values'),

  `CREATE TABLE purchase_orders (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     ordered_on date NOT NULL,
     state text NOT NULL DEFAULT 'open'
       CHECK (state IN ('open', 'in_transit', 'received', 'cancelled')),
     notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX purchase_orders_group_day ON purchase_orders (group_id, ordered_on)',
  ...groupPolicy('purchase_orders'),

  `CREATE TABLE purchase_order_items (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     order_id uuid NOT NULL REFERENCES purchase_orders (id) ON DELETE CASCADE,
     position integer NOT NULL CHECK (position >= 0),
     product_id uuid REFERENCES products (id),
     product_name text NOT NULL CHECK (char_length(product_name) BETWEEN 1 AND 160),
     quantity numeric NOT NULL CHECK (quantity > 0 AND quantity <= 10000),
     content_mg numeric NOT NULL DEFAULT 0 CHECK (content_mg >= 0),
     cost_usd numeric NOT NULL CHECK (cost_usd >= 0 AND cost_usd <= 1000000),
     inventory_item_id uuid REFERENCES inventory_items (id),
     UNIQUE (order_id, position)
   )`,
  ...groupPolicy('purchase_order_items'),

  `ALTER TABLE inventory_items
     ADD COLUMN cost_usd numeric CHECK (cost_usd >= 0),
     ADD COLUMN order_item_id uuid REFERENCES purchase_order_items (id)`,

  `CREATE TABLE protocol_links (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     protocol_id uuid NOT NULL REFERENCES protocols (id) ON DELETE CASCADE,
     token text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 20 AND 120),
     active boolean NOT NULL DEFAULT true,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE UNIQUE INDEX protocol_links_one_active ON protocol_links (protocol_id) WHERE active',
  ...groupPolicy('protocol_links'),
  ...publicActivePolicy('protocol_links'),

  `CREATE TABLE calendar_tokens (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     token text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 20 AND 120),
     active boolean NOT NULL DEFAULT true,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE UNIQUE INDEX calendar_tokens_one_active ON calendar_tokens (group_id) WHERE active',
  ...groupPolicy('calendar_tokens'),
  ...publicActivePolicy('calendar_tokens'),
];

const undo = [
  'DROP TABLE calendar_tokens',
  'DROP TABLE protocol_links',
  'ALTER TABLE inventory_items DROP COLUMN order_item_id, DROP COLUMN cost_usd',
  'DROP TABLE purchase_order_items',
  'DROP TABLE purchase_orders',
  'DROP TABLE lab_result_values',
  'DROP TABLE lab_results',
  'DROP TABLE progress_photos',
  'DROP TABLE member_weights',
  'DROP TABLE group_files',
  'DROP TABLE dose_adjustments',
  `ALTER TABLE protocols DROP COLUMN planned_end, DROP COLUMN notes, DROP COLUMN description`,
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
