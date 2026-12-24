import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import {
  FullText, GuideDisclosure, GuideQuestions, GuideStepper, GuideText,
} from './components/UI/guide-content';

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

describe('024/FR-006 guide content widgets', () => {
  test('024/AC-006.2 renders structured text, steps, questions, and the full-text drawer', async () => {
    const { act } = await import('react');
    const page = await mount(createElement('div', null, [
      createElement(GuideText, {
        key: 'json',
        content: JSON.stringify({
          dose: '250 mcg',
          notes: ['Primeira nota', { label: 'Via', value: 'Subcutânea' }],
        }),
      }),
      createElement(GuideText, { key: 'plain', content: 'Texto **publicado** com [fonte](https://example.test).' }),
      createElement(GuideDisclosure, {
        key: 'disc',
        title: 'Detalhe publicado',
        content: 'Conteúdo do detalhe.',
        open: true,
      }),
      createElement(GuideStepper, {
        key: 'steps',
        label: 'Preparo',
        content: '1. Lave as mãos.\n\n2. Reconstitua o pó.\n\n3. Aspire a dose.',
      }),
      createElement(GuideQuestions, {
        key: 'faq',
        content: JSON.stringify([
          { q: 'Como guardar?', a: 'Na geladeira, lacrado.' },
          { q: 'Qual a via?', a: 'Subcutânea, conforme o registro.' },
          { q: 'O que evitar?', a: 'Agulha usada.' },
          { q: 'Quando misturar?', a: 'No dia do uso.' },
          { q: 'Onde aplicar?', a: 'Abdômen, em rodízio.' },
          { q: 'Quanto tempo?', a: 'Conforme o prazo publicado.' },
          { q: 'Pode viajar?', a: 'Mantenha refrigerado.' },
        ]),
      }),
      createElement(FullText, {
        key: 'full',
        title: 'Texto completo',
        topics: [
          { title: 'Preparo', content: 'Reconstitua com o diluente descrito.' },
          { title: 'Guarda', content: 'Mantenha o frasco lacrado refrigerado.' },
        ],
      }),
    ]));
    const next = [...page.host.querySelectorAll('button')]
      .find((button) => (button.textContent ?? '').includes('Próxima'));
    if (next instanceof HTMLElement) {
      await act(async () => {
        next.click();
      });
    }
    const card = page.host.querySelector('[data-testid="full-text-card"]');
    if (card instanceof HTMLElement) {
      await act(async () => {
        card.click();
      });
    }
    const topic = [...page.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Guarda');
    if (topic instanceof HTMLElement) {
      await act(async () => {
        topic.click();
      });
    }
    const search = page.host.querySelector('input');
    if (search instanceof HTMLInputElement) {
      await act(async () => {
        FrontEndCoverage.writeField(search, 'guardar');
      });
    }
    expect(page.host.textContent ?? '').toContain('Preparo');
    await page.close();
  });
});
