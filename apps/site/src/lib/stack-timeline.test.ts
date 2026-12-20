import { describe, expect, it } from 'bun:test';
import {
  barBox, categoryLabel, doseLabel, horizon, memberHref, riskLabel,
} from './stack-timeline';

describe('stack timeline', () => {
  it('keeps a dose range and links only a published product', () => {
    expect(doseLabel(20, 25, 'mg')).toBe('20–25 mg');
    expect(doseLabel(12.5, 12.5, 'mg')).toBe('12,5 mg');
    expect(memberHref('ostarine', 'SARM')).toBe('/sarms/ostarine');
    expect(memberHref('enclomiphene', 'supply')).toBe('/controle-de-danos/enclomiphene');
    expect(memberHref('unlisted', null)).toBeNull();
    expect(categoryLabel('muscle-gain')).toBe('Ganho de massa');
    expect(riskLabel('Moderate')).toBe('Moderado');
    expect(riskLabel(null)).toBeNull();
  });

  it('places a member across the weeks the record states', () => {
    expect(horizon([8, null, 12])).toBe(12);
    expect(barBox(1, 8, 12)).toEqual({ left: '0%', width: '66.66666666666666%' });
    expect(barBox(9, 12, 12).left).toBe('66.66666666666666%');
  });
});
