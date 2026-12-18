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
