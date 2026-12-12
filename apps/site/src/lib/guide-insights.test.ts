import { describe, expect, it } from 'bun:test';
import { guideInsights } from './guide-insights';

describe('guide v4 insights on the site', () => {
  it('uses the published insights', () => {
    expect(guideInsights({ bestFor: ['Real'] })).toMatchObject({ bestFor: ['Real'] });
  });

  it('answers null for a guide without insights or with unusable ones', () => {
    expect(guideInsights(undefined)).toBeNull();
    expect(guideInsights(null)).toBeNull();
    expect(guideInsights({ bestFor: 'not a list' })).toBeNull();
  });
});
