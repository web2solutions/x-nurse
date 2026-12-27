import { describe, expect, test } from 'bun:test';
import {
  halfLives, rangeLabel, remaining, shareLabel, timeLabel,
} from './half-life';

describe('published half-lives (005/AC-028.6)', () => {
  test('reads one number, a range, and every unit', () => {
    expect(halfLives('~9HR')).toEqual([{ form: null, low: 9, high: 9 }]);
    expect(halfLives('2–4HR (parent)')).toEqual([{ form: null, low: 2, high: 4 }]);
    expect(halfLives('7–10D')).toEqual([{ form: null, low: 168, high: 240 }]);
    expect(halfLives('33 hours')).toEqual([{ form: null, low: 33, high: 33 }]);
    expect(halfLives('30MIN')).toEqual([{ form: null, low: 0.5, high: 0.5 }]);
    expect(halfLives('30 minutes')).toEqual([{ form: null, low: 0.5, high: 0.5 }]);
    expect(halfLives('10-15 days')).toEqual([{ form: null, low: 240, high: 360 }]);
  });

  test('reads every named form, before or after its number or in its note', () => {
    expect(halfLives('Prop ~0.8D; Enth ~4.5D; Cyp ~5–8D; Und ~18–24D').map(({ form }) => form))
      .toEqual(['propionato', 'enantato', 'cipionato', 'undecanoato']);
    expect(halfLives('Decanoate: 7–12D; NPP: 2–4D').map(({ form }) => form))
      .toEqual(['decanoato', 'fenilpropionato']);
    expect(halfLives('10.5D (enanthate); 4–6HR (acetate)')).toEqual([
      { form: 'enantato', low: 252, high: 252 }, { form: 'acetato', low: 4, high: 6 },
    ]);
    expect(halfLives('~9HR oral; ~24HR injectable (longer tail)').map(({ form }) => form))
      .toEqual(['oral', 'injetável']);
  });

  test('leaves out what is in doubt or does not read as a whole', () => {
    [
      null, '', 'Unknown', 'None', 'Hours (parent)', '~11–12HR (rat PK; unknown in humans)',
      '15.2 minutes (rats, IV)',
      '~10–24HR (inferred; human PK unknown)', '36–48HR (unverified estimate)',
      '~6D plasma; ~400D hepatic storage', '46–50HR; weeks (depot)', '0HR', '9–2HR',
    ].forEach((text) => expect(halfLives(text)).toEqual([]));
  });

  test('halves what remains at each half-life', () => {
    expect(remaining({ low: 12, high: 24 }, 24)).toEqual({ low: 0.25, high: 0.5 });
    expect(remaining({ low: 12, high: 24 }, 0)).toEqual({ low: 1, high: 1 });
  });

  test('writes time and shares in Portuguese', () => {
    expect([0, 0.5, 9, 60].map((hours) => timeLabel(hours))).toEqual(['0 h', '30 min', '9 h', '2,5 dias']);
    expect(rangeLabel({ low: 9, high: 9 })).toBe('9 h');
    expect(rangeLabel({ low: 48, high: 72 })).toBe('2–3 dias');
    expect(rangeLabel({ low: 36, high: 48 })).toBe('36 h a 2 dias');
    expect(shareLabel({ low: 0.25, high: 0.5 })).toBe('25–50%');
    expect(shareLabel({ low: 0.5, high: 0.5 })).toBe('50%');
  });
});
