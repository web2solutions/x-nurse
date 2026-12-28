import { randomUUID } from 'node:crypto';
import {
  expect, request as playwrightRequest, test, type Page,
} from '@playwright/test';
import { confirmationLink, expectSecurityAlert } from './support';
import { origins } from './origins';
import { db, memberPassword, signUpMember } from './training-support';

const { api } = origins;

// 018/AC-001.1, AC-002.1, AC-002.2, AC-003.1 (001/AC-048.1, 002/FR-029, FR-030): the account
// settings screen lists the person's sessions, ends one or all after the current password,
// and an ended device must sign in again. Real screen, real API, real Postgres.

const phoneAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) '
  + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel(/^(E-mail|Email)$/u).fill(email);
  await page.getByLabel(/^(Senha|Password)$/u).fill(password);
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/u }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  // 018 assertions name the English security copy; 032 defaults the shell to Portuguese.
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
}

async function confirmEnd(page: Page, password: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Confirm password' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Current password').fill(password);
  await dialog.getByRole('button', { name: 'End', exact: true }).click();
}

test('the account screen lists sessions and ends one or all after the password', async ({
  page, request, browser,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();

  await signIn(page, email, password);

  const phone = await browser.newContext({ userAgent: phoneAgent });
  const phonePage = await phone.newPage();
  await signIn(phonePage, email, password);

  // AC-001.1: both sessions appear, with a device description and last use, and this one
  // is marked current.
  await page.goto('/configuracoes');
  await expect(page.getByRole('heading', { name: 'Security' })).toBeVisible();
  await expect(page.getByText('iPhone · Safari')).toBeVisible();
  await expect(page.getByText('This session')).toBeVisible();
  await expect(page.getByText(/Last used/u)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'End iPhone · Safari' })).toBeVisible();

  // AC-002.2: a wrong password ends nothing and the dialog shows the error.
  await page.getByRole('button', { name: 'End iPhone · Safari' }).click();
  await confirmEnd(page, 'senha atual errada de proposito');
  await expect(page.getByRole('dialog', { name: 'Confirm password' }).getByRole('alert'))
    .toContainText('The current password is incorrect.');
  await page.getByRole('dialog', { name: 'Confirm password' })
    .getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('iPhone · Safari')).toBeVisible();
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/hoje$/u);

  // AC-002.1: the correct password ends the phone session, and the phone must sign in again.
  await page.getByRole('button', { name: 'End iPhone · Safari' }).click();
  await confirmEnd(page, password);
  await expect(page.getByText('iPhone · Safari')).toHaveCount(0);
  await expect(page.getByText('This session')).toBeVisible();
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/entrar$/u);
  await phone.close();

  // AC-003.1: ending every session signs this device out too.
  await page.getByRole('button', { name: 'End all sessions' }).click();
  await confirmEnd(page, password);
  await expect(page).toHaveURL(/\/entrar/u);
  await page.goto('/configuracoes');
  await expect(page).toHaveURL(/\/entrar/u);
  await page.getByLabel(/^(E-mail|Email)$/u).fill(email);
  await page.getByLabel(/^(Senha|Password)$/u).fill(password);
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/u }).click();
  await expect(page).not.toHaveURL(/\/entrar/u);
});

