import { expect, type Page } from '@playwright/test';

type Server = (...command: string[]) => string;
const patient = { timeout: 90_000 };
const database = '/var/lib/xnurse-panel-agent/panel.db';
const bun = '/opt/xnurse/bun/current/bun';

/** 040/AC-018.1–2, AC-003.3: real page/protocol/agent/SQLite in the isolated panel drill. */
export default async function proveCpus(page: Page, server: Server): Promise<void> {
  await page.getByRole('navigation').getByRole('link', { name: 'Servidor', exact: true }).click();
  const card = page.getByRole('region', { name: 'CPUs lógicas', exact: true });
  await expect(card).toBeVisible(patient);
  const count = Number(server(bun, '-e', 'console.log((await Bun.file("/proc/stat").text()).split("\\n").filter(x=>/^cpu\\d+\\s/.test(x)).length)').trim());
  expect(count).toBeGreaterThan(0);
  await expect(card.getByText(`${count} disponíveis`, { exact: true })).toBeVisible(patient);
  await expect(card.getByText('Aguardando duas leituras válidas.', { exact: true })).toHaveCount(0, patient);
  const before = JSON.parse(server(bun, '-e', `import{Database}from"bun:sqlite";const d=new Database(${JSON.stringify(database)});console.log(JSON.stringify(d.query("SELECT epoch FROM cpu_epoch WHERE endedAt IS NULL ORDER BY epoch").all()));`)) as { epoch: number }[];
  expect(before).toHaveLength(count);
  await card.getByRole('button', { name: /Ver histórico de CPU lógica/u }).first().click();
  const summary = page.getByRole('dialog').last();
  await expect(summary).toContainText('Última leitura');
  await expect(summary).toContainText('Observada desde');
  const address = page.url();
  await page.reload();
  await expect(page.getByRole('dialog').last()).toContainText('Última leitura', patient);
  expect(page.url()).toBe(address);
  await page.keyboard.press('Escape');

  // Populate only the disposable lab's historical test records, keeping the actual CPU identities.
  const fixture = JSON.parse(server(bun, '/repo/infra/server/test/cpu-history-fixture.ts', database, '--isolated-panel-lab')) as {
    keys: string[]; ids: string[]; from: number; to: number; seeded: number;
  };
  expect(fixture.keys).toHaveLength(count);
  await page.reload();
  const use = page.getByRole('region', { name: 'Uso', exact: true });
  await use.getByRole('button', { name: '6 h', exact: true }).click();
  const chart = card.locator('figure').filter({ has: page.getByRole('heading', { name: 'Média e CPUs lógicas', exact: true }) });
  await chart.getByRole('button', { name: 'Tabela', exact: true }).click();
  await expect(chart.getByRole('table')).toBeVisible(patient);
  const instants = new Set<string>();
  let reading = true;
  while (reading) {
    // eslint-disable-next-line no-await-in-loop
    const rows = await chart.locator('tbody tr').allTextContents();
    rows.forEach((row) => { expect(instants.has(row)).toBe(false); instants.add(row); });
    const older = chart.getByRole('button', { name: 'Mais antigos', exact: true });
    // eslint-disable-next-line no-await-in-loop
    reading = await older.isEnabled();
    // eslint-disable-next-line no-await-in-loop
    if (reading) await older.click();
  }
  expect(instants.size).toBeGreaterThanOrEqual(fixture.seeded);
  expect([...instants].some((row) => row.includes('25,0%') && row.includes('Pico 75,0%'))).toBe(true);
  if (count >= 2) {
    expect([...instants].some((row) => row.includes('—'))).toBe(true);
  }
  await chart.getByRole('button', { name: 'Gráfico', exact: true }).click();
  const restartedAt = Date.now();
  server('/usr/bin/systemctl', 'restart', 'xnurse-panel-agent.service');
  await expect(page.locator('#stream')).toHaveText('Ao vivo', patient);
  await expect.poll(() => Number(server(bun, '-e', `import{Database}from"bun:sqlite";const d=new Database(${JSON.stringify(database)});console.log(d.query("SELECT max(lastAt) AS at FROM cpu_epoch WHERE endedAt IS NULL").get().at);`).trim()), patient).toBeGreaterThan(restartedAt);
  const after = JSON.parse(server(bun, '-e', `import{Database}from"bun:sqlite";const d=new Database(${JSON.stringify(database)});console.log(JSON.stringify(d.query("SELECT epoch FROM cpu_epoch WHERE endedAt IS NULL ORDER BY epoch").all()));`)) as { epoch: number }[];
  expect(after).toEqual(before);
  const kept = Number(server(bun, '-e', `import{Database}from"bun:sqlite";const d=new Database(${JSON.stringify(database)});console.log(d.query("SELECT count(*) AS n FROM minute WHERE key LIKE 'cpu.logical.%' AND at>=? AND at<?").get(${fixture.from},${fixture.to}).n);`).trim());
  expect(kept).toBeGreaterThanOrEqual(fixture.seeded);
}
