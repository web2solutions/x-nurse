import { expect, type Page } from '@playwright/test';
import RequestQueryTiming from './request-query-timing.ts';

type Server = (...command: string[]) => string;
const bun = '/opt/xnurse/bun/current/bun';
const filename = '/var/lib/xnurse-panel-agent/panel.db';
const fixture = '/repo/infra/server/test/request-volume-fixture.ts';

/** 040/AC-009.2–3: the screen reads a real retained SQLite volume and immutable pages. */
export default class RequestInvestigationProof {
  static async run(page: Page, server: Server, complete: boolean): Promise<void> {
    await page.evaluate(() => { window.location.hash = 'acessos'; });
    await expect(page.locator('table.requests')).toBeVisible();
    const source = page.locator('.source-list > div').filter({
      has: page.getByText('Origens de acesso', { exact: true }),
    });
    await expect(source).toContainText('Atualizada', { timeout: 30_000 });
    server(bun, fixture, filename, '--isolated-panel-lab', 'fail-tail');
    try {
      await expect(source).toContainText('coleta falhou', { timeout: 30_000 });
      await expect(page.locator('table.requests')).toBeVisible();
      await expect(page.locator('#stream')).toHaveText('Ao vivo');
    } finally {
      server(bun, fixture, filename, '--isolated-panel-lab', 'resume-tail');
    }
    await expect(source).toContainText('Atualizada', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Buscar os mais novos', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Procurar', exact: true }).fill('/tail-retry-proof');
    await page.getByRole('button', { name: 'Procurar', exact: true }).click();
    await expect(page.locator('table.requests tbody tr')).toHaveCount(1);
    await expect(page.locator('table.requests')).toContainText('/tail-retry-proof');

    const seeded = JSON.parse(server(bun, fixture, filename, '--isolated-panel-lab')) as {
      from: number; to: number; volume: number; tookMs: number;
    };
    const parameters = new URLSearchParams({
      q: '/pagination-proof/', de: String(seeded.from), ate: String(seeded.to),
    });
    await page.evaluate((query) => { window.location.hash = `acessos?${query}`; }, parameters.toString());
    const requests = page.getByRole('region', { name: 'Pedidos', exact: true });
    await expect(requests.getByText('250 pedidos', { exact: true })).toBeVisible();
    const rows = requests.locator('table.requests tbody tr');
    await expect(rows).toHaveCount(100);
    await expect(requests.getByRole('region', { name: 'Cobertura do histórico' })).toBeVisible();
    await expect(requests.locator('img[alt=""]')).toHaveCount(100);
    server(bun, fixture, filename, '--isolated-panel-lab', 'late');
    const paths = new Set<string>();
    let reading = true;
    while (reading) {
      // eslint-disable-next-line no-await-in-loop
      const current = await rows.locator('td:nth-child(2) button').allTextContents();
      current.forEach((path) => { expect(paths.has(path)).toBe(false); paths.add(path); });
      // eslint-disable-next-line no-await-in-loop
      await expect(requests.getByText('250 pedidos', { exact: true })).toBeVisible();
      const older = requests.getByRole('button', { name: 'Mais antigos', exact: true });
      // eslint-disable-next-line no-await-in-loop
      reading = await older.isEnabled();
      if (reading) {
        const first = current[0];
        if (first === undefined) throw new Error('A next page requires an existing request row.');
        // eslint-disable-next-line no-await-in-loop
        await older.click();
        // eslint-disable-next-line no-await-in-loop
        await expect.poll(() => rows.first().textContent()).not.toContain(first);
      }
    }
    expect(paths.size).toBe(250);
    expect([...paths].some((path) => /late|excluded-end/u.test(path))).toBe(false);
    await requests.getByRole('button', { name: 'Buscar os mais novos', exact: true }).click();
    await expect(requests.getByText('251 pedidos', { exact: true })).toBeVisible();

    // A request older than the operational origin retention remains accessible through the real UI.
    const timing = await RequestQueryTiming.start(page, '1.000.001 pedidos');
    const opened = performance.now();
    await page.evaluate(() => { window.location.hash = 'acessos?q=%2Fvolume-proof%2F&tempo=259200'; });
    await expect(requests.getByText('1.000.001 pedidos', { exact: true })).toBeVisible({ timeout: 30_000 });
    const firstPageMs = performance.now() - opened;
    await timing.report(page, firstPageMs);
    // 026/FR-013: the search is proved on every branch, and its time on dev and main.
    if (complete) {
      expect(firstPageMs).toBeLessThan(1000);
      process.stdout.write(`ok: one million requests in ${firstPageMs.toFixed(1)}ms\n`);
    }
    await rows.first().getByRole('button').first().click();
    await expect(page.getByRole('dialog')).toContainText('/volume-proof/');
    await expect(page.getByRole('dialog')).toContainText('Tempo total');
    await page.keyboard.press('Escape');
    process.stdout.write(`ok: retained request volume ${seeded.volume}; first page ${firstPageMs.toFixed(1)}ms; 250 equal-time rows paged exactly once\n`);
  }
}
