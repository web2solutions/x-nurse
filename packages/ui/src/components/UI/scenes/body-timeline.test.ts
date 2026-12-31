import { describe, expect, test } from 'bun:test';
import { BodyTimelinePlayback } from './body-timeline';

const words = (pt: string) => ({ pt, en: pt });
const frames = (week: number) => [
  { label: words('Início'), text: words('Inicial'), span: null, value: 0 },
  { label: words(`${week} semanas`), text: words('Final'),
    span: { from: week, to: week, unit: 'semana' as const }, value: 1 },
];
const timeline = {
  version: 1 as const, published: true as const, compoundSlug: 'one', sources: [],
  channels: [
    { id: 'fat', feature: 'adiposity' as const, mode: 'appearance' as const,
      region: 'body' as const, label: words('Gordura'), context: words('Ilustração'),
      sourceIds: [], frames: frames(68) },
    { id: 'metabolic', feature: 'metabolic' as const, mode: 'mechanism' as const,
      region: 'abdomen' as const, label: words('Glicemia'), context: words('Ilustração'),
      sourceIds: [], frames: frames(12) },
  ],
};

describe('005/FR-038, FR-043–046, FR-050: authored timeline playback', () => {
  test('keeps independent effect positions, never derives them from a score', () => {
    const playback = new BodyTimelinePlayback('one', timeline);
    const scene = playback.resolve({ fat: 0.5, metabolic: 1 });
    expect(scene.channels.map(({ amount }) => amount)).toEqual([0.5, 1]);
    expect(playback.station('fat', 1)?.span?.from).toBe(68);
    expect(playback.station('metabolic', 1)?.span?.from).toBe(12);
    expect(playback.resolve({})).toEqual({ compound: 'one', channels: [] });
  });

  test('reverses from data rather than retaining the later state', () => {
    const playback = new BodyTimelinePlayback('one', timeline);
    const before = playback.resolve({ fat: 0 });
    expect(playback.resolve({ fat: 1 }).channels[0]?.amount).toBe(1);
    expect(playback.resolve({ fat: 0 })).toEqual(before);
    expect(playback.resolve({ fat: Number.NaN }).channels[0]?.amount).toBe(0);
  });

  test('a different or missing compound cannot inherit a prior scene', () => {
    expect(new BodyTimelinePlayback('two', timeline).resolve({ fat: 1 }))
      .toEqual({ compound: 'two', channels: [] });
    expect(new BodyTimelinePlayback('two', null).resolve({ fat: 1 }))
      .toEqual({ compound: 'two', channels: [] });
  });
});
