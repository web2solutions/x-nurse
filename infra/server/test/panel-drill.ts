import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium, expect, type Page } from '@playwright/test';
import { codes } from '../panel/access.ts';

// 035/AC-017.1 to AC-017.5 (T-038): what a person does in the panel. panel-drill.sh starts it.
const env = (name: string): string => process.env[name] ?? '';
const url = 'https://painel.x-coach.app';
const pass = (text: string) => { process.stdout.write(`ok: ${text}\n`); };
const server = (...command: string[]) => (
  execFileSync('docker', ['exec', env('PANEL_SERVER'), ...command], { encoding: 'utf8' })
);
const patient = { timeout: 90_000 };

let secret = '';
let last = 0;
/** A code is accepted once, one step early or late, so most uses do not wait for the next. */
async function code(): Promise<string> {
  const now = () => Math.floor(Date.now() / 30_000);
  last = Math.max(last + 1, now() - 1);
  while (last > now() + 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => { setTimeout(resolve, 200); });
  }
  return codes.code(secret, new Date(last * 30_000));
}

async function enter(page: Page, password: string, digits: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel('E-mail').fill('owner@example.test');
  await page.getByLabel('Senha').fill(password);
  await page.getByLabel('Código do celular').fill(digits);
  await page.keyboard.press('Enter');
}

async function shot(page: Page, name: string): Promise<void> {
  if (env('PANEL_SHOTS')) {
    await page.screenshot({ path: `${env('PANEL_SHOTS')}/${name}.png`, fullPage: true });
  }
}

const browser = await chromium.launch({
  args: [
    `--host-resolver-rules=MAP painel.x-coach.app 127.0.0.1:${env('PANEL_PORT')}`,
    `--ignore-certificate-errors-spki-list=${env('PANEL_PIN')}`,
  ],
});
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));

  await enter(page, 'not the password', '000000');
  await expect(page.getByRole('alert')).toContainText('ainda não tem conta');
  pass('without an account nobody enters');
  expect(await page.evaluate(() => new Promise((resolve) => {
    const socket = new WebSocket('wss://painel.x-coach.app/vivo');
    socket.onopen = () => resolve('open');
    socket.onerror = () => resolve('refused');
  }))).toBe('refused');
  pass('the stream refuses who has no session');

  const pair = async () => {
    secret = (await page.locator('code').innerText()).replaceAll(' ', '');
    await expect(page.locator('.drawing svg')).toBeVisible();
    await page.getByLabel('Código que o aplicativo mostra').fill(await code());
    await page.getByRole('button', { name: 'Concluir' }).click();
  };
  await page.goto(env('PANEL_LINK'));
  expect(page.url()).toBe(`${url}/criar`);
  await page.getByLabel('Senha', { exact: true }).fill(env('PANEL_PASSWORD'));
  await page.getByLabel('Repita a senha').fill(env('PANEL_PASSWORD'));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Ligue o seu celular' })).toBeVisible();
  await shot(page, 'phone');
  await pair();
  pass('the owner creates the password and pairs the phone on the screen');
  await expect(page.locator('#stream')).toHaveText('Ao vivo');
  await expect(page.locator('#processes tr')).toHaveCount(3, patient);
  await expect(page.locator('#processes')).toContainText('No ar');
  await expect(page.locator('#release')).toContainText('second');
  await expect(page.locator('#memory-text')).toContainText('GB');
  pass('the server, three processes, and the version are live');
  await shot(page, 'panel');

  const button = (name: string) => page.locator(`[data-action="${name}"]`);
  const notice = page.locator('#notice');
  const pids = () => server(
    'bash',
    '-c',
    'curl -s --unix-socket /run/xnurse-panel/agent.sock http://agent/snapshot | jq -c "[.processes[].pid]"',
  );
  const before = pids();
  await button('reload-api').click();
  await expect(notice).toHaveText('API reiniciada, sem derrubar conexões.', patient);
  await button('reload-site').click();
  await expect(notice).toHaveText('Site reiniciado, sem derrubar conexões.', patient);
  expect(pids()).not.toBe(before);
  await expect.poll(() => readFileSync(env('PANEL_LOAD'), 'utf8'), patient).toContain('"failures":{}');
  pass('a restart of both replaces the processes, and no request of ten visitors fails');

  await button('stop-api').click();
  await expect(page.getByRole('dialog')).toContainText('Parar a API?');
  await page.keyboard.press('Escape');
  expect(server('systemctl', 'is-active', 'xnurse-api').trim()).toBe('active');
  await button('stop-api').click();
  await page.getByLabel('Código novo do celular').fill('000000');
  await page.locator('#confirm-go').click();
  await expect(notice).toContainText('Código incorreto');
  await button('stop-api').click();
  await page.getByLabel('Código novo do celular').fill(await code());
  await page.keyboard.press('Enter');
  await expect(notice).toHaveText('API parada.', patient);
  await expect(page.locator('[data-service="api"] [data-state]')).toHaveText('Parado');
  await expect(page.locator('#stream')).toHaveText('Ao vivo');
  pass('a stop asks a new code, and the panel goes on without the API');
  await button('start-api').click();
  await expect(notice).toHaveText('API iniciada.', patient);
  await expect(page.locator('#processes tr')).toHaveCount(3, patient);
  pass('the API starts again');

  // The lab starts with it off.
  await button('update-on').click();
  await expect(page.locator('#automatic')).toHaveText('Deploy automático: ligado');
  await button('update-off').click();
  await expect(page.locator('#automatic')).toHaveText('Deploy automático: pausado');
  server('test', '-e', '/var/lib/xnurse/update-off');
  pass('the automatic release stops and starts');

  await button('return').click();
  await page.getByLabel('Código novo do celular').fill(await code());
  await page.locator('#confirm-go').click();
  await expect(notice).toHaveText('A versão anterior está em uso.', patient);
  await expect(page.locator('#release')).toContainText('first');
  pass('the former version comes back');

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => (
    document.documentElement.scrollWidth <= window.innerWidth))).toBe(true);
  await shot(page, 'panel-390');
  pass('390 px has no sideways scroll');

  await page.getByRole('link', { name: 'Minha conta' }).click();
  await page.getByLabel('E-mail').fill('new@example.test');
  await page.getByLabel('Senha atual').first().fill(env('PANEL_PASSWORD'));
  await page.getByLabel('Código novo do celular').fill(await code());
  await shot(page, 'account-390');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('#stream')).toHaveText('Ao vivo');
  await page.getByRole('link', { name: 'Minha conta' }).click();
  await expect(page.getByLabel('E-mail')).toHaveValue('new@example.test');
  await page.getByLabel('Senha atual').last().fill(env('PANEL_PASSWORD'));
  await page.getByLabel('Código do celular atual').fill(await code());
  await page.getByRole('button', { name: 'Trocar de celular' }).click();
  await pair();
  await expect(page.locator('#stream')).toHaveText('Ao vivo');
  pass('the e-mail and the phone change on the screen');

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByLabel('Senha')).toBeVisible();
  await page.goto(url);
  await expect(page.getByLabel('Senha')).toBeVisible();
  await enter(page, 'not the password', '000000');
  await expect(page.getByRole('alert')).toContainText('incorreto');
  expect(problems).toEqual([]);
  pass('the session ends, and the page had no error');
} finally {
  await browser.close();
}
