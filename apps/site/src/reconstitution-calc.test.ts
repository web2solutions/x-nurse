import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { ApplicationWizard } from './components/application-wizard';
import { HandlingStates } from './components/handling-states';
import { ReconstitutionCalc } from './components/reconstitution-calc';
import { TowerStage } from './components/guides/tower-stage';

async function renderCalc(props: {
  vialOptions?: number[];
  doseOptions?: number[];
  defaultWaterMl?: number;
  defaultDoseMcg?: number;
  compact?: boolean;
}): Promise<{
    text: () => string;
    click: () => Promise<void>;
    unmount: () => Promise<void>;
    host: HTMLElement;
  }> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(createElement(ReconstitutionCalc, props));
  });
  return {
    host,
    text: () => host.textContent ?? '',
    click: async () => {
      const controls = [...host.querySelectorAll('button')].slice(0, 12);
      await controls.reduce(async (chain, node) => {
        await chain;
        await act(async () => {
          node.click();
        });
      }, Promise.resolve());
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('024/FR-006 reconstitution calculator', () => {
  test('024/AC-006.2 renders the free calculator and the vial planner', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const free = await renderCalc({});
    expect(free.text()).toContain('Frasco');
    await free.unmount();

    window.location.hash = '#calculo=5-2-250';
    const planner = await renderCalc({
      vialOptions: [5, 10],
      doseOptions: [250, 500, 1000],
      defaultWaterMl: 2,
      defaultDoseMcg: 250,
    });
    await planner.click();
    expect(planner.text()).toContain('mg');
    await planner.unmount();
    window.location.hash = '';
  });

  test('024/AC-006.2 renders handling, the stack tower, and the application wizard', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    FrontEndCoverage.ensureDom();
    window.location.hash = '#armazenamento';
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(
        'div',
        null,
        createElement(HandlingStates, {
          caption: 'Guarde fechado.',
          aside: 'Depois de misturar, use em poucos dias.',
          sealed: '30 dias a 2–8 °C',
          mixed: '28 dias',
          temperature: '2–8 °C',
          note: 'Não congele.',
          minDays: 21,
          maxDays: 28,
          why: 'O registro cita a geladeira.',
        }),
        createElement(TowerStage, {
          color: '#4265f9',
          className: 'h-40',
          plans: [{
            name: 'Base',
            href: '/stacks/base',
            span: 'week',
            length: 8,
            blocks: [{
              slug: 'bpc-157',
              name: 'BPC-157',
              href: '/peptideos/bpc-157',
              color: '#4265f9',
              times: [[1, 4]],
            }],
          }],
        }),
        createElement(ApplicationWizard, {
          caption: 'Aplicação citada.',
          aside: 'Via subcutânea.',
          sealed: '30 dias a 2–8 °C',
          mixed: '28 dias',
          temperature: '2–8 °C',
          storageNote: 'Geladeira.',
          minDays: 21,
          maxDays: 28,
          why: 'O registro cita a geladeira.',
          materials: ['Seringa', 'Água'],
          materialsText: 'Seringa e água.',
          preparation: '1. Misture.\n2. Guarde.',
          reconstitution: [{ water: '2' }],
          technique: 'Subcutânea.',
          additional: 'Não compartilhe a agulha.',
          route: 'Subcutânea',
          injectable: true,
          allowMap: true,
          oralDoses: ['250 mcg'],
          vials: [5, 10],
          waterMl: 2,
          defaultDose: 250,
          doseChoices: [250, 500],
          commonDose: '250 mcg',
          frequency: 'diária',
          syringe: { marks: '10' },
        }),
      ));
    });
    const controls = [...host.querySelectorAll('button')].slice(0, 8);
    await controls.reduce(async (chain, node) => {
      await chain;
      await act(async () => {
        node.click();
      });
    }, Promise.resolve());
    expect(host.textContent ?? '').toContain('Guarde fechado');
    await act(async () => {
      root.unmount();
    });
    host.remove();
    window.location.hash = '';
  });

  test('024/T-007 024/AC-006.2 edits free mass and copies only the calculation into the hash', async () => {
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    window.location.hash = '#calculo=7-2-250';
    const planner = await renderCalc({ vialOptions: [5, 10], doseOptions: [250] });
    try {
      const mass = planner.host.querySelector<HTMLInputElement>('input[step="0.5"]');
      if (!mass) throw new Error('A custom mass must expose the free field.');
      expect(mass.value).toBe('7');
      await act(async () => { FrontEndCoverage.writeField(mass, '8'); });
      const copy = [...planner.host.querySelectorAll('button')]
        .find((node) => node.textContent === 'Copiar link deste cálculo');
      if (!copy) throw new Error('Missing calculation share action.');
      await act(async () => { copy.click(); });
      expect(await navigator.clipboard.readText()).toBe(
        `${window.location.href.split('#')[0]}#calculo=8-2-250`,
      );
      expect(planner.text()).toContain('Link do cálculo copiado.');
      await act(async () => { FrontEndCoverage.writeField(mass, ''); });
      expect(mass.value).toBe('');
    } finally {
      await planner.unmount();
      window.location.hash = '';
    }
  });

  test('024/T-007 024/AC-006.2 keeps oral records separate from syringe calculations', async () => {
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const base = {
      caption: 'Registro único.',
      aside: '',
      sealed: '30 dias fechado',
      mixed: '',
      temperature: '',
      storageNote: '',
      minDays: null,
      maxDays: null,
      why: '',
      materials: [],
      materialsText: 'Material registrado.',
      preparation: '',
      reconstitution: [],
      technique: 'Registro da via.',
      additional: '',
      route: 'Oral',
      injectable: false,
      allowMap: false,
      oralDoses: [],
      vials: [],
      waterMl: null,
      defaultDose: null,
      doseChoices: [],
      commonDose: '',
      frequency: 'diária',
      syringe: null,
    };
    const move = async () => {
      const next = [...host.querySelectorAll('button')]
        .find((button) => button.textContent?.includes('Próximo'));
      if (!next) throw new Error('Missing wizard next action.');
      await act(async () => { next.click(); });
    };
    try {
      await act(async () => { root.render(createElement(ApplicationWizard, base)); });
      expect(host.textContent).toContain('30 dias');
      await move();
      expect(host.textContent).toContain('Material registrado.');
      await move();
      expect(host.textContent).toContain('Via descrita: Oral');
      await move();
      expect(host.textContent).toContain('Não há volume de seringa para esta via.');
      expect(host.textContent).toContain('O registro não traz uma quantidade usual citada.');
      await act(async () => {
        root.render(createElement(ApplicationWizard, { ...base, oralDoses: ['250 mcg'] }));
      });
      expect(host.textContent).toContain('não entram na seringa');
      await act(async () => {
        root.render(createElement(ApplicationWizard, {
          ...base, injectable: true, allowMap: true, waterMl: 5,
        }));
      });
      expect(host.textContent).toContain('não traz a massa do frasco');
      await act(async () => {
        root.render(createElement(HandlingStates, {
          caption: '',
          aside: '',
          sealed: '',
          mixed: '',
          temperature: '',
          note: '',
          minDays: null,
          maxDays: null,
          why: '',
        }));
      });
      expect(host.textContent).toContain('não traz um aviso específico');
    } finally {
      await act(async () => { root.unmount(); });
      host.remove();
    }
  });
});
