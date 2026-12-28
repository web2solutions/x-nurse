import { describe, expect, it } from 'bun:test';
import type { EvolutionView, LabResult, ProgressList } from '@x-nurse/contracts';
import {
  answerOf, axisDays, axisTicks, dayCount, dayStatus, evolutionCsv, labNumber, labSeries, marksOf,
  photoPair, photosOf, pointAt, readingAt,
} from './evolution-data';

const amounts = (calories: number) => ({
  calories, protein: 10.5, carbohydrate: 20, fat: 5,
});

const day = (localDay: string, calories: number | null, target: number | null = 2000) => ({
  localDay,
  intake: calories === null ? null : amounts(calories),
  target: target === null ? null : amounts(target),
  waterMl: null,
});

const lab = (collectedOn: string, values: [string, string, string][]): LabResult => ({
  id: collectedOn,
  collectedOn,
  values: values.map(([analyte, value, unit]) => ({ analyte, value, unit })),
} as unknown as LabResult);

const book = {
  memberId: 'm1',
  records: [
    {
      day: '2026-12-17', weightKg: 80, note: null, photos: [{ id: 'p3', angle: 'front', url: '/3' }, { id: 'p4', angle: 'side', url: '/4' }],
    },
    {
      day: '2026-12-01', weightKg: 82, note: null, photos: [{ id: 'p2', angle: 'front', url: '/2' }],
    },
    {
      day: '2026-10-01', weightKg: 84, note: null, photos: [{ id: 'p1', angle: 'front', url: '/1' }],
    },
  ],
} as unknown as ProgressList;

describe('the axes of Evolução', () => {
  it('holds the data between round values, even with one value', () => {
    expect(axisTicks(61.2, 64)).toEqual([61, 62, 63, 64]);
    expect(axisTicks(0, 1)).toEqual([0, 0.5, 1]);
    const flat = axisTicks(80, 80);
    expect(flat[0]).toBeLessThanOrEqual(80);
    expect(flat.at(-1)).toBeGreaterThan(flat[0]!);
    expect(axisTicks(0, 0).length).toBeGreaterThan(1);
  });

  it('spreads days with the first and the last, and one day alone', () => {
    expect(axisDays('2026-12-01', '2026-12-10', 4)).toEqual([
      '2026-12-01', '2026-12-04', '2026-12-07', '2026-12-10',
    ]);
    expect(axisDays('2026-12-01', '2026-12-01', 4)).toEqual(['2026-12-01']);
    expect(dayCount('2026-02-28', '2026-03-01')).toBe(2);
    const points = [{ day: '2026-12-01', value: 1 }, { day: '2026-12-05', value: 2 }];
    expect(pointAt(points, '2026-12-04')?.value).toBe(1);
    expect(pointAt(points, '2026-11-30')).toBeUndefined();
  });
});

describe('photos and lab results on the timeline (014/FR-022, FR-025, FR-026)', () => {
  it('pairs the first photo of the range with the latest up to the chosen day', () => {
    const front = photosOf(book).filter(({ angle }) => angle === 'front');
    const ids = (from: string, chosen: string) => (
      photoPair(front, from, chosen).map(({ id }) => id)
    );
    expect(ids('2026-11-18', '2026-12-17')).toEqual(['p2', 'p3']);
    // One photo in the range: the history before it gives the other side.
    expect(ids('2026-12-10', '2026-12-17')).toEqual(['p1', 'p3']);
    expect(ids('2026-09-01', '2026-10-05')).toEqual(['p1']);
    expect(ids('2026-09-01', '2026-09-05')).toEqual([]);
    expect(photosOf(undefined)).toEqual([]);
  });

  it('keeps units apart and never turns a text into a number', () => {
    expect([labNumber('5,3'), labNumber(' 90 '), labNumber('< 0,5'), labNumber('negativo'), labNumber('1.200,5')])
      .toEqual([5.3, 90, null, null, null]);
    const series = labSeries([
      lab('2026-12-10', [['glicose ', '90', 'mg/dL'], ['PCR', '< 0,5', 'mg/L']]),
      lab('2026-12-01', [['Glicose', '95', 'mg/dL'], ['Glicose', '5,3', 'mmol/L']]),
      lab('2026-01-01', [['Glicose', '99', 'mg/dL']]),
    ], '2026-11-18', '2026-12-17');
    expect(series.map(({ analyte, unit, points }) => [analyte, unit, points.length])).toEqual([
      ['Glicose', 'mg/dL', 2], ['Glicose', 'mmol/L', 1], ['PCR', 'mg/L', 0],
    ]);
    expect(series[2]!.values).toEqual([{ day: '2026-12-10', text: '< 0,5' }]);
  });

  it('puts photos and results of the range among the marks, one for each day', () => {
    const view = {
      summary: { from: '2026-11-18', to: '2026-12-17' },
      marks: [{ kind: 'weight-goal', localDay: '2026-12-05', weightKg: 80 }],
    } as unknown as EvolutionView;
    expect(marksOf(view, photosOf(book), [lab('2026-12-10', []), lab('2026-12-10', [])])).toEqual([
      { kind: 'photo', localDay: '2026-12-01', count: 1 },
      { kind: 'weight-goal', localDay: '2026-12-05', weightKg: 80 },
      { kind: 'lab', localDay: '2026-12-10', count: 2 },
      { kind: 'photo', localDay: '2026-12-17', count: 2 },
    ]);
  });
});

