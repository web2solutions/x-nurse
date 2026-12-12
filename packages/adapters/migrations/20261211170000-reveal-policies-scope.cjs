// Review follow-up on 003/FR-012: the reveal policies on protocols and scheduled_doses now match
// the rule of 20261211110000-health-reveals: app_reveal sees a row only while the open reveal
// named in app.reveal_id covers that member. protocols_reveal no longer uses USING (true), and a
// dose note is returned only when its protocol belongs to the reveal's member. The store query
// already made the same comparison; the database now refuses it on its own.
//
// protocols_reveal reads only health_reveals, so the scheduled_doses policy can look at
// protocols without a policy recursion.

const revealOpen = (kind, itemId, memberCheck) => `EXISTS (
  SELECT 1 FROM health_reveals r
   WHERE r.id = NULLIF(current_setting('app.reveal_id', true), '')::uuid
     AND r.operator_id = NULLIF(current_setting('app.operator_id', true), '')::uuid
     AND r.item_kind = '${kind}' AND r.item_id = ${itemId} AND ${memberCheck}
     AND r.revealed_at <= NULLIF(current_setting('app.at', true), '')::timestamptz
     AND NULLIF(current_setting('app.at', true), '')::timestamptz < r.expires_at)`;

const sameMember = `EXISTS (SELECT 1 FROM protocols pr
  WHERE pr.id = scheduled_doses.protocol_id AND pr.member_id = r.member_id)`;

const statements = [
  'DROP POLICY protocols_reveal ON protocols',
  `CREATE POLICY protocols_reveal ON protocols FOR SELECT TO app_reveal
     USING (${revealOpen('dose_note', 'r.item_id', 'r.member_id = protocols.member_id')})`,
  'DROP POLICY scheduled_doses_reveal ON scheduled_doses',
  `CREATE POLICY scheduled_doses_reveal ON scheduled_doses FOR SELECT TO app_reveal
     USING (${revealOpen('dose_note', 'scheduled_doses.id', sameMember)})`,
];

const undo = [
  'DROP POLICY scheduled_doses_reveal ON scheduled_doses',
  `CREATE POLICY scheduled_doses_reveal ON scheduled_doses FOR SELECT TO app_reveal
     USING (${revealOpen('dose_note', 'scheduled_doses.id', 'true')})`,
  'DROP POLICY protocols_reveal ON protocols',
  'CREATE POLICY protocols_reveal ON protocols FOR SELECT TO app_reveal USING (true)',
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
