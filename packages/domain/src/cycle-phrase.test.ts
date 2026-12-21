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

  it('reads the phrase families the seed stores', () => {
    expect(CyclePhrase.frequency('once a day')).toBe('diária');
    expect(CyclePhrase.frequency('once-daily')).toBe('diária');
    expect(CyclePhrase.frequency('twice-daily')).toBe('duas vezes ao dia');
    expect(CyclePhrase.frequency('three-times-daily')).toBe('três vezes ao dia');
    expect(CyclePhrase.frequency('twice-weekly')).toBe('2 vezes por semana');
    expect(CyclePhrase.frequency('three-times-weekly')).toBe('3 vezes por semana');
    expect(CyclePhrase.frequency('weekly')).toBe('semanal');
    expect(CyclePhrase.frequency('1x/day · morning · fasting')).toBe('diária');
    expect(CyclePhrase.frequency('Daily AM')).toBe('diária');
    expect(CyclePhrase.frequency('Once daily SC')).toBe('diária');
    expect(CyclePhrase.frequency('Weekly SubQ')).toBe('semanal');
    expect(CyclePhrase.frequency('2× daily')).toBe('duas vezes ao dia');
    expect(CyclePhrase.frequency('Once daily, preferably in the morning or before exercise'))
      .toBe('diária');
    expect(CyclePhrase.frequency('Daily, preferably 5 days on / 2 days off'))
      .toBe('Daily, preferably 5 days on / 2 days off');
    expect(CyclePhrase.frequencyChoices('Daily, preferably 5 days on / 2 days off')).toEqual([]);
    expect(CyclePhrase.frequency('Daily, typically 5 days on / 2 days off'))
      .toBe('Daily, typically 5 days on / 2 days off');
    expect(CyclePhrase.frequency('Once daily, preferably before bedtime')).toBe('diária');
    expect(CyclePhrase.frequency('Once daily, typically 30-60 minutes before bedtime'))
      .toBe('diária');
    expect(CyclePhrase.frequency('Daily, preferably every other day'))
      .toBe('Daily, preferably every other day');
    expect(CyclePhrase.frequencyChoices('Daily, preferably every other day')).toEqual([]);
    expect(CyclePhrase.frequency('Daily, typically 2 times weekly'))
      .toBe('Daily, typically 2 times weekly');
    expect(CyclePhrase.frequency('Daily, preferably 2x daily')).toBe('Daily, preferably 2x daily');
    expect(CyclePhrase.frequency('Daily, preferably as directed'))
      .toBe('Daily, preferably as directed');
    expect(CyclePhrase.frequencyChoices('Typically administered 2–3 times per week')).toEqual([
      '2 vezes por semana', '3 vezes por semana',
    ]);
    expect(CyclePhrase.frequency('every-other-day')).toBe('dia sim dia não');
    expect(CyclePhrase.dose('750–1,000 mcg')).toBe('750-1000 mcg');
    expect(CyclePhrase.dose('1,500 mcg')).toBe('1500 mcg');
    expect(CyclePhrase.dose('100 mcg per injection')).toBe('100 mcg');
    expect(CyclePhrase.duration('5–10 days on / 2–4 weeks off')).toBe('5-10 days');
    expect(CyclePhrase.duration('8-12 weeks, then 4 weeks off')).toBe('8-12 weeks');
    expect(CyclePhrase.duration('(morning fasted + before bed) 8-12 weeks')).toBe('8-12 weeks');
    expect(CyclePhrase.duration('4 w on / 4 w off')).toBe('4 weeks');
  });

  it('offers each readable rate of a frequency range and does not pick one', () => {
    expect(CyclePhrase.frequency('1-2 times daily')).toBe('1-2 times daily');
    expect(CyclePhrase.frequencyChoices('1-2 times daily')).toEqual([
      'diária', 'duas vezes ao dia',
    ]);
    expect(CyclePhrase.frequencyChoices('2–3x/week')).toEqual([
      '2 vezes por semana', '3 vezes por semana',
    ]);
    expect(CyclePhrase.frequencyChoices('once or twice daily')).toEqual([
      'diária', 'duas vezes ao dia',
    ]);
    expect(CyclePhrase.frequency('Once daily or as per research protocol'))
      .toBe('Once daily or as per research protocol');
    expect(CyclePhrase.frequencyChoices('Once daily or as per research protocol')).toEqual([]);
    expect(CyclePhrase.frequency('as-needed')).toBe('as-needed');
    expect(CyclePhrase.frequency('custom')).toBe('custom');
    expect(CyclePhrase.frequency('Daily (5 days on / 2 days off)'))
      .toBe('Daily (5 days on / 2 days off)');
    expect(CyclePhrase.frequency('Daily (SC 5/2)')).toBe('Daily (SC 5/2)');
    expect(CyclePhrase.frequencyChoices('Daily (SC 5/2)')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('Daily (5 days on / 2 days off)')).toEqual([]);
    expect(CyclePhrase.frequency('Daily, 5 days on / 2 days off'))
      .toBe('Daily, 5 days on / 2 days off');
    expect(CyclePhrase.frequencyChoices('Daily, 5 days on / 2 days off')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('0-2 times daily')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('1-4 times daily')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('1-2 times per week, as directed')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('daily, ()')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('morning, fasting')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('daily or daily')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('1-3 times daily')).toEqual([
      'diária', 'duas vezes ao dia', 'três vezes ao dia',
    ]);
    expect(CyclePhrase.frequencyChoices('1-1 times weekly')).toEqual([]);
    expect(CyclePhrase.frequencyChoices('1-8 times weekly')).toEqual([]);
  });

  it('leaves a phrase the account cannot read unchanged', () => {
    expect(CyclePhrase.frequency('Research only')).toBe('Research only');
    expect(CyclePhrase.duration('as directed')).toBe('as directed');
    expect(CyclePhrase.dose('')).toBe('');
    expect(CyclePhrase.dose(null)).toBe('');
    expect(CyclePhrase.frequency('')).toBe('');
    expect(CyclePhrase.frequency('   ')).toBe('');
    expect(CyclePhrase.frequencyChoices('')).toEqual([]);
    expect(CyclePhrase.frequencyChoices(null)).toEqual([]);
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
