// 002/T-114 (XNU-95): dose notes are sealed by the application envelope from this change on.
// Values already in the column are plaintext from pre-launch development databases; SQL cannot
// encrypt them because the master keys never reach the database (ASVS 6.4.2), and the product
// has no production data yet, so the cutover clears them instead of carrying plaintext along.
// Rows written after this migration always carry the v1.<keyId>... envelope; the API fails
// closed on anything else.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'UPDATE scheduled_doses SET note = NULL WHERE note IS NOT NULL',
    );
  },

  async down() {
    // Nothing to restore: pre-cutover plaintext is gone once the migration runs.
  },
};
