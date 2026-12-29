import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type Server = (...command: string[]) => string;

/** Investigation journeys in the isolated panel laboratory, including a transient cache outage. */
export default class InvestigationDrill {
  /** 040/T-030: controlled focus loss is separate from the unmodified natural Escape journey. */
  static async lostFocus(page: Page): Promise<void> {
    const request = page.locator('table.requests tbody tr').first().getByRole('button').first();
    const dialog = page.getByRole('dialog');
    const heading = page.locator('#conteudo h1');
    await request.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(':focus')).toHaveCount(1);
    await heading.focus();
    await expect(heading).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(request).toBeFocused();

    await request.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(':focus')).toHaveCount(1);
    await heading.focus();
    await expect(heading).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(request).toBeFocused();
  }

  /** 040/T-030: a real log-detail Summary is stacked over its service Summary. */
  static async stackedFocus(page: Page): Promise<void> {
    await page.evaluate(() => { window.location.hash = 'servidor'; });
    await expect(page.getByRole('heading', { level: 1, name: 'Servidor', exact: true })).toBeVisible();
    const open = page.getByRole('region', { name: 'Serviços', exact: true })
      .getByRole('button', { name: 'API', exact: true });
    await open.click();
    const dialogs = page.getByRole('dialog');
    await expect(dialogs).toHaveCount(1);
    await expect(dialogs.getByRole('heading', { level: 2, name: 'API', exact: true })).toBeVisible();
    const serviceAddress = page.url();
    const line = dialogs.getByTitle('Ver inteira, com o que veio antes e depois', { exact: true }).first();
    await expect(line).toBeVisible({ timeout: 90_000 });
    // Retain the clicked DOM identity if later log lines change their display order.
    const trigger = await line.elementHandle();
    if (!trigger) throw new Error('The real service log must expose its detail trigger.');
    await trigger.click();
    await expect(dialogs).toHaveCount(2);
    await expect(dialogs.last().locator(':focus')).toHaveCount(1);
    await page.locator('#conteudo h1').focus();
    await expect(page.locator('#conteudo h1')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialogs).toHaveCount(1);
    await expect(page).toHaveURL(serviceAddress);
    await expect(dialogs.getByRole('heading', { level: 2, name: 'API', exact: true })).toBeVisible();
    await expect.poll(() => trigger.evaluate((node) => node === document.activeElement)).toBe(true);
    await trigger.dispose();
    await page.keyboard.press('Escape');
    await expect(dialogs).toHaveCount(0);
    await expect(open).toBeFocused();
  }

  static async run(page: Page, server: Server): Promise<void> {
    const original = page.viewportSize();
    const screens = [
      ['geral', 'Visão geral'], ['problemas', 'Problemas'], ['acessos', 'Acessos'],
      ['logs', 'Logs'], ['servidor', 'Servidor'], ['postgresql', 'PostgreSQL'],
      ['dados', 'Dados'], ['nginx', 'nginx'], ['deploy', 'Deploy'], ['carga', 'Carga e CI'],
    ] as const;
    await page.setViewportSize({ width: 1440, height: 1000 });
    // These are real screens over the authenticated protocol, not route substitutes.
    await screens.reduce(async (previous, [key, title]) => {
      await previous;
      await page.evaluate((hash) => { window.location.hash = hash; }, key);
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      await expect(page.getByText('Esta tela falhou.', { exact: false })).toHaveCount(0);
      const anchors = {
        geral: page.getByRole('article', { name: 'Site', exact: true }),
        problemas: page.getByRole('region', { name: 'Histórico retido', exact: true }),
        acessos: page.locator('table.requests'),
        logs: page.getByRole('log'),
        servidor: page.getByRole('region', { name: 'Serviços', exact: true }).locator('tbody'),
        postgresql: page.getByRole('region', { name: 'Consultas lentas', exact: true }),
        dados: page.locator('iframe[title="pg-view"]'),
        nginx: page.getByRole('region', { name: 'Endereços', exact: true }),
        deploy: page.getByRole('region', { name: 'Versão em uso', exact: true }),
        carga: page.getByRole('region', { name: 'CI', exact: true }),
      };
      await expect(anchors[key]).toBeVisible({ timeout: 90_000 });
      if (process.env.PANEL_SHOTS) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${process.env.PANEL_SHOTS}/investigation-${key}.png`, fullPage: true });
      }
    }, Promise.resolve());

    await page.evaluate(() => { window.location.hash = 'acessos'; });
    const listAddress = page.url();
    await page.getByRole('link', { name: 'Ir para o conteúdo', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(listAddress);
    await expect(page.locator('#conteudo h1')).toBeFocused();
    const request = page.locator('table.requests tbody tr').first().getByRole('button').first();
    await expect(request).toBeVisible();
    await request.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/evidencia=request/u);
    const summaryAddress = page.url();
    await dialog.getByRole('button', { name: 'Investigar em tela completa', exact: true }).click();
    await expect(page.locator('.investigation-veil.full')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(summaryAddress);
    await expect(page.locator('.investigation-veil.summary')).toBeVisible();
    await page.goForward();
    await expect(page.locator('.investigation-veil.full')).toBeVisible();
    const address = page.url();
    await page.reload();
    await expect(page).toHaveURL(address);
    await expect(page.locator('.investigation-veil.full')).toBeVisible();
    await expect(page.getByRole('dialog').getByText('Tempo total', { exact: true })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Voltar ao resumo', exact: true }).click();
    await expect(page.locator('.investigation-veil.summary')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#conteudo h1')).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('table.requests tbody tr').first().getByRole('button').first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('table.requests tbody tr').first().getByRole('button').first()).toBeFocused();
    await InvestigationDrill.lostFocus(page);
    if (original) await page.setViewportSize(original);
    await InvestigationDrill.stackedFocus(page);

    await page.evaluate(() => { window.location.hash = 'logs'; });
    await page.getByLabel('Procurar no log').fill('store.away');
    await page.getByRole('button', { name: 'Procurar', exact: true }).click();
    const line = page.getByRole('log').getByTitle('Ver inteira, com o que veio antes e depois', { exact: true }).first();
    await expect(line).toBeVisible();
    await line.click();
    await expect(page).toHaveURL(/evidencia=log/u);
    await expect(page.getByRole('dialog').getByLabel('Procurar no log')).toHaveValue('store.away');
    await expect(page.getByRole('dialog').getByRole('log')).toContainText('store.away');
    const downloading = page.waitForEvent('download');
    await page.getByRole('dialog').getByRole('button', { name: 'Baixar linhas exibidas', exact: true }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('api.log');
    expect(await download.failure()).toBeNull();
    const completeDownloading = page.waitForEvent('download');
    await page.getByRole('dialog').getByRole('link', { name: 'Baixar histórico completo', exact: true }).click();
    const completeDownload = await completeDownloading;
    expect(completeDownload.suggestedFilename()).toBe('logs.txt');
    expect(await completeDownload.failure()).toBeNull();
    const completeFile = await completeDownload.path();
    expect(completeFile).not.toBeNull();
    if (completeFile) expect(await readFile(completeFile, 'utf8')).toContain('Exportação concluída');
    expect(await page.evaluate(async () => (
      await fetch('/logs/exportar?source=api', { credentials: 'omit' })
    ).status)).toBe(403);
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

    await page.evaluate(() => {
      window.location.hash = 'postgresql?evidencia=query&id=-9223372036854775808&visao=summary';
    });
    await expect(page.getByRole('dialog')).toContainText(
      'As estatísticas desta consulta expiraram.',
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.evaluate(() => {
      window.location.hash = 'carga?evidencia=load&instante=1&visao=summary';
    });
    await expect(page.getByRole('dialog')).toContainText(
      'Esta execução de carga não está mais disponível.',
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.evaluate(() => { window.location.hash = 'problemas?dias=180'; });
    await expect(page.getByText('Histórico retido', { exact: true })).toBeVisible();
    await expect(page.getByText('Última ocorrência retida de cada causa', { exact: false }))
      .toBeVisible();
    const observed = page.locator('.problems > li').filter({
      has: page.getByRole('heading', { level: 3, name: 'O Redis está fora do ar.', exact: true }),
    });
    server('/usr/bin/systemctl', 'stop', 'redis-server.service');
    try {
      await expect(observed).toHaveCount(1, { timeout: 30_000 });
      const links = page.locator('.problems a.more[href^="#servidor?"]');
      await expect.poll(() => links.count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
      const hrefs = await links.evaluateAll((nodes) => nodes.slice(0, 2)
        .map((node) => node.getAttribute('href') ?? ''));
      expect(new Set(hrefs).size).toBe(2);
      const titles: string[] = [];
      // Each real problem link opens its own service, including two on the same screen.
      // eslint-disable-next-line no-restricted-syntax
      for (const href of hrefs) {
        /* eslint-disable no-await-in-loop */
        await page.locator(`.problems a.more[href="${href}"]`).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page.getByRole('dialog').getByText('Unidade', { exact: true })).toBeVisible();
        await expect(page).toHaveURL(new URL(href, page.url()).href);
        titles.push(await page.getByRole('dialog').locator('h2').innerText());
        await page.goBack();
        await expect(page.getByRole('heading', { level: 1, name: 'Problemas', exact: true })).toBeVisible();
        /* eslint-enable no-await-in-loop */
      }
      expect(new Set(titles).size).toBe(2);
    } finally {
      server('/usr/bin/systemctl', 'start', 'redis-server.service');
    }
    await expect(observed).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByRole('region', { name: 'Histórico retido', exact: true })
      .getByRole('link', { name: 'O Redis está fora do ar.', exact: true })).toBeVisible();
  }
}
