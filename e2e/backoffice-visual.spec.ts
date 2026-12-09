import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { origins } from './origins';

// 009/FR-001, FR-003, FR-008 (XNU-83 visual wave): the backoffice wears the electric-blue
// identity, marks planned areas "em breve", keeps dead affordances honest, guards unsaved
// edits, and confirms publishing. Real screens, real API, real Postgres.

const { backoffice } = origins;
const password = 'operator long password';

/** RFC 6238 code for a base32 secret, as an authenticator app computes it. */
function totp(secret: string, at = new Date()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/gu)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! % 16;
  return String((digest.readUInt32BE(offset) % 0x80000000) % 1_000_000).padStart(6, '0');
}

function createOperator(roles: string): string {
  const email = `e2e-visual-${randomUUID()}@example.test`;
  execFileSync('pnpm', ['--filter', '@x-nurse/adapters', 'operator:create'], {
    env: {
      ...process.env, OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password, OPERATOR_ROLES: roles,
    },
    stdio: 'pipe',
  });
  return email;
}

async function signInWithPassword(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
}

test('sign-in brand, honest nav, coming soon vs 404, session chip, and dead controls stay disabled', async ({ page }) => {
  test.setTimeout(120_000);
  const email = createOperator('super admin');

  // The brand panel carries the illustration and the restriction note in electric blue.
  // The illustration is the security motif of the approved visual system: decorative,
  // hidden from assistive tech, and rendered in the brand panel (009/FR-001).
  await page.goto(`${backoffice}/entrar`);
  const brandArt = page.locator('svg[aria-hidden="true"]').first();
  await expect(brandArt).toBeVisible();
  await expect(brandArt.locator('path').first()).toBeVisible();
  await expect(page.getByText('Acesso restrito a operadores')).toHaveCSS('color', 'rgb(141, 164, 255)');

  await signInWithPassword(page, email);
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();

  // The enrollment secret has a one-click copy, and the error explains an expired ticket.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copiar chave' }).click();
  await expect(page.getByRole('button', { name: 'Copiada' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill('000000');
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByRole('alert')).toContainText('Código inválido ou já usado. Se a janela de ativação expirou');

  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);

  // Topbar: operator identity and the session countdown.
  await expect(page.getByTestId('operator-chip')).toContainText(email);
  await expect(page.getByTestId('session-countdown')).toContainText(/\d{1,2}:[0-5]\d/u);

  // Planned areas are marked and land on the coming-soon page, not on the 404.
  const jobs = page.getByRole('link', { name: /Jobs/iu });
  await expect(jobs).toHaveAttribute('aria-disabled', 'true');
  await expect(jobs.getByText('em breve')).toBeVisible();
  // A disclosed-disabled nav item still navigates for pointer users
  // (Playwright refuses to click aria-disabled elements by default).
  await jobs.click({ force: true });
  await expect(page.getByTestId('coming-soon')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Jobs chega em breve' })).toBeVisible();

  // A typo URL lands on the real 404 (in-app navigation: a reload ends the in-memory session).
  await page.evaluate(() => {
    window.history.pushState({}, '', '/rota-inexistente');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await expect(page.getByTestId('coming-soon')).toHaveCount(0);

  // Accounts: the search is real now (003/FR-011, XNU-94); the controls the current delivery
  // cannot answer for stay disabled with a reason, not dead.
  await page.getByRole('link', { name: 'Contas' }).click();
  await expect(page).toHaveURL(/\/contas$/u);
  await expect(page.getByLabel('Buscar contas')).toBeEnabled();
  await expect(page.getByLabel('Status')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Ações para/iu })).toHaveCount(0);

  // Audit: the trail is real now (003/FR-018) — filters, apply, and export work, so an honest
  // page shows them enabled; disabled-with-a-reason would be a lie here.
  await page.getByRole('link', { name: 'Auditoria' }).click();
  await expect(page).toHaveURL(/\/auditoria$/u);
  await expect(page.getByLabel('De')).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Exportar' })).toBeEnabled();
});

test('publishing asks for confirmation, refused fields are highlighted, and unsaved edits block leaving', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const categoryPt = `Recuperação ${suffix}`;
  await signInWithPassword(page, createOperator('catalog editor'));
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);

  await page.getByLabel('Nome da categoria (PT)').fill(categoryPt);
  await page.getByLabel('Nome da categoria (EN)').fill(`Recovery ${suffix}`);
  await page.getByLabel('Slug da categoria').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Criar categoria' }).click();

  // The empty state adds a second "Novo produto" link on a fresh CI database.
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Visual ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-visual-${suffix}`);
  await page.getByLabel('Categoria').selectOption({ label: categoryPt });
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');

  // Confirmation first; the refused publish highlights the exact missing field.
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByRole('dialog', { name: 'Publicar no catálogo público?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Não publicado' })).toHaveText('Não publicado. Faltam: resumo em inglês.');
  await expect(page.getByLabel('Resumo (EN)')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Obrigatório para publicar.')).toBeVisible();

  // Unsaved edits block navigation; the operator can stay or leave on purpose.
  await page.getByLabel('Meia-vida').fill('4 horas');
  await page.getByRole('link', { name: 'Catálogo', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page).toHaveURL(/\/catalogo\//u);
  await page.getByRole('link', { name: 'Catálogo', exact: true }).first().click();
  await page.getByRole('button', { name: 'Sair sem salvar' }).click();
  await expect(page).toHaveURL(/\/catalogo$/u);

  // A saved draft with both summaries publishes after confirmation.
  await page.getByRole('link', { name: `E2E Visual ${suffix}` }).click();
  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('status')).toHaveText('Produto publicado. O site já mostra esta versão.');
  await expect(page.getByTestId('product-status')).toHaveText('Publicado');
});
