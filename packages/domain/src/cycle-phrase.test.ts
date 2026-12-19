import { describe, expect, it } from 'bun:test';
import CycleEstimate from './cycle-estimate';
import CyclePhrase from './cycle-phrase';

describe('CyclePhrase (022/FR-002)', () => {
  it('turns catalog phrases into inputs the cycle account already reads', () => {
    expect(CyclePhrase.dose('500 mcg/day')).toBe('500 mcg');
    expect(CyclePhrase.frequency('2x Daily')).toBe('duas vezes ao dia');
    expect(CyclePhrase.frequency('Once weekly')).toBe('semanal');
    expect(CyclePhrase.frequency('Daily (SC or oral)')).toBe('diária');
    expect(CyclePhrase.frequency('2x weekly (SC)')).toBe('2 vezes por semana');
    expect(CyclePhrase.duration('4-8 weeks')).toBe('4-8 weeks');
    expect(CyclePhrase.duration('6w on / 2w off')).toBe('6 weeks');
    expect(CyclePhrase.weekSpan(1, 8, 'week')).toBe('8 weeks');
  });

  it('leaves a phrase the account cannot read unchanged', () => {
    expect(CyclePhrase.frequency('Research only')).toBe('Research only');
    expect(CyclePhrase.duration('as directed')).toBe('as directed');
    expect(CyclePhrase.dose('')).toBe('');
    expect(CyclePhrase.dose(null)).toBe('');
    expect(CyclePhrase.frequency('')).toBe('');
    expect(CyclePhrase.frequency('   ')).toBe('');
    expect(CyclePhrase.duration('')).toBe('');
    expect(CyclePhrase.duration('28 days')).toBe('28 days');
    expect(CyclePhrase.duration('4-8 days')).toBe('4-8 days');
    expect(CyclePhrase.weekSpan(null, 6, 'week')).toBe('');
    expect(CyclePhrase.weekSpan(1, 1, 'day')).toBe('1 day');
    expect(CyclePhrase.weekSpan(1, 3, 'day')).toBe('3 days');
    expect(CyclePhrase.weekSpan(2, 2, 'week')).toBe('1 week');
  });

  it('lets the existing account read a normalized BPC level', () => {
    const result = CycleEstimate.estimate({
      doseText: CyclePhrase.dose('500 mcg/day'),
      frequencyText: CyclePhrase.frequency('Daily'),
      durationText: CyclePhrase.duration('4 weeks'),
      vialText: '10 mg',
      priceUsd: 50,
    });
    expect(result.status).toBe('estimated');
    if (result.status === 'estimated') {
      expect(result.value.low.amountMg).toBe('14');
      expect(result.value.low.vials).toBe(2);
      expect(result.value.low.costUsd).toBe('100.00');
    }
  });
});
