import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  completeSession, db, logSet, memberToken, newEmail, openDraft, resetAttempts, signInMemberUi,
  signUpMember,
} from './training-support';

// 007/T-027 (NFR-004): the automated half of the WCAG 2.1 AA check of the training screens —
// every form control has an accessible name, every button has one, and each screen has one
// top-level heading. The manual half is the review note in the spec folder.

const screens = [
  '/treinos',
  '/treinos/rotinas/nova',
  '/treinos/historico',
  '/treinos/social',
  '/treinos/ajustes',
  '/treinos/novo-plano',
  '/treinos/plano',
  '/treinos/exercicios',
  '/treinos/exercicios/supino-reto',
  '/treinos/evolucao',
  '/treinos/evolucao?parte=performance',
];

async function checkChrome(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  const unnamedControls = await page.$$eval(
    'input:not([type="hidden"]), select, textarea',
    (nodes) => nodes.filter((node) => {
      const el = node as HTMLInputElement;
      const byLabel = el.id !== '' && document.querySelector(`label[for="${el.id}"]`) !== null;
      const byAria = (el.getAttribute('aria-label') ?? '').trim() !== '';
      const wrapped = el.closest('label') !== null;
      return !byLabel && !byAria && !wrapped;
    }).length,
  );
  expect(unnamedControls).toBe(0);
  const unnamedButtons = await page.$$eval(
    'button',
    (nodes) => nodes.filter((node) => {
      const el = node as HTMLButtonElement;
      const named = el.textContent?.trim() !== '' || (el.getAttribute('aria-label') ?? '').trim() !== '';
      return !named;
    }).length,
  );
  expect(unnamedButtons).toBe(0);
}

test('WCAG automated check of the training screens', async ({ page, request }) => {
  test.setTimeout(180_000);
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
  const email = newEmail('a11y');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await logSet(request, token, sessionId, {
    exerciseName: 'Supino reto', loadKg: 100, reps: 8, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  await signInMemberUi(page, email);
  await screens.reduce<Promise<void>>(async (chain, path) => {
    await chain;
    await checkChrome(page, path);
  }, Promise.resolve());
  await checkChrome(page, `/treinos/sessao/${sessionId}`);
});

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

test('NFR-001 Axe and keyboard on the trainer screens', async ({ page, request }) => {
  test.setTimeout(240_000);
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
  const email = newEmail('trainer-a11y');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await logSet(request, token, sessionId, {
    exerciseName: 'Supino reto', loadKg: 100, reps: 8, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  await signInMemberUi(page, email);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await screens.reduce<Promise<void>>(async (chain, path) => {
    await chain;
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await scan(page);
  }, Promise.resolve());
  await page.goto(`/treinos/sessao/${sessionId}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await scan(page);

  await page.goto('/treinos/exercicios');
  const stage = page.getByRole('application', { name: /Corpo em 3D/u });
  await stage.focus();
  await expect(stage).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/musculo=chest/u);
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/musculo=back/u);
  await page.getByTestId('filter-gear-dumbbell').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/equipamento=dumbbell/u);
  await expect(page).toHaveURL(/musculo=back/u);
});
