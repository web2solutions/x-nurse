import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import {
  chromium, expect, type Page,
} from '@playwright/test';
import { codes } from '../panel/access.ts';
import { domain } from '../panel/webmail.ts';

// 048/T-004: what a person does with the e-mail of the panel. panel-mail-drill.sh starts it.
const env = (name: string): string => process.env[name] ?? '';
const pass = (text: string) => { process.stdout.write(`ok: ${text}\n`); };
const server = (...command: string[]) => (
  execFileSync('docker', ['exec', env('PANEL_SERVER'), ...command], { encoding: 'utf8' })
);
const shell = (script: string) => server('bash', '-c', script);

/** A message as another server would hand it over. Gives the reply to the RCPT of it. */
function arrive(from: string, to: string, lines: readonly string[]): string {
  const talk = [
    'EHLO host.example.test', `MAIL FROM:<${from}>`, `RCPT TO:<${to}>`, 'DATA', ...lines, '.', 'QUIT',
  ];
  const script = `
    const { connect } = require('node:net');
    const talk = ${JSON.stringify(['XCLIENT ADDR=198.51.100.20 NAME=host.example.test', ...talk])};
    const socket = connect(25, '127.0.0.1');
    let heard = '', at = 0, data = false;
    socket.on('data', (part) => {
      heard += part;
      if (!/(^|\\n)\\d{3} [^\\n]*\\n$/.test(heard)) return;
      if (talk[at - 1]?.startsWith('RCPT')) process.stdout.write(heard);
      heard = '';
      if (talk[at] === undefined) return socket.end();
      if (talk[at - 1] === 'DATA') { socket.write(talk.slice(at, talk.indexOf('.') + 1).join('\\r\\n') + '\\r\\n'); at = talk.indexOf('.') + 1; return; }
      socket.write(talk[at++] + '\\r\\n');
    });`;
  return server('/opt/xnurse/bun/current/bun', '-e', script);
}

let secret = '';
let last = 0;
async function code(): Promise<string> {
  last = Math.max(last + 1, Math.floor((Date.now() + 5000) / 30_000) - 1);
  while (last > Math.floor(Date.now() / 30_000) + 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => { setTimeout(resolve, 200); });
  }
  return codes.code(secret, new Date(last * 30_000));
}