test('XNU-260 end-all during renewal leaves both devices signed out', async ({
  page, request, browser,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await signIn(page, email, password);

  const phone = await browser.newContext({ userAgent: phoneAgent });
  const phonePage = await phone.newPage();
  await signIn(phonePage, email, password);
  await page.goto('/configuracoes');
  await expect(page.getByText('iPhone · Safari')).toBeVisible();
  await expect(page.getByText('This session')).toBeVisible();

  const client = await db();
  try {
    await client.query('BEGIN');
    const account = await client.query(
      'SELECT id FROM accounts WHERE email = $1',
      [email],
    );
    const accountId = (account.rows[0] as { id: string } | undefined)?.id;
    if (!accountId) throw new Error('expected the signed-in account');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [accountId]);

    const renewStarted = phonePage.waitForRequest((call) => (
      call.url().includes('/v1/app/auth/renew')
    ));
    const renewResponse = phonePage.waitForResponse((response) => (
      response.url().includes('/v1/app/auth/renew')
    ));
    const renewing = phonePage.reload();
    await renewStarted;
    let renewFinished = false;
    renewResponse.then(() => {
      renewFinished = true;
    }).catch(() => {
      renewFinished = true;
    });
    await expect.poll(async () => {
      const waiting = await client.query(
        `SELECT count(*)::int AS n
           FROM pg_locks l
           JOIN pg_stat_activity a ON a.pid = l.pid
          WHERE l.locktype = 'advisory'
            AND NOT l.granted
            AND a.datname = current_database()`,
      );
      return (waiting.rows[0] as { n: number } | undefined)?.n ?? 0;
    }).toBeGreaterThanOrEqual(1);
    expect(renewFinished).toBe(false);

    await page.getByRole('button', { name: 'End all sessions' }).click();
    const ending = page.waitForRequest((call) => (
      call.url().includes('/v1/app/auth/sessions/end-all')
    ));
    const ended = page.waitForResponse((response) => (
      response.url().includes('/v1/app/auth/sessions/end-all')
    ));
    await confirmEnd(page, password);
    await ending;
    let endFinished = false;
    ended.then(() => {
      endFinished = true;
    }).catch(() => {
      endFinished = true;
    });
    await expect.poll(async () => {
      const waiting = await client.query(
        `SELECT count(*)::int AS n
           FROM pg_locks l
           JOIN pg_stat_activity a ON a.pid = l.pid
          WHERE l.locktype = 'advisory'
            AND NOT l.granted
            AND a.datname = current_database()`,
      );
      return (waiting.rows[0] as { n: number } | undefined)?.n ?? 0;
    }).toBeGreaterThanOrEqual(2);
    expect(renewFinished).toBe(false);
    expect(endFinished).toBe(false);
    await client.query('COMMIT');
    await renewResponse;
    await ended;
    await renewing;
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
  await expect(page).toHaveURL(/\/entrar/u);
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/entrar/u);
  await phonePage.goto('/configuracoes');
  await expect(phonePage).toHaveURL(/\/entrar/u);
  await phone.close();

  await signIn(page, email, password);
  await page.goto('/configuracoes');
  await expect(page.getByText('This session')).toBeVisible();
});

test('XNU-284 ending a replaced listed session clears the current cookies', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await signIn(page, email, password);
  await page.goto('/configuracoes');
  await expect(page.getByText('This session')).toBeVisible();

  const marker = async () => {
    const csrf = (await page.context().cookies()).find((cookie) => cookie.name === '__Host-xn_csrf');
    if (!csrf) throw new Error('expected the CSRF marker');
    return csrf.value;
  };
  const firstRenew = await page.request.post(`${api}/v1/app/auth/renew`, {
    headers: { 'x-csrf-token': await marker() },
    data: {},
  });
  expect(firstRenew.status()).toBe(200);
  const firstBody = await firstRenew.json() as { accessToken: string };
  const listed = await page.request.get(`${api}/v1/app/auth/sessions`, {
    headers: { authorization: `Bearer ${firstBody.accessToken}` },
  });
  expect(listed.status()).toBe(200);
  const currentId = ((await listed.json()) as { sessions: { id: string; current: boolean }[] })
    .sessions.find((row) => row.current)?.id;
  if (!currentId) throw new Error('expected the listed current session');

  const renewed = await page.request.post(`${api}/v1/app/auth/renew`, {
    headers: { 'x-csrf-token': await marker() },
    data: {},
  });
  expect(renewed.status()).toBe(200);
  const renewedBody = await renewed.json() as { accessToken: string; csrfToken: string };
  const ended = await page.request.post(`${api}/v1/app/auth/sessions/${currentId}/end`, {
    headers: {
      authorization: `Bearer ${renewedBody.accessToken}`,
      'x-csrf-token': renewedBody.csrfToken,
    },
    data: { password },
  });
  expect(ended.status()).toBe(204);
  await page.goto('/configuracoes');
  await expect(page).toHaveURL(/\/entrar/u);
});

