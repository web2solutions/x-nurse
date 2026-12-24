import { describe, expect, it } from 'bun:test';
import { interpretInProcess } from './interpreter';

const inProcess = { complete: () => 'sent' };

describe('interpreter', () => {
  it('does not call an outside model and does not save the proposal', () => {
    let calls = 0;
    const proposal = interpretInProcess('5 mg in the morning', {
      complete: () => {
        calls += 1;
        return 'sent';
      },
    });
    expect(calls).toBe(0);
    expect(proposal.saved).toBe(false);
    expect(proposal.dose).toBe('5');
    expect(proposal.unit).toBe('mg');
    expect(() => interpretInProcess('5 mg', { complete: undefined as unknown as () => string }))
      .toThrow('health content is not sent to an outside model');
  });

  it('proposes the dose, unit, frequency, weekday, and time of a clear description (AC-026.1)', () => {
    const proposal = interpretInProcess('2 mg every monday at 8am', inProcess);
    expect(proposal.saved).toBe(false);
    expect(proposal.dose).toBe('2');
    expect(proposal.unit).toBe('mg');
    expect(proposal.frequency).toBe('weekly');
    expect(proposal.weekdays).toEqual([1]);
    expect(proposal.time).toBe('08:00');
    expect(proposal.ambiguities).toEqual([]);
  });

  it('proposes twice-a-day, several weekdays, and a 24-hour time', () => {
    const proposal = interpretInProcess('0.5 mg twice a day on monday and thursday at 20:30', inProcess);
    expect(proposal.dose).toBe('0.5');
    expect(proposal.unit).toBe('mg');
    expect(proposal.frequency).toBe('twice_a_day');
    expect(proposal.weekdays).toEqual([1, 4]);
    expect(proposal.time).toBe('20:30');
    expect(proposal.ambiguities).toEqual([]);
  });

  it('proposes every-N-days with its interval', () => {
    const proposal = interpretInProcess('250 mcg every 3 days', inProcess);
    expect(proposal.dose).toBe('250');
    expect(proposal.unit).toBe('mcg');
    expect(proposal.frequency).toBe('every_n_days');
    expect(proposal.intervalDays).toBe(3);
    expect(proposal.ambiguities).toEqual([]);
  });

  it('proposes N times per week from digits and words', () => {
    expect(interpretInProcess('1 mg 3x a week', inProcess).frequency).toBe('3_per_week');
    expect(interpretInProcess('1 mg four times per week', inProcess).frequency).toBe('4_per_week');
    expect(interpretInProcess('1 mg twice a week', inProcess).frequency).toBe('2_per_week');
  });

  it('lists the dose as an ambiguity when the text names more than one amount', () => {
    const proposal = interpretInProcess('500 mcg in the morning and 1 mg at night daily', inProcess);
    expect(proposal.dose).toBeNull();
    expect(proposal.frequency).toBe('daily');
    expect(proposal.ambiguities).toEqual(['dose']);
  });

  it('lists frequency and time as ambiguities when two conflicting patterns match', () => {
    const proposal = interpretInProcess('1 mg daily at 8am and 20:00', inProcess);
    expect(proposal.frequency).toBe('daily');
    expect(proposal.time).toBe('08:00');
    expect(proposal.ambiguities).toEqual(['time']);
    const conflict = interpretInProcess('1 mg daily every 3 days', inProcess);
    expect(conflict.frequency).toBeNull();
    expect(conflict.ambiguities).toEqual(['frequency']);
  });

  it('flags grams and millilitres as a unit ambiguity instead of proposing them as a dose', () => {
    const proposal = interpretInProcess('2 g daily', inProcess);
    expect(proposal.dose).toBe('2');
    expect(proposal.unit).toBe('g');
    expect(proposal.ambiguities).toEqual(['unit']);
  });
});

it('001/AC-026.1 distinguishes midnight, noon, afternoon and out-of-range times', () => {
  expect(interpretInProcess('daily at 12am', inProcess).time).toBe('00:00');
  expect(interpretInProcess('daily at 12pm', inProcess).time).toBe('12:00');
  expect(interpretInProcess('daily at 5:45pm', inProcess).time).toBe('17:45');
  expect(interpretInProcess('daily at 25:61', inProcess).time).toBeNull();
});
