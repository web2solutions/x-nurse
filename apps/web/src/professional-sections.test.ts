import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiFailure, type GrantedSectionResponse, type ProfessionalMe,
} from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { api } from './api';
import { ProfessionalRequestCard } from './pages/professional/request';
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

const meOf = (status: ProfessionalMe['status'], extra: Partial<ProfessionalMe> = {}): ProfessionalMe => ({
  name: 'Clara Lima',
  council: 'CRN',
  region: 'BR',
  registration: '12345',
  email: 'clara@example.com',
  status,
  reason: extra.reason ?? null,
  ...extra,
});

describe('033 professional registration request', () => {
  test('032/FR-001 shows every registration status and maps request failures', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { default: FormatLocale } = await import('./format');
    FormatLocale.set('pt');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const originals = {
      me: api.professionalMe.bind(api),
      request: api.requestProfessional.bind(api),
      correct: api.correctRegistration.bind(api),
    };
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const paint = async () => {
      await act(async () => {
        root.render(createElement(
          QueryClientProvider,
          { client },
          createElement(ProfessionalRequestCard, { token: 'token' }),
        ));
      });
      await FrontEndCoverage.waitUntilSettled(host, act);
    };
    const show = async (next: ProfessionalMe) => {
      api.professionalMe = async () => next;
      client.setQueryData(['professional', 'me', 'token'], next);
      await paint();
    };
    const fill = async () => {
      const name = host.querySelector('input[name="name"]');
      const council = host.querySelector('input[name="council"]');
      const region = host.querySelector('input[name="region"]');
      const registration = host.querySelector('input[name="registration"]');
      const kind = host.querySelector('select[name="kind"]');
      if (!(name instanceof HTMLInputElement) || !(council instanceof HTMLInputElement)
        || !(region instanceof HTMLInputElement) || !(registration instanceof HTMLInputElement)
        || !(kind instanceof HTMLSelectElement)) {
        throw new Error('Missing registration fields');
      }
      await act(async () => {
        FrontEndCoverage.writeField(name, 'Clara Lima');
        FrontEndCoverage.writeField(council, 'CRN');
        FrontEndCoverage.writeField(region, 'BR');
        FrontEndCoverage.writeField(registration, '12345');
        kind.value = 'nutritionist';
        kind.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
    const submit = async () => {
      const button = [...host.querySelectorAll('button')].find((node) => (
        node.getAttribute('type') === 'submit'
      ));
      if (!(button instanceof HTMLButtonElement)) throw new Error('Missing request submit');
      await act(async () => { button.click(); });
      await FrontEndCoverage.waitUntilSettled(host, act);
    };
    try {
      api.professionalMe = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      api.requestProfessional = async () => {
        throw new ApiFailure(409, 'already_requested', []);
      };
      await paint();
      await fill();
      await submit();
      expect(host.textContent).toMatch(/já tem um cadastro profissional|already has a professional registration/u);
      api.requestProfessional = async () => {
        throw new ApiFailure(400, 'validation_failed', []);
      };
      await submit();
      expect(host.textContent).toMatch(/nome, o tipo, o país|name, kind, country/u);
      api.requestProfessional = async () => {
        throw new Error('network');
      };
      await submit();
      expect(host.textContent).toMatch(/Não foi possível enviar|Could not send the request/u);
      api.requestProfessional = async () => meOf('pending', {
        kind: 'nutritionist', country: 'BR', authority: 'CRN',
      });
      await submit();
      await FrontEndCoverage.waitUntilSettled(host, act);

      await show(meOf('pending', {
        kind: 'nutritionist', country: 'BR', authority: 'CRN',
      }));
      expect(host.querySelector('[data-testid="professional-status"]')?.textContent)
        .toMatch(/Em análise|Em revisão|Under review/u);

      await show(meOf('approved'));
      expect(host.querySelector('[data-testid="professional-status"]')?.textContent)
        .toMatch(/Aprovado|Approved/u);

      await show(meOf('suspended', { reason: 'Cadastro incompleto' }));
      expect(host.textContent).toMatch(/Suspenso|Suspended/u);
      expect(host.textContent).toMatch(/Cadastro incompleto/u);

      api.correctRegistration = async () => meOf('pending');
      await show(meOf('refused', { reason: 'Número inválido' }));
      expect(host.textContent).toMatch(/Recusado|Refused/u);
      await fill();
      await submit();
      await FrontEndCoverage.waitUntilSettled(host, act);
    } finally {
      api.professionalMe = originals.me;
      api.requestProfessional = originals.request;
      api.correctRegistration = originals.correct;
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});
