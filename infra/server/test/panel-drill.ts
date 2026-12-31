import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import {
  chromium, expect, type Locator, type Page,
} from '@playwright/test';
import { codes } from '../panel/access.ts';
import proveFailedPeriod from './failed-period-proof.ts';
import FaceEntryProof from './face-entry-proof.ts';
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

async function enter(
  page: Page,
  password: string,
  digits: string,
  email = 'owner@example.test',
): Promise<void> {
  await page.goto(url);
  await page.getByLabel('E-mail').fill(email);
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
    await page.getByRole('navigation', { name: 'Telas' }).getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  };
  const card = (name: string) => page.getByRole('region', { name, exact: true });
  const press = (name: string, within: Page | Locator = page) => (
    within.getByRole('button', { name, exact: true }).click());
  /** A part of the screen. Its link can have a number after the name. */
  const part = (name: string | RegExp) => page.getByRole('navigation', { name: 'Partes da tela' })
    .getByRole('link', { name: typeof name === 'string' ? new RegExp(`^${name}(?!\\p{L})`, 'u') : name }).click();
  /** One press does it (040/FR-027): no window opens, and no code is asked. */
  const act = async (open: Locator, words: string) => {
    await open.click();
    await expect(dialog.getByLabel(/código/iu)).toHaveCount(0);
    await expect(notice).toContainText(words, patient);
  };
  const service = (name: string) => page.getByRole('article', { name, exact: true });
  /** An action of the menu of one service. */
  const order = async (name: string, action: string, words: string) => {
    await service(name).getByRole('button', { name: `Ações de ${name}`, exact: true }).click();
    await act(page.getByRole('menuitem', { name: new RegExp(`^${action}`, 'u') }), words);
  };
  /** 040/AC-024.1: on a large window the screen does not scroll. Its regions do. */
  const fits = () => page.evaluate(() => (
    document.documentElement.scrollHeight <= window.innerHeight));

  const go = (hash: string) => page.evaluate((next) => { window.location.hash = next; }, hash);

  const visits = card('Caminho das visitas');
  await expect(visits).toContainText('em 5 min', patient);
  await expect(visits).toContainText('nginx');
  expect(await fits()).toBe(true);
  // 040/AC-025.2: each processor of the server, and not only the average.
  const processors = Number(server('nproc').trim());
  await expect(page.getByRole('list', { name: 'Uso de cada CPU' }).getByRole('listitem'))
    .toHaveCount(processors, patient);
  // 040/AC-023.2: the groups, with the screens that they always had. Firewall is new.
  const groups = { Acompanhar: 4, Servidor: 5, Publicação: 2 };
  // eslint-disable-next-line no-restricted-syntax
  for (const [name, count] of Object.entries(groups)) {
    const links = page.getByRole('navigation', { name: 'Telas' }).getByRole('list', { name, exact: true }).getByRole('link');
    /* eslint-disable no-await-in-loop */
    await expect(links).toHaveCount(count);
    await expect(links.locator('svg')).toHaveCount(count);
    /* eslint-enable no-await-in-loop */
  }
  pass('the screens are in three groups, each with its drawing');
  await shot(page, 'overview');
  await view('nginx');
  await part('Endereços');
  // eslint-disable-next-line no-restricted-syntax
  for (const name of ['x-coach.app', 'api.x-coach.app', 'office.x-coach.app', 'painel.x-coach.app']) {
    // eslint-disable-next-line no-await-in-loop
    await expect(service(name).getByRole('link', { name, exact: true })).toHaveAttribute('href', `https://${name}`, patient);
  }
  await view('Servidor');
  await part(/^Serviços/u);
  await expect(page.getByRole('article')).toHaveCount(12, patient);
  await expect(service('Site')).toContainText(/Next (?:rodando|parado)/u, patient);
  await expect(service('nginx')).toContainText('100% em 30 dias', patient);
  await view('Visão geral');
  pass('every CPU, every app with its address, and the uptime of every service are shown');
  // 035/AC-017.8: each host says how its addresses are served, from the file of nginx in use.
  await go('#nginx?aba=enderecos');
  // eslint-disable-next-line no-restricted-syntax
  for (const host of ['x-coach.app', 'api.x-coach.app', 'office.x-coach.app', 'painel.x-coach.app']) {
    const served = service(host).getByRole('region', { name: 'Como é servido' });
    // eslint-disable-next-line no-await-in-loop
    await expect(served).toContainText(/Como é servido: \d+ /u, patient);
    // eslint-disable-next-line no-await-in-loop
    await expect(served).toContainText(/por arquivo · .* por programa/u, patient);
  }
  await expect(service('x-coach.app')).toContainText(/em arquivo|Páginas sem leitura/u, patient);
  await shot(page, 'hosts');
  await view('Visão geral');

  // 040/AC-001.1: this page stays open for the whole drill, beside the one that works.
  const quiet = await context.newPage();
  const quietAsked: string[] = [];
  let quietNews = 0;
  quiet.on('websocket', (socket) => socket.on('framereceived', () => { quietNews = Date.now(); }));
  await quiet.goto(url);
  await expect(quiet.locator('#stream')).toHaveText('Ao vivo');
  await expect(quiet.getByRole('region', { name: 'Caminho das visitas' })).toContainText('em 5 min', patient);
  await quiet.waitForLoadState('networkidle');
  quiet.on('request', (request) => quietAsked.push(request.url()));
  const quietSince = Date.now();
  await page.bringToFront();

  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  const load = card('Pedidos no tempo');
  const figure = load.getByRole('application').first();
  await expect(figure).toBeVisible(patient);
  await figure.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(load.locator('.tip').first()).toContainText('Todos');
  await page.getByLabel('Período', { exact: true }).selectOption('15');
  const box = (await figure.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await press('Ver tudo', load);
  await load.getByRole('button', { name: 'Tabela' }).first().click();
  await expect(load.getByRole('table').first()).toContainText('Todos', patient);
  await page.waitForTimeout(12_000);
  expect(asked).toEqual([]);
  pass('a chart answers the keyboard, enlarges, and has a table; no request in the meantime');

  await view('Servidor');
  await part(/^Serviços/u);
  await expect(page.getByRole('article')).toHaveCount(12, patient);
  // 035/FR-016: the program ends when nothing asks for it. The panel says so; the site stays up.
  server('systemctl', 'stop', 'xnurse-site.service');
  await expect(service('Site')).toContainText('Next parado', patient);
  await expect(page.getByRole('alert').filter({ hasText: 'O site público' })).toHaveCount(0);
  await shot(page, 'next-stopped');
  server('systemctl', 'start', 'xnurse-site.service');
  await expect(service('Site')).toContainText('Next rodando', patient);
  // Both numbers come from the control group of the service: its program, and its cache of files.
  await expect(service('Site')).toContainText(/Memória[\d.,]+ MB/u, patient);
  // A program that just started reads files that others already keep, so it may have no cache of
  // its own.
  await expect(service('PostgreSQL')).toContainText(/\+ [\d.,]+ (?:B|KB|MB)/u);
  await shot(page, 'services');
  const pids = () => server(
    'bash',
    '-c',
    'curl -s --unix-socket /run/xnurse-panel/agent.sock http://agent/snapshot | jq -c "[.processes[].pid]"',
  );
  const before = pids();
  await order('API', 'Reiniciar a API', 'API reiniciada, sem derrubar conexões.');
  await order('Site', 'Reiniciar o site', 'Site reiniciado, sem derrubar conexões.');
  expect(pids()).not.toBe(before);
  await expect.poll(() => readFileSync(env('PANEL_LOAD'), 'utf8'), patient).toContain('"failures":{}');
  pass('a restart of both replaces the processes, and no request of ten visitors fails');

  // 040/AC-027.2: five seconds to change one's mind. The API answers during all of it.
  await order('API', 'Parar a API', 'Parar a API em instantes');
  await notice.getByRole('button', { name: /^Cancelar/u }).click();
  await expect(notice).toContainText('cancelado. Nada mudou.');
  await page.waitForTimeout(6000);
  expect(server('systemctl', 'is-active', 'xnurse-api').trim()).toBe('active');
  pass('a cancelled stop never stops the API');
  await order('API', 'Parar a API', 'API parada.');
  await expect(service('API')).toContainText('Parado', patient);
  expect(server('bash', '-c', 'systemctl is-active xnurse-api || true').trim()).not.toBe('active');
  await expect(stream).toHaveText('Ao vivo');
  pass('a stop needs no code, and the panel goes on without the API');
  await act(service('API').getByRole('button', { name: 'Iniciar', exact: true }), 'API iniciada.');
  await expect(service('API')).toContainText('No ar', patient);
  pass('the API starts again');

  await part('Processos');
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
  // 040/AC-033.1: a filter is named, stays after a reload, and leaves alone or with all.
  const filters = page.getByRole('group', { name: 'Filtros aplicados' });
  const listed = processes.locator('tbody tr');
  await page.getByLabel('Procurar processo').fill('');
  await expect(filters).toHaveCount(0);
  const whole = await listed.count();
  await page.getByLabel('Procurar processo').fill('redis');
  await expect(filters).toContainText('Busca: “redis”');
  await expect.poll(() => listed.count(), patient).toBeLessThan(whole);
  await page.getByRole('search').getByRole('button', { name: /^Serviço/u }).click();
  await page.getByRole('checkbox', { name: /Redis/u }).click();
  await page.keyboard.press('Escape');
  await expect(filters).toContainText('Serviço: Redis');
  await page.reload();
  await expect(filters).toContainText('Serviço: Redis', patient);
  await expect(page.getByLabel('Procurar processo')).toHaveValue('redis');
  await filters.getByRole('button', { name: /^Tirar o filtro Busca/u }).click();
  await expect(filters).not.toContainText('Busca');
  await expect(filters).toContainText('Serviço: Redis');
  await page.getByLabel('Procurar processo').fill('no process has this');
  await expect(processes).toContainText('Nada com estes filtros');
  await press('Limpar tudo', filters);
  await expect(filters).toHaveCount(0);
  await expect(page.getByLabel('Procurar processo')).toHaveValue('');
  await expect.poll(() => listed.count(), patient).toBeGreaterThan(10);
  pass('a list names each filter, keeps it after a reload, and takes off one or all');

  await view('PostgreSQL');
  await expect(card('Conexões agora')).toBeVisible(patient);
  // As the role of the product: the panel must find it, and must not show the value.
  const queryMarker = `panel_problem_${crypto.randomUUID().replaceAll('-', '')}`;
  server('bash', '-c', `cd / && runuser -u postgres -- psql -qX -d xnurse -v ON_ERROR_STOP=1 -c "
    SET ROLE lab_product; /* ${queryMarker} */ SELECT pg_sleep(1.2), 'ana@example.test' AS mail FROM lab_people"`);
  await part(/^Consultas/u);
  const slow = card('Consultas lentas');
  await slow.getByRole('button').filter({ hasText: 'lab_people' }).click(patient);
  const reason = page.getByRole('article', { name: 'Lê lab_people', exact: true });
  await expect(reason).toContainText('O caminho que o PostgreSQL escolheu', patient);
  await expect(reason).toContainText('Como corrigir');
  await expect(reason.locator('pre')).toContainText('FROM lab_people');
  await expect(page.locator('main')).not.toContainText('ana@example.test');
  await shot(page, 'slow');
  const problemQueryId = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id');
  if (!problemQueryId) throw new Error('The slow statement must expose its PostgreSQL query ID.');
  await ProblemDestinationsProof.query(page, server, problemQueryId, queryMarker);
  await part(/^Consultas/u);
  await act(page.getByRole('button', { name: 'Zerar as medidas', exact: true }), 'Contagem zerada.');
  await expect(page.locator('main')).toContainText('Nenhuma consulta lenta', patient);
  pass('a slow statement is found, explained by its plan without its value, and measured again');
  await part(/^Cópias/u);
  await act(page.getByRole('button', { name: 'Copiar o banco agora' }).first(), 'Cópia do banco pronta.');
  await expect(card('Guardadas').getByRole('listitem')).toHaveCount(1, patient);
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
  await part('Limites');
  const lines = card('Linhas que mudam');
  const apply = page.getByRole('button', { name: /^Aplicar/u });
  await page.getByRole('button', { name: /Evento ou divulgação/u }).click();
  await expect(lines).toContainText('Sai:', patient);
  await expect(lines).toContainText('Entra:');
  expect(server('cat', '/etc/nginx/conf.d/xnurse-limits.conf')).toContain('keepalive_timeout 30s;');
  await press('Descartar');
  await expect(lines).toContainText('Nada mudou ainda');
  pass('a profile shows the lines that change, and changes nothing before it is applied');
  const adjust = async (value: number) => {
    await page.getByRole('button', { name: /Resposta/u }).click();
    await page.getByLabel('Conexão parada, valor', { exact: true }).fill(String(value));
    await expect(lines).toContainText(`keepalive_timeout ${value}s;`, patient);
  };
  await adjust(45);
  await shot(page, 'nginx');
  await act(apply, 'Valores do nginx salvos e em uso.');
  expect(server('cat', '/etc/nginx/conf.d/xnurse-limits.conf')).toContain('keepalive_timeout 45s;');
  pass('a new value is in the real file, with the lines that the screen showed');
  // Keep the defaults readable, then exercise nginx -t and actual rollback after rendering.
  server('/opt/xnurse/bun/current/bun', '-e', `const file='/usr/local/lib/xnurse/nginx/xnurse-limits.conf';
    const original=await Bun.file(file).text();await Bun.write(file+'.kept',original);
    await Bun.write(file,original+'\\npanel_drill_invalid on;\\n');`);
  const files = () => server('bash', '-c', 'cat /etc/nginx/conf.d/xnurse-*.conf /etc/nginx/sites-enabled/* /etc/xnurse/nginx.json');
  const inUse = files();
  await adjust(50);
  await act(apply, 'O nginx recusou os valores');
  expect(files()).toBe(inUse);
  server('bash', '-c', 'cd /usr/local/lib/xnurse/nginx && mv xnurse-limits.conf.kept xnurse-limits.conf');
  pass('values that nginx refuses change nothing');
  await press('Descartar');
  await part('Endereços');
  const maintenance = service('x-coach.app').getByRole('switch');
  await act(maintenance, 'em manutenção');
  await expect(maintenance).toBeChecked(patient);
  expect(visit('x-coach.app', '/en')).toBe('503');
  expect(visit('api.x-coach.app')).toBe('404');
  await expect(service('x-coach.app')).toContainText('Em manutenção', patient);
  pass('one name shows the maintenance page, and the others go on');
  await maintenance.click();
  // The first address only sends to a language (032/FR-005), so a page is asked.
  // nginx replaces its workers one by one.
  await expect.poll(() => visit('x-coach.app', '/en'), patient).toBe('200');
  await expect(maintenance).not.toBeChecked(patient);
  await part('Arquivos');
  await page.getByRole('button', { name: /xnurse-limits/u }).click();
  await expect(page.getByRole('list', { name: /xnurse-limits/u })).toContainText('keepalive_timeout 45s;', patient);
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
  await view('Firewall');
  const closedRows = card('Endereços bloqueados').locator('tbody tr');
  await expect(closedRows).toHaveCount(1, patient);
  await expect(closedRows).toContainText('/.env');
  await shot(page, 'firewall');
  await closedRows.first().getByRole('button').first().click();
  await expect(dialog).toContainText('Por que o painel desconfiou', patient);
  await expect(dialog).toContainText('/wp-login.php');
  const sources = page.getByRole('button', { name: /Ver as fontes/u });
  server('systemctl', 'stop', 'fail2ban');
  try {
    await press('Desbloquear', dialog);
    await expect(notice).toContainText('Não foi possível confirmar a abertura', patient);
    await expect(dialog).toContainText('Não concluído', patient);
    await expect(sources).toContainText('sem leitura', patient);
    expect(attack('/en')).toBe('closed');
  } finally {
    server('systemctl', 'start', 'fail2ban');
  }
  await expect(sources).not.toContainText('sem leitura', patient);
  await expect(dialog.getByText('As regras estão sem leitura', { exact: false })).toHaveCount(0, patient);
  await press('Desbloquear', dialog);
  await expect(notice).toContainText(': desbloqueado.', patient);
  await expect(dialog).toContainText('Desbloqueado', patient);
  await press('Fechar', dialog);
  expect(attack('/en')).toBe('200');
  pass('who looks for secrets is closed by the firewall, and the owner can open it again');
  // 040/AC-027.1: a block by hand, its way back, and the address that is never blocked.
  const client = execFileSync('docker', ['exec', robot, 'hostname', '-i'], { encoding: 'utf8' }).trim().split(/\s+/u)
    .find((each) => !each.includes(':'))!;
  const guard = () => server('nft', 'list', 'table', 'inet', 'xnurse_guard');
  const form = page.getByRole('form', { name: 'Bloquear um endereço' });
  await form.getByLabel('Endereço IP').fill(client);
  await expect(form.getByRole('status')).toContainText('pedidos', patient);
  await act(form.getByRole('button', { name: 'Bloquear', exact: true }), `${client}: bloqueado por 1 dia.`);
  expect(guard()).toContain(client);
  expect(attack('/en')).toBe('closed');
  await notice.getByRole('button', { name: 'Desfazer' }).first().click();
  // The notice of the former unblock has the same words, so the firewall itself is asked.
  await expect.poll(guard, patient).not.toContain(client);
  expect(attack('/en')).toBe('200');
  const mine = JSON.parse(server('bash', '-c', 'grep painel.x-coach.app /var/log/xnurse/requests.log | tail -n 1')) as { address: string };
  await form.getByLabel('Endereço IP').fill(mine.address);
  await expect(form.getByRole('status')).toContainText('Este é o seu endereço', patient);
  await expect(form.getByRole('button', { name: 'Bloquear', exact: true })).toBeDisabled();
  // 040/AC-032.1: each period lists what is in it, and "Agora" only who is blocked now.
  // The agent writes the same database: the drill waits for the lock instead of failing on it.
  const past = (hours: number, address: string) => server(
    '/opt/xnurse/bun/current/bun',
    '-e',
    `const {Database}=require('bun:sqlite');const d=new Database('/var/lib/xnurse-panel-agent/panel.db');d.run('PRAGMA busy_timeout=10000');d.query("INSERT INTO origin_event (at, network, action, kind, reasons, until, by) VALUES (?, ?, 'closed', 'attack', '[]', null, 'painel')").run(Date.now()-${hours}*3600000,'${address}')`,
  );
  // Three neighbors of the laboratory, blocked today, this week, and this month.
  const [today, week, month] = [201, 202, 203].map((end) => client.replace(/\d+$/u, String(end))) as [string, string, string];
  past(5, today);
  past(24 * 5, week);
  past(24 * 20, month);
  const shut = card('Endereços bloqueados').locator('tbody');
  const when = page.getByRole('group', { name: 'Bloqueados quando' });
  await press('1 dia', when);
  await expect(shut).toContainText(today, patient);
  await expect(shut).not.toContainText(week);
  await press('7 dias', when);
  await expect(shut).toContainText(week, patient);
  await expect(shut).not.toContainText(month);
  await press('30 dias', when);
  await expect(shut).toContainText(month, patient);
  await press('1 h', when);
  await expect(shut).toContainText(client, patient);
  await expect(shut).not.toContainText(today);
  // AC-032.2: this screen has its own period, so the one of the header is not there.
  await expect(page.getByLabel('Período', { exact: true })).toHaveCount(0);
  await part(/^Histórico/u);
  await expect(page.locator('main')).toContainText('Bloquear', patient);
  const happened = page.getByRole('region', { name: 'Histórico por dia' });
  await press('Bloqueios', page.getByRole('group', { name: 'O que mostrar' }));
  await expect(happened).toContainText(`${week} bloqueado`, patient);
  await press('1 dia', page.getByRole('group', { name: 'Período do histórico' }));
  await expect(happened).toContainText(`${today} bloqueado`, patient);
  await expect(happened).not.toContainText(week);
  pass('the firewall lists by period and by kind, with the history divided by day');
  // AC-033.1: a search looks behind the first page, and says when it hides the rows.
  server(
    '/opt/xnurse/bun/current/bun',
    '-e',
    `const {Database}=require('bun:sqlite');const f=new Database('/var/lib/xnurse-panel-agent/panel.db');const q=f.query("INSERT INTO origin_event (at, network, action, kind, reasons, until, by) VALUES (?, ?, 'closed', 'attack', '[]', null, 'painel')");f.transaction(()=>{for(let i=0;i<130;i+=1)q.run(Date.now()-4*3600000,'${client.replace(/\d+$/u, '204')}')})()`,
  );
  await press('1 h', page.getByRole('group', { name: 'Período do histórico' }));
  await press('1 dia', page.getByRole('group', { name: 'Período do histórico' }));
  const sought = page.getByRole('searchbox', { name: 'IP, versão ou ação' });
  await sought.fill(today);
  await expect(happened).toContainText(`${today} bloqueado`, patient);
  await sought.fill('nada-tem-este-nome');
  await expect(happened).toContainText('Nada com esta busca', patient);
  await happened.getByRole('button', { name: 'Mostrar tudo do período' }).click();
  await expect(sought).toHaveValue('');
  await expect(happened.getByRole('listitem').first()).toBeVisible(patient);
  pass('a search of the history finds an old row, and names itself when it finds none');
  await proveFailedPeriod(page);
  pass('a period without a reading shows no number of the former one');
  pass('a block takes one press and one to undo, is recorded, and refuses the address of the owner');

  expect(visit('api.x-coach.app', '/v1/broken')).toBe('500');
  await view('Acessos');
  await expect(card('De onde vêm')).toBeVisible(patient);
  await shot(page, 'access');
  await part('Pedidos');
  const requests = card('Pedidos');
  const broken = requests.getByRole('button', { name: 'GET /v1/broken', exact: true });
  await expect(async () => {
    await press('Mais novos');
    await expect(broken.first()).toBeVisible({ timeout: 2000 });
  }).toPass(patient);
  await page.getByRole('button', { name: /^Resultado/u }).click();
  await page.getByRole('checkbox', { name: /Falha nossa/u }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/causa=failed/u);
  await expect(requests.locator('tbody tr').first()).toContainText('Falha nossa', patient);
  await broken.first().click();
  await expect(dialog).toContainText('store.away', patient);
  await expect(dialog).toContainText('falhou: 57014');
  await shot(page, 'trace');
  await press('Fechar', dialog);
  // 038/AC-015.1: the owner types the code of an answer, and only that request is left.
  const answered = server('bash', '-c', 'curl -sk -D - -o /dev/null --resolve api.x-coach.app:443:127.0.0.1 https://api.x-coach.app/v1/broken');
  const requestCode = /^x-request-code: ([\w-]+)/imu.exec(answered)![1]!;
  await page.getByRole('searchbox', { name: 'Caminho, IP, programa ou código' }).fill(requestCode);
  await expect(page).toHaveURL(new RegExp(requestCode, 'u'));
  await expect(async () => {
    await press('Mais novos');
    await expect(broken).toHaveCount(1, { timeout: 2000 });
  }).toPass(patient);
  // By the keyboard only (040/NFR-002).
  await broken.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toContainText('falhou: 57014', patient);
  await press('Fechar', dialog);
  pass('the code of an answer finds its request and its steps');
  pass('an error opens its request, step by step, with the one that failed');
  await ProblemDestinationsProof.requests(page, server, requestCode);
  pass('Problems opens its actual failed request interval and preserves the selected request');

  await view('Logs');
  const log = page.getByRole('log');
  await expect(log).toContainText('BackendError', patient);
  // 040/AC-026.2: the chosen line stays in evidence, also after the page is loaded again.
  await log.locator('[data-line]').filter({ hasText: 'BackendError' }).last().click();
  const chosen = log.locator('[data-line][aria-current="true"]');
  await expect(card('Linha escolhida')).toContainText('store.away', patient);
  await expect(chosen).toBeInViewport(patient);
  await expect(chosen).toContainText('BackendError');
  await page.reload();
  await expect(chosen).toBeInViewport(patient);
  await expect(chosen).toContainText('BackendError');
  await expect(page.getByRole('button', { name: 'Pausar' })).toHaveCount(0);
  await press('Voltar ao vivo');
  pass('a line of a log opens, stays in evidence, and its address brings it back');
  expect(visit('api.x-coach.app', '/v1/broken')).toBe('500');
  await part(/^Erros da API/u);
  await expect(card('Erros da API')).toContainText('BackendError', patient);
  await expect(card('Erros da API')).toContainText('Incidente');
  await part('Linhas');
  await card('Logs').getByRole('button', { name: /^Proteção/u }).click();
  await expect(log).toContainText('xnurse', patient);
  await page.getByLabel('Procurar no log').fill('no line has this');
  await press('Procurar');
  await expect(log).not.toContainText('fail2ban', patient);
  await expect(log).toContainText('Nenhuma linha assim');
  await shot(page, 'logs');
  pass('the logs are live, can be searched, and the errors of the API are together');

  await view('Carga e CI');
  await part('CI');
  await card('Execuções do CI').getByRole('button', { name: /CI/u }).first().click();
  // 040/FR-031: the job that failed is the one open, with the end of what it wrote.
  await expect(card('Fim do log de lint')).toContainText('example rule failed', patient);
  await card('Jobs no tempo').getByRole('button', { name: /^test/u }).click();
  await expect(card('Passos de test')).toContainText('Unit tests', patient);
  await expect(page.getByRole('link', { name: /GitHub/u })).toHaveAttribute('href', /actions\/runs\/77/u);
  await shot(page, 'ci');
  pass('the CI is shown in the panel, with the steps of its jobs');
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
  await part('Capacidade');
  await expect(card('Quantos visitantes aguenta')).toContainText('Nenhum teste', patient);
  const running = card('Acontecendo agora');
  pass('an order of another workflow starts nothing');
  if (complete) {
    const first = stress('7');
    await expect(running).toBeVisible(patient);
    expect((await stress('8')).text).toContain('refused the order (409)');
    const { code: end, text: told } = await first;
    if (end !== 0) {
      process.stdout.write(told);
    }
    expect(end).toBe(0);
    expect(told).toContain('every step held');
    await expect(running).toHaveCount(0, patient);
    await expect(card('O que limita')).toContainText('40', patient);
    await expect(card('Números de cada degrau').locator('tbody tr')).toHaveCount(4);
    // Far more than one address may ask, and none was refused.
    const total = Number(server('bash', '-c', 'jq -s "[.[0].steps[].requests] | add" /var/lib/xnurse-load/runs.jsonl'));
    expect(total).toBeGreaterThan(5000);
    expect(server('jq', '-s', '[.[0].steps[].failed] | add', '/var/lib/xnurse-load/runs.jsonl').trim()).toBe('0');
    await shot(page, 'load');
    pass(`the job orders the load, follows it, and ${total} requests pass without a refusal`);
  }
  await part('Novo teste');
  await act(page.getByRole('button', { name: 'Começar o teste' }), 'O teste começou.');
  await expect(running).toBeVisible(patient);
  await act(running.getByRole('button', { name: 'Parar o teste' }), 'Teste parado.');
  await expect(running).toHaveCount(0, patient);
  await expect(card('Testes').getByRole('listitem')).toHaveCount(complete ? 2 : 1, patient);
  pass('the owner starts a load without the CI, and stops it');

  await view('Deploy');
  // The lab starts with it off.
  const automatic = page.getByRole('switch', { name: 'Deploy automático' });
  await act(automatic, 'Deploy automático ligado.');
  await expect(automatic).toBeChecked(patient);
  await act(automatic, 'Deploy automático pausado.');
  server('test', '-e', '/var/lib/xnurse/update-off');
  await page.getByRole('button', { name: 'Ações de versão em uso' }).click();
  await act(page.getByRole('menuitem', { name: /^Voltar à versão anterior/u }), 'A versão anterior está no ar.');
  await expect(page.locator('#deploy-current')).toContainText('first', patient);
  await part(/^Versões/u);
  await expect(page.locator('#releases')).toContainText('Voltou', patient);
  await page.locator('#releases').getByRole('button').first().click();
  // The versions of the lab have names in place of a commit, so the words of the command stay.
  await expect(page.locator('main')).toContainText('first is in use again', patient);
  await shot(page, 'deploy');
  pass('the automatic release stops and starts, and the former version comes back');

  // The drill stopped this service when it began, more than five minutes ago.
  await view('Problemas');
  const problem = page.getByRole('list', { name: 'Lista de problemas' }).getByRole('listitem')
    .filter({ hasText: 'O e-mail do servidor está fora do ar' });
  await expect(problem).toContainText(/XNU-\d/u, { timeout: 330_000 });
  await problem.getByRole('button').click();
  await expect(page.locator('main').getByRole('link', { name: /XNU-\d/u })).toHaveAttribute('href', /linear\.app/u);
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
  const outage = page.getByRole('alert').filter({ hasText: 'O site público' });
  await expect(outage).toHaveCount(0);
  await view('Servidor');
  await part(/^Serviços/u);
  // Stopping what makes the pages takes no visitor off: the pages are files.
  await order('Site', 'Parar o site', 'Site parado.');
  await expect(service('Site')).toContainText('Parado', patient);
  await expect(outage).toHaveCount(0);
  await act(service('Site').getByRole('button', { name: 'Iniciar' }), 'Site iniciado.');
  // Without its pages, the site is out.
  server('bash', '-c', 'mv /opt/xnurse/current/pages/robots.txt /tmp/robots.txt');
  await expect(outage).toContainText('O site público está fora do ar desde', patient);
  await expect(outage).toContainText('Ele não responde.', patient);
  await view('Logs');
  await part('Linhas');
  await card('Logs').getByRole('button', { name: /^API/u }).click();
  await expect(outage).toBeVisible();
  // 040/AC-015.2: the API was replaced before, so its log has lines of both programs.
  await expect(log).toContainText('o programa em uso', patient);
  await expect(log.locator('[data-old]').first()).toBeAttached();
  await shot(page, 'outage');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
  const seen = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(seen.violations.map(({ id }) => id)).toEqual([]);
  await shot(page, 'outage-390');
  await page.setViewportSize({ width: 1440, height: 844 });
  await expect.poll(letters, { timeout: 60_000 }).toEqual(['O site público está fora do ar']);
  server('bash', '-c', 'mv /tmp/robots.txt /opt/xnurse/current/pages/robots.txt');
  await expect(outage).toHaveCount(0, patient);
  await expect.poll(() => letters().sort(), { timeout: 60_000 }).toEqual(['O site público está fora do ar', 'O site público voltou']);
  pass('every screen says that the site is down, and the owner receives one message, and one when it is back');
  await ProblemDestinationsProof.job(page, server);
  pass('Problems opens the failed job itself, with its own log');
  await InvestigationDrill.run(page, server);
  pass('all eleven screens and request summary/full investigation preserve their addresses');
  const { default: LogVisibilityProof } = await import('./log-visibility-proof.ts');
  await LogVisibilityProof.run(page, server);
  await proveCpus(page, server);
  pass('every logical CPU has retained history, complete tables and stable identity after restart');
  await RequestInvestigationProof.run(page, server, complete);
  if (complete) await PanelBudgetProof.run(browser, page, server);

  // Every tab of every screen, by its address (040/FR-024).
  const places = {
    geral: [''],
    problemas: ['abertos', 'historico'],
    acessos: ['resumo', 'pedidos', 'origens'],
    logs: ['linhas', 'erros', 'pedido'],
    servidor: ['resumo', 'servicos', 'processos', 'tarefas'],
    firewall: ['bloqueados', 'suspeitos', 'historico'],
    postgresql: ['resumo', 'consultas', 'tabelas', 'copias'],
    dados: [''],
    nginx: ['trafego', 'enderecos', 'limites', 'arquivos'],
    deploy: ['agora', 'mudancas', 'versoes'],
    carga: ['capacidade', 'novo', 'ci'],
  } as const;
  const ways = new Map<string, string>();
  // eslint-disable-next-line no-restricted-syntax
  for (const width of [1440, 390]) {
    // eslint-disable-next-line no-await-in-loop
    await page.setViewportSize({ width, height: 900 });
    // eslint-disable-next-line no-restricted-syntax
    for (const [screen, tabs] of Object.entries(places)) {
      // eslint-disable-next-line no-restricted-syntax
      for (const tab of tabs) {
        const name = tab === '' ? screen : `${screen}-${tab}`;
        /* eslint-disable no-await-in-loop */
        await go(tab === '' ? screen : `${screen}?aba=${tab}`);
        if (screen === 'dados') {
          await expect(page.frameLocator('iframe[title="pg-view"]').getByText('public.lab_foods', { exact: true })).toBeVisible(patient);
        }
        await expect(page.locator('main [data-slot="skeleton"]'), name).toHaveCount(0, patient);
        await page.waitForTimeout(300);
        await expect(page.getByText('Esta tela falhou.', { exact: false })).toHaveCount(0);
        // 040/AC-023.1: the controls of the screen are the ones of the shared kit.
        expect(await page.locator('main [data-slot]').count(), name).toBeGreaterThan(5);
        expect(await page.locator('main table:not([data-slot])').count(), name).toBe(0);
        expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), name).toBe(true);
        if (width === 1440) {
          expect(await fits(), name).toBe(true);
          const found = await page.locator('main a[href^="#"]').evaluateAll((links) => (
            links.map((link) => link.getAttribute('href')!)));
          // One link of each kind: the same screen, part, and evidence.
          found.forEach((href) => {
            const [place, words] = href.split('?');
            const said = new URLSearchParams(words);
            const kind = [place, said.get('aba'), said.get('evidencia'), said.get('medida')].join(' ');
            // The links are opened minutes later, and a short process has ended by then:
            // the oldest one stays.
            const began = (each: string) => (
              Number(new URLSearchParams(each.split('?')[1]).get('inicio')));
            const former = ways.get(kind);
            if (said.get('evidencia') !== 'process' || !former || began(href) < began(former)) {
              ways.set(kind, href);
            }
          });
        }
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations.map(({ id, nodes }) => (
          `${name}: ${id} ${nodes[0]!.html.slice(0, 160)} ${nodes[0]!.failureSummary}`))).toEqual([]);
        await shot(page, `${name}-${width}`);
        /* eslint-enable no-await-in-loop */
      }
    }
  }
  pass('every tab meets WCAG 2.1 AA, fits in 1440 × 900, and 390 px has no sideways scroll');

  // 040/FR-026: each kind of link of each screen opens what it names.
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(ways.size).toBeGreaterThan(15);
  // eslint-disable-next-line no-restricted-syntax
  for (const [kind, href] of ways) {
    /* eslint-disable no-await-in-loop */
    await go(href.slice(1));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main [data-slot="skeleton"]'), kind).toHaveCount(0, patient);
    await expect(page.locator('body'), kind).not.toContainText(/Esta tela falhou|não está mais|não existe mais|fora do histórico|Nada guardado/u);
    const evidence = new URLSearchParams(href.split('?')[1]).get('evidencia');
    // The address keeps the evidence, so the page did not refuse it.
    if (evidence) expect(new URL(page.url()).hash, kind).toContain(`evidencia=${evidence}`);
    /* eslint-enable no-await-in-loop */
  }
  pass(`${ways.size} kinds of links open what they name`);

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

  await FaceEntryProof.run(page, {
    url, password: env('PANEL_PASSWORD'), code, mail,
  });
  pass('a device enters with the face, is refused without the check of the person, and opens nothing after its removal');
  await enter(page, env('PANEL_PASSWORD'), await code(), 'new@example.test');
  await expect(stream).toHaveText('Ao vivo');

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
