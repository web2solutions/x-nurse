import { createServer, type Server } from 'node:http';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ports } from './origins';
import { createOperator, operatorPassword } from './support';
import { db, totp } from './training-support';

// 002/FR-012, AC-012.1 (XNU-158): the hourly PTAX job fetches a new bulletin through the real
// POST /v1/jobs/exchange-rate route with the job secret; the current rate changes and the
// previous one stays in history with its date, a repeated bulletin hour writes nothing, and a
// source failure keeps the last rate and reads as a partial run on Rotinas. Real screen, real
// API, real Postgres; the PTAX endpoint is an in-process stub (PTAX_URL in playwright.config.ts),
// so no suite ever reaches the network.

const { api, backoffice } = origins;
const jobSecret = process.env.JOB_SECRET ?? '';

/** What the stub answers; the test rewrites it between job runs. */
const stub = {
  status: 200,
  body: { value: [] as object[] },
};

/** Serves the OData bulletins the API reads, on the port PTAX_URL points to. */
function startStub(): Promise<Server> {
  const server = createServer((_, response) => {
    response.writeHead(stub.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(stub.body));
  });
  return new Promise((resolve) => {
    server.listen(ports.ptaxStub, '127.0.0.1', () => resolve(server));
  });
}

/** One PTAX bulletin `hoursFromNow` ahead, stamped in Brasília time (UTC-03:00, no DST). */
function bulletin(hoursFromNow: number, value: number) {
  const at = new Date(Date.now() + hoursFromNow * 3_600_000);
  const brt = new Date(at.getTime() - 3 * 3_600_000);
  const pad = (part: number) => String(part).padStart(2, '0');
  return {
    at,
    body: {
      cotacaoCompra: value - 0.01,
      cotacaoVenda: value,
      dataHoraCotacao: `${brt.getUTCFullYear()}-${pad(brt.getUTCMonth() + 1)}-${pad(brt.getUTCDate())}`
        + ` ${pad(brt.getUTCHours())}:${pad(brt.getUTCMinutes())}:00.0`,
    },
  };
}

/** The UTC hour start the job records for a bulletin (the bulletin time truncated). */
function hourOf(at: Date): string {
  const start = new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);
  return `${start.toISOString().slice(0, 16).replace('T', ' ')}:00+00`;
}

async function runJob(request: APIRequestContext): Promise<{ affected: number; failures: number }> {
  const answer = await request.post(`${api}/v1/jobs/exchange-rate`, {
    headers: { authorization: `Bearer ${jobSecret}` },
  });
  expect(answer.status(), await answer.text()).toBe(200);
  return answer.json() as Promise<{ affected: number; failures: number }>;
}

async function automaticRows(): Promise<{ hour: string; rate: string }[]> {
  const client = await db();
  try {
    const found = await client.query<{ hour: string; rate: string }>(
      `SELECT effective_hour::text AS hour, rate::text AS rate
         FROM exchange_rates WHERE source = 'automatic' ORDER BY effective_hour`,
    );
    return found.rows;
  } finally {
    await client.end();
  }
}

async function signInSuperAdmin(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  // A super admin enrolls the second factor at first sign-in (003/FR-002).
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test('AC-012.1 the hourly PTAX job changes the current rate, keeps history with dates, and a source failure keeps the last rate', async ({ page, request }) => {
  test.setTimeout(180_000);
  const server = await startStub();
  // Rows and runs persist in the shared e2e database across suite runs; only this spec writes
  // automatic rates. The bulletins are dated ahead of now so the "next hour" case is provable,
  // which would leave a future-dated automatic row that outranks any manual rate a later spec
  // registers (operations.spec.ts). Clean the table on the way in and on the way out.
  const wipe = async () => {
    const client = await db();
    try {
      await client.query("DELETE FROM exchange_rates WHERE source = 'automatic'");
    } finally {
      await client.end();
    }
  };
  await wipe();
  try {
    // The job route authorizes the job secret only, never a member or operator token.
    const refused = await request.post(`${api}/v1/jobs/exchange-rate`, {
      headers: { authorization: 'Bearer not-the-job-secret' },
    });
    expect(refused.status()).toBe(401);

    const first = bulletin(2, 5.4321);
    const second = bulletin(3, 5.4444);
    stub.body = { value: [first.body] };

    await expect(runJob(request)).resolves.toEqual({ affected: 1, failures: 0 });
    await expect(automaticRows()).resolves.toEqual([
      { hour: hourOf(first.at), rate: '5.432100' },
    ]);

    // The screen the operator reads: the new rate is in use, marked automatic.
    await signInSuperAdmin(page, createOperator('super admin'));
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await nav.getByRole('link', { name: 'Câmbio' }).click();
    await expect(page.getByTestId('rate-current')).toContainText('5,4321');
    await expect(page.getByTestId('rate-current')).toContainText('Automática');

    // A second bulletin of the same hour writes nothing: one automatic row per hour. The same
    // bulletin with a changed rate: the write decision rides the bulletin hour alone.
    stub.body = { value: [{ ...first.body, cotacaoVenda: 5.44, cotacaoCompra: 5.43 }] };
    await expect(runJob(request)).resolves.toEqual({ affected: 0, failures: 0 });

    // The next hour: a new row, and the previous one stays in history with its date.
    stub.body = { value: [second.body] };
    await expect(runJob(request)).resolves.toEqual({ affected: 1, failures: 0 });
    await expect(automaticRows()).resolves.toEqual([
      { hour: hourOf(first.at), rate: '5.432100' },
      { hour: hourOf(second.at), rate: '5.444400' },
    ]);

    // The history the screen shows carries both rows with their hours. Another spec may
    // legitimately leave a manual row in the shared database (its reason can even read
    // "automática"), so count only the rows whose source badge is exactly "Automática"; the
    // exact database content is proven by automaticRows above. Pages load on mount, so leave
    // and come back (the session lives in memory only).
    await nav.getByRole('link', { name: 'Rotinas' }).click();
    await nav.getByRole('link', { name: 'Câmbio' }).click();
    await expect(page.getByTestId('rate-current')).toContainText('5,4444');
    await expect(page.getByTestId('rates-history')).toContainText('5,4321');
    await expect(page.getByTestId('rates-history')).toContainText('5,4444');
    await expect(
      page.getByTestId('rates-history').locator('tbody tr')
        .filter({ has: page.getByText('Automática', { exact: true }) }),
    ).toHaveCount(2);

    // The source fails: the last rate and its rows stay, and Rotinas reads the hour as partial.
    stub.status = 503;
    await expect(runJob(request)).resolves.toEqual({ affected: 0, failures: 1 });
    await expect(automaticRows()).resolves.toHaveLength(2);
    await nav.getByRole('link', { name: 'Rotinas' }).click();
    const job = page.getByTestId('job-exchange-rate');
    await expect(job).toContainText('Câmbio USD-BRL (PTAX, hora)');
    await expect(job.locator('[data-testid^="run-"]').first()).toContainText('Parcial');
  } finally {
    server.close();
    await wipe();
  }
});
