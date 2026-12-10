import { guideInsightsSchema, type GuideInsights } from '@x-nurse/contracts';

/**
 * The published insights of a guide, or null when the guide has none or they do not parse.
 * The page never fills missing insights with example data (AGENTS.md section 9).
 */
export function guideInsights(raw: unknown): GuideInsights | null {
  if (raw === undefined || raw === null) return null;
  const parsed = guideInsightsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
