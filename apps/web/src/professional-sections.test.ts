import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import { ApiFailure, type GrantedSectionResponse } from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { api } from './api';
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

  test('033/AC-009.1 granted write forms validate and save', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { default: FormatLocale } = await import('./format');
    FormatLocale.set('pt');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const foodId = '00000000-0000-4000-8000-000000000803';
    const saved: string[] = [];
    const originals = {
      diary: api.writeGrantedDiary.bind(api),
      plan: api.writeGrantedPlan.bind(api),
      body: api.writeGrantedBody.bind(api),
      record: api.writeGrantedRecord.bind(api),
      assessment: api.writeGrantedAssessment.bind(api),
    };
    api.writeGrantedDiary = async () => { saved.push('diary'); };
    api.writeGrantedPlan = async () => { saved.push('plan'); };
    api.writeGrantedBody = async () => { saved.push('body'); };
    api.writeGrantedRecord = async () => { saved.push('record'); };
    api.writeGrantedAssessment = async () => { saved.push('assessment'); };
    const render = async (content: Content) => {
      await act(async () => {
        root.render(createElement(GrantedContent, {
          content,
          personId: 'person-1',
          token: 'token',
          today: '2026-12-28',
          writable: true,
          onWritten: () => { saved.push(`written:${content.section}`); },
        }));
      });
    };
    const click = async (testId: string) => {
      const button = host.querySelector(`[data-testid="${testId}"]`);
      if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${testId}`);
      await act(async () => { button.click(); });
    };
    const fill = async (testId: string, value: string) => {
      const field = host.querySelector(`[data-testid="${testId}"]`);
      if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) {
        throw new Error(`Missing ${testId}`);
      }
      await act(async () => { FrontEndCoverage.writeField(field, value); });
    };
    const pick = async (testId: string, value: string) => {
      const meal = host.querySelector(`[data-testid="${testId}"]`);
      if (!(meal instanceof HTMLSelectElement)) throw new Error(`Missing ${testId}`);
      await act(async () => {
        meal.value = value;
        meal.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
    try {
      const diary = filled.find((content) => content.section === 'diary' && content.days.length > 0);
      const plan = filled.find((content) => content.section === 'plan' && content.days.length > 0);
      const body = filled.find((content) => content.section === 'body');
      const record = filled.find((content) => content.section === 'record');
      const assessment = filled.find((content) => content.section === 'assessment');
      if (!diary || !plan || !body || !record || !assessment) {
        throw new Error('Missing granted section fixtures.');
      }
      await render(diary);
      await click('professional-diary-save');
      expect(host.textContent).toMatch(/Escolha um alimento|Choose a food/u);
      await fill('professional-diary-food-id', 'x');
      await fill('professional-diary-grams', '0');
      await click('professional-diary-save');
      expect(host.textContent).toMatch(/quantidade positiva|positive amount/u);
      await pick('professional-diary-meal', 'dinner');
      api.writeGrantedDiary = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      await fill('professional-diary-food-id', foodId);
      await fill('professional-diary-grams', '100');
      await click('professional-diary-save');
      await FrontEndCoverage.waitUntilText(host, act, /acesso pode ter terminado|access may have ended/u);
      api.writeGrantedDiary = async () => {
        throw new Error('network');
      };
      await click('professional-diary-save');
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível registrar|Could not log this meal/u);
      api.writeGrantedDiary = async () => { saved.push('diary'); };
      await click('professional-diary-save');
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(saved).toContain('diary');
      expect(saved).toContain('written:diary');

      await render(plan);
      await click('professional-plan-save');
      expect(host.textContent).toMatch(/Escolha um alimento|Choose a food/u);
      await fill('professional-plan-food-id', 'x');
      await fill('professional-plan-grams', '0');
      await click('professional-plan-save');
      expect(host.textContent).toMatch(/quantidade positiva|positive amount/u);
      await pick('professional-plan-meal', 'dinner');
      api.writeGrantedPlan = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      await fill('professional-plan-food-id', foodId);
      await fill('professional-plan-grams', '120');
      await click('professional-plan-save');
      await FrontEndCoverage.waitUntilText(host, act, /acesso pode ter terminado|access may have ended/u);
      api.writeGrantedPlan = async () => {
        throw new Error('network');
      };
      await click('professional-plan-save');
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível salvar o plano|Could not save the plan/u);
      api.writeGrantedPlan = async () => { saved.push('plan'); };
      await click('professional-plan-save');
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(saved).toContain('plan');

      await render(body);
      await click('professional-body-save');
      expect(host.textContent).toMatch(/peso positivo|positive weight/u);
      api.writeGrantedBody = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      await fill('professional-body-weight', '72,5');
      await click('professional-body-save');
      await FrontEndCoverage.waitUntilText(host, act, /acesso pode ter terminado|access may have ended/u);
      api.writeGrantedBody = async () => {
        throw new Error('network');
      };
      await click('professional-body-save');
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível salvar o peso|Could not save weight/u);
      api.writeGrantedBody = async () => { saved.push('body'); };
      await click('professional-body-save');
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(saved).toContain('body');

      await render(record);
      await fill('professional-record-hunger', '');
      await fill('professional-record-hunger', '9');
      await fill('professional-record-hunger', '3');
      await fill('professional-record-energy', '4');
      await fill('professional-record-digestion', '2');
      await fill('professional-record-sleep', '');
      await fill('professional-record-sleep', '7,5');
      await fill('professional-record-note', 'Treino leve.');
      api.writeGrantedRecord = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      await click('professional-record-save');
      await FrontEndCoverage.waitUntilText(host, act, /acesso pode ter terminado|access may have ended/u);
      api.writeGrantedRecord = async () => {
        throw new Error('network');
      };
      await click('professional-record-save');
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível salvar o check-in|Could not save the check-in/u);
      api.writeGrantedRecord = async () => { saved.push('record'); };
      await click('professional-record-save');
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(saved).toContain('record');

      await render(assessment);
      await fill('professional-assessment-history', 'Sem restrição.');
      await fill('professional-assessment-reason', 'Acompanhar o peso.');
      api.writeGrantedAssessment = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      await click('professional-assessment-save');
      await FrontEndCoverage.waitUntilText(host, act, /acesso pode ter terminado|access may have ended/u);
      api.writeGrantedAssessment = async () => {
        throw new Error('network');
      };
      await click('professional-assessment-save');
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível salvar a avaliação|Could not save the assessment/u);
      api.writeGrantedAssessment = async () => { saved.push('assessment'); };
      await click('professional-assessment-save');
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(saved).toContain('assessment');
      expect(saved).toContain('written:assessment');
    } finally {
      api.writeGrantedDiary = originals.diary;
      api.writeGrantedPlan = originals.plan;
      api.writeGrantedBody = originals.body;
      api.writeGrantedRecord = originals.record;
      api.writeGrantedAssessment = originals.assessment;
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});
