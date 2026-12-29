import {
  describe, expect, mock, test,
} from 'bun:test';

let placesFailed = false;
const products = new Map<string, unknown>();
const places = [
  {
    slug: 'coracao',
    name: 'Coração',
    system: 'cardiovascular',
    men: {
      x: 0, y: 0, z: 0, concepts: ['FMA1'],
    },
    women: {
      x: 0, y: 0, z: 0, concepts: ['FMA1'],
    },
  },
];
mock.module('../../../../lib/site-request-locale', () => ({
  requestLocale: async () => 'pt' as const,
}));
mock.module('../../../../lib/catalog', () => ({
  catalog: {
    publicProduct: async (slug: string) => {
      const product = products.get(slug);
      if (product instanceof Error) throw product;
      return product ?? null;
    },
    publicCollaterals: async () => {
      if (placesFailed) throw new Error('collaterals unavailable');
      return { places };
    },
  },
  localText: (texts: { summary?: { pt?: string } }) => texts.summary?.pt ?? '',
}));

const { GET } = await import('./route');

const ask = (slug: string) => GET(new Request(`http://site.test/peptideos/texto/${slug}`), {
  params: Promise.resolve({ slug }),
});

describe('GET /peptideos/texto/[slug]', () => {
  test('returns the published summary, effects, and timeline of a peptide', async () => {
    products.set('aod9604', {
      type: 'peptide',
      texts: { summary: { pt: 'Fragmento do HGH.' } },
      guide: {
        texts: {
          mechanism: { pt: 'Estimula a lipólise.' },
          benefits: { pt: '["Promove a perda de gordura"]' },
          expectationTimeline: {
            pt: [
              'Os efeitos podem ser observados em 4 a 6 semanas',
              'de uso consistente, com resultados ótimos após 8 a 12 semanas.',
            ].join(' '),
          },
        },
      },
    });
    const response = await ask('aod9604.json');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      what: 'Fragmento do HGH.',
      how: 'Estimula a lipólise.',
      effects: [{ text: 'Promove a perda de gordura', place: null, system: null }],
      timeline: [
        {
          label: '4 a 6 semanas',
          text: [
            'Os efeitos podem ser observados em 4 a 6 semanas',
            'de uso consistente, com resultados ótimos após',
          ].join(' '),
          span: { from: 4, to: 6, unit: 'semana' },
        },
        {
          label: '8 a 12 semanas',
          text: '8 a 12 semanas.',
          span: { from: 8, to: 12, unit: 'semana' },
        },
      ],
      expectation: '',
    });
  });

  test('splits a published timeline into its stages', async () => {
    products.set('bpc-157', {
      type: 'peptide',
      texts: { summary: { pt: 'Peptídeo de reparo.' } },
      guide: {
        texts: {
          expectationTimeline: {
            pt: 'Dias 1-5: redução de edema → Sem 1-2: menos dor',
          },
        },
      },
    });
    expect(await (await ask('bpc-157')).json()).toMatchObject({
      timeline: [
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
      ],
      expectation: '',
    });
  });

  test('answers not found for a missing item, and a failure the opening can try again', async () => {
    expect((await ask('nao-existe')).status).toBe(404);
    expect((await ask('bad slug')).status).toBe(404);
    products.set('quebrado', new Error('down'));
    expect((await ask('quebrado')).status).toBe(502);
  });
});

test('005/AC-029.11 a failed atlas read is retryable instead of an empty effect map', async () => {
  products.set('retry-atlas', { type: 'peptide', texts: {}, guide: null });
  placesFailed = true;
  expect((await ask('retry-atlas')).status).toBe(502);
  placesFailed = false;
  expect((await ask('retry-atlas')).status).toBe(200);
});
