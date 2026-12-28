import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient } from '@x-nurse/contracts';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { shiftDay } from './pages/nutrition/amounts';
import { dropOwnFood, keepOwnFood } from './pages/nutrition/shelf-writes';
import type { Saved } from './pages/nutrition/use-nutrition';

const live = new LiveCoverageApi();
const api = new ApiClient('', (input, init) => fetch(input, init));
const rice = '00000000-0000-4000-8000-000000000803';
const corn = '00000000-0000-4000-8000-000000000830';
const foodRef = (foodId: string) => ({ foodId, ownFoodId: null });
const id = (name: string) => `[data-testid="${name}"]`;
const dialog = '[role="dialog"]';

async function visit(path: string, exercise: (host: HTMLElement) => Promise<void>) {
  const { createRoot } = await import('react-dom/client');
  const { App } = await import('./app');
  const host = document.createElement('div');
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(QueryClientProvider, { client: cache }, createElement(App)),
      ));
    });
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    host.remove();
  }
}

function control(host: HTMLElement, selector: string) {
  const target = host.querySelector(selector);
  if (!(target instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  return target;
}

async function waitFor(host: HTMLElement, selector: string) {
  await FrontEndCoverage.waitUntilSelector(host, act, selector);
  return control(host, selector);
}

async function untilGone(host: HTMLElement, selector: string, start = Date.now()): Promise<void> {
  if (!host.querySelector(selector)) return;
  if (Date.now() - start >= 20000) throw new Error(`Still displayed: ${selector}`);
  await act(async () => FrontEndCoverage.pause(50));
  await untilGone(host, selector, start);
}

async function click(host: HTMLElement, selector: string) {
  const target = await waitFor(host, selector);
  expect(target.hasAttribute('disabled')).toBe(false);
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll('button')].find((node) => (
    node.textContent?.trim() === label
  ));
  if (!button) throw new Error(`No button named ${label}`);
  expect(button.disabled).toBe(false);
  await act(async () => button.click());
}

// Happy DOM checks decimal steps with the floating-point remainder (85 % 0.1 !== 0).
// Dispatch the form's submit event for these valid decimals, as a browser would.
async function submitDecimal(host: HTMLElement, name: string) {
  const button = await waitFor(host, id(name));
  const form = button.closest('form');
  if (!form) throw new Error(`Missing form around ${name}`);
  expect(button.hasAttribute('disabled')).toBe(false);
  await act(async () => {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
}

async function fill(host: HTMLElement, selector: string, value: string) {
  const input = await waitFor(host, selector);
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) {
    throw new Error(`Not an input: ${selector}`);
  }
  await act(async () => FrontEndCoverage.writeField(input, value));
}

async function key(target: HTMLElement, value: string, ctrlKey = false) {
  await act(async () => {
    target.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: value, bubbles: true, cancelable: true, ctrlKey,
    }));
  });
}

// Happy DOM lacks an image decoder and a JPEG encoder. Keep the production redraw,
// proposal request, and matching against the catalog in the live API.
async function sendPhoto(host: HTMLElement, readable: boolean) {
  const input = await waitFor(host, `${id('photo-file')}:not([disabled])`);
  const canvas = window.HTMLCanvasElement.prototype;
  const decoder = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  const encoder = Object.getOwnPropertyDescriptor(canvas, 'toBlob');
  const jpeg = new Uint8Array([255, 216, 255, 219, 0, 3, 1, 255, 218, 0, 2, 7, 255, 217]);
  const file = new File([jpeg], 'plate.jpg', { type: 'image/jpeg' });
  try {
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      value: async () => ({ width: 1600, height: 1200, close: () => undefined }),
    });
    Object.defineProperty(canvas, 'toBlob', {
      configurable: true,
      value: (give: BlobCallback) => give(readable ? file : null),
    });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    if (readable) await waitFor(host, id('photo-review'));
    else await FrontEndCoverage.waitUntilText(host, act, /Não foi possível ler esta foto/u);
  } finally {
    if (encoder) Object.defineProperty(canvas, 'toBlob', encoder);
    else Reflect.deleteProperty(canvas, 'toBlob');
    if (decoder) Object.defineProperty(globalThis, 'createImageBitmap', decoder);
    else Reflect.deleteProperty(globalThis, 'createImageBitmap');
  }
}

const dayView = () => api.nutritionDay(live.memberToken);

