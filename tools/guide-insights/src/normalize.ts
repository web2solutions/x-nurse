/**
 * Strips null, undefined, empty strings, empty arrays and (recursively) empty objects.
 * Mirrors the x-extract `_filled` rule: the published seed never carries an empty field —
 * the seed contract test forbids the literal `null` — and the site hides a widget whose
 * field is absent instead of rendering an empty panel (XNU-148, guide v4).
 */
export default function normalizeInsights(value: unknown): unknown {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  if (Array.isArray(value)) {
    const items = value
      .map((item) => normalizeInsights(item))
      .filter((item) => item !== undefined);
    return items.length > 0 ? items : undefined;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, normalizeInsights(item)] as const)
      .filter((entry): entry is readonly [string, unknown] => entry[1] !== undefined);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  return value;
}
