import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import BrowserGate from '../tools/e2e/src/browser-gate';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import { db, totp } from './training-support';

// 003/FR-003, FR-023, T-103, T-104. This expected matrix is independent of menuFor and
// RoleMatrix so a regression in either layer cannot change the test's expectations.
const roles = ['super admin', 'catalog editor', 'support', 'affiliate finance'] as const;
type Role = typeof roles[number];
type Area = [
  path: string, api: string, pt: string, en: string, readers: readonly Role[],
  fixed: readonly [pt: string, en: string],
];

const editorial: Role[] = ['super admin', 'catalog editor', 'support'];
const editors: Role[] = ['super admin', 'catalog editor'];
const support: Role[] = ['super admin', 'support'];
const admin: Role[] = ['super admin'];
const areas: Area[] = [
  ['painel', 'dashboard', 'Painel', 'Dashboard', roles, ['Produtos publicados', 'Published products']],
  ['contas', 'accounts', 'Contas', 'Accounts', support, ['Buscar', 'Search']],
  ['exclusoes', 'deletions', 'Exclusões', 'Deletions', support, ['Atualizar', 'Refresh']],
  ['feedback', 'feedback', 'Feedback', 'Feedback', support, ['Atualizar', 'Refresh']],
  ['profissionais', 'professionals', 'Profissionais', 'Professionals', support, ['Atualizar', 'Refresh']],
  ['afiliados', 'affiliates', 'Afiliados', 'Affiliates', ['super admin', 'affiliate finance'], ['Salvar comissão', 'Save commission']],
  ['nutricao', 'nutrition/foods', 'Nutrição', 'Nutrition', editors, ['Registros do diário', 'Diary records']],
  ['nutricao/alimentos', 'nutrition/foods', 'Alimentos', 'Foods', editors, ['Novo alimento', 'New food']],
  ['receitas', 'recipes', 'Receitas', 'Recipes', editors, ['Receitas', 'Recipes']],
  ['farmacologia', 'catalog/products', 'Farmacologia', 'Pharmacology', editorial, ['Peptídeos no estoque', 'Peptides in stock']],
  ['farmacologia/peptideos', 'catalog/products', 'Peptídeos', 'Peptides', editorial, ['Novo produto', 'New product']],
  ['farmacologia/esteroides', 'catalog/products', 'Esteroides', 'Steroids', editorial, ['Novo produto', 'New product']],
  ['farmacologia/sarms', 'catalog/products', 'SARMs', 'SARMs', editorial, ['Novo produto', 'New product']],
  ['farmacologia/suplementos', 'catalog/products', 'Suplementos', 'Supplements', editorial, ['Novo produto', 'New product']],
  ['farmacologia/blends', 'catalog/products', 'Blends', 'Blends', editorial, ['Novo produto', 'New product']],
  ['medicina-esportiva', 'training/exercises', 'Medicina esportiva', 'Sports medicine', editorial, ['Lançamento público', 'Public launch']],
  ['medicina-esportiva/exercicios', 'training/exercises', 'Exercícios', 'Exercises', editorial, ['Biblioteca de exercícios', 'Exercise library']],
  ['medicina-esportiva/programas', 'training/programs', 'Programas', 'Programs', editorial, ['Programas importados', 'Imported programs']],
  ['controle-de-danos', 'catalog/products', 'Controle de danos', 'Harm control', editorial, ['Produtos em estoque', 'Products in stock']],
  ['controle-de-danos/farmacos', 'catalog/products', 'Fármacos', 'Drugs', editorial, ['Novo produto', 'New product']],
  ['controle-de-danos/contextos', 'harm-control', 'Contextos', 'Contexts', editors, ['Contextos gravados', 'Stored contexts']],
  ['categorias', 'content/categories/product', 'Categorias', 'Categories', editorial, ['Nova categoria', 'New category']],
  ['glossario', 'editorial/term', 'Glossário', 'Glossary', editorial, ['Novo termo', 'New term']],
  ['artigos', 'editorial/article', 'Artigos do guia', 'Guide articles', editorial, ['Novo artigo', 'New article']],
  ['noticias', 'editorial/news', 'Notícias', 'News', editorial, ['Nova notícia', 'News item']],
  ['termos', 'legal', 'Termos e privacidade', 'Terms and privacy', admin, ['Publicar nova versão', 'Publish new version']],
  ['auditoria', 'audit', 'Auditoria', 'Audit trail', roles, ['Exportar', 'Export']],
  ['rotinas', 'jobs', 'Rotinas', 'Scheduled work', admin, ['Trabalho agendado, com a última execução e as falhas.', 'Scheduled work, with the last run and its failures.']],
  ['cambio', 'exchange-rates', 'Câmbio', 'Exchange rate', admin, ['Cotação em uso', 'Rate in use']],
  ['site', 'site-pages', 'Site', 'Site', editors, ['Cache das leituras', 'Cache of the reads']],
  ['operadores', 'operators', 'Operadores', 'Operators', admin, ['Convidar operador', 'Invite operator']],
];

