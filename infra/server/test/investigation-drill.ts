import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type Server = (...command: string[]) => string;

/** Investigation journeys in the isolated panel laboratory, including a transient cache outage. */
export default class InvestigationDrill {
  /** The button of the first request of the list. */
  static request(page: Page): Locator {
    return page.getByRole('region', { name: 'Pedidos', exact: true }).locator('tbody [data-column="asked"] button').first();
  }

  /** 040/T-030: controlled focus loss is separate from the unmodified natural Escape journey. */
  static async lostFocus(page: Page): Promise<void> {
    const request = InvestigationDrill.request(page);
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

  /** 040/T-030: the search of the panel is stacked over the Summary of a service. */
  static async stackedFocus(page: Page): Promise<void> {
    await page.evaluate(() => { window.location.hash = 'servidor?aba=servicos'; });
    await expect(page.getByRole('heading', { level: 1, name: 'Servidor', exact: true })).toBeVisible();
    const open = page.getByRole('article', { name: 'API', exact: true })
      .getByRole('button', { name: 'API', exact: true });
    await open.click();
    const dialogs = page.getByRole('dialog');
    await expect(dialogs).toHaveCount(1);
    await expect(dialogs.getByRole('heading', { level: 2, name: 'API', exact: true })).toBeVisible();
    const serviceAddress = page.url();
    const trigger = dialogs.getByRole('button', { name: 'Investigar em tela completa', exact: true });
    await trigger.focus();
    await page.keyboard.press('ControlOrMeta+k');
    await expect(dialogs).toHaveCount(2);
    await expect(dialogs.last().locator(':focus')).toHaveCount(1);
    await page.locator('#conteudo h1').focus();
    await expect(page.locator('#conteudo h1')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialogs).toHaveCount(1);
    await expect(page).toHaveURL(serviceAddress);
    await expect(dialogs.getByRole('heading', { level: 2, name: 'API', exact: true })).toBeVisible();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialogs).toHaveCount(0);
    await expect(open).toBeFocused();
  }

