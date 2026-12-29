import { expect, type Page } from '@playwright/test';
import RequestQueryTiming from './request-query-timing.ts';

type Server = (...command: string[]) => string;
const bun = '/opt/xnurse/bun/current/bun';
const filename = '/var/lib/xnurse-panel-agent/panel.db';
const fixture = '/repo/infra/server/test/request-volume-fixture.ts';

/** 040/AC-009.2–3: the screen reads a real retained SQLite volume and immutable pages. */
export default class RequestInvestigationProof {
  /** What the agent itself says of the source, without the screen. */
  static #state(server: Server): string | undefined {
    const answer = JSON.parse(server(
      '/usr/bin/curl',
      '--fail',
      '--silent',
      '--unix-socket',
      '/run/xnurse-panel/agent.sock',
      '-X',
      'POST',
      '-d',
      JSON.stringify({ follow: ['origins'], seen: {} }),
      'http://agent/read',
    )) as { sources?: { origins?: { state?: string } } };
    return answer.sources?.origins?.state;
  }

  static async run(page: Page, server: Server, complete: boolean): Promise<void> {
    await page.evaluate(() => { window.location.hash = 'acessos?aba=pedidos'; });
    const requests = page.getByRole('region', { name: 'Pedidos', exact: true });
    const rows = requests.locator('tbody tr');
    const counted = (words: string) => page.getByText(words);
    await expect(rows.first()).toBeVisible();
    // 040/FR-017: the sources of the screen are behind the state of the stream.
    await page.getByRole('button', { name: /Ver as fontes/u }).click();
    const source = page.getByRole('listitem').filter({ hasText: 'Origens de acesso' });
    // The proof before this one starts the agent again, and the screen keeps the former reading for
    // some seconds. The source can only become stale after the new agent has read it once.
    await expect.poll(() => RequestInvestigationProof.#state(server), { timeout: 30_000 }).toBe('current');
    await expect(source).toContainText('Atual', { timeout: 30_000 });
    server(bun, fixture, filename, '--isolated-panel-lab', 'fail-tail');
    try {
      await expect(source).toContainText('Parada', { timeout: 30_000 });
      await expect(rows.first()).toBeVisible();
      await expect(page.locator('#stream')).toHaveText('Ao vivo');
    } finally {
      server(bun, fixture, filename, '--isolated-panel-lab', 'resume-tail');
    }
    await expect(source).toContainText('Atual', { timeout: 30_000 });
    await page.keyboard.press('Escape');
    await page.getByRole('searchbox', { name: 'Caminho, IP, programa ou código' }).fill('/tail-retry-proof');
    await expect(page).toHaveURL(/tail-retry-proof/u);
    await page.getByRole('button', { name: 'Mais novos', exact: true }).click();
    await expect(rows).toHaveCount(1);
    await expect(requests).toContainText('/tail-retry-proof');

    const seeded = JSON.parse(server(bun, fixture, filename, '--isolated-panel-lab')) as {
      from: number; to: number; volume: number; tookMs: number;
    };
    const parameters = new URLSearchParams({
      aba: 'pedidos', q: '/pagination-proof/', de: String(seeded.from), ate: String(seeded.to),
    });
    await page.evaluate((query) => { window.location.hash = `acessos?${query}`; }, parameters.toString());
    await expect(counted('Página 1 · 250 pedidos')).toBeVisible();
    await expect(rows).toHaveCount(100);
    await page.getByRole('button', { name: 'O que este histórico cobre' }).click();
    await expect(page.getByText(/^Registros de /u)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(requests.locator('img[alt=""]')).toHaveCount(100);
    server(bun, fixture, filename, '--isolated-panel-lab', 'late');
    const paths = new Set<string>();
    let reading = true;
    while (reading) {
      // eslint-disable-next-line no-await-in-loop
      const current = await rows.locator('[data-column="asked"] button').allTextContents();
      current.forEach((path) => { expect(paths.has(path)).toBe(false); paths.add(path); });
      // eslint-disable-next-line no-await-in-loop
      await expect(counted('· 250 pedidos')).toBeVisible();
      const older = page.getByRole('button', { name: 'Próxima página', exact: true });
      // eslint-disable-next-line no-await-in-loop
      reading = await older.isEnabled();
      if (reading) {
        const first = current[0];
        if (first === undefined) throw new Error('A next page requires an existing request row.');
        // eslint-disable-next-line no-await-in-loop
        await older.click();
        // eslint-disable-next-line no-await-in-loop
        await expect.poll(() => rows.locator('[data-column="asked"] button').first().textContent()).not.toBe(first);
      }
    }
    expect(paths.size).toBe(250);
    expect([...paths].some((path) => /late|excluded-end/u.test(path))).toBe(false);
    await page.getByRole('button', { name: 'Mais novos', exact: true }).click();
    await expect(counted('· 251 pedidos')).toBeVisible();

    // A request older than the operational origin retention remains accessible through the real UI.
    const timing = await RequestQueryTiming.start(page, '1.000.001 pedidos');
    const opened = performance.now();
    await page.evaluate(() => { window.location.hash = 'acessos?aba=pedidos&q=%2Fvolume-proof%2F&tempo=259200'; });
    await expect(counted('· 1.000.001 pedidos')).toBeVisible({ timeout: 30_000 });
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
