import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import {
  chromium, expect, type Locator, type Page,
} from '@playwright/test';
import { codes } from '../panel/access.ts';
import InvestigationDrill from './investigation-drill.ts';
import proveCpus from './panel-cpu-proof.ts';
import RequestInvestigationProof from './request-investigation-proof.ts';
import PanelBudgetProof from './panel-budget-proof.ts';
import ProcessSearchProof from './process-search-proof.ts';
import ProblemDestinationsProof from './problem-destinations-proof.ts';

// 035/AC-017.1 to AC-017.5 and spec 040: what a person does in the panel. panel-drill.sh starts it.
const env = (name: string): string => process.env[name] ?? '';
const url = 'https://painel.x-coach.app';
const pass = (text: string) => { process.stdout.write(`ok: ${text}\n`); };
const server = (...command: string[]) => (
  execFileSync('docker', ['exec', env('PANEL_SERVER'), ...command], { encoding: 'utf8' })
);
const patient = { timeout: 90_000 };
// 026/FR-013: a branch leaves out the load of the job and the measures. By hand, everything runs.
const complete = env('PANEL_MODE') !== 'functional';

let secret = '';
let last = 0;
/** A code is accepted once, one step early or late, so most uses do not wait for the next. */
async function code(): Promise<string> {
  const now = () => Math.floor(Date.now() / 30_000);
  // Five seconds ahead: the oldest code that is still good must not end while the page sends it.
  last = Math.max(last + 1, Math.floor((Date.now() + 5000) / 30_000) - 1);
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
let currentPage: Page | null = null;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  currentPage = page;
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  // 040/AC-023.4: the browser says here what the policy of the page refused.
  await page.exposeFunction('policyRefused', (what: string) => { problems.push(`policy: ${what}`); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (event) => {
    (window as unknown as { policyRefused: (what: string) => void })
      .policyRefused(`${event.violatedDirective} ${event.blockedURI}`);
  }));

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
  const stream = page.locator('#stream');
  await expect(stream).toHaveText('Ao vivo');
  const notice = page.locator('#notice');
  const dialog = page.getByRole('dialog');
  const view = async (name: string) => {
    await page.getByRole('navigation').getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  };
  const card = (name: string) => page.getByRole('region', { name });
  const press = (name: string, within: Page | Locator = page) => (
    within.getByRole('button', { name, exact: true }).click());
  /** Opens an action, reads what it does, and confirms it, with a new code when it asks for one. */
  const act = async (open: Locator, words: string, digits?: string) => {
    await open.click();
    await expect(dialog).toBeVisible();
    const field = dialog.getByLabel('Código novo do celular');
    if (await field.count() > 0) {
      await field.fill(digits ?? await code());
    }
    await dialog.locator('button[type="submit"]').click();
    await expect(notice).toHaveText(words, patient);
  };
  const row = (table: Locator, name: string) => table.locator('tr').filter({
    has: page.getByRole('button', { name, exact: true }),
  });

  const service = (name: string) => page.getByRole('article', { name, exact: true });
  await expect(service('Site')).toContainText('No ar', patient);
  // eslint-disable-next-line no-restricted-syntax
  for (const [name, address] of [
    ['Site', 'https://x-coach.app/'], ['Aplicativo', 'https://x-coach.app/app/'],
    ['API', 'https://api.x-coach.app/v1/health'], ['Backoffice', 'https://office.x-coach.app/'],
    ['Painel', 'https://painel.x-coach.app/'],
  ] as const) {
    // eslint-disable-next-line no-await-in-loop
    await expect(service(name).getByRole('link').first()).toHaveAttribute('href', address);
  }
  await expect(page.getByRole('article')).toHaveCount(16);
  // 040/AC-023.2: the groups, with the screens and the addresses that they always had.
  const groups = { Acompanhar: 4, Servidor: 4, Publicação: 2 };
  // eslint-disable-next-line no-restricted-syntax
  for (const [name, count] of Object.entries(groups)) {
    const links = page.getByRole('navigation').getByRole('list', { name, exact: true }).getByRole('link');
    /* eslint-disable no-await-in-loop */
    await expect(links).toHaveCount(count);
    await expect(links.locator('svg')).toHaveCount(count);
    /* eslint-enable no-await-in-loop */
  }
  pass('the screens are in three groups, each with its drawing');
  await expect(service('nginx')).toContainText('100%', patient);
  await expect(service('nginx').getByLabel('Dias de nginx')).toBeVisible();
  await shot(page, 'overview');
  pass('the overview shows every app with its address, and the uptime of every service');

  // 040/AC-001.1: this page stays open for the whole drill, beside the one that works.
  const quiet = await context.newPage();
  const quietAsked: string[] = [];
  let quietNews = 0;
  quiet.on('websocket', (socket) => socket.on('framereceived', () => { quietNews = Date.now(); }));
  await quiet.goto(url);
  await expect(quiet.locator('#stream')).toHaveText('Ao vivo');
  await expect(quiet.getByRole('article', { name: 'nginx', exact: true })).toContainText('100%', patient);
  await quiet.waitForLoadState('networkidle');
  quiet.on('request', (request) => quietAsked.push(request.url()));
  const quietSince = Date.now();
  await page.bringToFront();

  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  const load = card('Uso do servidor');
  const figure = load.getByRole('application').first();
  await expect(figure).toBeVisible(patient);
  await figure.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(load.locator('.tip').first()).toContainText('Processador');
  await press('15 min', load);
  const box = (await figure.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await press('Ver tudo', load);
  await load.getByRole('button', { name: 'Tabela' }).first().click();
  await expect(load.getByRole('table').first()).toContainText('%', patient);
  await page.waitForTimeout(12_000);
  expect(asked).toEqual([]);
  pass('a chart answers the keyboard, enlarges, and has a table; no request in the meantime');

  await view('Servidor');
  const services = card('Serviços');
  await expect(services.locator('tbody tr')).toHaveCount(12, patient);
  await expect(services.getByRole('columnheader', { name: 'Memória do programa' })).toBeVisible();
  await expect(services.getByRole('columnheader', { name: 'Cache de arquivos' })).toBeVisible();
  // Both numbers come from the control group of the service.
  await expect(row(services, 'Site').getByRole('cell').nth(4)).toHaveText(/^[\d.,]+ MB$/u, patient);
  await expect(row(services, 'Site').getByRole('cell').nth(5)).toHaveText(/^[\d.,]+ (?:B|KB|MB)$/u);
  await shot(page, 'memory');
  const pids = () => server(
    'bash',
    '-c',
    'curl -s --unix-socket /run/xnurse-panel/agent.sock http://agent/snapshot | jq -c "[.processes[].pid]"',
  );
  const before = pids();
  await act(row(services, 'API').getByRole('button', { name: 'Reiniciar' }), 'API reiniciada, sem derrubar conexões.');
  await act(row(services, 'Site').getByRole('button', { name: 'Reiniciar' }), 'Site reiniciado, sem derrubar conexões.');
  expect(pids()).not.toBe(before);
  await expect.poll(() => readFileSync(env('PANEL_LOAD'), 'utf8'), patient).toContain('"failures":{}');
  pass('a restart of both replaces the processes, and no request of ten visitors fails');

  const stop = row(services, 'API').getByRole('button', { name: 'Parar' });
  await stop.click();
  await expect(dialog).toContainText('Parar a API?');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(server('systemctl', 'is-active', 'xnurse-api').trim()).toBe('active');
  await stop.click();
  await dialog.getByLabel('Código novo do celular').fill('000000');
  await press('Parar', dialog);
  await expect(dialog.getByRole('alert')).toContainText('Código incorreto');
  await dialog.getByLabel('Código novo do celular').fill(await code());
  await press('Parar', dialog);
  await expect(notice).toHaveText('API parada.', patient);
  await expect(row(services, 'API')).toContainText('Parado', patient);
  await expect(stream).toHaveText('Ao vivo');
  pass('a stop asks a new code, and the panel goes on without the API');
  await act(row(services, 'API').getByRole('button', { name: 'Iniciar' }), 'API iniciada.');
  await expect(row(services, 'API')).toContainText('No ar', patient);
  pass('the API starts again');

  const processes = card('Processos');
  await page.getByLabel('Procurar processo').fill('redis');
  await processes.getByRole('button', { name: 'redis-server', exact: true }).first().click();
  await expect(dialog).toContainText('Conexões', patient);
  await expect(dialog).toContainText('Arquivos abertos');
  await shot(page, 'process');
  await press('Fechar', dialog);
  // An example secret in a command, and another in an environment.
  execFileSync('docker', ['exec', '-d', '-e', 'EXAMPLE_KEY=environment-of-the-drill', env('PANEL_SERVER'),
    'bash', '-c', 'exec -a "example --password=hunter2drill" sleep 300']);
  await page.getByLabel('Procurar processo').fill('example');
  await processes.getByRole('button').filter({ hasText: 'sleep' }).first().click(patient);
  await expect(dialog).toContainText('[hidden]');
  expect(await page.content()).not.toMatch(/hunter2drill|environment-of-the-drill/u);
  await press('Fechar', dialog);
  await shot(page, 'server');
  pass('every process opens, without its environment and without a secret of its command');
  await ProcessSearchProof.run(page, server);

  await view('PostgreSQL');
  await expect(page.getByRole('heading', { name: 'PostgreSQL 16' })).toBeVisible(patient);
  const slow = card('Consultas lentas');
  // As the role of the product: the panel must find it, and must not show the value.
  const queryMarker = `panel_problem_${crypto.randomUUID().replaceAll('-', '')}`;
  server('bash', '-c', `cd / && runuser -u postgres -- psql -qX -d xnurse -v ON_ERROR_STOP=1 -c "
    SET ROLE lab_product; /* ${queryMarker} */ SELECT pg_sleep(1.2), 'ana@example.test' AS mail FROM lab_people"`);
  await slow.getByRole('button').filter({ hasText: 'lab_people' }).click(patient);
  await expect(dialog).toContainText('O caminho que o PostgreSQL escolheu', patient);
  await expect(dialog).toContainText('Como corrigir');
  await dialog.getByText('Ver a consulta').click();
  await expect(dialog.locator('pre')).toContainText('FROM lab_people');
  await expect(dialog).not.toContainText('ana@example.test');
  await shot(page, 'slow');
  const problemQueryId = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id');
  if (!problemQueryId) throw new Error('The slow statement must expose its PostgreSQL query ID.');
  await press('Fechar', dialog);
  await ProblemDestinationsProof.query(page, server, problemQueryId, queryMarker);
  await act(slow.getByRole('button', { name: 'Medir de novo' }), 'A medição das consultas começou de novo.');
  await expect(slow).toContainText('Nenhuma', patient);
  pass('a slow statement is found, explained by its plan without its value, and measured again');
  const copies = card('Cópias do banco');
  await act(copies.getByRole('button', { name: 'Fazer cópia agora' }), 'Cópia do banco feita.');
  await expect(copies.locator('tbody tr')).toHaveCount(1, patient);
  await shot(page, 'database');
  pass('the owner makes a copy of the database, and sees it');

  await view('Dados');
  const data = page.frameLocator('iframe[title="pg-view"]');
  await expect(data.getByText('lab_foods', { exact: true })).toBeVisible(patient);
  // The role has few connections: each opening left the next one without a database (AC-008.3).
  // eslint-disable-next-line no-restricted-syntax
  for (const former of ['PostgreSQL', 'nginx', 'Servidor']) {
    // eslint-disable-next-line no-await-in-loop
    await view(former);
    // eslint-disable-next-line no-await-in-loop
    await view('Dados');
    // eslint-disable-next-line no-await-in-loop
    await expect(data.getByText('lab_foods', { exact: true })).toBeVisible(patient);
  }
  // A pg-view that starts again forgets its session, and the page goes on.
  server('systemctl', 'restart', 'xnurse-pg-view');
  server('bash', '-c', 'until curl -s -o /dev/null --unix-socket /run/xnurse-pg-view/http.sock http://a/dados/; do sleep 0.2; done');
  await expect(data.getByText('lab_profiles')).toHaveCount(0);
  await data.getByText('lab_foods', { exact: true }).click();
  await expect(data.getByText('Food, 1', { exact: true })).toBeVisible(patient);
  await shot(page, 'data');
  const frame = new URL((await page.locator('iframe[title="pg-view"]').getAttribute('src'))!, url).href;
  // What the page of pg-view asks, without the page: PostgreSQL itself must refuse.
  const query = (sql: string) => page.frames().find((each) => each.url().startsWith(frame))!
    .evaluate(async ([place, text]) => {
      const answer = await fetch(`${place}api/query`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: text, confirmed: true }),
      });
      return `${answer.status} ${await answer.text()}`;
    }, [frame, sql] as const);
  // eslint-disable-next-line no-restricted-syntax
  for (const sql of [
    'SELECT * FROM lab_profiles', 'DELETE FROM lab_foods',
    'SET default_transaction_read_only = off; DELETE FROM lab_foods', "SELECT pg_read_file('/etc/passwd')",
  ]) {
    // eslint-disable-next-line no-await-in-loop
    const told = await query(sql);
    expect(told, sql).not.toMatch(/ana@example|root:x/u);
    expect(told, sql).toMatch(/^[45]\d\d |denied|read-only|only/iu);
  }
  const psql = (sql: string) => server('bash', '-c', `cd / && runuser -u postgres -- psql -qtAX -d xnurse -c "${sql}"`).trim();
  expect(psql('SELECT count(*) FROM lab_foods')).toBe('60');
  expect(psql("SELECT count(*) FROM pg_roles WHERE rolname = 'xnurse-viewer' AND NOT rolsuper AND NOT rolbypassrls")).toBe('1');
  expect(server('systemctl', 'show', 'xnurse-pg-view', '-p', 'PrivateNetwork').trim()).toBe('PrivateNetwork=yes');
  const stranger = await browser.newContext();
  try {
    // Only Chromium navigation uses this laboratory's host-resolver and certificate pin.
    // APIRequestContext would instead resolve the public deployment independently.
    const anonymous = await stranger.newPage();
    const refusedData = await anonymous.goto(`${url}/dados/`);
    expect(refusedData?.status(), 'anonymous Data navigation must reach the isolated panel and return 404').toBe(404);
    const refusedFlag = await anonymous.goto(`${url}/flags/us.svg`);
    expect(refusedFlag?.status(), 'anonymous local flag navigation must reach the isolated panel and return 403').toBe(403);
  } finally {
    await stranger.close();
  }
  const { default: DataAccessibilityProof } = await import('./data-accessibility-proof.ts');
  await data.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(data.getByText('Food, 51', { exact: true })).toBeVisible(patient);
  await data.getByRole('button', { name: 'Previous page', exact: true }).click();
  await expect(data.getByText('Food, 1', { exact: true })).toBeVisible(patient);
  await DataAccessibilityProof.run(page);
  pass('pg-view reads only what a visitor may read, and answers only behind the session');

  const visit = (name: string, path = '/') => server(
    'bash',
    '-c',
    `curl -s -o /dev/null -w '%{http_code}' --cacert /etc/letsencrypt/live/${name}/fullchain.pem `
      + `--resolve ${name}:443:127.0.0.1 https://${name}${path}`,
  );
  await view('nginx');
  const accept = card('Quanto aceitar');
  const apply = page.getByRole('button', { name: 'Ver e aplicar' });
  await accept.getByRole('button', { name: /Evento ou divulgação/u }).click();
  await apply.or(dialog).first().click();
  await expect(dialog).toContainText('Antes');
  await expect(dialog).toContainText('Depois');
  await press('Cancelar', dialog);
  expect(server('cat', '/etc/nginx/conf.d/xnurse-limits.conf')).toContain('keepalive_timeout 30s;');
  if (await page.getByRole('button', { name: 'Descartar' }).count() > 0) {
    await press('Descartar');
  }
  pass('a profile shows what changes, and changes nothing before the confirmation');
  const adjust = async (steps: number) => {
    const details = accept.locator('details');
    if (!await details.evaluate((each: HTMLDetailsElement) => each.open)) {
      await details.locator('summary').click();
    }
    await accept.getByRole('button', { name: /Conexão parada/u }).click();
    const slider = dialog.getByRole('slider');
    // eslint-disable-next-line no-restricted-syntax
    for (const key of Array.from({ length: Math.abs(steps) }, () => (steps > 0 ? 'ArrowRight' : 'ArrowLeft'))) {
      // eslint-disable-next-line no-await-in-loop
      await slider.press(key);
    }
    await press('Guardar para aplicar', dialog);
  };
  await adjust(15);
  await card('Endereços').getByLabel(/Manutenção/u).first().check();
  await shot(page, 'nginx');
  await act(apply, 'Valores do nginx salvos e em uso.');
  expect(visit('x-coach.app', '/en')).toBe('503');
  expect(visit('api.x-coach.app')).toBe('404');
  await expect(card('Endereços')).toContainText('Manutenção', patient);
  await expect(accept.getByRole('button', { name: /Conexão parada/u }).locator('span').first())
    .toHaveText(/^45\s*s$/u, patient);
  pass('one name shows the maintenance page, and the others go on');
  // Keep the defaults readable, then exercise nginx -t and actual rollback after rendering.
  server('/opt/xnurse/bun/current/bun', '-e', `const file='/usr/local/lib/xnurse/nginx/xnurse-limits.conf';
    const original=await Bun.file(file).text();await Bun.write(file+'.kept',original);
    await Bun.write(file,original+'\\npanel_drill_invalid on;\\n');`);
  const files = () => server('bash', '-c', 'cat /etc/nginx/conf.d/xnurse-*.conf /etc/nginx/sites-enabled/* /etc/xnurse/nginx.json');
  const inUse = files();
  await adjust(5);
  await apply.click();
  await dialog.getByLabel('Código novo do celular').fill(await code());
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.getByRole('alert')).toContainText('O nginx recusou os valores', patient);
  await press('Cancelar', dialog);
  expect(files()).toBe(inUse);
  server('bash', '-c', 'cd /usr/local/lib/xnurse/nginx && mv xnurse-limits.conf.kept xnurse-limits.conf');
  pass('values that nginx refuses change nothing');
  await press('Descartar');
  const maintenance = card('Endereços').getByLabel(/Manutenção/u).first();
  // Discarding restores the latest observed server state, independently from the failed draft.
  await expect(maintenance).toBeChecked(patient);
  await maintenance.uncheck();
  await act(apply, 'Valores do nginx salvos e em uso.');
  // The first address only sends to a language (032/FR-005), so a page is asked.
  // The notice of the former change has the same words, and nginx replaces its workers one by one.
  await expect.poll(() => visit('x-coach.app', '/en'), patient).toBe('200');
  await press('Ver', card('Arquivos em uso'));
  await page.getByText('xnurse-limits.conf').click();
  await expect(card('Arquivos em uso')).toContainText('keepalive_timeout 45s;', patient);
  pass('the site comes back, and the files in use are shown');

  // Another address looks for secrets, as robots do. By IPv4: in the lab they share an IPv6 net,
  // and the panel never closes the one of the server itself.
  const robot = env('PANEL_SERVER').replace(/-server$/u, '-client');
  const attack = (path: string) => {
    try {
      return execFileSync('docker', ['exec', robot, 'bash', '-c',
        `curl -4 -sk -m 4 -o /dev/null -w '%{http_code}' --connect-to ::server: https://x-coach.app${path}`], { encoding: 'utf8' });
    } catch {
      return 'closed';
    }
  };
  expect(attack('/en')).toBe('200');
  expect([attack('/.env'), attack('/wp-login.php')]).toEqual(['404', '404']);
  await expect.poll(() => attack('/en'), patient).toBe('closed');
  await view('Acessos');
  const attacks = card('Ataques');
  await expect(attacks).toContainText('/.env', patient);
  await expect(card('Fechados no firewall').locator('.lines button')).toHaveCount(1, patient);
  await shot(page, 'access');
  await attacks.locator('.lines button').first().click();
  await expect(dialog).toContainText('Por que o painel desconfiou');
  await expect(dialog).toContainText('/wp-login.php');
  const originSource = page.locator('.source-list > div').filter({
    has: page.getByText('Origens de acesso', { exact: true }),
  });
  server('systemctl', 'stop', 'fail2ban');
  try {
    await press('Abrir de novo', dialog);
    await expect(notice).toContainText('Não foi possível confirmar a abertura', patient);
    await expect(dialog).toContainText('Ação não concluída', patient);
    await expect(originSource).toContainText('coleta falhou', patient);
    expect(attack('/en')).toBe('closed');
  } finally {
    server('systemctl', 'start', 'fail2ban');
  }
  await expect(originSource).toContainText('Atualizada', patient);
  await press('Atualizar detalhes', dialog);
  await expect(dialog.getByRole('button', { name: 'Atualizar detalhes', exact: true })).toBeEnabled(patient);
  await expect(dialog.getByText('As regras estão sem atualização.', { exact: false })).toHaveCount(0);
  await press('Abrir de novo', dialog);
  await expect(notice).toContainText('pode conectar de novo', patient);
  await expect(dialog).toContainText('Reabertura', patient);
  await press('Fechar', dialog);
  expect(attack('/en')).toBe('200');
  pass('who looks for secrets is closed by the firewall, and the owner can open it again');
  expect(visit('api.x-coach.app', '/v1/broken')).toBe('500');
  const requests = card('Pedidos');
  await expect(async () => {
    await press('Buscar os mais novos', requests);
    await expect(requests.getByRole('button', { name: /Falha nossa/u })).toBeVisible({ timeout: 2000 });
  }).toPass(patient);
  await requests.getByRole('button', { name: /Falha nossa/u }).click();
  const broken = requests.getByRole('button', { name: /\/v1\/broken/u }).first();
  await expect(async () => {
    await press('Buscar os mais novos', requests);
    await expect(broken).toBeVisible({ timeout: 2000 });
  }).toPass(patient);
  await broken.click();
  await expect(dialog).toContainText('store.away', patient);
  await expect(dialog).toContainText('falhou: 57014');
  await shot(page, 'trace');
  await press('Fechar', dialog);
  // 038/AC-015.1: the owner types the code of an answer, and only that request is left.
  const answered = server('bash', '-c', 'curl -sk -D - -o /dev/null --resolve api.x-coach.app:443:127.0.0.1 https://api.x-coach.app/v1/broken');
  const requestCode = /^x-request-code: ([\w-]+)/imu.exec(answered)![1]!;
  await requests.getByRole('searchbox', { name: 'Procurar' }).fill(requestCode);
  await page.keyboard.press('Enter');
  const only = requests.getByRole('button', { name: /\/v1\/broken/u });
  await expect(async () => {
    await press('Buscar os mais novos', requests);
    await expect(only).toHaveCount(1, { timeout: 2000 });
  }).toPass(patient);
  await only.click();
  await expect(dialog).toContainText('falhou: 57014', patient);
  await press('Fechar', dialog);
  pass('the code of an answer finds its request and its steps');
  pass('an error opens its request, step by step, with the one that failed');
  await ProblemDestinationsProof.requests(page, server, requestCode);
  pass('Problems opens its actual failed request interval and preserves the selected request');

  await view('Logs');
  const log = page.getByRole('log');
  await expect(log).toContainText('store.away', patient);
  expect(visit('api.x-coach.app', '/v1/broken')).toBe('500');
  await expect(card('Erros da API')).toContainText('BackendError', patient);
  await expect(card('Erros da API')).toContainText('Incidente');
  await press('Proteção');
  await expect(log).toContainText('xnurse', patient);
  await page.getByLabel('Procurar no log').fill('no line has this');
  await press('Procurar');
  await expect(log).not.toContainText('fail2ban', patient);
  await shot(page, 'logs');
  pass('the logs are live, can be searched, and the errors of the API are together');

  await view('Carga e CI');
  await card('CI').getByRole('button', { name: 'Ver as execuções' }).click();
  await dialog.getByRole('button', { name: /CI/u }).first().click();
  await expect(dialog).toContainText('Unit tests', patient);
  await expect(dialog.getByRole('link', { name: /GitHub/u })).toHaveAttribute('href', /actions\/runs\/77/u);
  await shot(page, 'ci');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  pass('the CI is shown in a window of the panel');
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
  const other = await stress('6', '&workflow=web2solutions/x-nurse/.github/workflows/ci.yml@refs/heads/main');
  expect(other.code).toBe(1);
  expect(other.text).toContain('refused the order (403)');
  const test = card('Quantos visitantes aguenta');
  await expect(test).toContainText('Nenhum teste');
  pass('an order of another workflow starts nothing');
  if (complete) {
    const first = stress('7');
    await expect(test).toContainText('Em andamento', patient);
    expect((await stress('8')).text).toContain('refused the order (409)');
    const { code: end, text: told } = await first;
    if (end !== 0) {
      process.stdout.write(told);
    }
    expect(end).toBe(0);
    expect(told).toContain('every step held');
    await expect(test).toContainText('Aguentou tudo', patient);
    await expect(test.getByRole('list', { name: 'Degraus do teste' }).getByRole('listitem')).toHaveCount(4);
    // Far more than one address may ask, and none was refused.
    const total = Number(server('bash', '-c', 'jq -s "[.[0].steps[].requests] | add" /var/lib/xnurse-load/runs.jsonl'));
    expect(total).toBeGreaterThan(5000);
    expect(server('jq', '-s', '[.[0].steps[].failed] | add', '/var/lib/xnurse-load/runs.jsonl').trim()).toBe('0');
    await shot(page, 'load');
    pass(`the job orders the load, follows it, and ${total} requests pass without a refusal`);
  }
  await press('Começar um teste', test);
  await expect(dialog).toContainText('Direto no servidor');
  await dialog.getByLabel('Código novo do celular').fill(await code());
  await dialog.locator('button[type="submit"]').click();
  await expect(test).toContainText('Em andamento', patient);
  await act(test.getByRole('button', { name: 'Parar o teste' }), 'Teste de carga parado.');
  await expect(test).toContainText('Parado por você', patient);
  await expect(card('Testes anteriores').locator('tbody tr')).toHaveCount(complete ? 2 : 1);
  pass('the owner starts a load without the CI, and stops it');

  await view('Deploy');
  // The lab starts with it off.
  await act(page.getByRole('button', { name: 'Ligar deploy' }), 'Deploy automático ligado.');
  await act(page.getByRole('button', { name: 'Pausar deploy' }), 'Deploy automático pausado.');
  server('test', '-e', '/var/lib/xnurse/update-off');
  await act(page.getByRole('button', { name: 'Voltar à anterior' }), 'A versão anterior está em uso.');
  await expect(card('Versão em uso')).toContainText('first', patient);
  await expect(card('Versões anteriores')).toContainText('Voltou');
  // The versions of the lab have names in place of a commit, so the words of the command stay.
  await expect(card('Passos do último deploy')).toContainText('first is in use again');
  await shot(page, 'deploy');
  pass('the automatic release stops and starts, and the former version comes back');

  // The drill stopped this service when it began, more than five minutes ago.
  await view('Problemas');
  const problem = page.getByRole('listitem').filter({ hasText: 'O e-mail do servidor está fora do ar' });
  await expect(problem.getByRole('link', { name: /XNU-\d/u })).toBeVisible({ timeout: 330_000 });
  const kept = () => JSON.parse(server('cat', '/tmp/outside.json')) as {
    issues: { title: string; description: string }[];
  };
  const issue = kept().issues.filter(({ title }) => title.includes('postfix'));
  expect(issue).toHaveLength(1);
  expect(issue[0]!.description).toContain('How to check');
  expect(JSON.stringify(kept())).not.toMatch(/\d{1,3}(?:\.\d{1,3}){3}/u);
  await shot(page, 'problems');
  server('systemctl', 'start', 'postfix@-');
  server('curl', '-s', 'http://127.0.0.1:8098/complete');
  await expect(problem).toContainText('Medindo de novo', patient);
  pass('a problem that lasts becomes one issue, and is measured again after its correction');

  // 040/FR-016: the notice comes after twenty seconds here, and the lab keeps the mail.
  const queue = 'find /var/spool/postfix/{incoming,active,deferred} -type f -exec postcat {} \\; 2>/dev/null';
  const mail = () => server('bash', '-c', `${queue} || true`)
    .split('\n').flatMap((line) => /^Subject: =\?UTF-8\?B\?(.+)\?=$/u.exec(line)?.[1] ?? [])
    .map((words) => Buffer.from(words, 'base64').toString());
  // 038/FR-007: the error of the API opened one incident, and its message waited for the mail.
  await expect.poll(mail, { timeout: 60_000 }).toEqual(['Erro na API: store.away em GET /v1/broken']);
  pass('an incident of the API sends one message to the owner');
  const letters = () => mail().filter((title) => !title.startsWith('Erro na API'));
  expect(letters()).toEqual([]);
  const outage = page.locator('.outage');
  await expect(outage).toHaveCount(0);
  await view('Servidor');
  await row(card('Serviços'), 'Site').getByRole('button', { name: 'Parar' }).click();
  await expect(dialog).toContainText('um deploy não o inicia');
  await dialog.getByLabel('Código novo do celular').fill(await code());
  await press('Parar', dialog);
  await expect(outage.getByRole('alert')).toContainText('O site público está fora do ar desde', patient);
  await expect(outage).toContainText('Um comando o parou.');
  await view('Logs');
  await expect(outage).toBeVisible();
  // 040/AC-015.2: the API was replaced before, so its log has lines of both programs.
  await expect(page.locator('.log .mark')).toContainText('o programa em uso', patient);
  await expect(page.locator('.log p[data-old]').first()).toBeAttached();
  await page.locator('.log .mark').scrollIntoViewIfNeeded();
  await shot(page, 'outage');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
  const seen = await new AxeBuilder({ page }).include('.outage').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(seen.violations.map(({ id }) => id)).toEqual([]);
  await shot(page, 'outage-390');
  await page.setViewportSize({ width: 1440, height: 844 });
  await expect.poll(letters, { timeout: 60_000 }).toEqual(['O site público está fora do ar']);
  await outage.getByRole('link', { name: 'Abrir Servidor' }).click();
  await act(row(card('Serviços'), 'Site').getByRole('button', { name: 'Iniciar' }), 'Site iniciado.');
  await expect(outage).toHaveCount(0, patient);
  await expect.poll(() => letters().sort(), { timeout: 60_000 }).toEqual(['O site público está fora do ar', 'O site público voltou']);
  pass('every screen says that the site is down, and the owner receives one message, and one when it is back');
  await ProblemDestinationsProof.job(page, server);
  pass('Problems opens the actual failed job source with its search and time context');
  await InvestigationDrill.run(page, server);
  pass('all ten screens and request summary/full investigation preserve their addresses');
  const { default: LogVisibilityProof } = await import('./log-visibility-proof.ts');
  await LogVisibilityProof.run(page, server);
  await proveCpus(page, server);
  pass('every logical CPU has retained history, complete tables and stable identity after restart');
  await RequestInvestigationProof.run(page, server, complete);
  if (complete) await PanelBudgetProof.run(browser, page, server);

  const names = ['Visão geral', 'Problemas', 'Acessos', 'Logs', 'Servidor', 'PostgreSQL', 'Dados', 'nginx',
    'Deploy', 'Carga e CI'];
  // eslint-disable-next-line no-restricted-syntax
  for (const width of [1440, 390]) {
    // eslint-disable-next-line no-await-in-loop
    await page.setViewportSize({ width, height: 844 });
    // eslint-disable-next-line no-restricted-syntax
    for (const name of names) {
      /* eslint-disable no-await-in-loop */
      await view(name);
      if (name === 'Dados') {
        await expect(page.frameLocator('iframe[title="pg-view"]').getByText('public.lab_foods', { exact: true })).toBeVisible(patient);
      }
      await page.waitForTimeout(500);
      // 040/AC-023.1: the controls of the screen are the ones of the shared kit.
      if (name !== 'Dados') expect(await page.locator('main [data-slot="card"]').count(), name).toBeGreaterThan(0);
      expect(await page.locator('main table:not([data-slot])').count(), name).toBe(0);
      expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), name).toBe(true);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]!.html.slice(0, 120)}`)).toEqual([]);
      if (width === 390) {
        await shot(page, `${name.toLowerCase().replace('visão ', '')}-390`);
      }
      /* eslint-enable no-await-in-loop */
    }
  }
  pass('every screen meets WCAG 2.1 AA, and 390 px has no sideways scroll');

  // The rest of the ten minutes, when the drill was faster. A branch proves what has passed.
  await quiet.bringToFront();
  if (complete) await quiet.waitForTimeout(Math.max(0, quietSince + 600_000 - Date.now()));
  await expect(quiet.locator('#stream')).toHaveText('Ao vivo');
  expect(quietAsked).toEqual([]);
  expect(Date.now() - quietNews).toBeLessThan(15_000);
  await quiet.close();
  await page.bringToFront();
  pass(`a page open for ${Math.round((Date.now() - quietSince) / 60_000)} minutes asked nothing more, and its numbers are new`);

  await page.getByRole('link', { name: 'Minha conta' }).click();
  await page.getByLabel('E-mail').fill('new@example.test');
  await page.getByLabel('Senha atual').first().fill(env('PANEL_PASSWORD'));
  await page.getByLabel('Código novo do celular').fill(await code());
  await shot(page, 'account-390');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(stream).toHaveText('Ao vivo');
  await page.getByRole('link', { name: 'Minha conta' }).click();
  await expect(page.getByLabel('E-mail')).toHaveValue('new@example.test');
  await page.getByLabel('Senha atual').last().fill(env('PANEL_PASSWORD'));
  await page.getByLabel('Código do celular atual').fill(await code());
  await page.getByRole('button', { name: 'Trocar de celular' }).click();
  await pair();
  await expect(stream).toHaveText('Ao vivo');
  pass('the e-mail and the phone change on the screen');

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByLabel('Senha')).toBeVisible();
  await page.goto(url);
  await expect(page.getByLabel('Senha')).toBeVisible();
  await enter(page, 'not the password', '000000');
  await expect(page.getByRole('alert')).toContainText('incorreto');
  expect(problems).toEqual([]);
  pass('the session ends, and the page had no error');
} catch (error) {
  if (currentPage && env('PANEL_SHOTS')) {
    await currentPage.screenshot({
      path: `${env('PANEL_SHOTS')}/failure.png`,
      fullPage: true,
      mask: [currentPage.locator('input, code, canvas, img')],
      timeout: 5000,
    }).catch(() => process.stderr.write('The failure screenshot could not be saved.\n'));
  }
  throw error;
} finally {
  await browser.close();
}
