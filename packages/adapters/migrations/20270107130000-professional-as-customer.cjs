// Spec 027: a professional is a customer account. The registration stays on
// professional_accounts and gains account_id. Existing professional rows become
// customer accounts of the same address, or attach to the customer that already
// holds that address.

const { randomUUID } = require('node:crypto');

const zone = 'America/Sao_Paulo';

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

async function backfill(context) {
  const [rows] = await context.sequelize.query(
    `SELECT id, email, password_hash
       FROM professional_accounts
      WHERE account_id IS NULL`,
  );
  await rows.reduce(async (previous, row) => {
    await previous;
    const [existing] = await context.sequelize.query(
      'SELECT id FROM accounts WHERE email = :email',
      { replacements: { email: row.email } },
    );
    let accountId = existing[0]?.id;
    if (accountId === undefined) {
      const groupId = randomUUID();
      accountId = randomUUID();
      const memberId = randomUUID();
      await context.sequelize.query(
        'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :zone)',
        { replacements: { groupId, zone } },
      );
      await context.sequelize.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:accountId, :groupId, :email, :zone, now())`,
        { replacements: { accountId, groupId, email: row.email, zone } },
      );
      await context.sequelize.query(
        `INSERT INTO members (id, group_id, name, role, account_id)
         VALUES (:memberId, :groupId, left(split_part(:email, '@', 1), 80), 'owner', :accountId)`,
        { replacements: { memberId, groupId, email: row.email, accountId } },
      );
      if (row.password_hash !== null) {
        await context.sequelize.query(
          `INSERT INTO account_credentials (account_id, password_hash)
           VALUES (:accountId, :passwordHash)`,
          { replacements: { accountId, passwordHash: row.password_hash } },
        );
      }
      await context.sequelize.query(
        `INSERT INTO routine_windows (group_id, member_id, name, starts_at, ends_at, position)
         VALUES (:groupId, NULL, 'Manhã', '00:00', '12:00', 0),
                (:groupId, NULL, 'Tarde', '12:00', '18:00', 1),
                (:groupId, NULL, 'Noite', '18:00', '24:00', 2)`,
        { replacements: { groupId } },
      );
    } else {
      const [credentials] = await context.sequelize.query(
        'SELECT 1 FROM account_credentials WHERE account_id = :accountId',
        { replacements: { accountId } },
      );
      if (credentials.length === 0 && row.password_hash !== null) {
        await context.sequelize.query(
          `INSERT INTO account_credentials (account_id, password_hash)
           VALUES (:accountId, :passwordHash)`,
          { replacements: { accountId, passwordHash: row.password_hash } },
        );
      }
    }
    await context.sequelize.query(
      'UPDATE professional_accounts SET account_id = :accountId WHERE id = :id',
      { replacements: { accountId, id: row.id } },
    );
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, [
      `ALTER TABLE professional_accounts
         ADD COLUMN account_id uuid UNIQUE REFERENCES accounts (id) ON DELETE CASCADE`,
      // Customer deletion must remove attendance rows that still name the account (027/FR-014).
      'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_professional_id_fkey',
      `ALTER TABLE attendances
         ADD CONSTRAINT attendances_professional_id_fkey
         FOREIGN KEY (professional_id) REFERENCES professional_accounts (id) ON DELETE CASCADE`,
      'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_patient_account_id_fkey',
      `ALTER TABLE attendances
         ADD CONSTRAINT attendances_patient_account_id_fkey
         FOREIGN KEY (patient_account_id) REFERENCES accounts (id) ON DELETE CASCADE`,
      'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_professional_account_id_fkey',
      `ALTER TABLE attendances
         ADD CONSTRAINT attendances_professional_account_id_fkey
         FOREIGN KEY (professional_account_id) REFERENCES accounts (id) ON DELETE CASCADE`,
      'ALTER TABLE attendance_signals DROP CONSTRAINT IF EXISTS attendance_signals_sender_professional_id_fkey',
      `ALTER TABLE attendance_signals
         ADD CONSTRAINT attendance_signals_sender_professional_id_fkey
         FOREIGN KEY (sender_professional_id) REFERENCES professional_accounts (id) ON DELETE CASCADE`,
      'ALTER TABLE attendance_signals DROP CONSTRAINT IF EXISTS attendance_signals_sender_account_id_fkey',
      `ALTER TABLE attendance_signals
         ADD CONSTRAINT attendance_signals_sender_account_id_fkey
         FOREIGN KEY (sender_account_id) REFERENCES accounts (id) ON DELETE CASCADE`,
    ]);
    await backfill(context);
  },

  async down({ context }) {
    await run(context, [
      'ALTER TABLE attendance_signals DROP CONSTRAINT IF EXISTS attendance_signals_sender_account_id_fkey',
      `ALTER TABLE attendance_signals
         ADD CONSTRAINT attendance_signals_sender_account_id_fkey
         FOREIGN KEY (sender_account_id) REFERENCES accounts (id)`,
      'ALTER TABLE attendance_signals DROP CONSTRAINT IF EXISTS attendance_signals_sender_professional_id_fkey',
      `ALTER TABLE attendance_signals
         ADD CONSTRAINT attendance_signals_sender_professional_id_fkey
         FOREIGN KEY (sender_professional_id) REFERENCES professional_accounts (id)`,
      'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_professional_account_id_fkey',
      `ALTER TABLE attendances
         ADD CONSTRAINT attendances_professional_account_id_fkey
         FOREIGN KEY (professional_account_id) REFERENCES accounts (id)`,
      'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_patient_account_id_fkey',
      `ALTER TABLE attendances
         ADD CONSTRAINT attendances_patient_account_id_fkey
         FOREIGN KEY (patient_account_id) REFERENCES accounts (id)`,
      'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_professional_id_fkey',
      `ALTER TABLE attendances
         ADD CONSTRAINT attendances_professional_id_fkey
         FOREIGN KEY (professional_id) REFERENCES professional_accounts (id)`,
      'ALTER TABLE professional_accounts DROP COLUMN account_id',
    ]);
  },
};