  static async run(page: Page, server: Server): Promise<void> {
    const original = page.viewportSize();
    const screens = [
      ['geral', 'Visão geral'], ['problemas', 'Problemas'], ['acessos', 'Acessos'],
      ['logs', 'Logs'], ['servidor', 'Servidor'], ['firewall', 'Firewall'], ['postgresql', 'PostgreSQL'],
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
        geral: page.getByRole('region', { name: 'Caminho das visitas', exact: true }),
        problemas: page.getByRole('region', { name: 'Problemas', exact: true }),
        acessos: page.getByRole('region', { name: 'De onde vêm', exact: true }),
        logs: page.getByRole('log'),
        servidor: page.getByRole('region', { name: 'CPUs', exact: true }),
        firewall: page.getByRole('form', { name: 'Bloquear um endereço' }),
        postgresql: page.getByRole('region', { name: 'Conexões agora', exact: true }),
        dados: page.locator('iframe[title="pg-view"]'),
        nginx: page.getByRole('region', { name: 'Tempo de resposta', exact: true }),
        deploy: page.locator('#deploy-current'),
        carga: page.getByRole('region', { name: 'Quantos visitantes aguenta', exact: true }),
      };
      await expect(anchors[key]).toBeVisible({ timeout: 90_000 });
      if (process.env.PANEL_SHOTS) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${process.env.PANEL_SHOTS}/investigation-${key}.png`, fullPage: true });
      }
    }, Promise.resolve());

    await page.evaluate(() => { window.location.hash = 'acessos?aba=pedidos'; });
    const listAddress = page.url();
    await page.getByRole('link', { name: 'Ir para o conteúdo', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(listAddress);
    await expect(page.locator('#conteudo h1')).toBeFocused();
    const request = InvestigationDrill.request(page);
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
    await InvestigationDrill.request(page)
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(InvestigationDrill.request(page)).toBeFocused();
    await InvestigationDrill.lostFocus(page);
    if (original) await page.setViewportSize(original);
    await InvestigationDrill.stackedFocus(page);

    await page.evaluate(() => { window.location.hash = 'logs?aba=linhas'; });
    const log = page.getByRole('log');
    const line = log.locator('[data-line]').filter({ hasText: 'BackendError' }).last();
    await expect(line).toBeVisible();
    await line.click();
    await expect(page).toHaveURL(/evidencia=log/u);
    await expect(page.getByRole('region', { name: 'Linha escolhida' })).toContainText('store.away');
    await expect(log.locator('[aria-current="true"]')).toBeInViewport();
    // The file has the same context that the screen shows: 30 seconds before the line and after it.
    const file = page.locator('main').getByRole('link', { name: 'Baixar histórico completo', exact: true });
    const at = Number(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('instante'));
    const scope = new URL((await file.getAttribute('href'))!, page.url()).searchParams;
    expect(scope.get('source')).toBe('api');
    expect(scope.get('from')).toBe(String(at - 30_000));
    expect(scope.get('to')).toBe(String(at + 30_000));
    const completeDownloading = page.waitForEvent('download');
    await file.click();
    const completeDownload = await completeDownloading;
    expect(completeDownload.suggestedFilename()).toBe('logs.txt');
    expect(await completeDownload.failure()).toBeNull();
    const completeFile = await completeDownload.path();
    expect(completeFile).not.toBeNull();
    if (completeFile) expect(await readFile(completeFile, 'utf8')).toContain('Exportação concluída');
    expect(await page.evaluate(async () => (
      await fetch('/logs/exportar?source=api', { credentials: 'omit' })
    ).status)).toBe(403);
    await page.getByRole('button', { name: 'Voltar ao vivo', exact: true }).click();

    await page.evaluate(() => {
      window.location.hash = 'postgresql?evidencia=query&id=-9223372036854775808&visao=summary';
    });
    await expect(page.locator('main')).toContainText('Esta consulta não está mais nas medidas');
    await page.evaluate(() => {
      window.location.hash = 'carga?evidencia=load&instante=1&visao=summary';
    });
    await expect(page.locator('main')).toContainText('Este teste não está mais no histórico');
    await page.evaluate(() => { window.location.hash = 'problemas?aba=historico&dias=180'; });
    await expect(page.getByRole('region', { name: 'Histórico de problemas', exact: true })).toBeVisible();
    await expect(page.getByText(/^Página 1 · \d+ problemas?, guardados desde /u)).toBeVisible();
    await page.evaluate(() => { window.location.hash = 'problemas'; });
    const list = page.getByRole('list', { name: 'Lista de problemas' }).getByRole('listitem');
    const observed = list.filter({ hasText: 'O Redis está fora do ar.' });
    const services = list.filter({ hasText: /está fora do ar\./u });
    server('/usr/bin/systemctl', 'stop', 'redis-server.service');
    try {
      await expect(observed).toHaveCount(1, { timeout: 30_000 });
      await expect.poll(() => services.count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
      const titles: string[] = [];
      // Each real problem opens its own service, including two on the same screen.
      // eslint-disable-next-line no-restricted-syntax
      for (const index of [0, 1]) {
        /* eslint-disable no-await-in-loop */
        await services.nth(index).getByRole('button').click();
        await expect(services.nth(index).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
        const link = page.locator('main').getByRole('link', { name: 'Ver onde acontece' });
        const href = await link.getAttribute('href');
        await link.click();
        await expect(page.getByRole('dialog').getByRole('log')).toBeVisible();
        await expect(page).toHaveURL(new URL(href!, page.url()).href);
        titles.push(await page.getByRole('dialog').locator('h2').first().innerText());
        await page.goBack();
        await expect(page.getByRole('heading', { level: 1, name: 'Problemas', exact: true })).toBeVisible();
        /* eslint-enable no-await-in-loop */
      }
      expect(new Set(titles).size).toBe(2);
    } finally {
      server('/usr/bin/systemctl', 'start', 'redis-server.service');
    }
    await expect(observed).toHaveCount(0, { timeout: 30_000 });
    await page.evaluate(() => { window.location.hash = 'problemas?aba=historico&dias=180'; });
    await expect(page.getByRole('region', { name: 'Histórico de problemas', exact: true })
      .getByRole('button', { name: 'O Redis está fora do ar.', exact: true })).toBeVisible();
  }
}
