import { describe, expect, it } from 'vitest';
import { guideInsights } from './guide-insights';

const dev = { NODE_ENV: 'development', GUIDE_DEMO_INSIGHTS: '1' } as NodeJS.ProcessEnv;

describe('guide v4 insights on the site', () => {
  it('uses published insights and never the fixture when they exist', () => {
    const read = guideInsights({ bestFor: ['Real'] }, dev);
    expect(read).toMatchObject({ demo: false, insights: { bestFor: ['Real'] } });
  });

  it('fills the fictitious fixture only outside production with the flag', () => {
    expect(guideInsights(undefined, { NODE_ENV: 'development' } as NodeJS.ProcessEnv))
      .toEqual({ insights: null, demo: false });
    expect(guideInsights(undefined, { ...dev, NODE_ENV: 'production' }))
      .toEqual({ insights: null, demo: false });
  });
});
