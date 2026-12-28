import { createElement } from 'react';
import {
  describe, expect, mock, test,
} from 'bun:test';
import { ApiFailure, type GrantedSectionResponse } from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { GrantedContent } from './pages/professional/sections';

mock.module('./api', () => ({
  api: {
    writeGrantedDiary: () => Promise.reject(new ApiFailure(404, 'not_found', [])),
    writeGrantedPlan: () => Promise.reject(new ApiFailure(400, 'refused', ['day-invalid'])),
    writeGrantedRecord: () => Promise.reject(new ApiFailure(404, 'not_found', [])),
    writeGrantedBody: () => Promise.reject(new ApiFailure(400, 'validation_failed', [])),
    writeGrantedAssessment: () => Promise.reject(new ApiFailure(404, 'not_found', [])),
  },
}));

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

  test('033/FR-009 renders the granted write forms', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { default: FormatLocale } = await import('./format');
    FormatLocale.set('pt');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const writable: Content[] = [
      { section: 'diary', days: [] },
      { section: 'plan', days: [] },
      { section: 'record', checkIns: [] },
      { section: 'body', weights: [], measurements: [] },
      { section: 'assessment', assessment: null },
    ];
    await writable.reduce(async (previous, content) => {
      await previous;
      await act(async () => {
        root.render(createElement(GrantedContent, {
          content,
          personId: 'person-1',
          token: 'token',
          today: '2026-12-20',
          writable: true,
          onWritten: () => {},
        }));
      });
      expect(host.querySelector(`[data-testid="granted-${content.section}-write"]`)).not.toBeNull();
    }, Promise.resolve());
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  test('033/FR-009 write forms show the API refusal', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { default: FormatLocale } = await import('./format');
    FormatLocale.set('pt');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const contents: Content[] = [
      { section: 'diary', days: [] },
      { section: 'plan', days: [] },
      { section: 'record', checkIns: [] },
      { section: 'body', weights: [], measurements: [] },
      { section: 'assessment', assessment: null },
    ];
    const fill = async (selector: string, value: string) => {
      const field = host.querySelector(selector);
      if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) {
        throw new Error(`Missing field ${selector}`);
      }
      await act(async () => { FrontEndCoverage.writeField(field, value); });
    };
    const save = async (selector: string) => {
      const button = host.querySelector(selector);
      if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing save ${selector}`);
      await act(async () => { button.click(); });
      await FrontEndCoverage.waitUntilText(
        host,
        act,
        /Could not|Não foi possível|access may have ended|acesso pode ter/u,
      );
    };
    await contents.reduce(async (previous, content) => {
      await previous;
      await act(async () => {
        root.render(createElement(GrantedContent, {
          content,
          personId: 'person-1',
          token: 'token',
          today: '2026-12-20',
          writable: true,
          onWritten: () => {},
        }));
      });
      if (content.section === 'diary') {
        const meal = host.querySelector('[data-testid="professional-diary-meal"]');
        if (!(meal instanceof HTMLSelectElement)) throw new Error('Missing diary meal.');
        await act(async () => {
          meal.value = 'dinner';
          meal.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await fill('[data-testid="professional-diary-food-id"]', 'food-1');
        await save('[data-testid="professional-diary-save"]');
      }
      if (content.section === 'plan') {
        await fill('[data-testid="professional-plan-food-id"]', 'food-1');
        await save('[data-testid="professional-plan-save"]');
      }
      if (content.section === 'record') {
        await fill('[data-testid="professional-record-hunger"]', '');
        await fill('[data-testid="professional-record-hunger"]', '3');
        await fill('[data-testid="professional-record-sleep"]', '');
        await fill('[data-testid="professional-record-sleep"]', '7');
        await save('[data-testid="professional-record-save"]');
      }
      if (content.section === 'body') {
        await fill('[data-testid="professional-body-weight"]', '78.4');
        await save('[data-testid="professional-body-save"]');
      }
      if (content.section === 'assessment') {
        await fill('[data-testid="professional-assessment-reason"]', 'Coverage');
        await save('[data-testid="professional-assessment-save"]');
      }
      expect(host.querySelector('[role="alert"]')?.textContent ?? '').toMatch(
        /Could not|Não foi possível|access may have ended|acesso pode ter/u,
      );
    }, Promise.resolve());
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
