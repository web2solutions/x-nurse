import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { publishProduct, signUpCustomer } from './support';
import { db } from './training-support';

// XNU-169 (002/T-109, decision 0019 item 8): the dose confirmation accepts an Idempotency-Key.
// The replay of the same request answers the stored response, the same key carrying a different
// request is a 422, and the row keeps the request hash with the expiry anchored to the first
// request. Real API, real Postgres.

const { api } = origins;
const password = 'uma frase longa e segura';

test('XNU-169 the keyed dose confirmation replays the stored response and refuses another with 422', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 60,
  });
  const email = await signUpCustomer(page, request);

  const signed = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password },
  });
  expect(signed.status()).toBe(200);
  const { accessToken } = await signed.json() as { accessToken: string };
  const headers = {
    authorization: `Bearer ${accessToken}`,
    'content-type': 'application/json',
  };

  const added = await request.post(`${api}/v1/app/inventory`, {
    headers,
    data: {
      productSlug: product.slug, quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    },
  });
  expect(added.status()).toBe(201);
  const { id: itemId } = await added.json() as { id: string };
  const reconstituted = await request.post(`${api}/v1/app/inventory/${itemId}/reconstitute`, {
    headers,
    data: { volumeMl: 2 },
  });
  expect(reconstituted.status()).toBe(200);

  const protocols = await request.get(`${api}/v1/app/protocols`, { headers });
  const listed = await protocols.json() as { protocols: { id: string }[] };
  const protocolId = listed.protocols[0]!.id;
  const planned = await request.patch(`${api}/v1/app/protocols/${protocolId}`, {
    headers,
    data: {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    },
  });
  expect(planned.status()).toBe(200);
  const today = await request.get(`${api}/v1/app/today`, { headers });
  const [dose] = (await today.json() as { doses: { id: string }[] }).doses;
  const confirmUrl = `${api}/v1/app/doses/${dose!.id}/confirm`;

  // The first request runs the confirmation; the identical replay answers the stored response
  // instead of the `not_pending` conflict an unkeyed second confirmation gets.
  const keyed = { ...headers, 'idempotency-key': `e2e-${randomUUID()}` };
  await page.reload();
  const row = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(row.getByText('Pendente')).toBeVisible();
  // Supply a client key only for the real button action. Never intercept its response.
  await page.setExtraHTTPHeaders({ 'idempotency-key': keyed['idempotency-key'] });
  const sent = page.waitForResponse((response) => response.url() === confirmUrl
    && response.request().method() === 'POST');
  await row.getByRole('button', { name: /^Confirmar/u }).click();
  await page.getByRole('button', { name: 'Confirmar dose' }).click();
  const first = await sent;
  await page.setExtraHTTPHeaders({});
  await expect(row.getByText('Feita')).toBeVisible();
  const data = first.request().postDataJSON() as Record<string, unknown>;
  expect(first.status()).toBe(200);
  const firstBody = await first.json() as Record<string, unknown>;
  expect(firstBody).toMatchObject({ state: 'taken' });

  const replay = await request.post(confirmUrl, { headers: keyed, data });
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toEqual(firstBody);

  // The same key carrying a different request body is a 422 and saves nothing.
  const conflict = await request.post(confirmUrl, {
    headers: keyed,
    data: { note: 'outro pedido' },
  });
  expect(conflict.status()).toBe(422);
  expect(await conflict.json()).toEqual({ code: 'idempotency_conflict', fields: [] });
  const after = await request.post(confirmUrl, { headers: keyed, data });
  expect(after.status()).toBe(200);
  expect(await after.json()).toEqual(firstBody);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.reload();
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(item.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  // On the real Postgres the row keeps the request hash and the 24-hour expiry of the first
  // request; the table forces row-level security, so the read goes through the group scope.
  const client = await db();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_auth');
    await client.query(
      `SELECT set_config('app.group_id',
         (SELECT group_id::text FROM accounts WHERE email = $1), true)`,
      [email],
    );
    await client.query('SET LOCAL ROLE app_customer');
    const { rows } = await client.query<{ request_hash: string; expires_at: Date }>(
      'SELECT request_hash, expires_at FROM idempotency_keys WHERE idempotency_key = $1',
      [keyed['idempotency-key']],
    );
    // Reconstitution records a zero-quantity event. Count every nonzero stock movement.
    const usage = await client.query<{ quantity: number }>(
      'SELECT quantity::float8 AS quantity FROM usage_logs WHERE item_id = $1 AND quantity <> 0',
      [itemId],
    );
    await client.query('ROLLBACK');
    expect(usage.rows).toEqual([{ quantity: 0.5 }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.request_hash).toMatch(/^[0-9a-f]{64}$/u);
    expect(rows[0]!.expires_at.getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(rows[0]!.expires_at.getTime() - Date.now()).toBeLessThan(25 * 60 * 60 * 1000);
  } finally {
    await client.end();
  }
});
