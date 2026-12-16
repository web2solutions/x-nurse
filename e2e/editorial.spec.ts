import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import { jobSecret } from './training-support';

// 003/FR-025, FR-026, FR-010, FR-009 (T-122, T-123, T-108, T-107 restore): a catalog editor
// works on the real screens against the real API and Postgres. Publishing names the missing
// texts, every publish is a version, restoring copies a version into the draft while the
// public keeps the published text, and scheduled news stays hidden until its time.

const { backoffice, api } = origins;

async function editorSignIn(page: Page): Promise<string> {
  const email = createOperator('catalog editor');
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  return email;
}

async function visible(request: APIRequestContext, kind: string) {
  const answer = await request.get(`${api}/v1/public/editorial/${kind}`);
  expect(answer.status()).toBe(200);
  type Visible = { slug: string; version: number; fields: Record<string, unknown> };
  return (await answer.json() as { entries: Visible[] }).entries;
}

async function confirm(page: Page, title: string, button: string) {
  const dialog = page.getByRole('dialog', { name: title });
  await dialog.getByRole('button', { name: button }).click();
  await expect(dialog).toHaveCount(0);
}

/**
 * A publish ends on one of two visible terminals (003/FR-029): the version notice, or the
 * pending site update. The suite clears that queue itself, the same way site-publish does,
 * so the version is on the public read before the test continues.
 */
async function expectPublished(page: Page, request: APIRequestContext, version: number) {
  const editor = page.getByTestId('editorial-editor');
  const notice = editor.getByTestId('editorial-notice');
  const pending = editor.getByTestId('site-refresh-pending');
  await expect(notice.or(pending)).toBeVisible();
  if (await pending.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
    await expect(notice).toHaveText('Site atualizado. A alteração está no ar.');
  } else {
    await expect(notice).toHaveText(`Publicado como versão ${version}.`);
  }
  await expect(editor).toContainText(`versão ${version}`);
}

test('XNU-51 glossary: publish refused until both definitions, versions and restore (AC-025.1, AC-009.1)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  await editorSignIn(page);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Glossário' }).click();
  await page.getByRole('button', { name: 'Novo termo' }).click();
  const editor = page.getByTestId('editorial-editor');
  await editor.getByLabel('Termo (PT)').fill(`Meia-vida ${suffix}`);
  await editor.getByLabel('Termo (EN)').fill(`Half-life ${suffix}`);
  await expect(editor.getByLabel('Identificador')).toHaveValue(`meia-vida-${suffix}`);
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(editor.getByTestId('editorial-notice')).toContainText('Rascunho salvo');

  await editor.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('dialog', { name: 'Publicar no site?' }).getByRole('button', { name: 'Publicar' }).click();
  await expect(editor.getByTestId('editorial-problem'))
    .toHaveText('Não publicado. Falta preencher: Definição (PT), Definição (EN).');

  await editor.getByRole('button', { name: 'Português' }).click();
  await expect(editor.getByTestId('editorial-preview-panel')).toContainText('Falta: Definição (PT)');

  await editor.getByLabel('Definição (PT)').fill('Primeira definição.');
  await editor.getByLabel('Definição (EN)').fill('First definition.');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await confirm(page, 'Publicar no site?', 'Publicar');
  await expectPublished(page, request, 1);

  await editor.getByLabel('Definição (PT)').fill('Segunda definição.');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await confirm(page, 'Publicar no site?', 'Publicar');
  await expectPublished(page, request, 2);
  await expect(editor.getByTestId('editorial-history-list').getByRole('listitem')).toHaveCount(2);

  // AC-009.1: restoring v1 changes the draft only; the public still reads v2.
  await editor.getByRole('button', { name: 'Restaurar v1' }).click();
  await confirm(page, 'Restaurar esta versão?', 'Restaurar');
  await expect(editor.getByLabel('Definição (PT)')).toHaveValue('Primeira definição.');
  await expect(editor.getByTestId('editorial-history-list').getByRole('listitem')).toHaveCount(2);
  const published = (await visible(request, 'term')).find((entry) => entry.slug === `meia-vida-${suffix}`);
  expect(published).toMatchObject({ version: 2, fields: { definitionPt: 'Segunda definição.' } });

  await page.keyboard.press('Escape');
  await expect(page.getByTestId(`editorial-row-meia-vida-${suffix}`)).toContainText('Alterações não publicadas');
});

test('XNU-51 article publish names the missing Portuguese body (AC-026.1)', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 6);
  await editorSignIn(page);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Artigos' }).click();
  await page.getByRole('button', { name: 'Novo artigo' }).click();
  const editor = page.getByTestId('editorial-editor');
  await editor.getByLabel('Título (PT)').fill(`Como reconstituir ${suffix}`);
  await editor.getByLabel('Título (EN)').fill(`How to reconstitute ${suffix}`);
  await editor.getByLabel('Resumo (PT)').fill('Resumo');
  await editor.getByLabel('Resumo (EN)').fill('Summary');
  await editor.getByLabel('Texto (EN)').fill('English body only.');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(editor.getByTestId('editorial-notice')).toContainText('Rascunho salvo');
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('dialog', { name: 'Publicar no site?' }).getByRole('button', { name: 'Publicar' }).click();
  await expect(editor.getByTestId('editorial-problem')).toContainText('Texto (PT)');
  await expect(editor.getByTestId('editorial-problem')).not.toContainText('Texto (EN)');
});

test('XNU-51 scheduled news stays off the public feed until its time (AC-010.1)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 6);
  await editorSignIn(page);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Notícias' }).click();
  await page.getByRole('button', { name: 'Nova notícia' }).click();
  const editor = page.getByTestId('editorial-editor');
  await editor.getByLabel('Título (PT)').fill(`Nova regra ${suffix}`);
  await editor.getByLabel('Título (EN)').fill(`New rule ${suffix}`);
  await editor.getByLabel('Resumo (PT)').fill('Resumo');
  await editor.getByLabel('Resumo (EN)').fill('Summary');
  await editor.getByLabel('Fonte').fill('Agência');
  await editor.getByLabel('Link de destino').fill('https://example.com/regra');
  await editor.getByLabel('Data da notícia').fill('2026-12-12');
  await editor.getByLabel('Publicar a partir de').fill('2099-01-01T09:00');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await confirm(page, 'Publicar no site?', 'Publicar');
  await expectPublished(page, request, 1);
  expect((await visible(request, 'news')).map((entry) => entry.slug)).not.toContain(`nova-regra-${suffix}`);

  // Clearing the schedule and publishing again shows it at once.
  await editor.getByLabel('Publicar a partir de').fill('');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await confirm(page, 'Publicar no site?', 'Publicar');
  await expectPublished(page, request, 2);
  expect((await visible(request, 'news')).map((entry) => entry.slug)).toContain(`nova-regra-${suffix}`);

  await editor.getByRole('button', { name: 'Retirar do ar' }).click();
  await confirm(page, 'Retirar do ar?', 'Retirar do ar');
  expect((await visible(request, 'news')).map((entry) => entry.slug)).not.toContain(`nova-regra-${suffix}`);
});
