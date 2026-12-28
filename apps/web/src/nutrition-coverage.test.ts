import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient, type RecipeSummaryView } from '@x-nurse/contracts';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

async function render(view: ReactNode, path: string): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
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
        view,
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

async function mount(path: string): ReturnType<typeof render> {
  const { App } = await import('./app');
  return render(createElement(App), path);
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
      click(jejum.host.querySelector('[data-testid="diet-window-5/2"] input'));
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
    const skip = jejum.host.querySelector('[data-testid="diet-fill-skip"]');
    if (skip instanceof HTMLElement) {
      await jejum.act(async () => {
        click(skip);
      });
    }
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

    const foods = await mount('/nutricao/alimentos?parte=catalogo');
    const recipesTab = [...foods.host.querySelectorAll('[role="tab"], button')]
      .find((node) => (node.textContent ?? '').trim() === 'Receitas');
    await foods.act(async () => {
      click(recipesTab);
    });
    await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[aria-label="Receitas"]');
    await foods.act(async () => {
      click([...foods.host.querySelectorAll('[aria-label="Receitas"] [role="tab"]')]
        .find((node) => (node.textContent ?? '').trim() === 'Catálogo'));
    });
    await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[data-testid="catalog-recipes"]');
    await foods.act(async () => {
      choose(foods.host.querySelector('[data-testid="recipe-filter-diet"]'), 'cetogenica');
      click(foods.host.querySelector('[data-testid="recipe-occasion-breakfast"] input'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    const search = foods.host.querySelector('[data-testid="recipe-filter-search"]');
    if (!(search instanceof HTMLInputElement)) throw new Error('Missing recipe search.');
    await foods.act(async () => {
      FrontEndCoverage.writeField(search, 'ovo');
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click([...foods.host.querySelectorAll('[aria-label="Receitas"] [role="tab"]')]
        .find((node) => (node.textContent ?? '').trim() === 'Suas'));
    });
    await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[data-testid^="recipe-tag-"]');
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

  test('029/AC-047.1 029/AC-047.2 composes a plate, saves it in the plan, and takes it back', async () => {
    const { host, act, close } = await mount('/nutricao/dietas/cetogenica?parte=prato');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid^="plate-food-"]');
    await FrontEndCoverage.waitUntilSettled(host, act);
    const press = (selector: string) => act(async () => {
      click(host.querySelector(selector));
    });
    const said = () => host.querySelector('[data-testid="plate-game-said"]')?.textContent ?? '';
    const foods = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid^="plate-food-"]')];
    const before = foods().map(({ dataset }) => dataset.testid);
    await press('[data-testid="plate-game-shuffle"]');
    expect(foods().map(({ dataset }) => dataset.testid)).not.toEqual(before);

    // Each offered food either joins the plate or says that the diet leaves it out.
    await foods().reduce(async (previous, food) => {
      await previous;
      await act(async () => {
        click(food);
      });
      expect(said()).toMatch(/no prato\.|fica fora da dieta Cetogênica/u);
      expect(food.disabled).toBe(said().includes('fica fora'));
    }, Promise.resolve());
    const chosen = () => foods().filter((food) => food.getAttribute('aria-pressed') === 'true');
    expect(chosen().length).toBeGreaterThan(3);
    expect(foods().some(({ disabled }) => disabled)).toBe(true);
    const picked = chosen().map((food) => food.dataset.testid!);

    // Three foods stay, in portions that meet the goals: the leanest in carbohydrate first.
    const won = () => host.querySelector('[data-testid="plate-game"]')?.getAttribute('data-won');
    const amount = (text: string) => Number.parseFloat(text.replace('.', '').replace(',', '.'));
    const goal = (key: string) => amount(
      host.querySelector(`[data-testid="plate-goal-${key}"]`)?.textContent?.match(/([\d.,]+) (?:kcal|g)$/u)?.[1] ?? '',
    );
    const costs = await picked.reduce<Promise<{ id: string; carbohydrate: number }[]>>(
      async (previous, id) => {
        const all = await previous;
        const from = goal('carbohydrate');
        await press(`[data-testid="${id}"]`);
        expect(said()).toMatch(/saiu do prato\.$/u);
        return [...all, { id, carbohydrate: from - (goal('carbohydrate') || 0) }];
      },
      Promise.resolve([]),
    );
    const kept = costs.sort((left, right) => left.carbohydrate - right.carbohydrate).slice(0, 3);
    await kept.reduce(async (previous, { id }) => {
      await previous;
      await press(`[data-testid="${id}"]`);
    }, Promise.resolve());
    const grams = [...host.querySelectorAll<HTMLInputElement>('[data-testid="plate-game"] input[aria-label^="Quantidade de "]')];
    expect(grams).toHaveLength(3);
    await [100, 150, 200, 300].reduce(async (previous, value) => {
      await previous;
      if (won() === 'true') return;
      await act(async () => {
        grams.forEach((field) => FrontEndCoverage.writeField(field, String(value)));
      });
    }, Promise.resolve());
    expect(won()).toBe('true');

    await press('[data-testid="plate-jogo-usar"]');
    await press('[data-testid="plate-game-slot-dinner"] input');
    await press('[data-testid="plate-game-plan"]');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="recipe-plan-save"]:not(:disabled)');
    const days = host.querySelectorAll('[data-testid^="recipe-plan-day-"] input');
    expect(days).toHaveLength(7);
    await act(async () => {
      click(days[1]);
    });
    await press('[data-testid="recipe-plan-save"]');
    await FrontEndCoverage.waitUntilText(host, act, /Jantar no plano/u);
    await FrontEndCoverage.waitUntilSettled(host, act);
    expect(host.querySelector('[data-testid="recipe-plan"]')).toBeNull();
    await press('[data-testid="plate-game-plan"]');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="recipe-plan-save"]:not(:disabled)');
    await act(async () => {
      click(host.querySelectorAll('[data-testid^="recipe-plan-day-"] input')[1]);
    });
    expect(host.querySelector('[data-testid="recipe-plan-replaces"]')?.textContent)
      .toMatch(/^Entra no lugar de /u);
    await close();
  }, 360_000);

  test('029/FR-046 plays the diet quiz to the end and starts it again', async () => {
    const { host, act, close } = await mount('/nutricao/dietas/dash?parte=texto');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="diet-understand-summary"]');
    expect(host.querySelector('[data-testid="diet-understand-plate"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="diet-understand-macros"]')).not.toBeNull();
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="diet-quiz-true"]');
    const rounds = host.querySelectorAll('[data-testid="diet-quiz"] ol li').length;
    const press = (id: string) => act(async () => {
      click(host.querySelector(`[data-testid="${id}"]`));
    });
    const right = await Array.from({ length: rounds }).reduce<Promise<number>>(
      async (previous, _, index) => {
        const total = await previous;
        await press(index % 2 === 0 ? 'diet-quiz-true' : 'diet-quiz-false');
        const verdict = host.querySelector('[data-testid="diet-quiz-verdict"]')?.textContent ?? '';
        expect(verdict).toMatch(/^(?:Acertou|Não foi desta vez): é (?:verdade|mito)\.$/u);
        await press('diet-quiz-next');
        return total + (verdict.startsWith('Acertou') ? 1 : 0);
      },
      Promise.resolve(0),
    );
    expect(host.querySelector('[data-testid="diet-quiz-end"]')?.textContent)
      .toContain(`${right} de ${rounds}`);
    await press('diet-quiz-again');
    expect(host.querySelector('[data-testid="diet-quiz-statement"]')).not.toBeNull();
    await close();
  }, 120_000);

  test('029/FR-032 eats a recipe in the chosen size and takes it out of the diary', async () => {
    const { host, act, close } = await mount(`/nutricao/receitas/${api.recipeId}`);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="recipe-eat"]:not(:disabled)');
    const press = (node: Element | null | undefined) => act(async () => {
      click(node);
    });
    const portions = () => host.querySelector('[data-testid="recipe-portions"]')?.textContent;
    const one = portions();
    await press(host.querySelector('[aria-label="Mais meia porção"]'));
    expect(portions()).not.toBe(one);
    await press(host.querySelector('[aria-label="Menos meia porção"]'));
    expect(portions()).toBe(one);
    await press(host.querySelector('[data-testid="recipe-slot-lunch"] input'));
    await press(host.querySelector('[data-testid="recipe-eat"]'));
    await FrontEndCoverage.waitUntilText(host, act, /em Almoço/u);
    await FrontEndCoverage.waitUntilSettled(host, act);
    const undo = () => [...host.querySelectorAll('button')]
      .find((node) => node.textContent?.trim() === 'Desfazer');
    await press(undo());
    await FrontEndCoverage.waitUntilText(host, act, /Desfeito/u);
    await close();
  }, 120_000);

  test('029/FR-032 says what did not open, and opens it on a second try', async () => {
    const named = (host: HTMLElement, text: string) => [...host.querySelectorAll('button, [role="tab"]')]
      .find((node) => node.textContent?.trim() === text);
    try {
      api.connectBrowser('refuse-reads');
      const recipe = await mount(`/nutricao/receitas/${api.recipeId}`);
      await FrontEndCoverage.waitUntilText(recipe.host, recipe.act, /Não foi possível abrir a receita\./u);
      api.connectBrowser();
      await recipe.act(async () => {
        click(named(recipe.host, 'Tentar de novo'));
      });
      await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="recipe-plan-open"]:not(:disabled)');

      api.connectBrowser('refuse-reads');
      await recipe.act(async () => {
        click(recipe.host.querySelector('[data-testid="recipe-plan-open"]'));
      });
      await FrontEndCoverage.waitUntilText(recipe.host, recipe.act, /Não foi possível abrir o plano destes dias\./u);
      expect(recipe.host.querySelector('[data-testid="recipe-plan-save"]')?.matches(':disabled')).toBe(true);
      api.connectBrowser();
      await recipe.act(async () => {
        click(named(recipe.host, 'Tentar de novo'));
      });
      await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="recipe-plan-save"]:not(:disabled)');
      await recipe.close();

      const foods = await mount('/nutricao/alimentos?parte=catalogo');
      api.connectBrowser('refuse-reads');
      await foods.act(async () => {
        click(named(foods.host, 'Receitas'));
      });
      await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[aria-label="Receitas"]');
      await foods.act(async () => {
        click([...foods.host.querySelectorAll('[aria-label="Receitas"] [role="tab"]')]
          .find((node) => (node.textContent ?? '').trim() === 'Catálogo'));
      });
      await FrontEndCoverage.waitUntilText(foods.host, foods.act, /Não foi possível abrir as receitas do catálogo\./u);
      api.connectBrowser();
      await foods.act(async () => {
        [...foods.host.querySelectorAll('[role="alert"] button')].forEach(click);
      });
      await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[data-testid^="catalog-recipe-"]');
      await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
      expect(foods.host.textContent).not.toContain('Não foi possível abrir');
      await foods.close();
    } finally {
      api.connectBrowser();
    }
  }, 120_000);

  test('029/FR-005 takes a copied recipe back, and keeps a meal of the day for later', async () => {
    const recipe = await mount(`/nutricao/receitas/${api.recipeId}`);
    await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="catalog-recipe-copy"]');
    await recipe.act(async () => {
      click(recipe.host.querySelector('[data-testid="catalog-recipe-copy"]'));
    });
    await FrontEndCoverage.waitUntilSelector(recipe.host, recipe.act, '[data-testid="catalog-recipe-copied"]');
    await FrontEndCoverage.waitUntilSettled(recipe.host, recipe.act);
    await recipe.act(async () => {
      click([...recipe.host.querySelectorAll('button')].find((node) => node.textContent?.trim() === 'Desfazer'));
    });
    await FrontEndCoverage.waitUntilText(recipe.host, recipe.act, /Desfeito/u);
    expect(recipe.host.querySelector('[data-testid="catalog-recipe-copied"]')).toBeNull();
    await recipe.close();

    const day = await mount('/nutricao');
    await FrontEndCoverage.waitUntilSelector(day.host, day.act, '[aria-label="Agora"]');
    await day.act(async () => {
      click([...day.host.querySelectorAll('[aria-label="Agora"] [role="tab"]')]
        .find((node) => node.textContent?.trim() === 'Refeições'));
    });
    await FrontEndCoverage.waitUntilSelector(day.host, day.act, '[data-testid^="meal-save-"]');
    await day.act(async () => {
      click(day.host.querySelector('[data-testid^="meal-save-"]'));
    });
    const dialog = document.querySelector('[role="dialog"], dialog');
    const name = dialog?.querySelector('input');
    if (!name) throw new Error('Missing the name of the meal.');
    await day.act(async () => {
      FrontEndCoverage.writeField(name, 'Prato de sempre');
    });
    await day.act(async () => {
      click([...dialog!.querySelectorAll('button')].find((node) => node.textContent?.trim() === 'Salvar'));
    });
    await FrontEndCoverage.waitUntilText(day.host, day.act, /Prato de sempre salva em Refeições/u);
    await day.close();
  }, 120_000);

  test('029/FR-047 a finished plate goes to the diary once, and is kept for later', async () => {
    const client = new ApiClient('', (input, init) => fetch(input, init));
    const { host, act, close } = await mount('/nutricao/dietas/cetogenica?parte=prato');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid^="plate-food-"]');
    await FrontEndCoverage.waitUntilSettled(host, act);
    const press = (selector: string) => act(async () => { click(host.querySelector(selector)); });
    const won = () => host.querySelector('[data-testid="plate-game"]')?.getAttribute('data-won') === 'true';
    const foods = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid^="plate-food-"]')];
    const strip = () => host.querySelector('[data-testid="plate-game-strip"]')?.textContent ?? '';
    // Foods join one by one; one that breaks a goal of the diet leaves again.
    const limit = () => host.querySelector('[data-testid="plate-goal-carbohydrate"]')?.getAttribute('data-met');
    await foods().map(({ dataset }) => dataset.testid!).reduce(async (previous, id) => {
      await previous;
      const food = host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
      if (won() || food === null || food.disabled) return;
      await press(`[data-testid="${id}"]`);
      if (limit() === 'false' && food.getAttribute('aria-pressed') === 'true') {
        await press(`[data-testid="${id}"]`);
      }
    }, Promise.resolve());
    const fields = [...host.querySelectorAll<HTMLInputElement>('[data-testid="plate-game"] input[aria-label^="Quantidade de "]')];
    await [150, 200, 300].reduce(async (previous, value) => {
      await previous;
      if (won()) return;
      await act(async () => {
        fields.forEach((field) => FrontEndCoverage.writeField(field, String(value)));
      });
    }, Promise.resolve());
    expect(won()).toBe(true);

    await press('[data-testid="plate-jogo-usar"]');
    await press('[data-testid="plate-game-slot-supper"] input');
    const suppers = async () => (await client.nutritionDay(api.memberToken)).entries
      .filter(({ mealSlot }) => mealSlot === 'supper');
    expect(await suppers()).toEqual([]);
    await press('[data-testid="plate-game-eat"]');
    await FrontEndCoverage.waitUntilText(host, act, /O prato está no diário\./u);
    await FrontEndCoverage.waitUntilSettled(host, act);
    const eaten = await suppers();
    expect(eaten.length).toBeGreaterThan(2);
    // The meal is in the diary now, so a second tap writes nothing over it.
    await press('[data-testid="plate-game-eat"]');
    await FrontEndCoverage.waitUntilText(host, act, /Ceia já está no diário\. O prato não grava por cima\./u);
    expect(await suppers()).toEqual(eaten);
    const kept = async () => (await client.foodShelf(api.memberToken)).savedMeals.length;
    const before = await kept();
    await press('[data-testid="plate-game-keep"]');
    await FrontEndCoverage.waitUntilText(host, act, /O prato está guardado\./u);
    expect(strip()).toContain('kcal');
    expect(await kept()).toBe(before + 1);
    await close();
    await eaten.reduce(async (previous, { id }) => {
      await previous;
      await client.deleteDiaryEntry(api.memberToken, id);
    }, Promise.resolve());
  }, 120_000);

  test('029/AC-031.1 a diet draws more of its recipes when the member asks', async () => {
    const { host, act, close } = await mount('/nutricao/dietas/cetogenica?parte=receitas');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="recipes-more"]');
    const links = () => [...host.querySelectorAll('a[data-testid^="catalog-recipe-"]')];
    const drawn = links().length;
    await act(async () => { click(host.querySelector('[data-testid="recipes-more"]')); });
    expect(links().length).toBeGreaterThan(drawn);
    await close();
  }, 120_000);

  test('029/FR-044 a new diet fills the free spaces of the week, and the week goes back', async () => {
    const client = new ApiClient('', (input, init) => fetch(input, init));
    const planned = async () => (await client.nutritionPlan(api.memberToken)).days
      .reduce((total, { meals }) => total + meals.length, 0);
    const before = await planned();
    const { host, act, close } = await mount('/nutricao/dietas/mediterranea');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="diet-activate"]:not(:disabled)');
    await act(async () => { click(host.querySelector('[data-testid="diet-activate"]')); });
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="diet-fill-week"]:not(:disabled)');
    await act(async () => { click(host.querySelector('[data-testid="diet-fill-week"]')); });
    await FrontEndCoverage.waitUntilText(host, act, /refeiç(?:ão|ões) preenchidas?/u);
    await FrontEndCoverage.waitUntilSettled(host, act);
    expect(host.querySelector('[data-testid="diet-fill-ask"]')).toBeNull();
    expect(await planned()).toBeGreaterThan(before);
    await act(async () => {
      click([...host.querySelectorAll('button')]
        .filter((node) => node.textContent?.trim() === 'Desfazer').at(-1));
    });
    await FrontEndCoverage.waitUntilText(host, act, /Desfeito/u);
    expect(await planned()).toBe(before);
    await close();
  }, 120_000);

  test('029/FR-031 a dish shows once, with a way into each occasion that serves it', async () => {
    const { act } = await import('react');
    const { RecipeCards } = await import('./pages/nutrition/catalog-recipes');
    const recipe = (id: string, change: Partial<RecipeSummaryView>): RecipeSummaryView => ({
      id,
      slug: id,
      name: 'Salmão com pepino',
      occasion: 'meal',
      yieldPortions: 1,
      diets: ['atkins'],
      calories: 400,
      protein: 30,
      carbohydrate: 5,
      fat: 25,
      phase: 1,
      plate: [{ foodName: 'Salmão', category: 'Frutos do Mar', grams: 120 }],
      nutrients: {},
      ...change,
    } as RecipeSummaryView);
    const { RequireSession, SessionProvider } = await import('./session');
    const cards = createElement(RecipeCards, {
      recipes: [
        recipe('one', {}),
        recipe('two', { occasion: 'breakfast', calories: null }),
        recipe('three', {
          name: 'Omelete', plate: [{ foodName: 'Ovo', category: 'Carnes', grams: 100 }],
        } as Partial<RecipeSummaryView>),
      ],
      total: 3,
      onMore: () => undefined,
    });
    const inside = createElement(
      Route,
      { element: createElement(RequireSession) },
      createElement(Route, { path: '*', element: cards }),
    );
    const { host, close } = await render(
      createElement(SessionProvider, null, createElement(Routes, null, inside)),
      '/nutricao',
    );
    await FrontEndCoverage.waitUntilSelector(host, act, 'a[href="/nutricao/receitas/one"]');
    const way = (id: string) => host.querySelector(`a[href="/nutricao/receitas/${id}"]`);
    expect(way('one')?.closest('ul')).toBe(way('two')!.closest('ul'));
    expect(way('one')?.textContent).toContain('400 kcal');
    expect(way('two')?.textContent).not.toContain('kcal');
    expect(way('three')?.closest('ul')).not.toBe(way('one')!.closest('ul'));
    expect(host.querySelector('[data-testid="recipes-more"]')).toBeNull();
    await close();
  });

  test('029/FR-040 a diet that did not open says so, and opens on a second try', async () => {
    try {
      api.connectBrowser('refuse-reads');
      const { host, act, close } = await mount('/nutricao/dietas/dash');
      await FrontEndCoverage.waitUntilSelector(host, act, '[role="alert"]');
      const again = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Tentar de novo');
      api.connectBrowser();
      await act(async () => { click(again); });
      await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="diet-activate"]');
      expect(host.querySelector('[role="alert"]')).toBeNull();
      await close();
    } finally {
      api.connectBrowser();
    }
  }, 120_000);

  test('029/FR-012 a suggested dish goes from Agora to the diary, and back', async () => {
    const client = new ApiClient('', (input, init) => fetch(input, init));
    const logged = async () => (await client.nutritionDay(api.memberToken)).entries.length;
    const before = await logged();
    const { host, act, close } = await mount('/nutricao');
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="meal-table-eat"]:not(:disabled)');
    await FrontEndCoverage.waitUntilSettled(host, act);
    const eat = host.querySelector('[data-testid="meal-table-eat"]');
    expect(eat?.textContent).toContain('Comi isto');
    await act(async () => { click(eat); });
    await FrontEndCoverage.waitUntilText(host, act, /Desfazer/u);
    await FrontEndCoverage.waitUntilSettled(host, act);
    expect(await logged()).toBeGreaterThan(before);
    await act(async () => {
      click([...host.querySelectorAll('button')]
        .filter((node) => node.textContent?.trim() === 'Desfazer').at(-1));
    });
    await FrontEndCoverage.waitUntilText(host, act, /Desfeito/u);
    expect(await logged()).toBe(before);
    await close();
  }, 120_000);
});
