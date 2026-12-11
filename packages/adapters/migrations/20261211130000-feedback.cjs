// Customer feedback (001 "Feedback" entity; 003/FR-015, AC-015.1). A signed-in customer sends
// stars, a category, a message, and whether support may reply; support reads it, moves it to
// read, resolved, or archived, and adds notes.
//
// - The contact e-mail is never copied: the backoffice joins the account's current e-mail when
//   the person allowed contact. A deleted account leaves the feedback without an author.
// - app_customer inserts and reads only its own account's rows (app.account_id).
// - app_operator reads every row and changes only the state; notes are append-only.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE feedback (
     id uuid PRIMARY KEY,
     account_id uuid REFERENCES accounts (id) ON DELETE SET NULL,
     stars smallint CHECK (stars IS NULL OR stars BETWEEN 1 AND 5),
     category text NOT NULL DEFAULT 'other'
       CHECK (category IN ('bug', 'suggestion', 'usage', 'other')),
     message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
     allow_contact boolean NOT NULL DEFAULT true,
     state text NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'read', 'resolved', 'archived')),
     sent_at timestamptz NOT NULL,
     updated_at timestamptz NOT NULL,
     handled_by uuid REFERENCES operators (id)
   )`,
  'CREATE INDEX feedback_recent ON feedback (state, sent_at DESC)',
  `CREATE TABLE feedback_notes (
     id uuid PRIMARY KEY,
     feedback_id uuid NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
     operator_id uuid NOT NULL REFERENCES operators (id),
     body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
     created_at timestamptz NOT NULL
   )`,
  'CREATE INDEX feedback_notes_feedback ON feedback_notes (feedback_id, created_at)',

  'ALTER TABLE feedback ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE feedback FORCE ROW LEVEL SECURITY',
  `CREATE POLICY feedback_own ON feedback TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  'CREATE POLICY feedback_operator ON feedback TO app_operator USING (true) WITH CHECK (true)',
  `GRANT SELECT (id, stars, category, message, allow_contact, state, sent_at),
     INSERT (id, account_id, stars, category, message, allow_contact, sent_at, updated_at)
     ON feedback TO app_customer`,
  'GRANT SELECT ON feedback TO app_operator',
  'GRANT UPDATE (state, updated_at, handled_by) ON feedback TO app_operator',
  'GRANT SELECT, INSERT ON feedback_notes TO app_operator',
];

const undo = ['DROP TABLE feedback_notes', 'DROP TABLE feedback'];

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
