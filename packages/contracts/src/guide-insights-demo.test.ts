import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { guideInsightsSchema } from './guide-insights';

const fixture = JSON.parse(readFileSync(
  new URL('../../../seed/fixtures/guide-insights-demo.json', import.meta.url),
  'utf8',
)) as Record<string, unknown>;

describe('guide v4 demo fixture (fictitious, layout tests only)', () => {
  it('is marked fictitious and fills every insights field', () => {
    const { _aviso: notice } = fixture;
    expect(String(notice)).toContain('FICTÍCIOS');
    const insights = guideInsightsSchema.parse(fixture['composto-demo']);
    const { classification, ...filled } = insights;
    expect(classification).toBeNull();
    Object.values(filled).forEach((value) => {
      expect(Array.isArray(value) ? value.length : value).toBeTruthy();
    });
  });
});
