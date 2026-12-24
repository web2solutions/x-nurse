import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import {
  MaterialsGrid, PreparationArt, PublishedRows, StorageWidget, TechniqueWidget,
} from './components/UI/guide-visuals';
import { CurtainArt } from './components/UI/scenes/curtain-art';
import { MaskedField } from './components/UI/masked-field';

async function mount(view: unknown): Promise<{
  host: HTMLElement;
  close: () => Promise<void>;
}> {
  FrontEndCoverage.ensureDom();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(view as never);
  });
  return {
    host,
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('024/FR-006 guide visuals', () => {
  test('024/AC-006.2 draws preparation, storage, technique, and published rows', async () => {
    const { act } = await import('react');
    const page = await mount(createElement('div', null, [
      createElement(PreparationArt, { key: 'prep' }),
      createElement(MaterialsGrid, {
        key: 'mat',
        materials: ['Seringa', 'Água bacteriostática', 'Álcool', 'Descarte', 'Frasco'],
      }),
      createElement(StorageWidget, {
        key: 'store',
        temperature: '2–8 °C',
        sealedDays: 90,
        mixedDays: 28,
        content: 'Guarde o frasco lacrado na geladeira.',
      }),
      createElement(TechniqueWidget, {
        key: 'tech',
        content: 'Aplique por via subcutânea no abdômen, na coxa e no braço, em rodízio, com agulha estéril em ângulo de 45 graus. Também nas costas e no glúteo.',
        additional: 'Lave as mãos. Prepare o local.',
      }),
      createElement(PublishedRows, {
        key: 'rows',
        title: 'Faixas descritas',
        rows: [
          {
            name: 'Beginner', dose: '250 mcg', frequency: 'Daily', route: 'subcutaneous',
          },
          {
            name: 'Moderate', dose: '500 mcg', vial: '5 mg', ml: '2',
          },
        ],
      }),
      createElement(CurtainArt, {
        key: 'curtain',
        strands: [['#22d3ee', '#38bdf8'], ['#f59e0b']],
        selected: 0,
      }),
      createElement(MaskedField, {
        key: 'mask',
        label: 'Documento',
        value: '123',
        revealed: false,
      }),
      createElement(MaskedField, {
        key: 'open',
        label: 'Documento',
        value: '123',
        revealed: true,
      }),
    ]));
    expect(page.host.textContent ?? '').toContain('Seringa');
    const mixed = [...page.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Reconstituído');
    if (mixed instanceof HTMLElement) {
      await act(async () => {
        mixed.click();
      });
    }
    const site = [...page.host.querySelectorAll('button')]
      .find((button) => (button.textContent ?? '').includes('Abdômen')
        || (button.textContent ?? '').includes('Coxa'));
    if (site instanceof HTMLElement) {
      await act(async () => {
        site.click();
      });
    }
    const back = [...page.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Costas');
    if (back instanceof HTMLElement) {
      await act(async () => {
        back.click();
      });
    }
    const row = [...page.host.querySelectorAll('button')]
      .find((button) => (button.textContent ?? '').includes('500'));
    if (row instanceof HTMLElement) {
      await act(async () => {
        row.click();
      });
    }
    expect(page.host.textContent ?? '').toContain('123');
    await page.close();
  });

  test('024/AC-006.2 shows the empty storage and technique cases', async () => {
    const page = await mount(createElement('div', null, [
      createElement(StorageWidget, { key: 'empty-store' }),
      createElement(TechniqueWidget, {
        key: 'empty-tech',
        content: 'Consulte o registro publicado.',
      }),
      createElement(PublishedRows, { key: 'empty-rows', title: 'Vazio', rows: [] }),
    ]));
    expect(page.host.textContent ?? '').toContain('Consulte o rótulo');
    await page.close();
  });
});
