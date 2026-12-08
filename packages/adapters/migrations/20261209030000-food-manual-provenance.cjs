// XNU-123: a manually created food is not an import (008/FR-011), so it must not keep
// snapshot numbers that label it as imported in the provenance screen. Real evidence
// of an import is a row in food_source_ids; rows written before the create fix copied
// the typed values into the snapshot, and this clears them. Foods without source ids
// are exactly the manually created ones, so the update cannot touch an imported row.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(`UPDATE food_nutrients SET snapshot = NULL
      WHERE NOT EXISTS (SELECT 1 FROM food_source_ids s WHERE s.food_id = food_nutrients.food_id)`);
    await context.sequelize.query(`UPDATE foods
      SET snapshot_serving_unit = NULL, snapshot_serving_size_grams = NULL
      WHERE NOT EXISTS (SELECT 1 FROM food_source_ids s WHERE s.food_id = foods.id)`);
  },

  async down() {
    // The cleared snapshots cannot be reconstructed: the copied values were
    // indistinguishable from real imports once written.
  },
};