test('XNU-260 real Postgres serializes both renewal and revocation lock orders', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';
  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();

  const client = await db();
  const lockWaiters = async () => {
    const waiting = await client.query(
      `SELECT count(*)::int AS n
         FROM pg_locks l
         JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE l.locktype = 'advisory'
          AND NOT l.granted
          AND a.datname = current_database()`,
    );
    return (waiting.rows[0] as { n: number } | undefined)?.n ?? 0;
  };
  const pending = async (work: Promise<unknown>, waiters: number) => {
    let settled = false;
    work.then(() => {
      settled = true;
    }, () => {
      settled = true;
    });
    await expect.poll(lockWaiters).toBeGreaterThanOrEqual(waiters);
    expect(settled).toBe(false);
  };
  const signedIn = async () => {
    const context = await playwrightRequest.newContext();
    const signed = await context.post(`${api}/v1/app/auth/sign-in`, {
      data: { email, password },
    });
    expect(signed.status()).toBe(200);
    const body = await signed.json() as { accessToken: string; csrfToken: string };
    return { context, ...body };
  };
  const accountId = async () => {
    const rows = await client.query('SELECT id FROM accounts WHERE email = $1', [email]);
    const id = (rows.rows[0] as { id: string } | undefined)?.id;
    if (!id) throw new Error('expected the signed-in account');
    return id;
  };
  const live = async () => {
    const rows = await client.query(
      `SELECT count(*)::int AS n FROM sessions s
         JOIN accounts a ON a.id = s.account_id
        WHERE a.email = $1 AND s.replaced_at IS NULL AND s.revoked_at IS NULL`,
      [email],
    );
    return (rows.rows[0] as { n: number }).n;
  };
  const overlap = async (
    first: () => Promise<unknown>,
    second: () => Promise<unknown>,
  ) => {
    const id = await accountId();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [id]);
    const firstRun = first();
    await pending(firstRun, 1);
    const secondRun = second();
    await pending(secondRun, 2);
    await client.query('COMMIT');
    await Promise.all([firstRun, secondRun]);
  };

  try {
    const renewFirst = await signedIn();
    const endFirstActor = await signedIn();
    const listed = await endFirstActor.context.get(`${api}/v1/app/auth/sessions`, {
      headers: { authorization: `Bearer ${endFirstActor.accessToken}` },
    });
    const sessions = await listed.json() as { sessions: { id: string; current: boolean }[] };
    const renewTarget = sessions.sessions.find((row) => !row.current);
    if (!renewTarget) throw new Error('expected the other session');
    await overlap(
      () => renewFirst.context.post(`${api}/v1/app/auth/renew`, {
        headers: { 'x-csrf-token': renewFirst.csrfToken },
        data: {},
      }),
      () => endFirstActor.context.post(
        `${api}/v1/app/auth/sessions/${renewTarget.id}/end`,
        {
          headers: {
            authorization: `Bearer ${endFirstActor.accessToken}`,
            'x-csrf-token': endFirstActor.csrfToken,
          },
          data: { password },
        },
      ),
    );
    const endedFamily = await client.query(
      `SELECT count(*)::int AS n FROM sessions
        WHERE family_id = (SELECT family_id FROM sessions WHERE id = $1)
          AND replaced_at IS NULL AND revoked_at IS NULL`,
      [renewTarget.id],
    );
    expect((endedFamily.rows[0] as { n: number }).n).toBe(0);

    const revokeFirst = await signedIn();
    const renewSecond = await signedIn();
    const again = await revokeFirst.context.get(`${api}/v1/app/auth/sessions`, {
      headers: { authorization: `Bearer ${revokeFirst.accessToken}` },
    });
    const current = (await again.json() as { sessions: { id: string; current: boolean }[] })
      .sessions.find((row) => !row.current);
    if (!current) throw new Error('expected the other session');
    await overlap(
      () => revokeFirst.context.post(`${api}/v1/app/auth/sessions/${current.id}/end`, {
        headers: {
          authorization: `Bearer ${revokeFirst.accessToken}`,
          'x-csrf-token': revokeFirst.csrfToken,
        },
        data: { password },
      }),
      () => renewSecond.context.post(`${api}/v1/app/auth/renew`, {
        headers: { 'x-csrf-token': renewSecond.csrfToken },
        data: {},
      }),
    );
    const revokedFamily = await client.query(
      `SELECT count(*)::int AS n FROM sessions
        WHERE family_id = (SELECT family_id FROM sessions WHERE id = $1)
          AND replaced_at IS NULL AND revoked_at IS NULL`,
      [current.id],
    );
    expect((revokedFamily.rows[0] as { n: number }).n).toBe(0);

    const endAllRenew = await signedIn();
    const endAllActor = await signedIn();
    await overlap(
      () => endAllRenew.context.post(`${api}/v1/app/auth/renew`, {
        headers: { 'x-csrf-token': endAllRenew.csrfToken },
        data: {},
      }),
      () => endAllActor.context.post(`${api}/v1/app/auth/sessions/end-all`, {
        headers: {
          authorization: `Bearer ${endAllActor.accessToken}`,
          'x-csrf-token': endAllActor.csrfToken,
        },
        data: { password },
      }),
    );
    expect(await live()).toBe(0);

    const endAllFirst = await signedIn();
    const renewAfter = await signedIn();
    await overlap(
      () => endAllFirst.context.post(`${api}/v1/app/auth/sessions/end-all`, {
        headers: {
          authorization: `Bearer ${endAllFirst.accessToken}`,
          'x-csrf-token': endAllFirst.csrfToken,
        },
        data: { password },
      }),
      () => renewAfter.context.post(`${api}/v1/app/auth/renew`, {
        headers: { 'x-csrf-token': renewAfter.csrfToken },
        data: {},
      }),
    );
    expect(await live()).toBe(0);

    const fresh = await signedIn();
    expect(fresh.accessToken.length).toBeGreaterThan(0);
    await renewFirst.context.dispose();
    await endFirstActor.context.dispose();
    await revokeFirst.context.dispose();
    await renewSecond.context.dispose();
    await endAllRenew.context.dispose();
    await endAllActor.context.dispose();
    await endAllFirst.context.dispose();
    await renewAfter.context.dispose();
    await fresh.context.dispose();
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});