describe('024/AC-006.2 nutrition actions on the member API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await live.start('member', [
      {
        name: 'Arroz branco', grams: 120, confidence: true, calories: 999,
      },
      { name: 'Milho', grams: 80, confidence: false },
      { name: 'Quinoa', confidence: true },
      { name: 'Jiló' },
    ]);
    await live.seedFoodComparisons();
    live.connectBrowser();
  }, 300_000);

  afterAll(async () => live.stop());

  test('014/FR-046 compares by 100 g and household measure and removes a column', async () => {
    await api.addFoodMeasure(live.memberToken, { ...foodRef(rice), label: 'Concha', grams: 50 });
    await api.addFoodMeasure(live.memberToken, { ...foodRef(rice), label: 'Prato', grams: 200 });
    await visit('/nutricao/alimentos?parte=catalogo', async (host) => {
      await fill(host, id('foods-search'), 'Arroz');
      await click(host, id(`food-compare-${rice}`));
      expect(control(host, id('compare-open')).hasAttribute('disabled')).toBe(true);
      await fill(host, id('foods-search'), 'Milho');
      await click(host, id(`food-compare-${corn}`));
      await click(host, id('compare-open'));
      const energy = () => [...control(host, id('compare-calories')).querySelectorAll('td')]
        .map((cell) => cell.textContent);
      expect(energy()).toEqual(['130 kcal', '100 kcal']);
      await click(host, id('compare-by-portion'));
      await click(host, '[aria-label="Porção de Arroz branco"]');
      await press(control(host, id('food-compare')), 'Prato (200 g)');
      expect(energy()).toEqual(['260 kcal', '100 kcal']);
      await click(host, id('compare-by-100'));
      expect(energy()).toEqual(['130 kcal', '100 kcal']);
      await click(host, '[aria-label="Tirar Milho da comparação"]');
      expect(host.querySelector(id('food-compare'))).toBeNull();
      expect(control(host, id('compare-open')).hasAttribute('disabled')).toBe(true);
      await press(control(host, id('compare-tray')), 'Limpar');
      expect(host.querySelector(id('compare-tray'))).toBeNull();
    });
  });

  test('014/AC-041.1 AC-042.1 edits a meal and saves only the chosen portions', async () => {
    const { today, target } = await dayView();
    const tomorrow = shiftDay(today, 1);
    expect(target).not.toBeNull();
    const lunch = async () => {
      const plan = await api.nutritionPlan(live.memberToken, tomorrow);
      const day = plan.days.find((entry) => entry.localDay === tomorrow);
      return day?.meals.find((meal) => meal.mealSlot === 'lunch')?.items;
    };
    await visit(`/nutricao/plano?dia=${tomorrow}&parte=dia`, async (host) => {
      await click(host, id('plan-edit-lunch'));
      const search = control(host, id('nutrition-food-search'));
      await key(search, 'Enter', true);
      expect(control(host, id('plan-meal-save')).hasAttribute('disabled')).toBe(true);
      await fill(host, id('nutrition-food-search'), 'Arroz');
      await click(host, id(`nutrition-food-${rice}`));
      await fill(host, '[aria-label="Quantidade de Arroz branco"]', '200');
      await fill(host, id('nutrition-food-search'), 'Milho');
      await click(host, id(`nutrition-food-${corn}`));
      await fill(host, '[aria-label="Quantidade de Milho"]', '100');
      expect(control(host, id('plan-meal-total')).textContent).toContain('360 de');
      await key(search, 'Enter', true);
      await untilGone(host, id('plan-meal-save'));
      const before = await lunch();
      expect(before?.map((item) => item.grams)).toEqual([200, 100]);
      const [chosen, fixed] = before ?? [];
      if (!chosen || !fixed) throw new Error('Both planned items must be present.');
      await click(host, id('plan-adjust'));
      const save = id('plan-adjust-save');
      expect(control(host, save).hasAttribute('disabled')).toBe(true);
      const pick = id(`plan-adjust-${chosen.id}`);
      await click(host, `${pick} input`);
      await FrontEndCoverage.waitUntilSelector(host, act, `${pick} [aria-label="passa a"]`);
      const unchanged = id(`plan-adjust-${fixed.id}`);
      expect(host.querySelector(`${unchanged} [aria-label="passa a"]`)).toBeNull();
      expect(await lunch()).toEqual(before);
      await click(host, `${pick} input`);
      expect(control(host, save).hasAttribute('disabled')).toBe(true);
      await press(control(host, dialog), 'Escolher todos');
      await press(control(host, dialog), 'Limpar escolha');
      await click(host, `${pick} input`);
      await waitFor(host, `${save}:not([disabled])`);
      await click(host, save);
      await untilGone(host, save);
      const after = await lunch();
      expect(after?.[0]?.grams).toBeGreaterThan(200);
      expect(after?.[1]).toEqual(fixed);
    });
  });

  const planOf = async (localDay: string) => (
    (await api.nutritionPlan(live.memberToken, localDay)).days
      .find((one) => one.localDay === localDay)?.meals ?? []
  );
  const undone = async (host: HTMLElement) => {
    await FrontEndCoverage.waitUntilText(host, act, /Desfazer/u);
    await press(host, 'Desfazer');
    await FrontEndCoverage.waitUntilText(host, act, /Desfeito/u);
  };

  test('029/FR-021 places dishes by hand, key, and drag, and takes one back', async () => {
    const day = shiftDay((await dayView()).today, 21);
    const own = await api.saveMeal(live.memberToken, {
      name: 'Prato meu', yieldPortions: 2, items: [{ ...foodRef(corn), grams: 200 }],
    });
    const { recipes } = await api.nutritionDietRecipes(live.memberToken, { q: 'Arroz' });
    const catalog = recipes[0]!;
    const cell = (slot: string) => id(`plan-cell-${day}-${slot}`);
    await visit(`/nutricao/plano?dia=${day}`, async (host) => {
      await waitFor(host, id('dish-tray'));
      await click(host, id(`tray-dish-${own}`));
      expect((await waitFor(host, id('tray-held'))).textContent).toContain('Prato meu');
      await click(host, '[aria-label="Soltar o prato"]');
      expect(host.querySelector(id('tray-held'))).toBeNull();
      await key(control(host, id(`tray-dish-${own}`)), 'Enter');
      await click(host, cell('lunch'));
      await FrontEndCoverage.waitUntilText(host, act, /Prato meu em Almoço/u);
      expect(await planOf(day)).toMatchObject([
        { mealSlot: 'lunch', dish: { savedMealId: own }, items: [{ grams: 100 }] },
      ]);
      await undone(host);
      expect(await planOf(day)).toEqual([]);

      const dragged = (type: string) => Object.assign(
        new window.Event(type, { bubbles: true, cancelable: true }),
        { dataTransfer: { setData: () => undefined, effectAllowed: '', dropEffect: '' } },
      );
      await fill(host, id('tray-search'), catalog.name);
      const dish = await waitFor(host, id(`tray-dish-${catalog.id}`));
      await act(async () => {
        dish.dispatchEvent(dragged('dragstart'));
        await FrontEndCoverage.pause(20);
      });
      const space = control(host, cell('dinner'));
      await act(async () => { space.dispatchEvent(dragged('dragover')); });
      await act(async () => { space.dispatchEvent(dragged('dragleave')); });
      await act(async () => { space.dispatchEvent(dragged('drop')); });
      await act(async () => { dish.dispatchEvent(dragged('dragend')); });
      await FrontEndCoverage.waitUntilText(host, act, /Arroz em Jantar/u);
      expect(await planOf(day)).toMatchObject([
        { mealSlot: 'dinner', dish: { recipeId: catalog.id } },
      ]);
    });
    await api.setAvoidedFood(live.memberToken, { ...foodRef(corn), avoided: true });
    try {
      await visit(`/nutricao/plano?dia=${day}`, async (host) => {
        const ask = async () => {
          await click(host, id(`tray-dish-${own}`));
          await click(host, cell('lunch'));
          await waitFor(host, id('plan-avoided'));
          expect(control(host, dialog).textContent).toContain('Milho');
        };
        await ask();
        await click(host, id('plan-avoided-other'));
        await untilGone(host, id('plan-avoided'));
        expect(await planOf(day)).toHaveLength(1);
        await ask();
        await click(host, `${id('plan-avoided-place')}:not([disabled])`);
        await untilGone(host, id('plan-avoided'));
        await FrontEndCoverage.waitUntilText(host, act, /Prato meu em Almoço/u);
        expect(await planOf(day)).toHaveLength(2);
      });
    } finally {
      await api.setAvoidedFood(live.memberToken, { ...foodRef(corn), avoided: false });
      await api.deleteSavedMeal(live.memberToken, own);
    }
  });

  test('029/FR-005 takes back an edited meal, a copied day, and a filled week', async () => {
    const day = shiftDay((await dayView()).today, 35);
    await api.savePlannedMeal(live.memberToken, {
      localDay: day, mealSlot: 'lunch', items: [{ ...foodRef(rice), grams: 111 }],
    });
    const before = await planOf(day);
    await visit(`/nutricao/plano?dia=${day}&parte=dia`, async (host) => {
      await click(host, id('plan-edit-lunch'));
      await fill(host, '[aria-label="Quantidade de Arroz branco"]', '222');
      await click(host, id('plan-meal-save'));
      await untilGone(host, id('plan-meal-save'));
      expect((await planOf(day))[0]?.items[0]?.grams).toBe(222);
      await undone(host);
      expect((await planOf(day))[0]?.items).toMatchObject([{ grams: 111 }]);
    });
    const next = shiftDay(day, 1);
    await visit(`/nutricao/plano?dia=${day}`, async (host) => {
      await click(host, id('plan-copy'));
      await click(host, id(`plan-copy-to-${next}`));
      await click(host, `${id('plan-copy-confirm')}:not([disabled])`);
      await untilGone(host, id('plan-copy-confirm'));
      expect(await planOf(next)).toMatchObject([{ items: [{ grams: 111 }] }]);
      await undone(host);
      expect(await planOf(next)).toEqual([]);
    });
    await visit(`/nutricao/plano?dia=${day}`, async (host) => {
      await click(host, `${id('plan-fill')}:not([disabled])`);
      await FrontEndCoverage.waitUntilText(host, act, /preenchidas?/u);
      if ([...host.querySelectorAll('button')].some((one) => one.textContent === 'Desfazer')) {
        await undone(host);
      }
      expect((await planOf(day)).map(({ mealSlot }) => mealSlot))
        .toEqual(before.map(({ mealSlot }) => mealSlot));
    });
  });

  test('029/FR-005 brings back a deleted meal, an edited one, a copy, and water', async () => {
    const own = await api.saveMeal(live.memberToken, {
      name: 'Marmita de hoje', yieldPortions: 1, items: [{ ...foodRef(rice), grams: 150 }],
    });
    await api.saveDietTags(live.memberToken, own, { diets: ['vegana'] });
    const mine = async () => (await api.foodShelf(live.memberToken)).savedMeals
      .find((meal) => meal.id === own);
    await visit('/nutricao/alimentos?parte=catalogo', async (host) => {
      await waitFor(host, id('recipe-new'));
      await press(host, 'Receitas');
      await click(host, '[aria-label="Excluir Marmita de hoje"]');
      await click(host, '[aria-label="Confirmar exclusão de Marmita de hoje"]');
      await FrontEndCoverage.waitUntilText(host, act, /Marmita de hoje excluída/u);
      expect(await mine()).toBeUndefined();
      await undone(host);
      expect(await mine()).toMatchObject({ name: 'Marmita de hoje', items: [{ grams: 150 }] });
      expect((await api.dietTags(live.memberToken)).meals)
        .toContainEqual({ id: own, diets: ['vegana'] });
    });
    const { recipes } = await api.nutritionDietRecipes(live.memberToken, { q: 'Arroz' });
    const copies = async () => (await api.foodShelf(live.memberToken)).savedMeals.length;
    const count = await copies();
    await visit(`/nutricao/receitas/${recipes[0]!.id}`, async (host) => {
      await click(host, id('catalog-recipe-copy'));
      await waitFor(host, id('catalog-recipe-copied'));
      expect(await copies()).toBe(count + 1);
      await undone(host);
      expect(await copies()).toBe(count);
    });
    const { water } = await dayView();
    await visit('/nutricao?parte=dia', async (host) => {
      await click(host, id('water-add-300'));
      await FrontEndCoverage.waitUntilText(host, act, /300 ml de água/u);
      await undone(host);
      expect((await dayView()).water.totalMl).toBe(water.totalMl);
    });
    await api.deleteSavedMeal(live.memberToken, own);
  });

  test('029/AC-005.3 an undo that fails says so, and one cut short can be tried again', async () => {
    const { today, water } = await dayView();
    const connected = globalThis.fetch;
    await visit('/nutricao?parte=dia', async (host) => {
      await click(host, id('water-add-200'));
      await FrontEndCoverage.waitUntilText(host, act, /200 ml de água/u);
      const { lastId } = (await dayView()).water;
      // The connection drops once, and the same way back works after it.
      globalThis.fetch = Object.assign(async (...call: Parameters<typeof fetch>) => {
        if (call[1]?.method !== 'DELETE') return connected(...call);
        globalThis.fetch = connected;
        throw new TypeError('Failed to fetch');
      }, { preconnect: connected.preconnect });
      try {
        await press(host, 'Desfazer');
        await FrontEndCoverage.waitUntilText(host, act, /Não foi possível desfazer tudo/u);
      } finally {
        globalThis.fetch = connected;
      }
      expect((await dayView()).water.lastId).toBe(lastId);
      await press(host, 'Tentar de novo');
      await FrontEndCoverage.waitUntilText(host, act, /Desfeito/u);
      expect((await dayView()).water.totalMl).toBe(water.totalMl);
    });
    await visit('/nutricao?parte=dia', async (host) => {
      await click(host, id('water-add-500'));
      await FrontEndCoverage.waitUntilText(host, act, /500 ml de água/u);
      // Another device already took the record out.
      await api.removeWater(live.memberToken, (await dayView()).water.lastId!);
      await press(host, 'Desfazer');
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível desfazer\. Confira/u);
    });
    expect((await api.nutritionDay(live.memberToken, today)).water.totalMl).toBe(water.totalMl);
  });

  test('029/FR-020 a week that is over is only read, and a free space ahead opens', async () => {
    const { today } = await dayView();
    const [past, ahead] = [shiftDay(today, -7), shiftDay(today, 7)];
    await visit(`/nutricao/plano?dia=${past}`, async (host) => {
      await click(host, id(`plan-cell-${past}-lunch`));
      await FrontEndCoverage.waitUntilText(host, act, /Dia que passou/u);
      expect(host.querySelector(id('plan-meal-save'))).toBeNull();
      await click(host, id(`plan-day-${past}`));
      await waitFor(host, `${id('plan-day')}[data-day="${past}"]`);
    });
    await visit(`/nutricao/plano?dia=${ahead}`, async (host) => {
      const cell = await waitFor(host, id(`plan-cell-${ahead}-breakfast`));
      expect(cell.dataset.state).toBe('free');
      await click(host, id(`plan-cell-${ahead}-breakfast`));
      await waitFor(host, dialog);
      expect(control(host, dialog).textContent).toContain('Café da manhã');
    });
  });

  test('014/AC-041.2 copies two days, warns on replacement, and can clear one', async () => {
    const { today } = await dayView();
    const source = shiftDay(today, 2);
    const first = shiftDay(today, 3);
    const other = shiftDay(today, 4);
    await api.savePlannedMeal(live.memberToken, {
      localDay: source, mealSlot: 'lunch', items: [{ ...foodRef(rice), grams: 140 }],
    });
    await api.savePlannedMeal(live.memberToken, {
      localDay: first, mealSlot: 'dinner', items: [{ ...foodRef(corn), grams: 90 }],
    });
    const meals = async (date: string) => {
      const plan = await api.nutritionPlan(live.memberToken, date);
      return plan.days.find(({ localDay }) => localDay === date)?.meals;
    };
    const confirm = id('plan-copy-confirm');
    await visit(`/nutricao/plano?dia=${source}`, async (host) => {
      await click(host, id('plan-copy-week'));
      expect(control(host, dialog).textContent).toContain('Repetir na próxima semana');
      await key(control(host, dialog), 'Escape');
      await click(host, id('plan-copy'));
      expect(control(host, confirm).hasAttribute('disabled')).toBe(true);
      const replace = id(`plan-copy-to-${first}`);
      await click(host, replace);
      expect(control(host, id('plan-copy-replaces')).textContent).toContain('Substitui');
      await click(host, replace);
      expect(host.querySelector(id('plan-copy-replaces'))).toBeNull();
      await click(host, replace);
      await click(host, id(`plan-copy-to-${other}`));
      expect(control(host, confirm).textContent).toBe('Copiar para 2 dias');
      expect(await meals(first)).toMatchObject([{ mealSlot: 'dinner' }]);
      await click(host, `${confirm}:not([disabled])`);
      await untilGone(host, confirm);
    });
    const lunch = [{ mealSlot: 'lunch', items: [{ grams: 140, food: { foodId: rice } }] }];
    expect(await meals(first)).toMatchObject(lunch);
    expect(await meals(other)).toMatchObject(lunch);
    await visit(`/nutricao/plano?dia=${first}&parte=dia`, async (host) => {
      await click(host, id('plan-edit-lunch'));
      await click(host, '[aria-label="Tirar Arroz branco"]');
      const save = id('plan-meal-save');
      expect(control(host, save).textContent).toBe('Tirar do plano');
      await click(host, save);
      await untilGone(host, save);
    });
    expect(await meals(first)).toEqual([]);
    expect(await meals(other)).toMatchObject(lunch);
    expect(await meals(source)).toMatchObject(lunch);
  });

  test('014/AC-043.2 logs a replacement without changing the planned meal', async () => {
    const { today } = await dayView();
    await api.savePlannedMeal(live.memberToken, {
      localDay: today, mealSlot: 'dinner', items: [{ ...foodRef(rice), grams: 180 }],
    });
    await visit('/nutricao?parte=refeicoes', async (host) => {
      await click(host, id('meal-eat-dinner'));
      const outcome = id('meal-outcome-dinner');
      expect((await waitFor(host, outcome)).textContent).toContain('Comido como planejado');
      expect((await dayView()).entries).toContainEqual(expect.objectContaining({
        foodName: 'Arroz branco', grams: 180, mealSlot: 'dinner',
      }));
      await click(host, id('meal-reopen-dinner'));
      await click(host, id('meal-replace-dinner'));
      expect(control(host, id('nutrition-slot')).hasAttribute('disabled')).toBe(true);
      await fill(host, id('nutrition-food-search'), 'Milho');
      await click(host, id(`nutrition-food-${corn}`));
      await fill(host, id('nutrition-quantity'), '85');
      await click(host, id('nutrition-log'));
      const saved = await waitFor(host, outcome);
      expect(saved.textContent).toContain('Trocado. O plano era: Arroz branco');
      expect((await dayView()).entries.filter((entry) => entry.mealSlot === 'dinner'))
        .toMatchObject([{ foodId: corn, grams: 85 }]);
      await click(host, id('meal-reopen-dinner'));
      await waitFor(host, id('meal-replace-dinner'));
      expect((await dayView()).entries.some((entry) => entry.mealSlot === 'dinner')).toBe(false);
    });
  });

  test('014/FR-045 logs the chosen recipe yield and deletes only its template', async () => {
    const name = 'Duas porções de grãos';
    await api.saveMeal(live.memberToken, {
      name,
      yieldPortions: 2,
      items: [{ ...foodRef(rice), grams: 100 }, { ...foodRef(corn), grams: 100 }],
    });
    const before = await dayView();
    await visit('/nutricao', async (host) => {
      await click(host, id('nutrition-start'));
      await press(control(host, dialog), 'Refeições');
      await fill(host, `[aria-label="Porções de ${name}"]`, '2');
      await press(control(host, dialog), 'Usar');
      expect(control(host, id('nutrition-log')).textContent).toContain('230 kcal');
      await click(host, id('nutrition-slot'));
      await press(control(host, dialog), 'Café da manhã');
      await click(host, id('nutrition-log'));
      await untilGone(host, id('nutrition-log'));
      const logged = await dayView();
      expect(logged.consumed.calories - before.consumed.calories).toBe(230);
      const earlier = new Set(before.entries.map((entry) => entry.id));
      const added = logged.entries.filter((entry) => !earlier.has(entry.id));
      expect(added).toHaveLength(2);
      expect(added).toEqual(expect.arrayContaining([
        expect.objectContaining({ mealSlot: 'breakfast', foodId: rice, grams: 100 }),
        expect.objectContaining({ mealSlot: 'breakfast', foodId: corn, grams: 100 }),
      ]));
      await click(host, id('nutrition-start'));
      await press(control(host, dialog), 'Refeições');
      const confirm = `[aria-label="Confirmar exclusão de ${name}"]`;
      await click(host, `[aria-label="Excluir ${name}"]`);
      expect(control(host, confirm).textContent).toContain('Excluir?');
      await click(host, confirm);
      await untilGone(host, confirm);
      expect((await api.foodShelf(live.memberToken)).savedMeals).toEqual([]);
      expect((await dayView()).entries).toEqual(logged.entries);
    });
  });

  test('014/AC-046.2 FR-047 flags avoided foods and converts household measures', async () => {
    const quinoa = '00000000-0000-4000-8000-000000000831';
    const ownRef = foodRef(quinoa);
    await api.setAvoidedFood(live.memberToken, { ...ownRef, avoided: true });
    await api.addFoodMeasure(live.memberToken, { ...ownRef, label: 'Colher', grams: 35 });
    const before = await dayView();
    await visit('/nutricao', async (host) => {
      await click(host, id('nutrition-start'));
      await press(control(host, dialog), 'Catálogo');
      await press(control(host, dialog), 'Grãos');
      const pick = id(`nutrition-food-${quinoa}`);
      expect((await waitFor(host, pick)).textContent).toContain('Evitar');
      const favorite = id(`nutrition-favorite-${quinoa}`);
      await click(host, favorite);
      await waitFor(host, `${favorite}[aria-pressed="true"]`);
      await press(control(host, dialog), 'Grãos');
      await press(control(host, dialog), 'Favoritos');
      await click(host, pick);
      expect(control(host, id(`nutrition-item-${quinoa}`)).textContent).toContain('Evitar');
      await click(host, id('nutrition-slot'));
      await press(control(host, dialog), 'Lanche da manhã');
      const quantity = id('nutrition-quantity');
      const save = id('nutrition-log');
      await fill(host, quantity, '100001');
      await click(host, save);
      const error = await waitFor(host, id('nutrition-log-error'));
      expect(error.textContent).toContain('Não foi possível salvar');
      expect((await dayView()).entries).toEqual(before.entries);
      await click(host, id('nutrition-unit'));
      await press(control(host, dialog), 'Colher (35 g)');
      await fill(host, quantity, '2');
      expect(control(host, save).textContent).toContain('70 kcal');
      await click(host, save);
      await untilGone(host, save);
      const after = await dayView();
      expect(after.entries).toContainEqual(expect.objectContaining({
        foodId: quinoa, grams: 70, mealSlot: 'morning-snack',
      }));
      expect(after.consumed.calories - before.consumed.calories).toBe(70);
    });
  });

  test('014/FR-009 repeats only the previous lunch and keeps its original portion', async () => {
    const before = await dayView();
    const yesterday = shiftDay(before.today, -1);
    await api.logMeal(live.memberToken, {
      localDay: yesterday,
      mealSlot: 'lunch',
      eatenAt: '12:40',
      items: [{ ...foodRef(corn), quantity: 95, unit: 'g' }],
    });
    const previous = await api.nutritionDay(live.memberToken, yesterday);
    await visit('/nutricao?parte=refeicoes', async (host) => {
      const repeat = id('meal-repeat-lunch');
      expect((await waitFor(host, repeat)).textContent).toContain('ontem');
      await click(host, repeat);
      await untilGone(host, repeat);
      const after = await dayView();
      expect(after.entries).toHaveLength(before.entries.length + 1);
      expect(after.entries).toContainEqual(expect.objectContaining({
        foodId: corn, mealSlot: 'lunch', grams: 95,
      }));
      expect((await api.nutritionDay(live.memberToken, yesterday)).entries)
        .toEqual(previous.entries);
      await key(host, 'r');
      await waitFor(host, id('nutrition-food-search'));
      await key(control(host, dialog), 'Escape');
      expect(host.querySelector(id('nutrition-food-search'))).toBeNull();
    });
  });

  test('021/FR-002 reads, revises, and logs the label matched by a barcode', async () => {
    const barcode = '5901234123457';
    const created = await api.saveOwnFood(live.memberToken, {
      name: 'Iogurte integral',
      brand: 'Laticínio local',
      barcode,
      portionGrams: 120,
      values: {
        calories: 90, protein: 4, carbohydrate: 10, fat: 4, sodium: 45, fiber: null, calcium: 120,
      },
    });
    await visit('/nutricao', async (host) => {
      const scan = async () => {
        await click(host, id('barcode-open'));
        await fill(host, id('barcode-text'), barcode);
        await click(host, id('barcode-find'));
        const label = await waitFor(host, id('barcode-found'));
        expect(label.textContent).toContain('120 g');
      };
      await click(host, id('nutrition-start'));
      await scan();
      await press(control(host, dialog), 'O rótulo mudou');
      await fill(host, 'input[data-autofocus]', 'Iogurte revisado');
      await click(host, id('nutrition-own-food-save'));
      await untilGone(host, id('nutrition-own-food-form'));
      await scan();
      expect(control(host, id('barcode-found')).textContent).toContain('Iogurte revisado');
      await click(host, id('barcode-use'));
      await click(host, id('nutrition-slot'));
      await press(control(host, dialog), 'Ceia');
      expect(control(host, id('nutrition-log')).textContent).toContain('90 kcal');
      await click(host, id('nutrition-log'));
      await untilGone(host, id('nutrition-log'));
      const saved = (await dayView()).entries.find((item) => item.ownFoodId === created.ownFoodId);
      expect(saved).toMatchObject({ foodName: 'Iogurte revisado', grams: 120 });
    });
    await visit('/nutricao/alimentos?parte=catalogo', async (host) => {
      await waitFor(host, id('foods-search'));
      await press(host, 'Meus');
      const favorite = id(`nutrition-favorite-${created.ownFoodId}`);
      await click(host, favorite);
      await waitFor(host, `${favorite}[aria-pressed="true"]`);
      await click(host, id(`nutrition-food-${created.ownFoodId}`));
      const sheet = await waitFor(host, id(`food-sheet-${created.ownFoodId}`));
      expect(control(sheet, id('food-sheet-label')).textContent).toContain(barcode);
      await fill(sheet, 'input[placeholder="pote pequeno"]', 'Pote');
      await fill(sheet, 'input[type="number"]', '120');
      await click(sheet, id('measure-add'));
      const remove = '[aria-label="Excluir Pote"]';
      await waitFor(sheet, remove);
      expect(sheet.textContent).toContain('sua medida');
      await click(sheet, remove);
      await untilGone(sheet, remove);
      const shelf = await api.foodShelf(live.memberToken);
      expect(shelf.measures.some((item) => item.ownFoodId === created.ownFoodId)).toBe(false);
      expect(shelf.favorites.some((item) => item.ownFoodId === created.ownFoodId)).toBe(true);
      await press(sheet, 'Editar');
      const form = await waitFor(host, id('nutrition-own-food-form'));
      expect(form.querySelector<HTMLInputElement>(id('own-food-barcode'))?.value).toBe(barcode);
    });
  });

  test('021/AC-002.2 AC-003.2 moves a barcode only after explicit confirmation', async () => {
    const barcode = '4006381333931';
    const previous = await api.saveOwnFood(live.memberToken, {
      name: 'Cereal original',
      brand: null,
      barcode,
      portionGrams: 100,
      values: {
        calories: 120,
        protein: 5,
        carbohydrate: 17,
        fat: 4,
        sodium: null,
        fiber: null,
        calcium: null,
      },
    });
    const holders = async () => (await api.foodShelf(live.memberToken)).ownFoods
      .filter((food) => food.label?.barcode === barcode);
    await visit('/nutricao', async (host) => {
      const name = 'Novo cereal';
      await click(host, id('nutrition-start'));
      await click(host, id('barcode-open'));
      await fill(host, id('barcode-text'), '9780306406157');
      await click(host, id('barcode-find'));
      const form = await waitFor(host, id('nutrition-own-food-form'));
      const code = id('own-food-barcode');
      expect(form.querySelector<HTMLInputElement>(code)?.value).toBe('9780306406157');
      await fill(form, 'input[data-autofocus]', name);
      const fields = [...form.querySelectorAll<HTMLInputElement>('input[type=number][required]')];
      expect(fields.map((input) => input.value)).toEqual(['', '', '', '', '']);
      const values = ['100', '120', '8', '20', '1'];
      await fields.reduce(async (pending, input, index) => {
        await pending;
        await act(async () => FrontEndCoverage.writeField(input, values[index]!));
      }, Promise.resolve());
      await fill(form, code, barcode);
      await click(form, id('nutrition-own-food-save'));
      const notice = await waitFor(form, id('barcode-taken'));
      expect(notice.textContent).toContain('Este código já está em Cereal original');
      expect(await holders()).toMatchObject([{ ownFoodId: previous.ownFoodId }]);
      await click(notice, id('barcode-move'));
      await waitFor(host, id('nutrition-log'));
      expect(await holders()).toMatchObject([{ name, per100: { calories: 120 } }]);
      expect(control(host, id('nutrition-log')).textContent).toContain('120 kcal');
      await click(host, `[aria-label="Tirar ${name}"]`);
      expect(host.querySelector(id('nutrition-log'))).toBeNull();
      await press(control(host, dialog), 'Meus');
      await click(host, `[aria-label="Editar ${name}"]`);
      await press(control(host, dialog), 'Excluir');
      expect(await holders()).toMatchObject([{ name }]);
      await press(control(host, dialog), 'Confirmar exclusão');
      await untilGone(host, id('nutrition-own-food-form'));
      expect(host.querySelector(`[aria-label="Editar ${name}"]`)).toBeNull();
      // The server deletes it only when the time to undo is over (029/FR-005).
      expect(await holders()).toMatchObject([{ name }]);
    });
    // Leaving the page deletes it at once.
    const deleted = async (start = Date.now()): Promise<void> => {
      if ((await holders()).length === 0) return;
      if (Date.now() - start >= 20000) throw new Error('Still stored');
      await FrontEndCoverage.pause(50);
      await deleted(start);
    };
    await deleted();
    const { ownFoods } = await api.foodShelf(live.memberToken);
    expect(ownFoods.find((food) => food.ownFoodId === previous.ownFoodId)?.label?.barcode)
      .toBeNull();
  });

  test('029/FR-005 an own food, its measure, and its marks go back', async () => {
    const own = await api.saveOwnFood(live.memberToken, {
      name: 'Granola da casa',
      brand: null,
      portionGrams: 40,
      values: {
        calories: 160,
        protein: 4,
        carbohydrate: 28,
        fat: 4,
        sodium: null,
        fiber: null,
        calcium: null,
      },
    });
    const stored = async () => {
      const { ownFoods, measures, avoided } = await api.foodShelf(live.memberToken);
      return {
        food: ownFoods.find(({ ownFoodId }) => ownFoodId === own.ownFoodId),
        measures: measures.filter(({ ownFoodId }) => ownFoodId === own.ownFoodId)
          .map(({ label }) => label),
        avoided: avoided.some(({ ownFoodId }) => ownFoodId === own.ownFoodId),
      };
    };
    await visit('/nutricao/alimentos?parte=catalogo', async (host) => {
      // The notice of an earlier write may still be open, so the newest one is pressed.
      const pressUndo = async () => {
        const newest = [...host.querySelectorAll('button')]
          .filter((node) => node.textContent?.trim() === 'Desfazer').at(-1);
        await act(async () => newest!.click());
      };
      const undo = async () => {
        await pressUndo();
        await FrontEndCoverage.waitUntilText(host, act, /Desfeito/u);
      };
      await waitFor(host, id('foods-search'));
      await press(host, 'Meus');
      const row = id(`nutrition-food-${own.ownFoodId}`);
      await click(host, row);
      const sheet = await waitFor(host, id(`food-sheet-${own.ownFoodId}`));
      await fill(sheet, 'input[placeholder="pote pequeno"]', 'Xícara');
      await fill(sheet, 'input[type="number"]', '80');
      await click(sheet, id('measure-add'));
      await waitFor(sheet, '[aria-label="Excluir Xícara"]');
      await undo();
      await untilGone(sheet, '[aria-label="Excluir Xícara"]');
      expect((await stored()).measures).toEqual([]);
      await click(sheet, id('food-avoid'));
      await waitFor(sheet, `${id('food-avoid')}[aria-pressed="true"]`);
      expect((await stored()).avoided).toBe(true);
      await press(sheet, 'Editar');
      const form = await waitFor(host, id('nutrition-own-food-form'));
      await press(form, 'Excluir');
      await press(form, 'Confirmar exclusão');
      await untilGone(host, row);
      expect((await stored()).food).toEqual(own);
      await pressUndo();
      await waitFor(host, row);
    });
    expect(await stored()).toEqual({ food: own, measures: [], avoided: true });
  });

  test('021/FR-003 the way back of an own food returns its label and the code to their owner', async () => {
    const barcode = '4006381333931';
    const values = {
      calories: 160,
      protein: 12,
      carbohydrate: 16,
      fat: 6,
      sodium: null,
      fiber: null,
      calcium: null,
    };
    const token = live.memberToken;
    const wayBack = (saved: Saved) => {
      if (typeof saved === 'string' || !('undo' in saved) || saved.undo === null) {
        throw new Error('The write has no way back.');
      }
      return saved.undo;
    };
    const mine = async () => (await api.foodShelf(token)).ownFoods
      .filter(({ name }) => name.startsWith('Código da casa'));
    const first = await api.saveOwnFood(token, {
      name: 'Código da casa', brand: null, portionGrams: 40, values, barcode,
    });
    const before = await mine();
    const input = {
      name: 'Código da casa 2', brand: null, portionGrams: 60, values, barcode, moveBarcode: true,
    };
    const created = await keepOwnFood(token, input, null, first);
    expect(created.saved).toMatchObject({ text: 'Código da casa 2 salvo em Meus alimentos' });
    expect(new Map((await mine()).map(({ name, label }) => [name, label?.barcode ?? null])))
      .toEqual(new Map([['Código da casa', null], ['Código da casa 2', barcode]]));
    await wayBack(created.saved)(token);
    expect(await mine()).toEqual(before);

    const changed = await keepOwnFood(token, {
      ...input, name: 'Código da casa', portionGrams: 80, moveBarcode: false,
    }, first, undefined);
    expect(await mine()).not.toEqual(before);
    await wayBack(changed.saved)(token);
    expect(await mine()).toEqual(before);

    // A food that is already gone counts as deleted.
    const drop = dropOwnFood(first);
    if (typeof drop === 'string' || !('later' in drop)) throw new Error('The deletion does not wait for the undo.');
    await drop.later.write(token, false);
    await drop.later.write(token, true);
    expect(await mine()).toEqual([]);
  });

  test('029/FR-030 a food at home is marked and taken back in the kitchen', async () => {
    const home = async () => (await api.homeFoods(live.memberToken)).foods.map(({ name }) => name);
    await visit('/nutricao/alimentos?parte=catalogo', async (host) => {
      await click(host, id('kitchen-line'));
      await fill(host, id('pantry-search'), 'Milho');
      const tile = id(`pantry-${corn}`);
      await click(host, tile);
      await waitFor(host, `${tile}[aria-pressed="true"]`);
      await FrontEndCoverage.waitUntilText(host, act, /1 alimento/u);
      await press(host, 'Desfazer');
      await waitFor(host, `${tile}[aria-pressed="false"]`);
      await FrontEndCoverage.waitUntilText(host, act, /0 alimentos/u);
    });
    expect(await home()).toEqual([]);
  });

  test('021/AC-011.2 AC-012.1 reviews estimates and saves only catalog nutrients', async () => {
    const before = await dayView();
    await api.acceptMealPhoto(live.memberToken, false);
    await visit('/nutricao', async (host) => {
      await click(host, id('nutrition-start'));
      await click(host, id('nutrition-slot'));
      await press(control(host, dialog), 'Lanche da tarde');
      await click(host, id('photo-open'));
      const notice = await waitFor(host, id('photo-notice'));
      expect(notice.textContent).toContain('Não guardamos a foto');
      await click(host, id('photo-accept'));
      await sendPhoto(host, true);
      const review = control(host, id('photo-review'));
      expect(review.textContent).toContain('não serve para conferir alergênicos');
      expect(review.textContent).toContain('Jiló');
      const save = id('nutrition-log');
      expect(control(host, save).hasAttribute('disabled')).toBe(true);
      expect(host.textContent).toContain('Informe a quantidade de Quinoa');
      expect(control(host, id(`nutrition-item-${corn}`)).textContent).toContain('Confira se');
      expect(host.querySelectorAll(id('nutrition-estimate'))).toHaveLength(2);
      await click(host, id('photo-unmatched'));
      await waitFor(host, id('nutrition-food-search-empty'));
      const search = host.querySelector<HTMLInputElement>(id('nutrition-food-search'));
      expect(search?.value).toBe('Jiló');
      expect(host.querySelector(id('photo-unmatched'))).toBeNull();
      const missing = control(host, '[aria-label="Quantidade de Quinoa"]');
      await key(missing, 'Enter', true);
      expect(control(host, save).hasAttribute('disabled')).toBe(true);
      await click(host, '[aria-label="Tirar Quinoa"]');
      await click(host, '[aria-label="Mais Arroz branco"]');
      expect(host.querySelectorAll(id('nutrition-estimate'))).toHaveLength(1);
      expect(control(host, save).textContent).toContain('249 kcal');
      expect((await dayView()).entries).toEqual(before.entries);
      const quantity = control(host, '[aria-label="Quantidade de Arroz branco"]');
      await key(quantity, 'Enter');
      expect(document.activeElement === search).toBe(true);
      await key(quantity, 'Enter', true);
      await untilGone(host, save);
      const after = await dayView();
      const earlier = new Set(before.entries.map((entry) => entry.id));
      const added = after.entries.filter((entry) => !earlier.has(entry.id));
      expect(added).toHaveLength(2);
      expect(added).toEqual(expect.arrayContaining([
        expect.objectContaining({ foodId: rice, grams: 130, mealSlot: 'afternoon-snack' }),
        expect.objectContaining({ foodId: corn, grams: 80, mealSlot: 'afternoon-snack' }),
      ]));
      expect(after.consumed.calories - before.consumed.calories).toBe(249);
      await click(host, id('nutrition-start'));
      await click(host, id('photo-open'));
      await click(host, id('photo-withdraw'));
      await waitFor(host, id('photo-notice'));
      expect((await api.mealPhotoAccess(live.memberToken)).accepted).toBe(false);
      await press(control(host, dialog), 'Agora não');
      expect(host.querySelector(id('nutrition-food-search'))).not.toBeNull();
      await key(control(host, dialog), 'Escape');
      expect(host.querySelector(id('nutrition-food-search'))).toBeNull();
    });
  });

  test('021/FR-010 returns to manual logging when the photo cannot be encoded', async () => {
    const before = await dayView();
    await api.acceptMealPhoto(live.memberToken, false);
    await visit('/nutricao', async (host) => {
      await click(host, id('nutrition-start'));
      await click(host, id('photo-open'));
      await click(host, id('photo-accept'));
      await waitFor(host, id('photo-file'));
      const quota = await api.mealPhotoAccess(live.memberToken);
      await sendPhoto(host, false);
      expect(await api.mealPhotoAccess(live.memberToken)).toEqual(quota);
      await click(host, id('photo-search'));
      await fill(host, id('nutrition-food-search'), 'Milho');
      const item = await waitFor(host, id(`nutrition-food-${corn}`));
      const input = control(host, id('nutrition-food-search'));
      input.focus();
      await key(input, 'ArrowDown');
      expect(document.activeElement === item).toBe(true);
      await key(item, 'ArrowUp');
      expect(document.activeElement === input).toBe(true);
      await key(input, 'Enter');
      expect(control(host, id('nutrition-preview')).textContent).toContain('Depois de salvar');
      await click(host, id('nutrition-review'));
      await key(control(host, dialog), 'Escape');
      await press(control(host, dialog), 'Continuar');
      await key(control(host, dialog), 'Escape');
      await press(control(host, dialog), 'Descartar');
      expect(host.querySelector(id('nutrition-log'))).toBeNull();
      expect((await dayView()).entries).toEqual(before.entries);
    });
  });

  test('014/AC-040.3 AC-040.2 previews a goal after completing the profile', async () => {
    const token = live.memberToken;
    const base = await api.nutritionProfile(token);
    await api.updateNutritionSettings(token, { goal: 'maintain' });
    await api.updateNutritionProfile(token, { ...base, biologicalSex: 'other', heightCm: null });
    try {
      await visit('/nutricao/avaliacao?parte=medidas', async (host) => {
        await click(host, id('method-jp3'));
        await FrontEndCoverage.waitUntilText(host, act, /Informe o sexo biológico em Minha meta/u);
      });
      await visit('/nutricao/avaliacao', async (host) => {
        const missing = await waitFor(host, id('nutrition-missing'));
        expect(missing.textContent).toContain('altura');
        expect(missing.textContent).toContain('Sem um deles');
        expect(host.querySelector(id('nutrition-target'))).toBeNull();
        // The control has nothing to show before the data is there.
        expect(host.querySelector(id('goal-control'))).toBeNull();
        await click(host, id('data-sex'));
        await press(control(host, id('assessment-data')), 'Masculino');
        await fill(host, id('data-height'), '181');
        await fill(host, id('data-weight'), '80.5');
        await submitDecimal(host, 'data-save');
        // The screen changes places once the target exists, so the whole page is read.
        await FrontEndCoverage.waitUntilText(host, act, /Peso de .*: 80,5 kg/u);
        expect(host.querySelector(id('nutrition-missing'))).toBeNull();
        const before = await api.nutritionTarget(token);
        expect(before.profile).toMatchObject({ heightCm: 181, biologicalSex: 'male' });
        expect(before.weightKg).toBe(80.5);
        expect(before.settings.goal).toBe('maintain');
        await click(host, id('settings-goal-gain-muscle'));
        const comparison = await waitFor(host, id('target-comparison'));
        expect(comparison.querySelectorAll('tbody tr')).toHaveLength(4);
        expect(comparison.textContent).toContain('Diferença');
        expect((await api.nutritionTarget(token)).settings.goal).toBe('maintain');
        await submitDecimal(host, 'target-save');
        await untilGone(host, id('target-save'));
        const recorded = await api.nutritionTarget(token);
        expect(recorded.settings.goal).toBe('gain-muscle');
        expect(recorded.target?.dayCalories).toBeGreaterThan(before.target!.dayCalories);
      });
    } finally {
      await api.updateNutritionProfile(token, base);
    }
  });

  test('014/AC-040.4 AC-040.1 saves guided measures, an allergy, and a restriction', async () => {
    const token = live.memberToken;
    const { today } = await dayView();
    await visit('/nutricao/avaliacao?parte=medidas', async (host) => {
      await fill(host, id('measurement-waistCm'), '85');
      const guide = control(host, id('measurement-guide'));
      expect(guide.querySelectorAll('input[type=number]')).toHaveLength(2);
      expect(guide.querySelector(id('measurement-hipCm'))).toBeNull();
      await submitDecimal(host, 'measurement-save');
      await FrontEndCoverage.waitUntilText(host, act, /Cintura 85,0 cm/u);
      const history = control(host, id(`measurement-history-${today}`));
      expect(history.textContent).toContain('Marinha dos EUA');
      expect(control(host, id('body-fat-us-navy')).textContent).toContain('massa magra');
      await click(host, id('method-manual'));
      await fill(host, id('measurement-manual'), '18');
      await submitDecimal(host, 'measurement-save');
      const manual = await waitFor(host, id('body-fat-manual'));
      expect(manual.textContent).toContain('18,0%');
      expect(await api.nutritionMeasurement(token)).toMatchObject({
        values: { waistCm: 85, neckCm: 38 }, manualBodyFatPercent: 18,
      });
      await fill(host, id('measurement-manual'), '');
      await submitDecimal(host, 'measurement-save');
      await untilGone(host, id('body-fat-manual'));
      expect((await api.nutritionMeasurement(token)).manualBodyFatPercent).toBeNull();
    });
    await visit('/nutricao/avaliacao?parte=ficha', async (host) => {
      const form = await waitFor(host, id('assessment-record'));
      await click(form, id('assessment-open-allergies'));
      await press(form, 'Leite');
      await press(form, 'Leite');
      await click(form, id('assessment-open-restrictions'));
      await press(form, 'Sem glúten');
      await click(form, id('assessment-save'));
      await FrontEndCoverage.waitUntilText(host, act, /Ficha salva/u);
      expect(await api.nutritionAssessment(token)).toMatchObject({
        reason: 'Correr 10 km', allergies: 'Amendoim, Leite', restrictions: 'Sem glúten',
      });
    });
  });

  test('020/AC-008.2 AC-008.3 hides a dismissed diet until the goal changes', async () => {
    const token = live.memberToken;
    const before = await dayView();
    await api.updateNutritionSettings(token, { goal: 'maintain' });
    await visit('/nutricao/dietas', async (host) => {
      const suggested = await waitFor(host, id('diet-suggestion'));
      expect(suggested.textContent).toContain('Mediterrânea');
      expect(suggested.textContent).toContain('Não é diagnóstico');
      await click(host, id('diet-suggestion-dismiss'));
      await untilGone(host, id('diet-suggestion'));
      expect((await api.nutritionDiets(token)).suggestion).toBeNull();
    });
    await api.updateNutritionSettings(token, { goal: 'gain-muscle' });
    await visit('/nutricao/dietas', async (host) => {
      const suggested = await waitFor(host, id('diet-suggestion'));
      expect(suggested.textContent).toContain('IIFYM');
      await click(host, id('diet-suggestion-use'));
      await untilGone(host, id('diet-suggestion'));
      expect(control(host, id('diet-active')).textContent).toContain('Dieta ativa: IIFYM');
      expect(await api.nutritionDiets(token)).toMatchObject({
        choice: { dietSlug: 'iifym' }, suggestion: null,
      });
      await click(host, id('diet-clear'));
      await untilGone(host, id('diet-clear'));
      expect((await api.nutritionDiets(token)).choice.dietSlug).toBeNull();
      expect((await dayView()).entries).toEqual(before.entries);
    });
  });

  test('014/AC-013.1 AC-013.2 rolls back just the last drink and clears the goal', async () => {
    const before = (await dayView()).water;
    await visit('/nutricao?parte=dia', async (host) => {
      await click(host, id('water-goal-open'));
      await fill(host, id('water-goal'), '2000');
      await click(host, id('water-goal-save'));
      await untilGone(host, id('water-goal-save'));
      const total = control(host, id('water-total'));
      expect(total.textContent).toMatch(/de 2\.?000 ml/u);
      await fill(host, '[aria-label="Outra quantidade de água, em ml"]', '325');
      await click(host, '[aria-label="Adicionar água"]');
      await FrontEndCoverage.waitUntilText(total, act, new RegExp(`${before.totalMl + 325} ml`));
      await click(host, id('water-add-300'));
      await FrontEndCoverage.waitUntilText(total, act, new RegExp(`${before.totalMl + 625} ml`));
      expect((await dayView()).water.totalMl).toBe(before.totalMl + 625);
      await click(host, id('water-undo'));
      await FrontEndCoverage.waitUntilText(total, act, new RegExp(`${before.totalMl + 325} ml`));
      await click(host, id('water-goal-open'));
      await fill(host, id('water-goal'), '');
      await click(host, id('water-goal-save'));
      await untilGone(host, id('water-goal-save'));
      expect(total.textContent).toBe(`${before.totalMl + 325} ml`);
      expect((await dayView()).water).toMatchObject({
        totalMl: before.totalMl + 325, goalMl: null,
      });
    });
  });

  test('014/AC-060.1 AC-060.3 AC-060.4 reads back a daily check-in and clears it', async () => {
    const note = 'Treino antes do almoço';
    await visit('/nutricao?parte=dia', async (host) => {
      await click(host, id('check-in-open'));
      await click(host, `${id('check-in-hunger')} [aria-label="Pouca"]`);
      await click(host, `${id('check-in-energy')} [aria-label="Boa"]`);
      await click(host, `${id('check-in-digestion')} [aria-label="Regular"]`);
      await fill(host, id('check-in-sleep'), '7.5');
      await fill(host, id('check-in-note'), note);
      await click(host, id('check-in-save'));
      await untilGone(host, id('check-in-save'));
      const recorded = control(host, id('check-in'));
      expect(recorded.textContent).toContain('Pouca (2 de 5)');
      expect(recorded.textContent).toContain('7,5 h');
      expect((await dayView()).checkIn).toMatchObject({
        hunger: 2, energy: 4, digestion: 3, sleepHours: 7.5, note,
      });
    });
    await visit('/nutricao/evolucao?dias=7&parte=marcas', async (host) => {
      const facts = await waitFor(host, id('evolution-check-in'));
      expect(facts.textContent).toContain(note);
      expect(facts.textContent).toContain('Boa (4 de 5)');
      await click(host, '[aria-label="Dia anterior na linha do tempo"]');
      expect(facts.textContent).toContain('Sem resposta neste dia.');
    });
    await visit('/nutricao?parte=dia', async (host) => {
      await click(host, id('check-in-open'));
      await click(host, id('check-in-clear'));
      await untilGone(host, id('check-in-clear'));
      expect(control(host, id('check-in-open')).textContent).toBe('Responder');
      expect((await dayView()).checkIn).toBeNull();
    });
  });

  test('014/AC-026.1 tracks a chosen date and removes both the note and weight goal', async () => {
    const { today } = await dayView();
    const yesterday = shiftDay(today, -1);
    const range = () => api.nutritionEvolution(live.memberToken, { days: 7 });
    const text = 'Primeira corrida do mês';
    await visit('/nutricao/evolucao?dias=7&parte=marcas', async (host) => {
      await click(host, id('weight-goal-open'));
      await fill(host, id('weight-goal'), '76.5');
      await submitDecimal(host, 'weight-goal-save');
      const goal = await waitFor(host, id('weight-goal-value'));
      expect(goal.textContent).toBe('76,5 kg');
      expect((await range()).weightGoal?.weightKg).toBe(76.5);
      await click(host, '[aria-label="Dia anterior na linha do tempo"]');
      expect(control(host, id('chosen-day')).dataset.day).toBe(yesterday);
      await fill(host, id('mark-text'), text);
      await click(host, id('mark-save'));
      const note = await waitFor(host, id('mark-note'));
      expect(note.textContent).toContain(text);
      expect((await range()).marks).toContainEqual(expect.objectContaining({
        kind: 'note', text, localDay: yesterday,
      }));
      await click(host, '[aria-label="Próximo dia na linha do tempo"]');
      expect(control(host, id('chosen-day')).dataset.day).toBe(today);
      await click(note, 'button');
      expect(control(host, id('chosen-day')).dataset.day).toBe(yesterday);
      await click(note, `[aria-label="Excluir marco ${text}"]`);
      await untilGone(host, id('mark-note'));
      await click(host, id('weight-goal-clear'));
      await untilGone(host, id('weight-goal-value'));
      const final = await range();
      expect(final.weightGoal).toBeNull();
      expect(final.marks.some((mark) => mark.kind === 'note')).toBe(false);
    });
  });

  test('014/AC-014.1 undoes one deletion and commits a second when leaving', async () => {
    const token = live.memberToken;
    const { today } = await dayView();
    const [entry] = await api.logMeal(token, {
      localDay: today,
      mealSlot: 'supper',
      eatenAt: '21:40',
      items: [{ ...foodRef(corn), quantity: 31, unit: 'g' }],
    });
    if (!entry) throw new Error('Expected the saved corn entry.');
    const row = id(`diary-entry-${entry.id}`);
    const remove = id(`diary-delete-${entry.id}`);
    await visit('/nutricao?parte=refeicoes', async (host) => {
      await click(host, remove);
      expect(host.querySelector(row)).toBeNull();
      await press(host, 'Desfazer');
      expect((await waitFor(host, row)).textContent).toContain('Milho');
      expect((await dayView()).entries.some((item) => item.id === entry.id)).toBe(true);
    });
    await visit('/nutricao?parte=refeicoes', async (host) => {
      await click(host, remove);
      expect(host.querySelector(row)).toBeNull();
    });
    const removed = async (started = Date.now()): Promise<boolean> => {
      if (!(await dayView()).entries.some((item) => item.id === entry.id)) return true;
      if (Date.now() - started > 5000) return false;
      await FrontEndCoverage.pause(50);
      return removed(started);
    };
    expect(await removed()).toBe(true);
  });

  test('014/AC-021.1 AC-025.1 keeps lab units separate on the selected date', async () => {
    const token = live.memberToken;
    const { today } = await dayView();
    const yesterday = shiftDay(today, -1);
    await api.addExam(token, {
      memberId: live.memberId,
      collectedOn: yesterday,
      source: 'typed',
      values: [
        { analyte: 'Glicose', value: '95', unit: 'mg/dL' },
        { analyte: 'Glicose', value: '5,3', unit: 'mmol/L' },
      ],
    });
    await api.addExam(token, {
      memberId: live.memberId,
      collectedOn: today,
      source: 'typed',
      values: [{ analyte: 'Glicose', value: '90', unit: 'mg/dL' }],
    });
    await api.saveNutritionMeasurement(token, {
      values: { chestMm: 9, abdomenMm: 14, thighMm: 12 }, manualBodyFatPercent: 18,
    });
    await visit('/nutricao/evolucao?dias=7', async (host) => {
      const measures = await waitFor(host, id('evolution-measures'));
      expect(measures.textContent).toContain('Peitoral9,0 mm');
      expect(control(host, id('evolution-fat')).textContent).toContain('18,0%');
      await press(host, 'Exames');
      const labs = await waitFor(host, id('evolution-labs'));
      await FrontEndCoverage.waitUntilText(labs, act, /90 mg\/dL/u);
      const series = [...labs.querySelectorAll(id('lab-series'))]
        .filter((node) => node.textContent?.includes('Glicose'));
      expect(series).toHaveLength(2);
      expect(labs.textContent).toContain('5,3 mmol/L');
      const timeline = control(host, id('timeline'));
      await key(timeline, 'ArrowLeft');
      expect(control(host, id('chosen-day')).dataset.day).toBe(yesterday);
      const chosenMg = series.find((node) => node.textContent?.includes('mg/dL'));
      expect(chosenMg?.querySelector('.font-semibold')?.textContent).toBe('95 mg/dL');
      expect(chosenMg?.querySelector('.font-semibold')?.textContent).not.toBe('90 mg/dL');
      await key(timeline, 'Home');
      expect(labs.textContent).toContain('sem valor até este dia');
      await key(timeline, 'End');
      expect(control(host, id('chosen-day')).dataset.day).toBe(today);
      await press(host, 'Meta');
      await click(host, id('grain-week'));
      expect(control(host, id('intake-chosen')).textContent).toContain('quando terminar');
      await click(host, id('grain-day'));
      expect(control(host, id('intake-chosen')).textContent).not.toContain('quando terminar');
      await press(host, 'Qualidade da dieta');
      await click(host, id('scope-day'));
      const quality = control(host, id('evolution-nutrients'));
      expect(quality.textContent).toContain('Total do dia escolhido');
      await key(timeline, 'Home');
      await FrontEndCoverage.waitUntilText(quality, act, /Nenhum alimento registrado neste dia/u);
    });
  });

  test('014/FR-020 validates both dates before changing the evolution range', async () => {
    const { today } = await dayView();
    const end = shiftDay(today, -3);
    const from = shiftDay(today, -5);
    await visit('/nutricao/evolucao?dias=7', async (host) => {
      const initial = (await waitFor(host, id('evolution-range'))).textContent;
      await click(host, id('range-dates'));
      const form = await waitFor(host, id('range-form'));
      await fill(form, id('range-from'), today);
      await fill(form, id('range-to'), end);
      await press(form, 'Aplicar');
      expect(control(form, '[role="alert"]').textContent).toContain('primeiro dia');
      await fill(form, id('range-from'), shiftDay(end, -365));
      await press(form, 'Aplicar');
      expect(control(form, '[role="alert"]').textContent).toContain('até 365 dias');
      expect(control(host, id('evolution-range')).textContent).toBe(initial);
      await fill(form, id('range-from'), from);
      await press(form, 'Aplicar');
      await waitFor(host, `${id('chosen-day')}[data-day="${end}"]`);
      expect(control(host, id('evolution-range')).textContent).not.toBe(initial);
      // A range with no record has no card of energy.
      expect(host.querySelector(id('tile-energy'))).toBeNull();
      expect(control(host, id('evolution-csv')).hasAttribute('disabled')).toBe(true);
      expect(control(host, id('evolution-measures')).textContent).toContain('Medidas');
      await key(control(host, id('timeline')), 'Home');
      expect(control(host, id('chosen-day')).dataset.day).toBe(from);
    });
  });

  test('014/FR-040 FR-020 retries failed assessment and timeline reads', async () => {
    const retry = async (path: string, message: RegExp, ready: string) => {
      live.connectBrowser('refuse-reads');
      try {
        await visit(path, async (host) => {
          await FrontEndCoverage.waitUntilText(host, act, message);
          const alert = [...host.querySelectorAll<HTMLElement>('[role="alert"]')]
            .find((node) => message.test(node.textContent ?? ''));
          if (!alert) throw new Error(`No retry alert on ${path}`);
          expect(host.querySelector(id(ready))).toBeNull();
          live.connectBrowser();
          await press(alert, 'Tentar de novo');
          await waitFor(host, id(ready));
          expect(host.textContent).not.toMatch(message);
        });
      } finally {
        live.connectBrowser();
      }
    };
    await retry(
      '/nutricao/avaliacao',
      /Não foi possível abrir os seus dados/u,
      'target-form',
    );
    await retry(
      '/nutricao/avaliacao?parte=ficha',
      /Não foi possível abrir a sua ficha/u,
      'assessment-record',
    );
    await retry(
      '/nutricao/evolucao?dias=7',
      /Não foi possível abrir este período/u,
      'chosen-day',
    );
    await retry('/alertas', /Não foi possível ler os lembretes/u, 'reminders-meals');
  });

  test('014/FR-046 021/FR-010 restores catalog search after failed reads', async () => {
    const before = await dayView();
    try {
      live.connectBrowser('refuse-reads');
      await visit('/nutricao/alimentos?parte=catalogo', async (host) => {
        const problem = /Não foi possível abrir o que você guardou/u;
        await FrontEndCoverage.waitUntilText(host, act, problem);
        live.connectBrowser();
        await press(host, 'Tentar de novo');
        await untilGone(host, '[role="alert"]');
        live.connectBrowser('refuse-reads');
        await press(host, 'Grãos');
        await FrontEndCoverage.waitUntilText(host, act, /Não foi possível buscar alimentos/u);
        expect(host.querySelector(id(`nutrition-food-${corn}`))).toBeNull();
        live.connectBrowser();
        await press(host, 'Tentar de novo');
        const item = await waitFor(host, id(`nutrition-food-${corn}`));
        expect(item.textContent).toContain('Milho');
      });
      await visit('/nutricao', async (host) => {
        await waitFor(host, id('nutrition-start'));
        live.connectBrowser('refuse-reads');
        await click(host, id('nutrition-start'));
        await click(host, id('barcode-open'));
        await FrontEndCoverage.waitUntilText(host, act, /Não foi possível abrir os seus alimentos/u);
        live.connectBrowser();
        await press(control(host, dialog), 'Tentar de novo');
        await waitFor(host, id('barcode-text'));
        await key(control(host, dialog), 'Escape');
        live.connectBrowser('refuse-reads');
        await click(host, id('photo-open'));
        await FrontEndCoverage.waitUntilText(host, act, /A leitura de foto não está disponível/u);
        await click(host, id('photo-search'));
        await fill(host, id('nutrition-food-search'), 'Milho');
        const retry = await waitFor(host, id('nutrition-food-search-error'));
        live.connectBrowser();
        await press(retry, 'Tentar de novo');
        await click(host, id(`nutrition-food-${corn}`));
        expect(host.querySelector(id('nutrition-food-search-error'))).toBeNull();
        expect(control(host, id('nutrition-log')).textContent).toContain('100 kcal');
      });
    } finally {
      live.connectBrowser();
    }
    expect((await dayView()).entries).toEqual(before.entries);
  });

  test('014/AC-044.1 adds grams across days and keeps the shopping check', async () => {
    const token = live.memberToken;
    const { today } = await dayView();
    const week = await api.nutritionPlan(token, shiftDay(today, 14));
    const monday = week.days[0]!.localDay;
    await api.savePlannedMeal(token, {
      localDay: monday, mealSlot: 'lunch', items: [{ ...foodRef(rice), grams: 600 }],
    });
    await api.savePlannedMeal(token, {
      localDay: shiftDay(monday, 1), mealSlot: 'dinner', items: [{ ...foodRef(rice), grams: 650 }],
    });
    const route = `/nutricao/plano?dia=${monday}&parte=compras`;
    const line = id(`shopping-${rice}`);
    await visit(route, async (host) => {
      const item = await waitFor(host, line);
      expect(host.querySelectorAll(line)).toHaveLength(1);
      expect(item.textContent).toContain('1,25 kg');
      await click(item, 'input');
      expect(control(host, id('shopping-count')).textContent).toBe('1 de 1');
      // The shopping check updates optimistically. Reload only after the API confirms it.
      const saved = async (started = Date.now()): Promise<boolean> => {
        const [stored] = (await api.nutritionPlan(token, monday)).shopping;
        if (stored?.ticked) {
          expect(stored).toMatchObject({ foodName: 'Arroz branco', grams: 1250 });
          return true;
        }
        if (Date.now() - started > 5000) return false;
        await FrontEndCoverage.pause(50);
        return saved(started);
      };
      await act(async () => {
        expect(await saved()).toBe(true);
      });
    });
    await visit(route, async (host) => {
      const item = await waitFor(host, line);
      expect(item.querySelector<HTMLInputElement>('input')?.checked).toBe(true);
      expect(control(host, id('shopping-count')).textContent).toBe('1 de 1');
    });
  });
});