describe('the days of the range (014/FR-023, FR-028, FR-029)', () => {
  it('names each day, and leaves today open', () => {
    const of = (one: ReturnType<typeof day>) => dayStatus(one, '2026-12-17');
    expect([
      of(day('2026-12-16', 1800)), of(day('2026-12-16', 2201)), of(day('2026-12-17', 400)),
      of(day('2026-12-16', 400, null)), of(day('2026-12-16', null)),
    ]).toEqual(['inside', 'outside', 'open', 'logged', 'gap']);
  });

  it('writes one line for each logged day, with decimal commas', () => {
    const csv = evolutionCsv({
      days: [day('2026-12-15', 1800), day('2026-12-16', null), { ...day('2026-12-17', 400, null), waterMl: 750 }],
      weights: [{ localDay: '2026-12-17', weightKg: 80.2, mean7: 80 }],
    } as unknown as EvolutionView);
    expect(csv.startsWith('﻿dia;')).toBe(true);
    expect(csv.trimEnd().split('\r\n').slice(1)).toEqual([
      '2026-12-15;1800;10,5;20;5;2000;;', '2026-12-17;400;10,5;20;5;;750;80,2',
    ]);
  });
});

describe('the answer of Resultado (029/FR-050)', () => {
  const weights = (...kg: number[]) => kg.map((weightKg, index) => (
    { localDay: `2026-12-1${index}`, weightKg, mean7: weightKg }));
  const view = (kg: number[], goal: number | null) => ({
    weights: weights(...kg),
    weightGoal: goal === null ? null : { weightKg: goal, setOn: '2026-12-01' },
    summary: {
      weight: kg.length < 2 ? null : {
        first: { localDay: '2026-12-10', weightKg: kg[0]! },
        last: { localDay: '2026-12-11', weightKg: kg.at(-1)! },
        changeKg: kg.at(-1)! - kg[0]!,
        spanDays: kg.length - 1,
      },
    },
  }) as unknown as EvolutionView;

  it('states no change with zero or one weight', () => {
    expect(answerOf(view([], 62))).toEqual({ kind: 'none' });
    expect(answerOf(view([65.6], 62))).toEqual({
      kind: 'one', weight: { day: '2026-12-10', value: 65.6 },
    });
  });

  it('says how far the target is, and when it was reached or passed', () => {
    expect(answerOf(view([65.6, 63.9], 62))).toMatchObject({ goal: { leftKg: 1.9 } });
    expect(answerOf(view([65.6, 62], 62))).toMatchObject({ goal: { leftKg: 0 } });
    expect(answerOf(view([65.6, 61], 62))).toMatchObject({ goal: { leftKg: 0 } });
    expect(answerOf(view([60, 63], 62))).toMatchObject({ goal: { leftKg: 0 } });
    expect(answerOf(view([65.6, 66], 62))).toMatchObject({ goal: { leftKg: 4 } });
    expect(answerOf(view([65.6, 63.9], null))).toMatchObject({ goal: null });
  });
});

describe('the reading of a measurement (029/FR-053)', () => {
  it('compares with the record before it, and not with the first', () => {
    const points = [
      { day: '2026-12-01', value: 90 }, { day: '2026-12-05', value: 86 },
      { day: '2026-12-10', value: 84 },
    ];
    expect(readingAt(points, '2026-12-11')).toEqual({ now: points[2]!, before: points[1]! });
    expect(readingAt(points, '2026-12-02')).toEqual({ now: points[0]!, before: null });
    expect(readingAt(points, '2026-11-30')).toBeNull();
  });
});
