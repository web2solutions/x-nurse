import { expect, test, type Page } from '@playwright/test';
import { seedDietCatalog } from './diet-catalog-seed';
import {
  api, bearer, holdRecipeCatalog, member, signInMemberUi,
} from './nutrition-support';

// 029/T-060: the seven tabs of the area and every address it had before.

const names = ['Agora', 'Semana', 'Cozinha', 'Dietas', 'Resultado', 'Minha meta', 'Quem vê'];

let release: (() => Promise<void>) | undefined;
let recipeId = '';

test.beforeAll(async ({ request }) => {
  test.setTimeout(600_000);
  release = await holdRecipeCatalog();
  await seedDietCatalog();
  const reader = await member(request, 'tabs-recipe');
  const answer = await request.get(`${api}/v1/app/nutrition/diets/vegana`, {
    headers: bearer(reader.token),
  });
  recipeId = (await answer.json() as { recipes: { id: string }[] }).recipes[0]!.id;
});

test.afterAll(async () => {
  await release?.();
});

/** Each address of section 8 of the spec: where it ends, its tab, and content it had. */
function addresses() {
  return [
    ['/nutricao', '/nutricao', 'Agora', 'nutrition-day-title'],
    ['/nutricao?dia=2026-12-01', '/nutricao?dia=2026-12-01', 'Agora', 'nutrition-day-title'],
    ['/nutricao/plano', '/nutricao/plano', 'Semana', 'plan-title'],
    ['/nutricao/plano?dia=2026-12-01', '/nutricao/plano?dia=2026-12-01', 'Semana', 'plan-title'],
    ['/nutricao/alimentos', '/nutricao/alimentos', 'Cozinha', 'kitchen-answer'],
    ['/nutricao/alimentos?parte=catalogo', '/nutricao/alimentos?parte=catalogo', 'Cozinha', 'foods-search'],
    [`/nutricao/receitas/${recipeId}`, `/nutricao/receitas/${recipeId}`, 'Cozinha', 'catalog-recipe-title'],
    ['/nutricao/dietas', '/nutricao/dietas', 'Dietas', 'diet-vegana'],
    ['/nutricao/dietas/vegana', '/nutricao/dietas/vegana', 'Dietas', 'diet-title'],
    ['/nutricao/evolucao?dias=30&parte=exames', '/nutricao/evolucao?dias=30&parte=exames', 'Resultado', null],
    ['/nutricao/medidas', '/nutricao/avaliacao?parte=medidas', 'Resultado', 'measurement-guide'],
    ['/nutricao/medidas?origem=site', '/nutricao/avaliacao?origem=site&parte=medidas', 'Resultado', 'measurement-guide'],
    ['/nutricao/avaliacao?parte=medidas', '/nutricao/avaliacao?parte=medidas', 'Resultado', 'measurement-guide'],
    ['/nutricao/avaliacao', '/nutricao/avaliacao', 'Minha meta', 'target-form'],
    ['/nutricao/avaliacao?parte=ficha', '/nutricao/avaliacao?parte=ficha', 'Minha meta', null],
    ['/nutricao/meta', '/nutricao/avaliacao', 'Minha meta', 'target-form'],
    ['/nutricao/meta?origem=site', '/nutricao/avaliacao?origem=site', 'Minha meta', 'target-form'],
    ['/nutricao/ajustes', '/nutricao/avaliacao', 'Minha meta', 'target-form'],
    ['/nutricao/acessos', '/nutricao/acessos', 'Quem vê', null],
  ] as const;
}

const area = (page: Page) => page.getByRole('navigation', { name: 'Nutrição' });

async function eachAddress(
  page: Page,
  check: (one: ReturnType<typeof addresses>[number]) => Promise<void>,
) {
  await addresses().reduce(async (before, one) => {
    await before;
    await test.step(one[0], async () => {
      await page.goto(one[0]);
      await check(one);
    });
  }, Promise.resolve());
}

test('029/AC-001.1 at 375 px the seven tabs are in sight on every page, with one marked', async ({ page, request }) => {
  test.setTimeout(240_000);
  const a = await member(request, 'tabs-phone');
  await page.setViewportSize({ width: 375, height: 812 });
  await signInMemberUi(page, a.email);
  await eachAddress(page, async ([, , tab]) => {
    const links = area(page).getByRole('link');
    await expect(links).toHaveText(names);
    await expect(area(page).locator('[aria-current]')).toHaveText([tab]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const boxes = await links.evaluateAll((all) => all.map((one) => {
      const { left, right, height } = one.getBoundingClientRect();
      return {
        left, right, height, cut: one.scrollWidth > one.clientWidth,
      };
    }));
    boxes.forEach((box, index) => {
      expect(box.left, names[index]).toBeGreaterThanOrEqual(0);
      expect(box.right, names[index]).toBeLessThanOrEqual(375);
      expect(box.height, names[index]).toBeGreaterThanOrEqual(44);
      expect(box.cut, names[index]).toBe(false);
      expect(box.left, names[index]).toBeGreaterThanOrEqual(boxes[index - 1]?.right ?? 0);
    });
    expect(await page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ))).toBe(0);
  });
});

test('029/AC-002.1 each old address opens its content in the new tab, with its query', async ({ page, request }) => {
  test.setTimeout(240_000);
  const a = await member(request, 'tabs-old');
  await signInMemberUi(page, a.email);
  await eachAddress(page, async ([, end, tab, content]) => {
    await expect(area(page).locator('[aria-current]')).toHaveText([tab]);
    if (content !== null) {
      await expect(page.getByTestId(content)).toBeVisible();
    }
    const { pathname, search } = new URL(page.url());
    expect(`${pathname}${search}`).toBe(end);
  });
});

test('029/NFR-001 the seven tabs open by keyboard alone, with zoom and reduced motion', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'tabs-keys');
  // A 1280 px window at 200% zoom has 640 px of layout.
  await page.setViewportSize({ width: 640, height: 400 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao');
  await area(page).getByRole('link').first().focus();
  await names.reduce(async (before, name, index) => {
    await before;
    const link = area(page).getByRole('link', { name });
    if (index > 0) {
      await area(page).getByRole('link', { name: names[index - 1] }).focus();
      await page.keyboard.press('Tab');
    }
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ))).toBe(0);
    expect(await page.evaluate(() => document.getAnimations()
      .filter((one) => one.playState === 'running'
        && one.effect?.getComputedTiming().iterations === Infinity).length)).toBe(0);
  }, Promise.resolve());
});
