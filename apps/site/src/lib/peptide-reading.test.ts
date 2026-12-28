import { describe, expect, test } from 'bun:test';
import type { BodyPlace, Product } from '@x-nurse/contracts';
import { peptideReading, placeSlugOf } from './peptide-reading';

const systems: Record<string, BodyPlace['system']> = {
  coracao: 'cardiovascular',
  pancreas: 'digestive',
  figado: 'digestive',
  joelho: 'muscular',
  hipofise: 'endocrine',
  'lobo-frontal': 'nervous',
};

const place = (slug: string): BodyPlace => ({
  slug,
  name: slug,
  system: systems[slug] ?? null,
  men: {
    x: 0, y: 0, z: 0, concepts: ['FMA1'],
  },
  women: {
    x: 0, y: 0, z: 0, concepts: ['FMA1'],
  },
});

const places = [
  'rosto', 'topo-da-cabeca', 'coracao', 'abdome', 'pancreas', 'figado', 'lobo-frontal',
].map(place);

const product = (
  benefits: string,
  expectation: string,
): Product => ({
  type: 'peptide',
  texts: { summary: { pt: 'Peptídeo de teste.' } },
  guide: {
    texts: {
      benefits: { pt: benefits },
      expectationTimeline: { pt: expectation },
    },
  },
} as unknown as Product);

