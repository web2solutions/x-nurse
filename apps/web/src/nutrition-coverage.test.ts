import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

async function mount(path: string): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { App } = await import('./app');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  await act(async () => {
    root.render(createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        QueryClientProvider,
        { client },
        createElement(App),
      ),
    ));
  });
  await act(async () => {
    await FrontEndCoverage.pause(250);
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  return {
    host,
    act,
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

function click(node: Element | null | undefined): void {
  if (!(node instanceof HTMLElement)) throw new Error('Expected an enabled nutrition control.');
  node.click();
}

function choose(node: Element | null, value: string): void {
  if (!(node instanceof HTMLSelectElement)) throw new Error('Expected a nutrition select.');
  const option = [...node.options].find((entry) => entry.value === value);
  if (!option) throw new Error(`Missing nutrition option: ${value}`);
  // Native select state lives on the control the page already owns.
  // eslint-disable-next-line no-param-reassign
  node.value = option.value;
  const EventCtor = node.ownerDocument.defaultView?.Event ?? Event;
  node.dispatchEvent(new EventCtor('change', { bubbles: true }));
}

describe('024/FR-006 nutrition pages against the live catalog', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('nutrition');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 opens the diet list, one diet, and one catalog recipe', async () => {
    const list = await mount('/nutricao/dietas');
    await FrontEndCoverage.waitUntilText(list.host, list.act, /Cetogênica/u);
    expect(list.host.querySelector('a[href="/nutricao/dietas/cetogenica"]')).not.toBeNull();
    await list.close();
    const details = await mount('/nutricao/dietas/cetogenica');
    await FrontEndCoverage.waitUntilText(details.host, details.act, /Cetogênica/u);
    expect(details.host.querySelector('h1')?.textContent).toContain('Cetogênica');
    await details.close();
    const recipe = await mount(`/nutricao/receitas/${api.recipeId}`);
    await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="catalog-recipe-title"]');
    expect(recipe.host.querySelector('[data-testid="catalog-recipe-macros"]')?.textContent)
      .toContain('por porção');
    expect(recipe.host.querySelectorAll('[data-testid="catalog-recipe-items"] li').length)
      .toBeGreaterThan(0);
    await recipe.close();
    const nutrition = await mount('/nutricao');
    await FrontEndCoverage.waitUntilText(nutrition.host, nutrition.act, /Nutri/u);
    expect(nutrition.host.querySelector('a[href="/nutricao/alimentos"]')).not.toBeNull();
    await nutrition.close();
    const exams = await mount('/exames');
    await FrontEndCoverage.waitUntilText(exams.host, exams.act, /Exame/u);
    expect(exams.host.querySelector('h1')?.textContent).toContain('Exame');
    await exams.close();
  }, 360_000);

  test('024/AC-006.2 activates a diet, copies a recipe, and tags it', async () => {
    const list = await mount('/nutricao/dietas');
    await FrontEndCoverage.waitUntilSelector(list.host, list.act, '[data-testid="diet-active"]');
    const suggestionUse = list.host.querySelector('[data-testid="diet-suggestion-use"]');
    if (suggestionUse instanceof HTMLElement) {
      await list.act(async () => {
        click(suggestionUse);
      });
      await FrontEndCoverage.waitUntilSettled(list.host, list.act);
    }
    const suggestionDismiss = list.host.querySelector('[data-testid="diet-suggestion-dismiss"]');
    if (suggestionDismiss instanceof HTMLElement) {
      await list.act(async () => {
        click(suggestionDismiss);
      });
      await FrontEndCoverage.waitUntilSettled(list.host, list.act);
    }
    expect(list.host.querySelector('[data-testid="diet-clear"]')).not.toBeNull();
    await list.act(async () => {
      click(list.host.querySelector('[data-testid="diet-clear"]'));
    });
    await FrontEndCoverage.waitUntilSettled(list.host, list.act);
    await list.close();

    const jejum = await mount('/nutricao/dietas/jejum-intermitente');
    await FrontEndCoverage.waitUntilSelector(jejum.host, jejum.act, '[data-testid="diet-window"]');
    await jejum.act(async () => {
      choose(jejum.host.querySelector('[data-testid="diet-window"]'), '5/2');
    });
    await FrontEndCoverage.waitUntilSelector(jejum.host, jejum.act, '[data-testid="diet-low-days"]');
    const days = [...jejum.host.querySelectorAll('[data-testid="diet-low-days"] input')];
    await jejum.act(async () => {
      click(days[0]);
      click(days[1]);
    });
    await FrontEndCoverage.waitUntilSettled(jejum.host, jejum.act);
    expect(jejum.host.querySelector('[data-testid="diet-window-note"]')?.textContent ?? '')
      .toMatch(/5:2/u);
    await jejum.act(async () => {
      click(jejum.host.querySelector('[data-testid="diet-activate"]'));
    });
    await FrontEndCoverage.waitUntilSettled(jejum.host, jejum.act);
    await jejum.close();

    const atkins = await mount('/nutricao/dietas/atkins');
    await FrontEndCoverage.waitUntilSelector(atkins.host, atkins.act, '[data-testid="diet-atkins-phases"]');
    expect(atkins.host.querySelector('[data-testid="diet-atkins-phases"]')).not.toBeNull();
    await atkins.close();

    const recipe = await mount(`/nutricao/receitas/${api.recipeId}`);
    await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="catalog-recipe-copy"]');
    await recipe.act(async () => {
      click(recipe.host.querySelector('[data-testid="catalog-recipe-copy"]'));
    });
    await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="catalog-recipe-copied"]');
    expect(recipe.host.querySelector('[data-testid="catalog-recipe-copied"]')).not.toBeNull();
    await recipe.close();

    const foods = await mount('/nutricao/alimentos');
    const recipesTab = [...foods.host.querySelectorAll('[role="tab"], button')]
      .find((node) => (node.textContent ?? '').trim() === 'Receitas');
    await foods.act(async () => {
      click(recipesTab);
    });
    await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[data-testid="catalog-recipes"]');
    await foods.act(async () => {
      choose(foods.host.querySelector('[data-testid="recipe-filter-diet"]'), 'cetogenica');
      choose(foods.host.querySelector('[data-testid="recipe-filter-occasion"]'), 'breakfast');
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    const search = foods.host.querySelector('[data-testid="recipe-filter-search"]');
    if (!(search instanceof HTMLInputElement)) throw new Error('Missing recipe search.');
    await foods.act(async () => {
      FrontEndCoverage.writeField(search, 'ovo');
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    const tag = foods.host.querySelector<HTMLInputElement>('[data-testid^="recipe-tag-"] input');
    if (!tag) throw new Error('The saved recipe has no diet tags.');
    const previous = tag.checked;
    await foods.act(async () => {
      click(tag);
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    expect(tag.checked).toBe(!previous);
    expect(search.value).toBe('ovo');
    await foods.close();
  }, 360_000);
});