test('002/AC-026.1, AC-026.2: missing CSRF leaves the session intact, replay ends the sign-in', async ({
  page, request,
}) => {
  const email = `e2e-${randomUUID()}@example.test`;
  await signUpMember(request, email);
  await signIn(page, email, memberPassword);
  // 002/T-106, NFR-002. The same password must produce independent salts.
  const peerEmail = `e2e-${randomUUID()}@example.test`;
  await signUpMember(request, peerEmail);
  const client = await db();
  try {
    const hashes = await client.query(
      `SELECT bool_and(c.password_hash LIKE '$argon2id$%') AS protected,
              bool_and(length(split_part(c.password_hash, '$', 5)) >= 22) AS sufficient,
              count(DISTINCT split_part(c.password_hash, '$', 5)) = 2 AS independent
         FROM account_credentials c JOIN accounts a ON a.id = c.account_id
        WHERE a.email IN ($1, $2)`,
      [email, peerEmail],
    );
    // Argon2 encodes a 16-byte salt in 22 unpadded base64 characters.
    expect(hashes.rows).toEqual([{ protected: true, sufficient: true, independent: true }]);
  } finally {
    await client.end();
  }
  const cookies = await page.context().cookies(api);
  const renewal = cookies.find(({ name }) => name === '__Host-xn_renew');
  const marker = cookies.find(({ name }) => name === '__Host-xn_csrf');
  if (!renewal || !marker) throw new Error('expected a renewal cookie and CSRF marker');
  expect(renewal).toMatchObject({
    path: '/', httpOnly: true, secure: true, sameSite: 'None',
  });
  const cookie = `${renewal.name}=${renewal.value}; ${marker.name}=${marker.value}`;
  const endpoint = `${api}/v1/app/auth/renew`;
  const missing = await request.post(endpoint, { headers: { cookie }, data: {} });
  expect(missing.status()).toBe(403);
  expect(missing.headers()['set-cookie']).toBeUndefined();

  await page.reload();
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
  const rotated = (await page.context().cookies(api)).find(({ name }) => name === renewal.name);
  expect(Boolean(rotated && rotated.value !== renewal.value)).toBe(true);

  // Use the separate request context so its rejected response cannot clear the live cookie.
  const replay = await request.post(endpoint, {
    headers: { cookie, 'x-csrf-token': marker.value },
    data: {},
  });
  expect(replay.status()).toBe(401);
  await expectSecurityAlert(request, replay.headers()['x-correlation-id']!, 'Reutilização de sessão');
  await page.reload();
  await expect(page).toHaveURL(/\/entrar$/u);
});

[{ idle: 7, age: 8 }, { idle: 0, age: 30 }].forEach((scenario) => {
  test(`002/AC-030.2: ${scenario.idle} idle days and ${scenario.age} days since sign-in require a fresh login`, async ({
    page, request,
  }) => {
    const email = `e2e-${randomUUID()}@example.test`;
    await signUpMember(request, email);
    await signIn(page, email, memberPassword);
    const client = await db();
    try {
      const result = await client.query(
        `UPDATE sessions SET signed_in_at = now() - make_interval(days => $2),
                             last_used_at = now() - make_interval(days => $3)
          WHERE account_id = (SELECT id FROM accounts WHERE email = $1)
            AND replaced_at IS NULL AND revoked_at IS NULL`,
        [email, scenario.age, scenario.idle],
      );
      expect(result.rowCount).toBe(1);
    } finally {
      await client.end();
    }
    await page.reload();
    await expect(page).toHaveURL(/\/entrar$/u);
    await signIn(page, email, memberPassword);
    await expect(page.getByTestId('signed-in-email')).toHaveText(email);
  });
});
