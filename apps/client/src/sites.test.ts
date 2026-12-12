import { describe, expect, it } from 'bun:test';
import { adherence, confirmSite, initialSites } from './sites';

describe('sites', () => {
  it('counts adherence and lets the person ignore the suggested site', () => {
    expect(initialSites).toHaveLength(8);
    expect(adherence(3, 1, 1)).toEqual({
      scheduled: 3, taken: 1, skipped: 1, percent: 33,
    });
    const chosen = confirmSite('abdomen left', 'thigh right', ['hip left']);
    expect(chosen).toContain('thigh right');
    expect(chosen).toContain('hip left');
    expect(chosen[0]).not.toBe('abdomen left');
    expect(confirmSite('thigh right', 'thigh right', ['thigh right'])[0]).toBe('thigh right');
  });
});
