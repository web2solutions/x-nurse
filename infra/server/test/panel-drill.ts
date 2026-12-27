import { execFile, execFileSync } from 'node:child_process';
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
  const view = (name: string) => page.getByRole('navigation').getByRole('link', { name }).click();
  const app = (name: string) => page.locator('#overview-apps article').filter({
    has: page.getByRole('heading', { name }),
  });
  await expect(page.locator('#overview-apps article')).toHaveCount(5, patient);
  await expect(app('Site')).toContainText('No ar', patient);
  // eslint-disable-next-line no-restricted-syntax
  for (const [name, address] of [
    ['Site', 'https://x-coach.app/'], ['Aplicativo', 'https://x-coach.app/app/'],
    ['API', 'https://api.x-coach.app/v1/health'], ['Backoffice', 'https://office.x-coach.app/'],
    ['Painel', 'https://painel.x-coach.app/'],
  ] as const) {
    // eslint-disable-next-line no-await-in-loop
    await expect(app(name).locator('.address')).toHaveAttribute('href', address);
  }
  await expect(page.locator('#overview-services article')).toHaveCount(8);
  await expect(page.locator('#overview-services')).not.toContainText('Parado');
  await shot(page, 'overview');
  pass('the overview shows every app with its address, and every service');
  await view('Servidor');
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

  await view('PostgreSQL');
  await expect(page.locator('#database-version')).toContainText('PostgreSQL 16', patient);
  await expect(page.locator('#database-connections')).toContainText('de 40 conexões');
  await expect(page.locator('#database-commits')).toContainText('por s', patient);
  await expect(page.locator('#database-backup')).toHaveText('Nenhuma cópia neste servidor');
  await expect(page.locator('#database-verdict')).toContainText('Ainda não há cópia do banco');
  // As the role of the product: the panel must find it, and must not show the value.
  server('bash', '-c', `cd / && runuser -u postgres -- psql -qX -d xnurse -v ON_ERROR_STOP=1 -c "
    SET ROLE lab_product; SELECT pg_sleep(1.2), 'ana@example.test' AS mail FROM lab_people"`);
  await expect(page.locator('#queries-state')).toHaveText('1', patient);
  await page.getByText('Ver a consulta').click();
  await expect(page.locator('#queries')).toContainText('Lê lab_people');
  await expect(page.locator('#queries')).toContainText('O que fazer');
  await expect(page.locator('#queries pre')).toContainText('FROM lab_people');
  await expect(page.locator('#queries')).not.toContainText('ana@example.test');
  await shot(page, 'database');
  await page.getByText('Ver a consulta').click();
  await button('backup').click();
  await expect(notice).toHaveText('Cópia do banco feita.', patient);
  await expect(page.locator('#database-backup-state')).toHaveText('Em dia', patient);
  await page.getByText('Ver as cópias').click();
  await expect(page.locator('#database-backups tr')).toHaveCount(1);
  await button('backup').click();
  await expect(page.locator('#database-backups tr')).toHaveCount(2, patient);
  await shot(page, 'copies');
  pass('the owner makes a copy of the database, and sees every copy');
  await button('queries-reset').click();
  await expect(notice).toHaveText('A medição das consultas começou de novo.', patient);
  await expect(page.locator('#queries-state')).toHaveText('Nenhuma', patient);
  pass('a slow statement is found, explained without its value, and measured again');
  pass('PostgreSQL shows its state, connections, and transactions');

  await view('Dados');
  const table = (name: string) => page.locator('#data-tables').getByRole('button', { name });
  const note = page.locator('#data-note');
  await page.getByLabel('Procurar tabela').fill('lab_');
  await expect(page.locator('#data-tables li')).toHaveCount(3, patient);
  await table('lab_foods').click();
  await expect(page.locator('#rows-body tr')).toHaveCount(50, patient);
  await page.getByRole('button', { name: 'Próxima' }).click();
  await expect(page.locator('#rows-body tr')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  await page.getByLabel('Procurar nas linhas').fill('food, 7');
  await page.keyboard.press('Enter');
  await expect(page.locator('#rows-body tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Ver a linha 1 inteira' }).click();
  await expect(page.locator('#row-values')).toContainText('Food, 7');
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.locator('#rows-head').getByRole('button', { name: 'name' }).click();
  await expect(page.locator('#rows-head th[aria-sort="ascending"]')).toHaveText('name');
  await shot(page, 'data');
  pass('the owner finds, sorts, filters, and opens the rows that a visitor may read');
  await table('lab_profiles').click();
  await expect(page.locator('#structure-columns')).toContainText('mail', patient);
  await expect(page.locator('#structure-words')).toContainText('As linhas são fechadas');
  await page.getByRole('button', { name: 'Linhas', exact: true }).click();
  await expect(note).toContainText('Fechado', patient);
  await expect(page.locator('#tela-dados')).not.toContainText('ana@example.test');
  await page.getByRole('button', { name: 'SQL', exact: true }).click();
  const ask = async (text: string) => {
    await page.getByLabel('Consulta', { exact: true }).fill(text);
    await page.getByRole('button', { name: 'Executar' }).click();
  };
  await ask('SELECT count(*) AS total FROM lab_foods;');
  await expect(page.locator('#sql-body tr')).toContainText('59', patient);
  await page.getByRole('button', { name: 'Guardar ou tirar das favoritas' }).click();
  await expect(page.locator('#sql-favorites li')).toHaveCount(1);
  await shot(page, 'sql');
  // eslint-disable-next-line no-restricted-syntax
  for (const [text, words] of [
    ['SELECT * FROM lab_profiles', 'Fechado'],
    ['DELETE FROM lab_foods', 'O PostgreSQL recusou|só dá para ler|Fechado'],
    ['SELECT 1; SELECT 2', 'só dá para ler'],
    ['COMMIT; DROP TABLE lab_foods', 'só dá para ler'],
    ["SELECT set_config('transaction_read_only', 'off', true)", 'O PostgreSQL recusou'],
    ["SELECT pg_read_file('/etc/passwd')", 'Fechado'],
    ["COPY lab_foods TO PROGRAM 'id'", 'O PostgreSQL recusou|só dá para ler|Fechado'],
    ['\\! id', 'O PostgreSQL recusou'],
    ['SELECT pg_sleep(20)', 'Passou de 5 segundos'],
  ] as const) {
    /* eslint-disable no-await-in-loop */
    await ask(text);
    await expect(note).toHaveText(new RegExp(words, 'u'), patient);
    await expect(page.locator('#sql-body tr')).toHaveCount(0);
    /* eslint-enable no-await-in-loop */
  }
  expect(server('bash', '-c', 'cd / && runuser -u postgres -- psql -qtAX -d xnurse -c "SELECT count(*) FROM lab_foods"')
    .trim()).toBe('60');
  await page.reload();
  await expect(page.getByLabel('Consulta', { exact: true })).toHaveValue('SELECT pg_sleep(20)');
  await expect(page.locator('#sql-favorites li')).toHaveCount(1);
  pass('SQL only reads, only what is open, and the draft and the favorites stay');

  const visit = (name: string) => server(
    'bash',
    '-c',
    `curl -s -o /dev/null -w '%{http_code}' --cacert /etc/letsencrypt/live/${name}/fullchain.pem `
      + `--resolve ${name}:443:127.0.0.1 https://${name}/`,
  );
  await view('nginx');
  await expect(page.locator('#nginx-state')).toHaveText('No ar');
  await expect(page.locator('#nginx-rate')).toContainText('por s', patient);
  expect(visit('x-coach.app')).toBe('200');
  await expect(page.locator('#nginx-traffic tr').first()).toContainText('Publicado');
  await expect(page.locator('#nginx-traffic tr').last().locator('td').nth(2)).not.toHaveText('0');
  await expect(page.getByRole('button', { name: 'Nada mudou' })).toBeDisabled();
  await page.getByLabel('Conexão parada (s)').fill('45');
  await page.getByRole('group', { name: 'x-coach.app', exact: true })
    .getByLabel('Mostrar página de manutenção').check();
  await page.getByRole('button', { name: 'Salvar 2 mudanças' }).click();
  await expect(page.locator('#confirm-changes')).toContainText('Conexão parada (s): de 30 para 45');
  await expect(page.locator('#confirm-changes')).toContainText('x-coach.app: mostrar a página de manutenção');
  await page.getByLabel('Código novo do celular').fill(await code());
  await page.keyboard.press('Enter');
  await expect(notice).toHaveText('Valores do nginx salvos e em uso.', patient);
  expect(visit('x-coach.app')).toBe('503');
  expect(visit('api.x-coach.app')).toBe('404');
  await expect(page.locator('#nginx-verdict')).toContainText('x-coach.app mostra a página de manutenção');
  await expect(page.locator('#nginx-traffic tr').first()).toContainText('Manutenção');
  await shot(page, 'nginx');
  pass('one name shows the maintenance page, and the others go on');
  // A file of the repository that nginx refuses stands for any value that it refuses.
  server('sed', '-i.kept', 's/^send_timeout/send_timeouts/', '/usr/local/lib/xnurse/nginx/xnurse-limits.conf');
  const files = () => server('bash', '-c', 'cat /etc/nginx/conf.d/xnurse-*.conf /etc/nginx/sites-enabled/*');
  const inUse = files();
  await page.getByLabel('Conexão parada (s)').fill('50');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByLabel('Código novo do celular').fill(await code());
  await page.keyboard.press('Enter');
  await expect(notice).toContainText('O nginx recusou os valores', patient);
  expect(files()).toBe(inUse);
  server('bash', '-c', 'cd /usr/local/lib/xnurse/nginx && mv xnurse-limits.conf.kept xnurse-limits.conf');
  pass('values that nginx refuses change nothing');
  await page.getByLabel('Conexão parada (s)').fill('45');
  await page.getByRole('group', { name: 'x-coach.app', exact: true })
    .getByLabel('Mostrar página de manutenção').uncheck();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByLabel('Código novo do celular').fill(await code());
  await page.keyboard.press('Enter');
  await expect(notice).toHaveText('Valores do nginx salvos e em uso.', patient);
  expect(visit('x-coach.app')).toBe('200');
  await button('nginx-reload').click();
  await expect(notice).toHaveText('nginx recarregado, sem derrubar conexões.', patient);
  await page.getByText('Ver os arquivos em uso').click();
  await expect(page.locator('#nginx-texts')).toContainText('keepalive_timeout 45s;');
  pass('the site comes back, nginx reloads, and its files are shown');

  await view('Carga');
  await expect(page.locator('#load-verdict')).toContainText('Nenhum teste ainda');
  await expect(button('load-stop')).toBeDisabled();
  // The script of the job itself, with an example signature.
  const stress = (run: string, more = '') => new Promise<{ code: number; text: string }>((resolve) => {
    const identity = `http://127.0.0.1:8099/?run=${run}${more}`;
    execFile('docker', [
      'exec', '-e', `ACTIONS_ID_TOKEN_REQUEST_URL=${identity}`, '-e', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN=drill',
      '-e', 'STRESS_EVERY=2', env('PANEL_SERVER'), '/repo/infra/server/stress.sh', '40', '10',
    ], { encoding: 'utf8' }, (error, out, wrong) => resolve({
      code: error ? Number(error.code) : 0, text: `${out}${wrong}`,
    }));
  });
  const stranger = await stress('6', '&workflow=web2solutions/x-nurse/.github/workflows/ci.yml@refs/heads/main');
  expect(stranger.code).toBe(1);
  expect(stranger.text).toContain('refused the order (403)');
  await expect(page.locator('#load-state')).toHaveText('Nenhum teste');
  pass('an order of another workflow starts nothing');
  const first = stress('7');
  await expect(page.locator('#load-state')).toHaveText('Em andamento', patient);
  await expect(page.locator('#load-steps tr')).toHaveCount(2, patient);
  expect((await stress('8')).text).toContain('refused the order (409)');
  const { code: end, text: told } = await first;
  if (end !== 0) {
    process.stdout.write(told);
  }
  expect(end).toBe(0);
  expect(told).toContain('every step held');
  await expect(page.locator('#load-state')).toHaveText('Aguentou tudo', patient);
  await expect(page.locator('#load-steps tr')).toHaveCount(4);
  await expect(page.locator('#load-steps tr').last()).toContainText('40');
  await expect(page.locator('#load-held')).toHaveText('40 ao mesmo tempo');
  await expect(page.locator('#load-job')).toHaveAttribute('href', /actions\/runs\/7$/u);
  // Far more than one address may ask, and none was refused.
  const requests = Number(server(
    'bash',
    '-c',
    'jq -s "[.[0].steps[].requests] | add" /var/lib/xnurse-load/runs.jsonl',
  ));
  expect(requests).toBeGreaterThan(5000);
  expect(server('jq', '-s', '[.[0].steps[].failed] | add', '/var/lib/xnurse-load/runs.jsonl').trim()).toBe('0');
  await shot(page, 'load');
  pass(`the job orders the load, follows it, and ${requests} requests pass without a refusal`);
  const second = stress('9');
  await expect(page.locator('#load-state')).toHaveText('Em andamento', patient);
  await button('load-stop').click();
  await expect(notice).toHaveText('Teste de carga parado.', patient);
  await expect(page.locator('#load-state')).toHaveText('Parado por você', patient);
  expect((await second).text).toContain('stopped by the owner');
  await expect(page.locator('#load-history tr')).toHaveCount(2);
  pass('the owner stops the load, and the job ends with it');

  await view('Deploy');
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
  await expect(page.locator('#deploy-current')).toHaveText('first');
  await expect(page.locator('#deploy-history tr').first()).toContainText('Voltou');
  await expect(page.locator('#deploy-steps')).toContainText('first is in use again');
  await shot(page, 'deploy');
  pass('the former version comes back');

  await page.setViewportSize({ width: 390, height: 844 });
  // eslint-disable-next-line no-restricted-syntax
  for (const name of ['Visão geral', 'Deploy', 'PostgreSQL', 'Dados', 'nginx', 'Carga', 'Servidor']) {
    /* eslint-disable no-await-in-loop */
    await view(name);
    expect(await page.evaluate(
      'document.documentElement.scrollWidth <= window.innerWidth',
    )).toBe(true);
    await shot(page, `${name.toLowerCase().replace('visão ', '')}-390`);
    /* eslint-enable no-await-in-loop */
  }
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
