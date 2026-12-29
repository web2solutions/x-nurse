import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/** Read-only additions to the real panel laboratory, after its traffic/query fixtures exist. */
export default class InvestigationDrill {
  static async run(page: Page): Promise<void> {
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
      if (process.env.PANEL_SHOTS) {
        await page.screenshot({ path: `${process.env.PANEL_SHOTS}/investigation-${key}.png`, fullPage: true });
      }
    }, Promise.resolve());

    await page.evaluate(() => { window.location.hash = 'acessos'; });
    const request = page.locator('table.requests tbody tr').first().getByRole('button').first();
    await expect(request).toBeVisible();
    await request.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/evidencia=request/u);
    await dialog.getByRole('button', { name: 'Investigar em tela completa', exact: true }).click();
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
    if (original) await page.setViewportSize(original);

    await page.evaluate(() => { window.location.hash = 'logs'; });
    await page.getByLabel('Procurar no log').fill('store.away');
    await page.getByRole('button', { name: 'Procurar', exact: true }).click();
    const line = page.getByRole('log').getByRole('button').first();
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
      'Esta consulta não está mais nas estatísticas retidas do PostgreSQL.',
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.evaluate(() => {
      window.location.hash = 'carga?evidencia=load&instante=1&visao=summary';
    });
    await expect(page.getByRole('dialog')).toContainText(
      'Esta execução não está mais no histórico retido.',
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.evaluate(() => { window.location.hash = 'problemas?dias=180'; });
    await expect(page.getByText('Histórico retido', { exact: true })).toBeVisible();
    await expect(page.getByText('Última ocorrência retida de cada causa', { exact: false }))
      .toBeVisible();
  }
}