async function signIn(page: Page, role: Role) {
  const email = createOperator(role);
  await page.goto(`${origins.backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  const enroll = role === 'support' || role === 'super admin';
  const endpoint = enroll ? 'enroll' : 'sign-in';
  const session = page.waitForResponse((response) => (
    new URL(response.url()).pathname === `/v1/admin/auth/${endpoint}` && response.request().method() === 'POST'
  ));
  await page.getByRole('button', { name: 'Continuar' }).click();
  if (enroll) {
    const secret = await page.getByTestId('totp-secret').innerText();
    await page.getByLabel('Código').fill(totp(secret.trim()));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  await expect(page).toHaveURL(`${origins.backoffice}/painel`);
  const { token } = await (await session).json() as { token: string };
  return { email, headers: { authorization: `Bearer ${token}` } };
}

/** The area is open. A desk may add its first filter to the address, as Receitas does (037). */
async function expectArea(page: Page, path: string) {
  const area = `${origins.backoffice}/${path}`;
  await expect(page).toHaveURL((url) => `${url.origin}${url.pathname}` === area);
}

async function headingDiagnostic(page: Page, role: Role, area: Area): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const observed: unknown = await Promise.race([
      page.evaluate((catalog) => {
        const headings = [...document.querySelectorAll('h1, [role="heading"][aria-level="1"]')]
          .filter((element) => element.getClientRects().length > 0
            && getComputedStyle(element).visibility !== 'hidden'
            && !element.closest('[aria-hidden="true"], [hidden]'));
        const text = headings.length === 1 ? headings[0]?.textContent ?? '' : '';
        const title = text.length <= 256 ? text.trim() : '';
        return [
          title ? catalog.findIndex((entry) => entry[1] === title || entry[2] === title) : -1,
          catalog.findIndex((entry) => entry[0] === window.location.pathname),
          Math.min(headings.length, 9),
          ['pt-BR', 'en'].indexOf(document.documentElement.lang),
          Number(Boolean(document.querySelector('[data-testid="area-denied"]'))),
          Number(Boolean(document.querySelector('[data-testid="office-error"]'))),
          Number(Boolean(document.querySelector('[data-testid="operator-chip"]'))),
        ];
      }, areas.map(([path, , pt, en]) => [`/${path}`, pt, en])).catch(() => null),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 500); }),
    ]);
    const minimum = [-1, -1, 0, -1, 0, 0, 0];
    const maximum = [areas.length - 1, areas.length - 1, 9, 1, 1, 1, 1];
    let state: number[] | null = null;
    if (Array.isArray(observed) && observed.length === minimum.length) {
      const checked: number[] = [];
      for (let index = 0; index < minimum.length; index += 1) {
        const value: unknown = observed[index];
        const lower = minimum[index];
        const upper = maximum[index];
        if (lower === undefined || upper === undefined
          || typeof value !== 'number' || !Number.isSafeInteger(value)
          || value < lower || value > upper) break;
        checked.push(value);
      }
      if (checked.length === minimum.length) state = checked;
    }
    // State is heading/address indexes, heading count, locale and denied/error/operator flags.
    // Only copied, bounded primitives leave the page; unknown private headings become -1.
    const info = test.info();
    const root = nodePath.dirname(info.config.configFile ?? nodePath.join(process.cwd(), 'playwright.config.ts'));
    const identity = BrowserGate.identity({
      file: nodePath.relative(root, info.file).split(nodePath.sep).join('/'), id: info.testId,
    });
    if (!Number.isSafeInteger(info.retry) || info.retry < 0 || info.retry > 9) return;
    const folder = nodePath.join(root, 'playwright-report', 'diagnostics');
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    chmodSync(folder, 0o700);
    const target = nodePath.join(folder, `operator-area-${identity.id}-${info.retry}.json`);
    writeFileSync(target, JSON.stringify({
      kind: 'operator-area',
      ...identity,
      retry: info.retry,
      role: roles.indexOf(role),
      area: areas.indexOf(area),
      state,
    }), { mode: 0o600 });
    chmodSync(target, 0o600);
  } catch {
    // Best-effort diagnostics must never replace the original assertion failure.
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function checkArea(page: Page, role: Role, area: Area) {
  const [path, endpoint, pt, en, readers, [fixedPt, fixedEn]] = area;
  const menu = page.getByRole('navigation', { name: 'Principal' });
  const link = menu.locator(`a[href="/${path}"]`);
  if (!readers.includes(role)) {
    await expect(link).toHaveCount(0);
    await page.evaluate((url) => {
      window.history.replaceState(window.history.state, '', url);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, `/${path}`);
    await expectArea(page, path);
    await expect(page.getByTestId('area-denied')).toBeVisible();
    return;
  }
  await link.click();
  await expectArea(page, path);
  const heading = page.getByRole('heading', { level: 1 });
  try {
    await expect(heading, endpoint).toHaveText(pt);
  } catch (failure) {
    await headingDiagnostic(page, role, area);
    throw failure;
  }
  if (role === 'super admin') {
    const portuguese = page.getByText(fixedPt, { exact: true }).first();
    const english = page.getByText(fixedEn, { exact: true }).first();
    await expect(portuguese).toBeVisible();
    await page.getByTestId('language-switch').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(heading).toHaveText(en);
    await expect(english).toBeVisible();
    await expect(portuguese).toBeHidden();
    await page.getByTestId('language-switch').click();
    await expect(heading).toHaveText(pt);
    await expect(portuguese).toBeVisible();
    await expect(english).toBeHidden();
  }
}

roles.forEach((role) => {
  test(`003/AC-003.1 AC-023.1 ${role} has the same area access by menu, URL and API`, async ({ page }) => {
    test.setTimeout(180_000);
    const { email, headers } = await signIn(page, role);
    await areas.reduce(async (previous, area) => {
      await previous;
      const [path, endpoint, , , readers] = area;
      await test.step(path, async () => {
        const answer = await page.request.get(`${origins.api}/v1/admin/${endpoint}`, { headers });
        expect.soft(answer.status(), endpoint).toBe(readers.includes(role) ? 200 : 403);
        await checkArea(page, role, area);
      });
    }, Promise.resolve());

    // XNU-359: the internal editor guards both mutation paths before parsing or storage.
    if (!editors.includes(role)) {
      const add = await page.request.post(`${origins.api}/v1/admin/harm-control`, { headers, data: {} });
      expect(add.status()).toBe(403);
      const mark = await page.request.put(`${origins.api}/v1/admin/stacks/unknown/control`, {
        headers, data: { controlStack: true },
      });
      expect(mark.status()).toBe(403);
      const client = await db();
      try {
        const { rows } = await client.query(
          `SELECT a.target, a.result FROM audit_events a JOIN operators o ON o.id::text = a.operator_id
           WHERE o.email = $1 AND a.target LIKE 'harm-control:%' ORDER BY a.target`,
          [email],
        );
        expect(rows).toEqual(['add', 'list', 'mark'].map((operation) => ({
          target: `harm-control:${operation}`, result: 'rejected',
        })));
      } finally {
        await client.end();
      }
    }
  });
});
