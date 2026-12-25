import { expect, test, type Page } from '@playwright/test';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import { db, totp } from './training-support';

// 003/FR-003, FR-023, T-103, T-104. This expected matrix is independent of menuFor and
// RoleMatrix so a regression in either layer cannot change the test's expectations.
const roles = ['super admin', 'catalog editor', 'support', 'affiliate finance'] as const;
type Role = typeof roles[number];
type Area = [path: string, api: string, pt: string, en: string, readers: readonly Role[]];

const editorial: Role[] = ['super admin', 'catalog editor', 'support'];
const editors: Role[] = ['super admin', 'catalog editor'];
const support: Role[] = ['super admin', 'support'];
const admin: Role[] = ['super admin'];
const areas: Area[] = [
  ['painel', 'dashboard', 'Painel', 'Dashboard', roles],
  ['contas', 'accounts', 'Contas', 'Accounts', support],
  ['exclusoes', 'deletions', 'Exclusões', 'Deletions', support],
  ['feedback', 'feedback', 'Feedback', 'Feedback', support],
  ['profissionais', 'professionals', 'Profissionais', 'Professionals', support],
  ['afiliados', 'affiliates', 'Afiliados', 'Affiliates', ['super admin', 'affiliate finance']],
  ['catalogo', 'catalog/products', 'Catálogo', 'Catalog', editorial],
  ['controle-de-danos', 'harm-control', 'Controle de danos', 'Harm control', editors],
  ['treinos', 'training/exercises', 'Treinos', 'Training', editorial],
  ['alimentos', 'nutrition/foods', 'Alimentos', 'Foods', editors],
  ['categorias', 'content/categories/product', 'Categorias', 'Categories', editorial],
  ['glossario', 'editorial/term', 'Glossário', 'Glossary', editorial],
  ['artigos', 'editorial/article', 'Artigos do guia', 'Guide articles', editorial],
  ['noticias', 'editorial/news', 'Notícias', 'News', editorial],
  ['termos', 'legal', 'Termos e privacidade', 'Terms and privacy', admin],
  ['auditoria', 'audit', 'Auditoria', 'Audit trail', roles],
  ['rotinas', 'jobs', 'Rotinas', 'Scheduled work', admin],
  ['cambio', 'exchange-rates', 'Câmbio', 'Exchange rate', admin],
  ['operadores', 'operators', 'Operadores', 'Operators', admin],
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

async function checkArea(page: Page, role: Role, [path, endpoint, pt, en, readers]: Area) {
  const menu = page.getByRole('navigation', { name: 'Principal' });
  const link = menu.locator(`a[href="/${path}"]`);
  if (!readers.includes(role)) {
    await expect(link).toHaveCount(0);
    await page.evaluate((url) => {
      window.history.replaceState(window.history.state, '', url);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, `/${path}`);
    await expect(page).toHaveURL(`${origins.backoffice}/${path}`);
    await expect(page.getByTestId('area-denied')).toBeVisible();
    return;
  }
  await link.click();
  await expect(page).toHaveURL(`${origins.backoffice}/${path}`);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading, endpoint).toHaveText(pt);
  if (role === 'super admin') {
    await page.getByTestId('language-switch').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(heading).toHaveText(en);
    await page.getByTestId('language-switch').click();
    await expect(heading).toHaveText(pt);
  }
}

roles.forEach((role) => {
  test(`003/AC-003.1 AC-023.1 ${role} has the same area access by menu, URL and API`, async ({ page }) => {
    test.setTimeout(120_000);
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
