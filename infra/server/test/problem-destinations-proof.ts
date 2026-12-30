import { expect, type Locator, type Page } from '@playwright/test';

type Server = (...command: string[]) => string;
const patient = { timeout: 90_000 };
const bun = '/opt/xnurse/bun/current/bun';

/** 040/T-019: real Problems producers open their own retained evidence. */
export default class ProblemDestinationsProof {
  static async #problems(page: Page): Promise<void> {
    await page.evaluate(() => { window.location.hash = 'problemas'; });
    await expect(page.getByRole('heading', { level: 1, name: 'Problemas', exact: true }))
      .toBeVisible();
  }

  /** Chooses one problem in the list. The link to its evidence is in the detail beside it. */
  static async #choose(page: Page, words: RegExp): Promise<Locator> {
    const row = page.getByRole('list', { name: 'Lista de problemas' }).getByRole('listitem')
      .filter({ hasText: words });
    await expect(row).toHaveCount(1, patient);
    const button = row.getByRole('button');
    await button.click();
    // The detail beside the list changes with the address.
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    return page.locator('main').getByRole('link', { name: 'Ver onde acontece' });
  }

  static #params(page: Page): URLSearchParams {
    return new URLSearchParams(new URL(page.url()).hash.split('?')[1]);
  }

  static async #journey(page: Page, check: () => Promise<void>): Promise<void> {
    await expect(page.locator('.investigation-veil.summary')).toBeVisible();
    await check();
    const summary = page.url();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Investigar em tela completa', exact: true }).click();
    await expect(page.locator('.investigation-veil.full')).toBeVisible();
    const full = page.url();
    const expected = new URL(summary);
    const params = new URLSearchParams(expected.hash.split('?')[1]);
    params.set('visao', 'full');
    expected.hash = `${expected.hash.split('?')[0]}?${params}`;
    await expect(page).toHaveURL(expected.href);
    await check();
    await page.goBack();
    await expect(page).toHaveURL(summary);
    await expect(page.locator('.investigation-veil.summary')).toBeVisible();
    await check();
    await page.goForward();
    await expect(page).toHaveURL(full);
    await page.reload();
    await expect(page).toHaveURL(full);
    await expect(page.locator('.investigation-veil.full')).toBeVisible();
    await check();
    await dialog.getByRole('button', { name: 'Voltar ao resumo', exact: true }).click();
    await expect(page).toHaveURL(summary);
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#conteudo h1')).toBeFocused();
  }

  static async query(page: Page, server: Server, id: string, marker: string): Promise<void> {
    expect(id).toMatch(/^-?\d{1,20}$/u);
    expect(marker).toMatch(/^panel_problem_[a-f0-9]{32}$/u);
    const sql = `SELECT count(*) FROM pg_stat_statements s JOIN pg_roles r ON r.oid = s.userid
      JOIN pg_database d ON d.oid = s.dbid
      WHERE r.rolname = 'lab_product' AND d.datname = 'xnurse' AND s.queryid = ${id}
      AND s.query LIKE '%${marker}%'`;
    expect(server(
      'bash',
      '-c',
      `cd / && runuser -u postgres -- psql -qtAX -d postgres -v ON_ERROR_STOP=1 -c "${sql}"`,
    )
      .trim()).toBe('1');
    await ProblemDestinationsProof.#problems(page);
    const link = await ProblemDestinationsProof.#choose(page, /lab_people/u);
    const href = await link.getAttribute('href');
    expect(new URLSearchParams(href!.split('?')[1]).get('id')).toBe(id);
    await link.click();
    const detail = page.getByRole('article', { name: 'Lê lab_people', exact: true });
    const check = async () => {
      expect(ProblemDestinationsProof.#params(page).get('id')).toBe(id);
      expect(ProblemDestinationsProof.#params(page).get('evidencia')).toBe('query');
      await expect(detail).toContainText('Como corrigir', patient);
      await expect(detail.locator('pre')).toContainText('FROM lab_people');
      await expect(detail).not.toContainText('ana@example.test');
      // 040/FR-026: the list beside it shows which one is open.
      await expect(page.getByRole('region', { name: 'Consultas lentas', exact: true })
        .locator('button[aria-current="true"]')).toContainText('lab_people');
    };
    await check();
    const address = page.url();
    await page.reload();
    await expect(page).toHaveURL(address);
    await check();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Problemas', exact: true })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(address);
    await check();
    await page.evaluate(() => { window.location.hash = 'postgresql'; });
    await expect(page.getByRole('heading', { level: 1, name: 'PostgreSQL', exact: true }))
      .toBeVisible();
  }

  static async requests(page: Page, server: Server, code: string): Promise<void> {
    expect(code).toMatch(/^[a-z0-9-]{1,100}$/u);
    // The two existing trace captures need one more real failure to meet the producer's threshold.
    expect(server(
      'curl',
      '-sk',
      '-o',
      '/dev/null',
      '-w',
      '%{http_code}',
      '--resolve',
      'api.x-coach.app:443:127.0.0.1',
      'https://api.x-coach.app/v1/broken',
    )).toBe('500');
    await ProblemDestinationsProof.#problems(page);
    const failed = /api\.x-coach\.app\/v1\/broken falhou /u;
    const link = await ProblemDestinationsProof.#choose(page, failed);
    await expect(link).toHaveAttribute('href', /^#acessos\?.*evidencia=requests/u);
    await link.click();
    const list = page.url();
    const params = ProblemDestinationsProof.#params(page);
    expect(params.get('host')).toBe('api.x-coach.app');
    expect(params.get('path')).toBe('/v1/broken');
    expect(params.get('causa')).toBe('failed');
    const from = Number(params.get('de'));
    const to = Number(params.get('ate'));
    expect(Number.isSafeInteger(from) && from > 0).toBe(true);
    expect(Number.isSafeInteger(to) && to > from).toBe(true);
    const reading = server(bun, '-e', `
      import { Database } from 'bun:sqlite';
      const db = new Database('/var/lib/xnurse-panel-agent/panel.db', { readonly: true });
      const rows = db.query(\`SELECT id, at, code FROM request
        WHERE host = 'api.x-coach.app' AND path = '/v1/broken' AND cause = 'failed'
        AND at >= ? AND at < ? ORDER BY at DESC, id DESC\`).all(Number(Bun.argv[1]), Number(Bun.argv[2]));
      console.log(JSON.stringify(rows)); db.close();`, String(from), String(to));
    const rows = JSON.parse(reading) as { id: number; at: number; code: string }[];
    const index = rows.findIndex((row) => row.code === code);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(100);
    const own = rows[index];
    if (!own) throw new Error('The generated request must belong to the emitted Problems interval.');
    expect(own.at).toBeGreaterThanOrEqual(from);
    expect(own.at).toBeLessThan(to);
    const requests = page.getByRole('region', { name: 'Pedidos', exact: true });
    const total = `${rows.length.toLocaleString('pt-BR')} ${rows.length === 1 ? 'pedido' : 'pedidos'}`;
    const counted = page.getByText(`Página 1 · ${total}`, { exact: true });
    await expect(counted).toBeVisible(patient);
    const visible = requests.locator('tbody tr');
    await expect(visible).toHaveCount(Math.min(rows.length, 100));
    await visible.nth(index).getByRole('button', { name: 'GET /v1/broken', exact: true }).click();
    expect(ProblemDestinationsProof.#params(page).get('id')).toBe(String(own.id));
    await ProblemDestinationsProof.#journey(page, async () => {
      const current = ProblemDestinationsProof.#params(page);
      expect(current.get('id')).toBe(String(own.id));
      ['host', 'path', 'causa', 'de', 'ate'].forEach((key) => {
        expect(current.get(key)).toBe(params.get(key));
      });
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { name: 'GET /v1/broken', exact: true }))
        .toBeVisible(patient);
      await expect(dialog).toContainText('api.x-coach.app');
      await expect(dialog.locator('h3 code'))
        .toHaveText(code, patient);
      await expect(dialog).toContainText('falhou: 57014', patient);
    });
    const closed = new URL(list);
    const kept = new URLSearchParams(closed.hash.split('?')[1]);
    kept.delete('evidencia'); kept.delete('visao'); kept.set('aba', 'pedidos');
    closed.hash = `#acessos?${kept}`;
    await expect(page).toHaveURL(closed.href);
    await expect(counted).toBeVisible(patient);
    await ProblemDestinationsProof.#problems(page);
    await ProblemDestinationsProof.#choose(page, failed);
    await page.evaluate(() => { window.location.hash = 'acessos'; });
  }

  static async job(page: Page, server: Server): Promise<void> {
    const name = `panel-${crypto.randomUUID()}`;
    const unit = `xnurse-job@${name}.service`;
    await ProblemDestinationsProof.#problems(page);
    const failed = new RegExp(`A tarefa ${name} falhou\\.`, 'u');
    const failures: unknown[] = [];
    let createdConfig = false;
    try {
      // The panel lab supplies api.env directly; prepare the normal private job credential too.
      const config = server('bash', '-c', `set -e
        if [ -s /etc/xnurse/jobs.curl ]; then printf existing; exit 0; fi
        test ! -e /etc/xnurse/jobs.curl
        jobProofSecret="$(sed -n 's/^JOB_SECRET=//p' /etc/xnurse/api.env)"
        test -n "$jobProofSecret"
        trap 'rm -f -- /etc/xnurse/jobs.curl' EXIT
        install -m 640 -g xnurse-jobs /dev/null /etc/xnurse/jobs.curl
        printf 'header = "authorization: Bearer %s"\\n' "$jobProofSecret" > /etc/xnurse/jobs.curl
        printf created
        trap - EXIT`).trim();
      createdConfig = config === 'created';
      expect(['created', 'existing']).toContain(config);
      // The installed template makes a real POST; the laboratory API refuses it with HTTP 405.
      expect(server(
        'bash',
        '-c',
        'if systemctl start "$1"; then exit 1; fi; systemctl show "$1" --property=Result --value',
        'panel-job-proof',
        unit,
      ).trim()).toBe('exit-code');
      expect(server('systemctl', 'show', unit, '--property=ExecMainStatus', '--value').trim())
        .toBe('22');
      const link = await ProblemDestinationsProof.#choose(page, failed);
      await expect(link).toHaveAttribute('href', /^#servidor\?.*evidencia=job/u);
      await link.click();
      await ProblemDestinationsProof.#journey(page, async () => {
        const current = ProblemDestinationsProof.#params(page);
        expect(current.get('evidencia')).toBe('job');
        expect(current.get('tarefa')).toBe(name);
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
        // The log of this job only, with what the refused request wrote.
        await expect(dialog.getByRole('log', { name: 'Log de Tarefas', exact: true }))
          .toContainText('405', patient);
      });
      await ProblemDestinationsProof.#problems(page);
      await ProblemDestinationsProof.#choose(page, failed);
    } catch (error) {
      failures.push(error);
    } finally {
      try {
        server(
          'bash',
          '-c',
          `set -e
            state="$(systemctl show "$1" --property=LoadState --value)" || [ "$state" = not-found ]
            case "$state" in
              loaded) systemctl reset-failed "$1" ;;
              not-found) : ;;
              *) printf 'Unexpected owned-unit load state: %s\\n' "$state" >&2; exit 1 ;;
            esac`,
          'panel-job-cleanup',
          unit,
        );
      } catch (error) { failures.push(error); }
      if (createdConfig) {
        try { server('rm', '--', '/etc/xnurse/jobs.curl'); } catch (error) { failures.push(error); }
      }
    }
    if (failures.length) throw new AggregateError(failures, 'The real job destination proof or its cleanup failed.');
  }
}
