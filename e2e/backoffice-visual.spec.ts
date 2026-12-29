import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import { openSheetTab } from './support';
import { api, jobSecret } from './training-support';

// 009/FR-001, FR-003, FR-008 (XNU-83 visual wave) and decision 0020 (XNU-67): the backoffice
// wears the electric-blue identity, shows only the areas the operator's roles open, refuses the
// others with a denied panel, guards unsaved edits, and confirms publishing. Real screens, real
// API, real Postgres.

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
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('packages/adapters/src/operator-cli.ts'), {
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

  // 031/T-004 AC-002.1: the full operator suffix fits at 200% text.
  const original = page.viewportSize()!;
  const enlarged = async () => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  };
  const restore = async () => {
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await page.setViewportSize(original);
  };
  await enlarged();
  await expect(page.locator('.coach-mark:visible')).toBeInViewport({ ratio: 1 });
  await restore();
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

  // 003/T-120. Keyboard users can inspect recent activity even without actionable rows.
  const activity = page.getByTestId('recent-activity').getByRole('region', {
    name: 'Atividade recente',
  });
  await expect(activity).toHaveAttribute('tabindex', '0');
  await page.getByRole('link', { name: 'Ver auditoria', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(activity).toBeFocused();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const pageFits = () => page.evaluate(() => (
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
  ));
  await expect.poll(pageFits).toBe(true);
  await restore();
  await page.setViewportSize({ width: 320, height: 800 });
  await expect.poll(pageFits).toBe(true);
  await restore();

  // Topbar: operator identity and the session countdown.
  await expect(page.getByTestId('operator-chip')).toContainText(email);
  await expect(page.getByTestId('session-countdown')).toContainText(/\d{1,2}:[0-5]\d/u);

  await enlarged();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  const drawer = page.getByRole('dialog');
  const close = drawer.getByRole('button', { name: 'Fechar menu' });
  await expect(drawer.locator('.coach-mark')).toBeInViewport({ ratio: 1 });
  await expect(close).toBeInViewport({ ratio: 1 });
  expect(await close.evaluate((node) => node.getBoundingClientRect().right
    <= node.closest('[role="dialog"]')!.getBoundingClientRect().right)).toBe(true);
  await close.click();
  await restore();

  // The menu holds only real areas: no "em breve" entry, and the super admin sees every one.
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await expect(menu.getByText('em breve')).toHaveCount(0);
  await expect(menu.getByRole('link')).toHaveText([
    'Painel', 'Contas', 'Exclusões', 'Feedback', 'Profissionais', 'Afiliados',
    'Painel', 'Alimentos', 'Receitas', 'Painel', 'Peptídeos', 'Esteroides', 'SARMs', 'Suplementos', 'Blends',
    'Painel', 'Exercícios', 'Programas', 'Painel', 'Fármacos', 'Contextos', 'Categorias',
    'Glossário', 'Artigos', 'Notícias', 'Termos', 'Auditoria', 'Rotinas',
    'Câmbio', 'Site', 'Operadores',
  ]);

  // A former placeholder and a typo URL both land on the real 404 (in-app navigation: a reload
  // ends the in-memory session).
  const visit = (target: string) => page.evaluate((path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, target);
  await visit('/jobs');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await visit('/rota-inexistente');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();

  // Accounts: search and the status filter are real (003/FR-011); no disabled placeholders.
  await page.getByRole('link', { name: 'Contas' }).click();
  await expect(page).toHaveURL(/\/contas$/u);
  await expect(page.getByLabel('Buscar contas')).toBeEnabled();
  await expect(page.getByLabel('Status')).toBeEnabled();
  await expect(page.locator('button:disabled', { hasText: /Revelar|Exportar CSV|Agendar/u })).toHaveCount(0);

  // Audit: the trail is real now (003/FR-018) — filters, apply, and export work, so an honest
  // page shows them enabled; disabled-with-a-reason would be a lie here.
  await page.getByRole('link', { name: 'Auditoria' }).click();
  await expect(page).toHaveURL(/\/auditoria$/u);
  await expect(page.getByLabel('De', { exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Exportar' })).toBeEnabled();
  await expect(page.getByLabel('Só alterações e recusas')).toBeChecked();
});

test('each role sees only its areas, and an area outside the role shows the denied panel', async ({ page }) => {
  test.setTimeout(120_000);
  await signInWithPassword(page, createOperator('support'));
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);

  // Support (003 section 6.1): accounts, catalog and training reads, and its own audit; never the
  // food catalog, which is catalog editing.
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await expect(menu.getByRole('link')).toHaveText([
    'Painel', 'Contas', 'Exclusões', 'Feedback', 'Profissionais', 'Painel', 'Peptídeos', 'Esteroides', 'SARMs',
    'Suplementos', 'Blends', 'Painel', 'Exercícios', 'Programas', 'Painel', 'Fármacos', 'Categorias',
    'Glossário', 'Artigos', 'Notícias', 'Auditoria',
  ]);
  await expect(menu.getByRole('link', { name: 'Alimentos' })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Contextos' })).toHaveCount(0);
  await expect(page.getByTestId('operator-roles')).toHaveText('Suporte');

  await page.evaluate(() => {
    window.history.pushState({}, '', '/nutricao/alimentos');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByTestId('area-denied')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Esta área não faz parte do seu papel' })).toBeVisible();
  await page.evaluate(() => {
    window.history.pushState({}, '', '/controle-de-danos/contextos');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByTestId('area-denied')).toBeVisible();

  // Support reads the catalog without the editors' actions.
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Peptídeos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Novo produto' })).toHaveCount(0);
  await expect(page.getByLabel('Nome da categoria (PT)')).toHaveCount(0);

  // Support reads training without the save, retire or launch controls (catalog:write).
  await page.getByRole('link', { name: 'Exercícios', exact: true }).click();
  await expect(page.getByTestId('training-read-only')).toBeVisible();
  await page.getByRole('tab', { name: 'Lançamento', exact: true }).click();
  await expect(page.getByTestId('launch-state')).toBeVisible();
  await expect(page.getByTestId('launch-toggle')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Salvar|Aposentar/u })).toHaveCount(0);
});

/**
 * A publish confirms in one of two visible terminals (003/FR-029): the immediate success
 * status, or the recovered status after the suite clears a pending site refresh.
 */
async function expectPublishConfirmed(page: Page, request: APIRequestContext) {
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');
  const confirmed = page.getByRole('status').filter({ hasText: /Publicado como versão/u });
  const pendingBanner = page.getByTestId('site-refresh-pending');
  await expect(confirmed.or(pendingBanner)).toBeVisible();
  if (await pendingBanner.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
  await expect(page.getByRole('status').filter({ hasText: /Publicado como versão|Site atualizado/u }).first())
    .toBeVisible();
}

test('publishing asks for confirmation, refused fields are highlighted, and unsaved edits block leaving', async ({ page, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const categoryPt = `Recuperação ${suffix}`;
  await signInWithPassword(page, createOperator('catalog editor'));
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);

  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(categoryPt);
  await page.getByLabel('Nome em inglês').fill(`Recovery ${suffix}`);
  await page.getByLabel('Identificador').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();

  // The empty state adds a second "Novo produto" link on a fresh CI database.
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Visual ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-visual-${suffix}`);
  await expect(page.getByLabel('Tipo', { exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: categoryPt });
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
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
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page).toHaveURL(/\/catalogo\//u);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).first().click();
  await page.getByRole('button', { name: 'Sair sem salvar' }).click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);

  // A saved draft with both summaries publishes after confirmation. The catalog pages its list,
  // so the draft is found by name rather than on the first page.
  await page.getByLabel('Buscar neste catálogo').fill(`E2E Visual ${suffix}`);
  await page.getByRole('link', { name: `E2E Visual ${suffix}` }).click();
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expectPublishConfirmed(page, request);
});
