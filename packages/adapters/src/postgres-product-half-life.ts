// 003/AC-006.2 and AC-031.2. The editor and provenance confirmations use the
// same working value. Mark a changed confirmation as an operator edit so a later
// snapshot or guide import cannot publish it before the editor does.
const hasPublication = "(lifecycle = 'published' OR published_at IS NOT NULL)";

const saveWorkingHalfLife = `WITH saved AS (
  UPDATE products
  SET half_life = CASE WHEN ${hasPublication} THEN half_life ELSE :halfLife END,
      last_operator_edit_at = CASE WHEN half_life IS DISTINCT FROM :halfLife
                                   THEN :editedAt ELSE last_operator_edit_at END
  WHERE id = :id
  RETURNING id, ${hasPublication} AS published, half_life
)
INSERT INTO product_half_life_drafts (product_id, value)
SELECT id, :halfLife FROM saved
WHERE published AND (half_life IS DISTINCT FROM :halfLife OR EXISTS (
  SELECT 1 FROM product_half_life_drafts WHERE product_id = saved.id
))
ON CONFLICT (product_id) DO UPDATE SET value = EXCLUDED.value`;

export default saveWorkingHalfLife;