async function accessible(page: Page, name: string): Promise<void> {
  const found = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(found.violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]?.target.join(' ')}`)).toEqual([]);
}

const browser = await chromium.launch({
  args: [
    `--host-resolver-rules=MAP painel.x-coach.app 127.0.0.1:${env('PANEL_PORT')}`,
    `--ignore-certificate-errors-spki-list=${env('PANEL_PIN')}`,
  ],
});
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const problems: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => { if (request.url().includes('example.test')) outside.push(request.url()); });
  await page.exposeFunction('policyRefused', (what: string) => { problems.push(`policy: ${what}`); });
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (event) => {
    (window as unknown as { policyRefused: (what: string) => void })
      .policyRefused(`${event.violatedDirective} ${event.blockedURI}`);
  }));

  await page.goto(env('PANEL_LINK'));
  await page.getByLabel('Senha', { exact: true }).fill(env('PANEL_PASSWORD'));
  await page.getByLabel('Repita a senha').fill(env('PANEL_PASSWORD'));
  await page.keyboard.press('Enter');
  secret = (await page.locator('code').innerText()).replaceAll(' ', '');
  await page.getByLabel('Código que o aplicativo mostra').fill(await code());
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.locator('#stream')).toHaveText('Ao vivo');

  const go = (hash: string) => page.evaluate((next) => { window.location.hash = next; }, hash);
  // setup.sh makes the accounts (T-005), so they are set aside to see a server that never had them.
  server('mv', '/var/mail/xnurse', '/var/mail/xnurse.aside');
  await go('email');
  await expect(page.getByText('Este servidor ainda não recebe e-mail')).toBeVisible();
  pass('a server without a mailbox says that reception is not set up (AC-006.1)');
  server('mv', '/var/mail/xnurse.aside', '/var/mail/xnurse');

  server('bash', '/repo/infra/server/panel/dev/mail-lab.sh');
  await go('geral');
  await go('email');
  const messages = page.getByRole('region', { name: 'Mensagens' });
  const row = (text: string) => messages.getByRole('button', { name: new RegExp(text, 'u') });
  const accounts = page.getByRole('list', { name: 'Contas' });
  const folder = (name: string) => page.getByRole('list', { name: 'Pastas' }).getByRole('button', { name: new RegExp(`^${name}`, 'u') });
  const tool = (name: string) => page.getByRole('toolbar', { name: 'Ações da mensagem' }).getByRole('button', { name, exact: true });
  const refresh = () => page.getByRole('button', { name: 'Atualizar', exact: true }).click();

  await expect(row('Proposta de parceria')).toContainText(`eduardo@${domain}`, { timeout: 60_000 });
  await expect(row('Dúvida sobre o protocolo')).toContainText(`contato@${domain}`);
  await expect(accounts.getByRole('button')).toHaveCount(7);
  await accessible(page, 'messages');
  pass('the messages of every address are listed, each with its address (AC-001.1, AC-007.1)');

  await page.getByRole('searchbox', { name: 'Procurar mensagem' }).fill('parceria');
  await expect(messages.locator('li')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Procurar mensagem' }).fill('');
  await accounts.getByRole('button', { name: /dmarc@/u }).click();
  await expect(row('Proposta de parceria')).toHaveCount(0);
  await expect(row('Report domain')).toBeVisible();
  await accounts.getByRole('button', { name: /Todas as contas/u }).click();
  pass('a word of a subject and an account narrow the list (AC-002.1, AC-007.1)');

  const unread = accounts.getByRole('button', { name: /eduardo@/u });
  const before = Number((await unread.innerText()).match(/\d+\s*$/u)?.[0]);
  await row('Proposta de parceria').click();
  await expect(page.getByRole('heading', { name: 'Proposta de parceria' })).toBeVisible();
  await expect(unread).toContainText(String(before - 1), { timeout: 30_000 });
  await expect(page.getByText('proposta', { exact: true })).toBeVisible();
  await expect(page.locator('article img, article script')).toHaveCount(0);
  expect(outside).toEqual([]);
  pass('an open message is read, its marks show, and nothing of it loads or runs (AC-003.1, AC-009.1)');

  await tool('Arquivar').click();
  await expect(row('Proposta de parceria')).toHaveCount(0);
  await folder('Arquivo').click();
  await row('Proposta de parceria').click();
  await tool('Mover para a entrada').click();
  await folder('Entrada').click();
  await expect(row('Proposta de parceria')).toBeVisible();
  pass('a message goes to the archive and returns (AC-008.1)');

  await row('Dúvida sobre o protocolo').click();
  await tool('Responder').click();
  await page.getByRole('textbox', { name: 'Resposta' }).fill('resposta_do_ensaio');
  await page.getByRole('button', { name: 'Responder', exact: true }).last().click();
  await expect.poll(() => shell('journalctl -u postfix@- -o cat --no-pager | grep -c "to=<ana@example.test>" || true').trim()).toBe('1');
  expect(shell(`journalctl -u postfix@- -o cat --no-pager | grep "from=<contato@${domain}>" || true`)).toContain('nrcpt=1');
  pass('the reply leaves once, from the address that received, to the sender (AC-004.1)');

  const bytes = Buffer.from(Array.from({ length: 4096 }, (_, at) => at % 256));
  await page.getByRole('button', { name: 'Novo e-mail' }).click();
  await page.getByRole('textbox', { name: 'Para' }).fill('um@example.test, dois@example.test');
  await page.getByRole('textbox', { name: 'Assunto' }).fill('Com arquivo do ensaio');
  await page.getByRole('textbox', { name: 'Mensagem' }).fill('Vai o arquivo.');
  await page.locator('input[type=file]').setInputFiles({ name: 'dados.bin', mimeType: 'application/octet-stream', buffer: bytes });
  await accessible(page, 'compose');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect.poll(() => shell('journalctl -u postfix@- -o cat --no-pager | grep -cE "to=<(um|dois)@example.test>" || true').trim()).toBe('2');
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await folder('Enviados').click();
  await row('Com arquivo do ensaio').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /dados\.bin/u }).click(),
  ]);
  expect(Buffer.compare(await readFile(await download.path()), bytes)).toBe(0);
  pass('a new message goes to two addresses, stays in the sent folder, and its file is saved with the same bytes (AC-010.1, AC-014.1)');

  arrive('mal@example.test', `contato@${domain}`, [
    'From: mal@example.test', 'Subject: Hostil', 'Content-Type: text/html', '',
    '<p onclick="alert(1)" style="position:fixed">oi <a href="javascript:alert(2)">clique</a></p>',
    '<script>alert(3)</script><style>body{display:none}</style>',
  ]);
  await folder('Entrada').click();
  await refresh();
  await row('Hostil').click();
  await expect(page.locator('article').getByText('clique')).toBeVisible();
  await expect(page.locator('article [onclick], article [style], article script, article style, article a[href^="javascript" i]')).toHaveCount(0);
  pass('a script, a handler, a style, and a javascript link do not reach the page (AC-013.1)');

  await tool('Marcar como spam').click();
  await expect(row('Hostil')).toHaveCount(0);
  arrive('mal@example.test', `contato@${domain}`, ['From: mal@example.test', 'Subject: De novo', '', 'oi']);
  await refresh();
  await folder('Spam').click();
  await expect(row('De novo')).toBeVisible({ timeout: 30_000 });
  pass('the next message of a sender marked as spam goes to the spam folder (AC-012.1)');

  // eslint-disable-next-line no-restricted-syntax
  for (const to of [`ninguem@${domain}`, 'alguem@outro.example.test']) {
    expect(arrive('x@example.test', to, [])).toMatch(/^[45]\d\d/mu);
  }
  pass('a message to an address that is not named, or to another domain, is refused (AC-005.1)');

  await go('email?aba=contas');
  await page.getByRole('textbox', { name: 'Nome da conta' }).fill('ensaio');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('cell', { name: `ensaio@${domain}` })).toBeVisible();
  await accessible(page, 'accounts');
  await expect.poll(() => arrive('x@example.test', `ensaio@${domain}`, ['Subject: oi', '', 'oi']), { timeout: 30_000 }).toMatch(/^250/mu);
  await page.getByRole('row', { name: /ensaio@/u }).getByRole('button', { name: 'Remover' }).click();
  await page.getByRole('button', { name: 'Remover ensaio' }).click();
  await expect(page.getByRole('cell', { name: `ensaio@${domain}` })).toHaveCount(0);
  await expect.poll(() => arrive('x@example.test', `ensaio@${domain}`, []), { timeout: 30_000 }).toMatch(/^5\d\d/mu);
  pass('a new account receives, and refuses after its removal (AC-015.1)');

  await go('email?aba=servidor');
  const waiting = page.getByRole('row', { name: /carla@slow\.example\.test/u });
  await expect(waiting).toContainText('laboratory');
  // T-005: the server receives from outside.
  await expect(page.getByText(/Escutando na porta 25 e respondendo/u)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('cell', { name: 'master', exact: true })).toBeVisible();
  await accessible(page, 'server');
  await waiting.getByRole('button', { name: /Apagar da fila/u }).click();
  await expect(waiting).toHaveCount(0);
  pass('a message that waits is listed with its reason and can be removed, and the receiver is told (AC-016.1, FR-020)');

  await go('email?aba=protecao');
  const suspect = page.getByRole('row', { name: /203\.0\.113\.7(?!\d)/u });
  await expect(suspect).toContainText('Endereço que não existe');
  await expect(suspect).toContainText('6');
  await accessible(page, 'protection');
  await suspect.getByRole('button', { name: 'Fechar no firewall' }).click();
  await expect(suspect).toContainText('fechada');
  expect(server('nft', 'list', 'table', 'inet', 'xnurse_guard')).toContain('203.0.113.7');
  pass('a refused address is listed with the count and the reason, and one press closes it (AC-017.1)');

  await go('email?aba=indicadores');
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(15);
  await accessible(page, 'indicators');
  pass('each day shows its counts, and the same numbers are in words (AC-018.1, NFR-003)');

  await go('geral');
  await expect(page.getByRole('link', { name: /E-mails em 24 h/u })).toBeVisible({ timeout: 60_000 });
  pass('the overview shows the mail of the day (FR-019)');

  expect(problems).toEqual([]);
  expect(outside).toEqual([]);
  pass('the page had no error and asked nothing of a sender');
} finally {
  await browser.close();
}
