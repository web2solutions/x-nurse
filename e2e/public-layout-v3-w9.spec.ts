import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// Public layout v3 W9: FAQ topics and preview (G20), body map (G11),
// compare entry on the sheet (G23).
test('the sheet groups questions by topic, maps the cited sites and starts a comparison', async ({ page, request }) => {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use the isolated bun run e2e database.').toBe(true);
  const scenario = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const client = await db();
  const bilingual = (pt: string) => ({ pt, en: pt });
  const questions = [
    { q: 'Como reconstituir o frasco?', a: 'Use o diluente descrito.' },
    { q: 'Qual a dose descrita?', a: 'Veja a tabela.' },
    { q: 'Quais efeitos colaterais?', a: 'Veja os riscos.' },
    { q: 'Posso guardar na geladeira?', a: 'Sim, conforme o rótulo.' },
    { q: 'Onde aplicar?', a: 'Nos locais descritos.' },
    { q: 'Em quantas semanas vejo resultado?', a: 'Varia.' },
    { q: 'Onde fica a bibliografia?', a: 'Na seção de citações.' },
    { q: 'Qual a dose máxima descrita?', a: 'Veja o teto.' },
  ];
  try {
    await client.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    const guide = {
      scalars: {},
      texts: {
        faq: bilingual(JSON.stringify(questions)),
        applicationTechnique: bilingual('Faça rodízio entre abdômen, coxa e glúteo. Insira a agulha a 45° ou 90 graus.'),
      },
      reconstitution: [],
      protocolTiers: [],
      syringe: null,
      blendComponents: null,
      gaps: [],
    };
    await client.query('UPDATE products SET guide=$1::jsonb WHERE slug=$2', [JSON.stringify(guide), scenario.slug]);
    await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}`);

    const faq = page.locator('#perguntas');
    await expect(faq.locator('details')).toHaveCount(6);
    await faq.getByRole('button', { name: 'Mostrar todas as 8 perguntas' }).click();
    await expect(faq.locator('details')).toHaveCount(8);
    await faq.getByRole('button', { name: 'Dose (2)' }).click();
    await expect(faq.locator('[role="status"]')).toHaveText('2 perguntas');
    await faq.getByRole('button', { name: 'Todos (8)' }).click();
    await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}#pergunta-8`);
    await expect(page.locator('#pergunta-8')).toHaveAttribute('open', '');

    await page.getByRole('navigation', { name: 'Nesta ficha' }).getByRole('link', { name: 'Aplicação' }).click();
    const technique = page.locator('#tecnica');
    await expect(technique.getByRole('list', { name: 'Ordem de rodízio na ordem do texto' })).toContainText('1 Abdômen');
    await expect(technique.getByRole('img', { name: /^Corte da pele com a agulha a 45° e 90°/u })).toBeVisible();
    await technique.getByRole('group', { name: 'Locais citados' }).getByRole('button', { name: 'Glúteo' }).click();
    await expect(technique.getByRole('button', { name: 'Costas' })).toHaveAttribute('aria-pressed', 'true');
    await expect(technique.getByRole('status')).toHaveText('Glúteo destacado na ilustração.');

    await page.locator('header').getByRole('button', { name: new RegExp(`Comparar ${scenario.name}`, 'u') }).click();
    await expect(page.getByRole('complementary', { name: 'Comparação' })).toContainText(scenario.name);
  } finally {
    await page.evaluate(() => localStorage.clear()).catch(() => undefined);
    await client.end();
    await scenario.archive();
  }
});
