import { readFileSync } from 'node:fs';
import path from 'node:path';
import { guideInsightsSchema, type GuideInsights } from '@x-nurse/contracts';

export type InsightsRead = { insights: GuideInsights | null; demo: boolean };

const demoFile = path.join(process.cwd(), '../../seed/fixtures/guide-insights-demo.json');

/**
 * The published insights of a guide. Outside production, `GUIDE_DEMO_INSIGHTS=1` fills a guide
 * without insights with the fictitious layout fixture, flagged so the page labels it as fake.
 */
export function guideInsights(raw: unknown, env: NodeJS.ProcessEnv = process.env): InsightsRead {
  const parsed = raw === undefined || raw === null ? null : guideInsightsSchema.safeParse(raw);
  if (parsed?.success) return { insights: parsed.data, demo: false };
  if (env.NODE_ENV === 'production' || env.GUIDE_DEMO_INSIGHTS !== '1') {
    return { insights: null, demo: false };
  }
  const fixture = JSON.parse(readFileSync(demoFile, 'utf8')) as Record<string, unknown>;
  return { insights: guideInsightsSchema.parse(fixture['composto-demo']), demo: true };
}