describe('the published reading of a peptide (005/FR-029)', () => {
  test('splits the prose of liraglutide into its published spans', () => {
    const reading = peptideReading(product(
      JSON.stringify([
        'Promove perda de peso significativa',
        'Melhora o controle glicêmico no diabetes tipo 2',
        'Reduz o apetite e a ingestão calórica',
        'Pode reduzir o risco cardiovascular',
        'Retarda o esvaziamento gástrico',
      ]),
      [
        'A supressão do apetite pode começar em poucos dias.',
        'Perda de peso e melhorias glicêmicas geralmente são observadas em 2–4 semanas,',
        'com efeitos máximos em 12–24 semanas.',
      ].join(' '),
    ), places);
    expect(reading.timeline.map(({ label }) => label)).toEqual([
      'poucos dias', '2–4 semanas', '12–24 semanas',
    ]);
    expect(reading.timeline.map(({ span }) => span)).toEqual([
      null,
      { from: 2, to: 4, unit: 'semana' },
      { from: 12, to: 24, unit: 'semana' },
    ]);
    expect(reading.expectation).toBe('');
    expect(reading.effects.map(({ place: spot }) => spot?.slug ?? null)).toEqual([
      null, 'pancreas', null, 'coracao', 'abdome',
    ]);
    expect(reading.effects.map(({ system }) => system)).toEqual([
      null, 'digestive', null, 'cardiovascular', 'digestive',
    ]);
  });

  test('splits AOD9604 on the spans written with a', () => {
    const reading = peptideReading(product(
      '["Promove a perda de gordura"]',
      [
        'Os efeitos de perda de gordura podem ser observados em 4 a 6 semanas',
        'de uso consistente, com resultados ótimos após 8 a 12 semanas.',
      ].join(' '),
    ));
    expect(reading.timeline.map(({ label }) => label)).toEqual([
      '4 a 6 semanas', '8 a 12 semanas',
    ]);
  });

  test('keeps the labelled stages of BPC-157', () => {
    const reading = peptideReading(product(
      '[]',
      'Dias 1-5: redução de edema → Sem 1-2: menos dor',
    ));
    expect(reading.timeline).toEqual([
      {
        label: 'Dias 1-5',
        text: 'redução de edema',
        span: { from: 1, to: 5, unit: 'dia' },
      },
      {
        label: 'Sem 1-2',
        text: 'menos dor',
        span: { from: 1, to: 2, unit: 'semana' },
      },
    ]);
  });

  test('keeps a labelled stage with no number as a mark', () => {
    const reading = peptideReading(product(
      '[]',
      'Sem 8-12: consolidação → Off (pós-ciclo): manutenção',
    ));
    expect(reading.timeline.map(({ label, span }) => ({ label, span }))).toEqual([
      { label: 'Sem 8-12', span: { from: 8, to: 12, unit: 'semana' } },
      { label: 'Off (pós-ciclo)', span: null },
    ]);
  });

  test('names a place only when the published words name it', () => {
    expect(placeSlugOf('Promove regeneração da pele e reduz rugas')).toBe('rosto');
    expect(placeSlugOf('Pode melhorar o crescimento capilar')).toBe('topo-da-cabeca');
    expect(placeSlugOf('Reduz inflamação e estresse oxidativo')).toBeNull();
    expect(placeSlugOf('Promove perda de peso significativa')).toBeNull();
    expect(placeSlugOf('Redução de gordura visceral abdominal')).toBe('abdome');
    expect(placeSlugOf('Neuroproteção do sistema nervoso central')).toBe('lobo-frontal');
    expect(placeSlugOf('Potencial melhora da função cognitiva')).toBe('lobo-frontal');
    expect(placeSlugOf('Preservação de massa muscular')).toBe('joelho');
    expect(placeSlugOf('feedback negativo hipotalâmico-hipofisário')).toBe('hipofise');
    expect(placeSlugOf('Reduz o apetite e a ingestão calórica')).toBeNull();
  });

  test('maps GHK skin and hair, and leaves inflammation without a place', () => {
    const reading = peptideReading(product(
      JSON.stringify([
        'Promove regeneração da pele e reduz rugas',
        'Pode melhorar o crescimento capilar',
        'Reduz inflamação e estresse oxidativo',
      ]),
      'A textura da pele melhora em 2-4 semanas.',
    ), places);
    expect(reading.effects.map(({ place: spot }) => spot?.slug ?? null)).toEqual([
      'rosto', 'topo-da-cabeca', null,
    ]);
    expect(reading.effects.map(({ system }) => system)).toEqual([null, null, null]);
    expect(reading.timeline.map(({ label }) => label)).toEqual(['2-4 semanas']);
    expect(reading.timeline[0]?.span).toEqual({ from: 2, to: 4, unit: 'semana' });
  });

  test('leaves TB-500 without effects and without a timeline', () => {
    const reading = peptideReading(product('[]', ''));
    expect(reading.effects).toEqual([]);
    expect(reading.timeline).toEqual([]);
    expect(reading.expectation).toBe('');
  });

  test('reads the English page from the English published text', () => {
    const reading = peptideReading({
      type: 'peptide',
      texts: { summary: { pt: 'Resumo em português.', en: 'English summary.' } },
      guide: {
        texts: {
          mechanism: { pt: 'Age no receptor.', en: 'It acts on the receptor.' },
          benefits: { pt: '["Menos dor"]', en: '["Less pain"]' },
          expectationTimeline: { pt: 'Em 2 semanas.', en: 'In 2 weeks.' },
        },
      },
    } as unknown as Product, [], 'en');
    expect(reading.what).toBe('English summary.');
    expect(reading.how).toBe('It acts on the receptor.');
    expect(reading.effects.map(({ text }) => text)).toEqual(['Less pain']);
    expect(reading.timeline[0]?.text).toContain('In 2 weeks.');
  });

  test('032/FR-004, 005/AC-029.10 maps English published anatomy and numeric spans', () => {
    const reading = peptideReading({
      type: 'peptide',
      texts: {},
      guide: {
        texts: {
          benefits: {
            en: JSON.stringify([
              'Improves skin texture and wrinkles',
              'Supports hair growth',
              'May reduce cardiovascular risk',
              'Delays gastric emptying',
              'Improves glycemic control',
              'Supports cognitive function',
              'Reduces inflammation',
            ]),
          },
          expectationTimeline: {
            en: 'Skin texture improves in 2 to 4 weeks. Maximum effects occur in 12–24 weeks.',
          },
        },
      },
    } as unknown as Product, places, 'en');
    expect(reading.effects.map(({ place: spot }) => spot?.slug ?? null)).toEqual([
      'rosto', 'topo-da-cabeca', 'coracao', 'abdome', 'pancreas', 'lobo-frontal', null,
    ]);
    expect(reading.effects.map(({ system }) => system)).toEqual([
      null, null, 'cardiovascular', 'digestive', 'digestive', 'nervous', null,
    ]);
    expect(reading.timeline.map(({ label, span }) => ({ label, span }))).toEqual([
      { label: '2 to 4 weeks', span: { from: 2, to: 4, unit: 'semana' } },
      { label: '12–24 weeks', span: { from: 12, to: 24, unit: 'semana' } },
    ]);
  });

  test('032/FR-004, 005/AC-029.10 keeps English named and unnumbered spans faithful', () => {
    const reading = peptideReading({
      type: 'peptide',
      texts: {},
      guide: {
        texts: {
          expectationTimeline: { en: 'Days 1-5: less swelling → Weeks 2 to 4: recovery → Off: maintenance' },
        },
      },
    } as unknown as Product, [], 'en');
    expect(reading.timeline.map(({ label, span }) => ({ label, span }))).toEqual([
      { label: 'Days 1-5', span: { from: 1, to: 5, unit: 'dia' } },
      { label: 'Weeks 2 to 4', span: { from: 2, to: 4, unit: 'semana' } },
      { label: 'Off', span: null },
    ]);
    expect(placeSlugOf('Supports liver health')).toBe('figado');
    expect(placeSlugOf('Supports pituitary function')).toBe('hipofise');
    expect(placeSlugOf('Reduces appetite')).toBeNull();
  });

  test('keeps prose without a span as one station', () => {
    const reading = peptideReading(product(
      '[]',
      'Não aplicável — desenvolvimento clínico descontinuado.',
    ));
    expect(reading.timeline).toEqual([{
      label: '',
      text: 'Não aplicável — desenvolvimento clínico descontinuado.',
      span: null,
    }]);
  });
});
