// Idempotency request hash (decision 0019 item 8; XNU-169).
//
// - idempotency_keys gains `request_hash`: the hash of the request the key first carried, so the
//   same key with a different request body is refused with 422 instead of returning the earlier
//   response.
// - The column is NOT NULL: nothing ever wrote to this table before XNU-169 wired the store to
//   an endpoint, so a production table has no rows to backfill; a row without a hash could not
//   tell a replay from a conflict and must not exist.
// - The expiry stays anchored to the first request; this change does not touch `expires_at`.

const statements = [
  'ALTER TABLE idempotency_keys ADD COLUMN request_hash text NOT NULL',
];

const undo = [
  'ALTER TABLE idempotency_keys DROP COLUMN request_hash',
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
