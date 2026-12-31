import { describe, expect, test } from 'bun:test';
import { bodyTimelineSchema, publicBodyTimelineSchema } from './body-timeline';

const words = (pt: string) => ({ pt, en: pt });
const document = () => ({
  version: 1,
  compoundSlug: 'published-compound',
  review: { status: 'published', checkedAt: '2026-12-31', note: 'Internal source review.' },
  sources: [{
    id: 'trial',
    title: 'Published trial',
    url: 'https://example.org/trial',
    basis: 'clinical',
    route: 'Subcutaneous',
    population: 'Trial adults',
    context: words('População e formulação do estudo.'),
  }],
  channels: [{
    id: 'fat',
    feature: 'adiposity',
    mode: 'appearance',
    region: 'body',
    label: words('Gordura corporal'),
    context: words('Evolução ilustrativa.'),
    sourceIds: ['trial'],
    frames: [
      {
        label: words('Início'), text: words('Referência inicial.'), span: null, value: 0,
      },
      {
        label: words('68 semanas'),
        text: words('Observação publicada.'),
        span: { from: 68, to: 68, unit: 'semana' },
        value: 1,
      },
    ],
  }],
});

describe('005/FR-040, FR-043–045: sourced body timeline boundary', () => {
  test('projects the actual association without private administration', () => {
    const result = bodyTimelineSchema.parse(document());
    expect(result?.compoundSlug).toBe('published-compound');
    expect(result?.channels[0]?.frames[1]?.span?.from).toBe(68);
    expect(JSON.stringify(result)).not.toContain('Internal source review');
    expect(JSON.stringify(result)).not.toContain('checkedAt');
    expect(JSON.stringify(result)).not.toContain('basis');
    expect(bodyTimelineSchema.parse(result)).toEqual(result);
  });

  test('withholding contributes no public transformation', () => {
    const value = document();
    value.review.status = 'withheld';
    expect(bodyTimelineSchema.parse(value)).toBeNull();
  });

  test('rejects absent references, duplicate channel identities and negative spans', () => {
    const value = document();
    value.channels[0]!.sourceIds = ['missing'];
    expect(bodyTimelineSchema.safeParse(value).success).toBe(false);
    const duplicate = document();
    duplicate.channels.push(duplicate.channels[0]!);
    expect(bodyTimelineSchema.safeParse(duplicate).success).toBe(false);
    const timing = document();
    timing.channels[0]!.frames[1]!.span!.from = -2;
    expect(bodyTimelineSchema.safeParse(timing).success).toBe(false);
  });

  test('005/AC-040.1: public input cannot bypass retained-source integrity', () => {
    const value = bodyTimelineSchema.parse(document());
    if (!value) throw new Error('The published test document must be public.');
    value.sources = [];
    expect(publicBodyTimelineSchema.safeParse(value).success).toBe(false);
    expect(bodyTimelineSchema.safeParse(value).success).toBe(false);
  });

  test('005/AC-040.1: public input cannot reuse source or channel identities', () => {
    const duplicateSource = bodyTimelineSchema.parse(document());
    const duplicateChannel = bodyTimelineSchema.parse(document());
    if (!duplicateSource || !duplicateChannel) {
      throw new Error('The published test documents must be public.');
    }
    const firstSource = duplicateSource.sources[0];
    const firstChannel = duplicateChannel.channels[0];
    if (!firstSource || !firstChannel) throw new Error('The test requires a source and channel.');
    duplicateSource.sources.push(firstSource);
    duplicateChannel.channels.push(firstChannel);
    for (const value of [duplicateSource, duplicateChannel]) {
      expect(publicBodyTimelineSchema.safeParse(value).success).toBe(false);
      expect(bodyTimelineSchema.safeParse(value).success).toBe(false);
    }
  });

  test('keeps experimental hair illustration untimed and rejects invented clinical weeks', () => {
    const value = document();
    value.sources[0]!.basis = 'experimental';
    value.channels[0]!.feature = 'hair';
    value.channels[0]!.region = 'scalp';
    value.channels[0]!.frames[1]!.span = null;
    expect(bodyTimelineSchema.safeParse(value).success).toBe(true);
    value.channels[0]!.frames[1]!.span = { from: 4, to: 8, unit: 'semana' };
    expect(bodyTimelineSchema.safeParse(value).success).toBe(false);
    value.channels[0]!.feature = 'lean';
    value.channels[0]!.frames[1]!.span = null;
    expect(bodyTimelineSchema.safeParse(value).success).toBe(false);
  });
});
