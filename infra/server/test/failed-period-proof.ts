import { expect, type Page } from '@playwright/test';

const patient = { timeout: 30_000 };
const failure = 'A leitura deste período falhou.';

/** 040/AC-032.3: the numbers of one period never stay under the name of another one. */
export default async function proveFailedPeriod(from: Page): Promise<void> {
  const page = await from.context().newPage();
  let refuses = false;
  let holds = false;
  let release: (() => void)[] = [];
  try {
    await page.routeWebSocket(/./u, (socket) => {
      const agent = socket.connectToServer();
      socket.onMessage((message) => {
        const text = String(message);
        if (refuses && text.includes('"kind":"traffic"')) {
          const { id } = JSON.parse(text) as { id: number };
          socket.send(JSON.stringify({ type: 'told', id, told: { ok: false, message: failure } }));
        } else if (holds && text.includes('"kind":"traffic"')) release.push(() => agent.send(message));
        else agent.send(message);
      });
    });
    await page.goto(`${new URL(from.url()).origin}/#acessos?aba=resumo`);
    const numbers = page.getByRole('group', { name: /^Período: /u });
    await expect(numbers).not.toContainText('—', patient);
    // While the answer of the next period is on its way, there is no number under its name.
    holds = true;
    await page.getByLabel('Período', { exact: true }).selectOption('43200');
    await expect.poll(() => release.length, patient).toBeGreaterThan(0);
    await expect(page.getByRole('group', { name: 'Período: 30 dias' })).toContainText('lendo');
    await expect(numbers.getByRole('link', { name: /^Pessoas/u })).toContainText('—');
    holds = false;
    release.forEach((send) => send());
    release = [];
    await expect(numbers).not.toContainText('—', patient);
    refuses = true;
    await page.getByLabel('Período', { exact: true }).selectOption('10080');
    await expect(page.getByText(failure).first()).toBeVisible(patient);
    await expect(numbers).toContainText('sem leitura');
    await expect(numbers.getByRole('link', { name: /^Pessoas/u })).toContainText('—');
    refuses = false;
    await page.getByLabel('Período', { exact: true }).selectOption('1440');
    await expect(numbers).not.toContainText('sem leitura', patient);
    await expect(page.getByText(failure)).toHaveCount(0);
  } finally {
    await page.close();
  }
}
