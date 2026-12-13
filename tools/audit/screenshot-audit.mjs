/**
 * Visual audit driver for the logged customer area (audit/client-area).
 * Signs in to the running dev server and screenshots every route, desktop and
 * mobile, recording console errors, failed requests and dead internal links.
 * Usage: bun tools/audit/screenshot-audit.mjs [baseUrl] [email] [outDir]
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5176';
const email = process.argv[3] ?? 'cliente@x-nurse.test';
const out = process.argv[4] ?? new URL('./shots', import.meta.url).pathname;
const password = 'x-nurse-local-seed';

const routes = [
  ['hoje', '/hoje'],
  ['agenda', '/agenda'],
  ['estoque', '/estoque'],
  ['treinos', '/treinos'],
  ['treinos-historico', '/treinos/historico'],
  ['treinos-social', '/treinos/social'],
  ['treinos-ajustes', '/treinos/ajustes'],
  ['treinos-ranking', '/treinos/ranking'],
  ['nutricao', '/nutricao'],
  ['nutricao-meta', '/nutricao/meta'],
  ['nutricao-ajustes', '/nutricao/ajustes'],
  ['nutricao-medidas', '/nutricao/medidas'],
  ['estimativa', '/estimativa'],
  ['aparencia', '/aparencia'],
  ['blogs', '/blogs'],
  ['protocolos', '/protocolos'],
  ['progresso', '/progresso'],
  ['exames', '/exames'],
  ['pedidos', '/pedidos'],
  ['compartilhar', '/compartilhar'],
  ['perfil', '/perfil'],
  ['grupo', '/grupo'],
  ['configuracoes', '/configuracoes'],
  ['indicar', '/indicar'],
  ['feedback', '/feedback'],
  ['404', '/rota-que-nao-existe'],
  ['entrar', '/entrar'],
  ['criar-conta', '/criar-conta'],
  ['esqueci-a-senha', '/esqueci-a-senha'],
];

const report = { base, email, pages: [], consoleErrors: [], failedRequests: [] };

const browser = await chromium.launch();

async function signIn(context) {
  const page = await context.newPage();
  await page.goto(`${base}/entrar`, { waitUntil: 'networkidle' });
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/hoje/u, { timeout: 20_000 });
  return page;
}

async function sweep(name, width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    locale: 'pt-BR',
    reducedMotion: 'reduce',
  });
  const dir = join(out, name);
  mkdirSync(dir, { recursive: true });
  const page = await signIn(context);
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      report.consoleErrors.push({ view: name, url: page.url(), text: msg.text() });
    }
  });
  page.on('requestfailed', (req) => {
    report.failedRequests.push({ view: name, url: req.url(), failure: req.failure()?.errorText });
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      report.failedRequests.push({ view: name, url: res.url(), status: res.status() });
    }
  });
  for (const [slug, path] of routes) {
    try {
      let lastError = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await page.goto(`${base}${path}`, { waitUntil: 'networkidle', timeout: 30_000 });
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          await page.waitForTimeout(3_000);
        }
      }
      if (lastError) throw lastError;
      await page.waitForTimeout(700);
      const title = await page.locator('[data-testid="topbar-title"]').textContent().catch(() => null);
      const links = await page.locator('a[href]').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
      const deadLinks = links.filter((href) => href === '#' || href === '' || href === null);
      report.pages.push({ view: name, slug, path, title, linkCount: links.length, deadLinks });
      await page.screenshot({ path: join(dir, `${slug}.png`), fullPage: true });
    } catch (error) {
      report.pages.push({ view: name, slug, path, error: String(error).slice(0, 300) });
    }
  }
  await context.close();
}

const only = process.env.SWEEP ?? 'all';
if (only === 'all' || only === 'desktop') await sweep('desktop', 1440, 900);
if (only === 'all' || only === 'mobile') await sweep('mobile', 375, 812);

writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
console.log(`pages: ${report.pages.length}, consoleErrors: ${report.consoleErrors.length}, failedRequests: ${report.failedRequests.length}`);
