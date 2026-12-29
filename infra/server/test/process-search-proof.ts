import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { ProcessRow } from '../panel/processes.ts';

type Server = (...command: string[]) => string;
type Reading = { changed?: { table?: { value: ProcessRow[] } } };
const patient = { timeout: 15_000 };

/** 040/FR-005: a real exec retains PID/start while its searchable, redacted command changes. */
export default class ProcessSearchProof {
  static #table(server: Server): ProcessRow[] {
    const answer = JSON.parse(server(
      '/usr/bin/curl',
      '--fail',
      '--silent',
      '--show-error',
      '--unix-socket',
      '/run/xnurse-panel/agent.sock',
      '-X',
      'POST',
      '-d',
      JSON.stringify({ follow: ['table'], seen: {} }),
      'http://agent/read',
    )) as Reading;
    return answer.changed?.table?.value ?? [];
  }

  static async run(page: Page, server: Server): Promise<void> {
    const former = new URL(page.url()).hash;
    const marker = `example-${randomUUID().slice(0, 8)}`;
    const secret = `synthetic-${randomUUID()}`;
    const environment = `environment-${randomUUID()}`;
    const stem = `/tmp/panel-exec-${randomUUID()}`;
    const script = `${stem}.sh`;
    const gate = `${stem}.fifo`;
    const source = `#!/bin/bash\nread -r trigger < ${gate}\nexec -a "${marker} --password=${secret}" sleep 300\n`;
    let pid = 0;
    let previousSearch = '';
    try {
      await page.evaluate(() => { window.location.hash = 'servidor?aba=processos'; });
      const search = page.getByLabel('Procurar processo', { exact: true });
      await expect(search).toBeVisible();
      previousSearch = await search.inputValue();
      server('mkfifo', gate);
      server('bash', '-c', 'umask 077; printf "%s" "$1" > "$2"', 'fixture', source, script);
      pid = Number(server(
        'bash',
        '-c',
        'EXAMPLE_KEY="$1" nohup bash "$2" >/dev/null 2>&1 </dev/null & printf "%s" "$!"',
        'fixture',
        environment,
        script,
      ).trim());
      expect(Number.isSafeInteger(pid) && pid > 0).toBe(true);
      let before: ProcessRow | undefined;
      await expect.poll(() => {
        before = ProcessSearchProof.#table(server).find((row) => row.pid === pid);
        return before?.name === 'bash' && before.command.includes(script);
      }, patient).toBe(true);
      // The gate makes the pre-exec observation deterministic; no sleeps or whole-test retry.
      server('bash', '-c', 'printf go > "$1"', 'fixture', gate);
      await expect.poll(() => server('cat', `/proc/${pid}/comm`).trim(), patient).toBe('sleep');
      let after: ProcessRow | undefined;
      await expect.poll(() => {
        after = ProcessSearchProof.#table(server).find((row) => row.pid === pid);
        return after?.name === 'sleep';
      }, patient).toBe(true);
      expect(after?.startedAt).toBe(before?.startedAt);
      expect(after?.command.includes(marker)).toBe(true);
      expect(after?.command.includes(secret)).toBe(false);
      expect(after?.command.includes('[hidden]')).toBe(true);
      await search.fill(marker);
      const row = page.getByRole('region', { name: 'Processos', exact: true }).locator('tbody tr').filter({ hasText: String(pid) });
      await expect(row).toHaveCount(1, patient);
      await row.getByRole('button', { name: 'sleep', exact: true }).click();
      const dialog = page.getByRole('dialog');
      // Failed privacy assertions report booleans, never the page or command contents.
      await expect.poll(async () => {
        const text = await dialog.textContent();
        return text?.includes(marker) === true && text.includes('[hidden]');
      }, patient).toBe(true);
      const content = await page.content();
      expect(content.includes(secret)).toBe(false);
      expect(content.includes(environment)).toBe(false);
      await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
      await search.fill(previousSearch);
      process.stdout.write('ok: 040/FR-005 real exec retained PID/start; fresh API command, UI process search/detail and secret/environment redaction passed\n');
    } finally {
      if (pid > 0) {
        try {
          const command = server('cat', `/proc/${pid}/cmdline`);
          // A dead fixture PID must never cause the test to signal a replacement process.
          if (command.includes(script) || command.startsWith(marker)) {
            server('kill', '-TERM', String(pid));
          }
        } catch { /* The fixture may already have exited. */ }
      }
      server('rm', '-f', script, gate);
      await page.evaluate((hash) => { window.location.hash = hash; }, former);
    }
  }
}
