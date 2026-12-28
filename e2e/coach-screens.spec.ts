import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  api,
  db,
  memberPassword,
  memberToken,
  newEmail,
  ptSite,
  resetAttempts,
  signInMemberUi,
  signUpMember,
  site,
} from './training-support';
import choose from './choice';

// The screens the owner pulled into scope. Real browser, real API, real Postgres.
// The exercise video stays empty: this repository has no rights-cleared file.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('ranking, estimate, writing, and account close use the server (XNU-114, XNU-118, XNU-129, XNU-132)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('coach');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  await signInMemberUi(page, email);

  await page.getByRole('link', { name: 'Ranking' }).click();
  await expect(page).toHaveURL(/\/treinos\/ranking$/u);
  await expect(page.getByRole('heading', { name: 'Ranking' })).toBeVisible();
  const rows = page.getByTestId('rank-row');
  if (await rows.count() === 0) {
    await expect(page.getByText('Nenhuma sessão concluída')).toBeVisible();
  } else {
    await expect(rows.first()).toBeVisible();
    await expect(page.getByRole('cell', { name: email, exact: true })).toHaveCount(0);
  }

  await page.goto('/estimativa');
  await page.getByLabel('Dose').fill('500 mcg');
  await choose(page.getByLabel('Frequência'), 'diária');
  await page.getByLabel('Duração').fill('28 days');
  await page.getByLabel('Frasco').fill('10 mg');
  await page.getByLabel('Preço (USD)', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Estimar' }).click();
  await expect(page.getByTestId('estimate-low').filter({ hasText: '14 mg' })).toContainText('14 mg');
  await expect(page.getByTestId('estimate-low').filter({ hasText: 'frascos' })).toContainText('2 frascos');
  await expect(page.getByTestId('estimate-low').filter({ hasText: 'USD' })).toContainText('100.00 USD');
  await expect(page.getByText('not-an-offer-or-member-dose')).toBeVisible();

  await page.goto('/aparencia');
  const note = `Nota ${randomUUID().slice(0, 8)}`;
  await page.getByLabel('Título').fill(note);
  await page.getByLabel('Texto').fill('Sem vendedor.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByRole('heading', { name: note })).toBeVisible();
  await expect(page.getByText('Sem vendedor.').first()).toBeVisible();
  await page.getByRole('button', { name: `Alterar ${note}` }).click();
  const editor = page.getByRole('dialog');
  const revised = `${note} revista`;
  await editor.getByLabel('Título').fill(revised);
  await editor.getByRole('button', { name: 'Salvar texto' }).click();
  await expect(page.getByRole('heading', { name: revised })).toBeVisible();
  await page.getByRole('button', { name: `Excluir ${revised}` }).click();
  await expect(page.getByText('Nenhum texto')).toBeVisible();

  await page.goto('/blogs');
  await expect(page.getByRole('heading', { name: 'Blogs' })).toBeVisible();
  await expect(page.getByText('Nenhum texto')).toBeVisible();

  const listed = await request.get(`${api}/v1/app/posts?area=looksmaxxing`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(listed.status()).toBe(200);
  expect(await listed.text()).not.toContain(note);

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Encerrar conta' }).click();
  await expect(page.getByRole('dialog')).toContainText('Apaga a conta, o treino e a nutrição');
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page).toHaveURL(/\/configuracoes$/u);
  await page.getByRole('button', { name: 'Encerrar conta' }).click();
  await page.getByRole('dialog', { name: 'Encerrar a conta' }).getByLabel('Senha atual').fill(memberPassword);
  await page.getByRole('button', { name: 'Apagar a conta' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  const again = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password: memberPassword },
  });
  expect(again.status()).not.toBe(200);
});

test('the public exercise page shows the empty video, not an invented file (XNU-128)', async ({ page }) => {
  test.setTimeout(60_000);
  const name = `Flexão de prova ${randomUUID().slice(0, 8)}`;
  const client = await db();
  try {
    await client.query(
      `INSERT INTO library_exercises (id, name, normalized_name)
       VALUES ($1, $2, $3)`,
      [randomUUID(), name, name.toLowerCase()],
    );
  } finally {
    await client.end();
  }
  const guest = await page.context().browser()?.newPage();
  if (!guest) {
    throw new Error('expected a browser');
  }
  const response = await guest.goto(`${ptSite(site, '/exercicios')}/${encodeURIComponent(name.toLowerCase())}`);
  expect(response?.status()).toBe(200);
  await expect(guest.getByTestId('exercise-video-empty')).toBeVisible();
  await expect(guest.getByText('não tem um arquivo com direitos liberados')).toBeVisible();
  await guest.close();
});
