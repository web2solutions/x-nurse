import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ports, ptSite } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import { db } from './training-support';

// 002/FR-024, 003/FR-029 (XNU-156): a publish the public site does not confirm stays published
// and reads as pending on the backoffice (AC-024.1); the signed retry sweep re-confirms it and
// the screen shows the recovery (AC-029.1). Real screens, real API, real Postgres: the site
// process is genuinely stopped (SIGSTOP) while the editor republishes, and the retry runs
// through the real /v1/jobs/site-refresh route with the job secret, as pg_cron will.

const { api, backoffice, site } = origins;
const jobSecret = process.env.JOB_SECRET ?? '';

/** Signs in a catalog editor and lands on the catalog screen. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
}

/** Creates the category the product needs and fills the new-product form up to the summaries. */
async function startProduct(page: Page, suffix: string) {
  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(`Recuperação ${suffix}`);
  await page.getByLabel('Nome em inglês').fill(`Recovery ${suffix}`);
  await page.getByLabel('Identificador').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await page.getByLabel('Tipo', { exact: true }).selectOption('peptide');
  await page.getByLabel('Categoria').selectOption({ label: `Recuperação ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

/**
 * The pid of the process listening on the site port; the retry sweep needs it resumed in every
 * path. The frozen process must be the socket holder itself (lsof semantics), not the dev-server
 * wrapper. The Playwright CI image has no lsof, so Linux resolves the listener from /proc with
 * plain fs: the LISTEN inode for the port, then the fd that owns it. macOS keeps lsof.
 */
function sitePid(): number {
  if (process.platform === 'linux') {
    const hexPort = ports.site.toString(16).toUpperCase().padStart(4, '0');
    // local_address is HEXIP:HEXPORT; state 0A is LISTEN; column 10 is the socket inode.
    const inodes = new Set(
      ['/proc/net/tcp', '/proc/net/tcp6']
        .map((table) => {
          try {
            return readFileSync(table, 'utf8');
          } catch {
            return '';
          }
        })
        .flatMap((rows) => rows.split('\n').slice(1))
        .map((row) => row.trim().split(/\s+/u))
        .filter((cols) => cols[1]?.endsWith(`:${hexPort}`) && cols[3] === '0A' && cols[9] !== undefined)
        .map((cols) => cols[9]),
    );
    const holder = readdirSync('/proc')
      .filter((entry) => /^\d+$/u.test(entry))
      .find((entry) => {
        let targets: string[];
        try {
          targets = readdirSync(`/proc/${entry}/fd`).map((fd) => {
            try {
              return readlinkSync(`/proc/${entry}/fd/${fd}`);
            } catch {
              return '';
            }
          });
        } catch {
          // The process exited between listing and reading its fds.
          return false;
        }
        return targets.some((target) => {
          const inode = /^socket:\[(\d+)\]$/u.exec(target)?.[1];
          return inode !== undefined && inodes.has(inode);
        });
      });
    if (holder === undefined) throw new Error(`No listener found for the site port ${ports.site}.`);
    return Number(holder);
  }
  const out = execFileSync('lsof', ['-ti', `TCP:${ports.site}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
  return Number(out.trim().split('\n')[0]);
}

function resumeSite(pid: number): void {
  try {
    execFileSync('kill', ['-CONT', String(pid)], { stdio: 'ignore' });
  } catch {
    // Already gone: the webServer teardown kills the suite's servers.
  }
}

test('AC-024.1, AC-029.1 a publish the site does not confirm stays published, reads as pending, and the retry sweep recovers it', async ({ page, browser, request }) => {
  test.setTimeout(300_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);

  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');

  // With the site answering, the publish confirms on the spot (AC-019.1 stays untouched).
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('status'))
    .toHaveText('Publicado como versão 1. O site já mostra esta versão.');
  await expect(page.getByTestId('product-status')).toHaveText('Publicado');

  // The site stops answering: SIGSTOP freezes the real process, so the API's signed refresh
  // call gets no response at all and its own 10-second timeout is what arms the queue.
  const pid = sitePid();
  execFileSync('kill', ['-STOP', String(pid)]);
  try {
    await openSheetTab(page, 'Textos');
    await page.getByLabel('Resumo (PT)').fill('Resumo revisto com o site fora do ar.');
    await page.getByLabel('Resumo (EN)').fill('Summary revised while the site was down.');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');

    // The publish answer waits for the site timeout (~10s) and still keeps the write public.
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('button', { name: 'Publicar no site' }).click();
    // A pending publish renders as a warning, not the success status line.
    await expect(page.getByText(
      'Publicado, mas o site ainda não confirmou a atualização. Fica pendente até a próxima tentativa.',
    )).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('product-status')).toHaveText('Publicado');
    await expect(page.getByTestId('site-refresh-pending')).toBeVisible();

    // The database is the source of truth: published content, one pending refresh for the scope.
    const client = await db();
    try {
      const published = await client.query<{ lifecycle: string }>('SELECT lifecycle FROM products WHERE slug = $1', [slug]);
      expect(published.rows[0]?.lifecycle).toBe('published');
      const queued = await client.query<{ scope: string; attempts: number }>(`SELECT scope, attempts FROM site_refresh_queue
          WHERE scope = 'catalog' AND status = 'pending'`, []);
      expect(queued.rows).toHaveLength(1);
    } finally {
      await client.end();
    }
  } finally {
    resumeSite(pid);
  }

  // The retry runs through the real job route with the job secret, as the scheduler will.
  const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
    headers: { authorization: `Bearer ${jobSecret}` },
  });
  expect(sweep.status(), await sweep.text()).toBe(200);

  // The screen polls the queue read and shows the recovery as soon as the scope clears.
  await expect(page.getByTestId('site-refresh-ok')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('site-refresh-pending')).toBeHidden();
  const after = await db();
  try {
    const closed = await after.query<{ status: string; succeeded_at: string | null }>(`SELECT status, succeeded_at FROM site_refresh_queue
        WHERE scope = 'catalog' ORDER BY updated_at DESC LIMIT 1`, []);
    expect(closed.rows[0]?.status).toBe('succeeded');
    expect(closed.rows[0]?.succeeded_at).not.toBeNull();
  } finally {
    await after.end();
  }

  // The revalidated site serves the revised version to a fresh visitor.
  const visitor = await browser.newPage();
  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByTestId('product-summary')).toHaveText('Resumo revisto com o site fora do ar.');
  await visitor.close();
});
