import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import type { GrantedSectionResponse } from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { GrantedContent } from './pages/professional/sections';

type Content = GrantedSectionResponse['content'];

const nutrients = {
  calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
};

const filled: Content[] = [
  {
    section: 'diary',
    days: [
      {
        localDay: '2026-12-20',
        target: {
          calories: 2200, protein: 160, carbohydrate: 220, fat: 70,
        },
        entries: [{
          foodName: 'Arroz branco',
          grams: 100,
          mealSlot: 'lunch',
          eatenAt: '12:30',
          nutrients,
        }, {
          foodName: null,
          grams: 50,
          mealSlot: null,
          eatenAt: null,
          nutrients: {
            calories: null, protein: null, carbohydrate: null, fat: null,
          },
        }],
      },
      { localDay: '2026-12-19', target: null, entries: [] },
    ],
  },
  { section: 'diary', days: [] },
  {
    section: 'body',
    weights: [{ localDay: '2026-12-20', weightKg: 78.4 }],
    measurements: [{
      localDay: '2026-12-20',
      values: { waistCm: 82, chestMm: null },
      manualBodyFatPercent: 14,
    }],
  },
  { section: 'body', weights: [], measurements: [] },
  {
    section: 'plan',
    days: [{
      localDay: '2026-12-20',
      meals: [{
        mealSlot: 'breakfast',
        outcome: 'eaten',
        items: [{ foodName: 'Ovos', grams: 120 }],
      }, {
        mealSlot: 'dinner',
        outcome: null,
        items: [{ foodName: 'Frango', grams: 150 }],
      }],
    }],
  },
  { section: 'plan', days: [] },
  {
    section: 'record',
    checkIns: [{
      localDay: '2026-12-20',
      hunger: 2,
      energy: 4,
      digestion: null,
      sleepHours: 7.5,
      note: 'Treino leve.',
    }, {
      localDay: '2026-12-19',
      hunger: null,
      energy: null,
      digestion: null,
      sleepHours: null,
      note: '',
    }],
  },
  { section: 'record', checkIns: [] },
  {
    section: 'assessment',
    assessment: {
      reason: 'Acompanhar o peso.',
      history: 'Sem restrição.',
      allergies: '',
      restrictions: 'Lactose',
      routine: 'Treino 4x',
      updatedOn: '2026-12-18',
    },
  },
  { section: 'assessment', assessment: null },
];

describe('024/FR-006 professional granted sections', () => {
  test('024/AC-006.2 renders every granted section, filled and empty', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { default: FormatLocale } = await import('./format');
    FormatLocale.set('pt');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const expected = [
      'Arroz branco', 'Nenhum alimento registrado nesta semana.',
      '82,0 cm', 'Nenhum peso ou medida nos últimos 180 dias.',
      'Frango', 'Nenhuma refeição planejada nesta semana.',
      'Treino leve.', 'Nenhum check-in diário nesta semana.',
      'Acompanhar o peso.', 'A pessoa ainda não preencheu a avaliação.',
    ];
    await filled.reduce(async (previous, content, index) => {
      await previous;
      await act(async () => {
        root.render(createElement(GrantedContent, {
          content,
          personId: 'person-1',
          token: 'token',
          today: '2026-12-20',
          writable: false,
          onWritten: () => {},
        }));
      });
      const text = expected[index];
      if (!text) throw new Error(`Missing expectation for ${content.section}.`);
      expect(host.textContent).toContain(text);
    }, Promise.resolve());
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
