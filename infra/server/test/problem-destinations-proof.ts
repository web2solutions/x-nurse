import { expect, type Page } from '@playwright/test';

type Server = (...command: string[]) => string;
const patient = { timeout: 90_000 };
const bun = '/opt/xnurse/bun/current/bun';

/** 040/T-019: real Problems producers open their own retained evidence. */
export default class ProblemDestinationsProof {
  static async #problems(page: Page): Promise<void> {
    await page.evaluate(() => { window.location.hash = 'problemas?dias=180'; });
    await expect(page.getByRole('heading', { level: 1, name: 'Problemas', exact: true }))
      .toBeVisible();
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
    const link = page.locator(`.problems a.more[href^="#postgresql?evidencia=query&id=${id}&"]`);
    await expect(link).toHaveCount(1, patient);
    await link.click();
    expect(ProblemDestinationsProof.#params(page).get('id')).toBe(id);
    expect(ProblemDestinationsProof.#params(page).get('evidencia')).toBe('query');
    await ProblemDestinationsProof.#journey(page, async () => {
      expect(ProblemDestinationsProof.#params(page).get('id')).toBe(id);
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { name: 'Lê lab_people', exact: true }))
        .toBeVisible(patient);
      await expect(dialog).toContainText('Como corrigir');
      const statement = dialog.locator('details');
      if ((await statement.getAttribute('open')) === null) {
        await statement.getByText('Ver a consulta', { exact: true }).click();
      }
      await expect(statement.locator('pre')).toContainText('FROM lab_people');
      await expect(dialog).not.toContainText('ana@example.test');
    });
    await ProblemDestinationsProof.#problems(page);
    await expect(link).toHaveCount(1, patient);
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
    const problem = page.locator('.problems > li').filter({
      has: page.getByRole('heading', {
        level: 3, name: /^api\.x-coach\.app\/v1\/broken falhou /u,
      }),
    });
    const link = problem.locator('a.more[href^="#acessos?evidencia=requests&"]');
    await expect(link).toHaveCount(1, patient);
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
    await expect(requests.getByText(total, { exact: true })).toBeVisible(patient);
    const visible = requests.locator('table.requests tbody tr');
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
      await expect(dialog.getByRole('region', { name: 'Passo a passo' }).locator('h3 code'))
        .toHaveText(code, patient);
      await expect(dialog).toContainText('falhou: 57014', patient);
    });
    const closed = new URL(list);
    const kept = new URLSearchParams(closed.hash.split('?')[1]);
    kept.delete('evidencia'); kept.delete('visao');
    closed.hash = `#acessos?${kept}`;
    await expect(page).toHaveURL(closed.href);
    await expect(requests.getByText(total, { exact: true })).toBeVisible(patient);
    await ProblemDestinationsProof.#problems(page);
    await expect(problem).toHaveCount(1, patient);
    await page.evaluate(() => { window.location.hash = 'acessos'; });
  }

  static async job(page: Page, server: Server): Promise<void> {
    const name = `panel-${crypto.randomUUID()}`;
    const unit = `xnurse-job@${name}.service`;
    await ProblemDestinationsProof.#problems(page);
    const problem = page.locator('.problems > li').filter({
      has: page.getByRole('heading', { level: 3, name: `A tarefa ${name} falhou.`, exact: true }),
    });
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
      const link = problem.locator('a.more[href^="#logs?evidencia=log&"]');
      await expect(link).toHaveCount(1, patient);
      await link.click();
      const params = ProblemDestinationsProof.#params(page);
      expect(params.get('fonte')).toBe('jobs');
      expect(params.get('busca')).toBe(name);
      const at = Number(params.get('instante'));
      expect(Number.isSafeInteger(at) && at > 0).toBe(true);
      await ProblemDestinationsProof.#journey(page, async () => {
        const current = ProblemDestinationsProof.#params(page);
        expect(current.get('fonte')).toBe('jobs');
        expect(current.get('busca')).toBe(name);
        expect(current.get('instante')).toBe(String(at));
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('heading', { name: 'Log de Tarefas', exact: true }))
          .toBeVisible();
        await expect(dialog.getByLabel('Procurar no log')).toHaveValue(name);
        await expect(dialog.getByRole('log', { name: 'Log de Tarefas', exact: true }))
          .toContainText(name, patient);
        const exported = await dialog.getByRole('link', { name: 'Baixar histórico completo', exact: true })
          .getAttribute('href');
        if (!exported) throw new Error('The job log must retain its export context.');
        const scope = new URL(exported, page.url()).searchParams;
        expect(scope.get('source')).toBe('jobs');
        expect(scope.get('find')).toBe(name);
        expect(scope.get('from')).toBe(String(Math.max(0, at - 30_000)));
        expect(scope.get('to')).toBe(String(at + 30_000));
      });
      await ProblemDestinationsProof.#problems(page);
      await expect(problem).toHaveCount(1, patient);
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
