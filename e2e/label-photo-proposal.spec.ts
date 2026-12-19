import { createServer, type Server } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import { origins, ports } from './origins';
import choose from './choice';

// 001/FR-027, AC-027.1, NFR-004 (XNU-198): a label photo becomes an item proposal — the poor
// image still processes with the in-process warning, the low-confidence indication reaches
// the form, and nothing is saved until the person confirms through the existing creation.
// Real screens, real API, real Postgres; the extraction endpoint is an in-process stub
// (LABEL_READER_URL in playwright.config.ts), so no suite ever sends label bytes to a model.

const password = 'uma frase longa e segura';

/** A real 1×1 PNG (68 bytes): under the in-process quality floor, the photo still processes. */
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** One PNG chunk: length, type, data, CRC (node:zlib crc32 — the repo bans bitwise ops). */
const pngChunk = (type: string, data: Buffer): Buffer => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
};

/**
 * A real noisy PNG of `width`×`height` RGB (XNU-200): noise deflates poorly, so even a
 * modest frame lands past the 700 KB passthrough of the client-side downscale — the same
 * shape a phone photo has.
 */
const noisyPng = (width: number, height: number): Buffer => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  const raw = Buffer.alloc(height * (1 + width * 3));
  // Park–Miller: seed * 48271 stays under 2^53, so the sequence never degenerates in a
  // double — a larger multiplier collapses into a short cycle and the PNG deflates away.
  let seed = 49502753;
  raw.forEach((_, index) => {
    seed = (seed * 48271) % 2147483647;
    raw[index] = index % (width * 3 + 1) === 0 ? 0 : Math.floor(seed / 8388608) % 256;
  });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
};

/** What the stub answers: a low-confidence reading of the label. */
const reading = {
  productName: 'Frasco 10 mg',
  quantityMode: 'mass',
  totalMg: 10,
  concentrationMgPerMl: null,
  volumeMl: null,
  needsReconstitution: true,
  confidence: false,
};

/** The requests the stub received, asserted to carry only the label image bytes. */
const stubCalls: unknown[] = [];

/** Serves the extraction the API reads, on the port LABEL_READER_URL points to. */
function startStub(): Promise<Server> {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      stubCalls.push(JSON.parse(body));
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(reading));
    });
  });
  return new Promise((resolve) => {
    server.listen(ports.labelReaderStub, '127.0.0.1', () => resolve(server));
  });
}

/** The customer's bearer, taken from the real sign-in API with the e2e credentials. */
async function customerToken(request: APIRequestContext, email: string): Promise<string> {
  const answer = await request.post(`${origins.api}/v1/app/auth/sign-in`, {
    data: { email, password },
  });
  expect(answer.status(), await answer.text()).toBe(200);
  return (await answer.json() as { accessToken: string }).accessToken;
}

const stockOf = async (request: APIRequestContext, token: string) => {
  const answer = await request.get(`${origins.api}/v1/app/inventory`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(answer.status(), await answer.text()).toBe(200);
  return (await answer.json() as { items: Array<{
    productName: string;
    totalMg: number;
    needsReconstitution: boolean;
    state: string;
  }> }).items;
};

test('AC-027.1 a label photo proposes the item fields and saves only after confirmation', async ({ page, request }) => {
  test.setTimeout(180_000);
  const server = await startStub();
  stubCalls.length = 0;
  try {
    const product = await publishProduct(request, {
      sealedShelfDays: 10, reconstitutedShelfDays: null,
    });
    const email = await signUpCustomer(page, request);

    await page.getByRole('link', { name: 'Estoque' }).first().click();
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    await page.getByTestId('label-photo').setInputFiles({
      name: 'rotulo.png', mimeType: 'image/png', buffer: tinyPng,
    });

    // The proposal arrives on the form: the fields are prefilled, the poor image still
    // processed with the warning, and the low-confidence indication is shown.
    const proposal = page.getByTestId('item-proposal');
    await expect(proposal).toBeVisible();
    await expect(proposal).toContainText('Frasco 10 mg');
    await expect(proposal.getByRole('alert').first()).toContainText('baixa qualidade');
    await expect(proposal.getByRole('alert').last()).toContainText('baixa confiança');
    await expect(page.getByLabel('Quantidade total (mg)')).toHaveValue('10');
    await expect(page.getByLabel('Precisa reconstituir')).toBeChecked();

    // NFR-004: nothing exists until the person confirms; the stub saw only the image bytes.
    const token = await customerToken(request, email);
    const before = await stockOf(request, token);
    expect(before).toEqual([]);
    expect(stubCalls).toHaveLength(1);
    expect(stubCalls[0]).toEqual({
      contentType: 'image/png',
      dataBase64: tinyPng.toString('base64'),
    });

    // The confirmation is the existing creation route; the saved item carries the proposal.
    await choose(page.getByLabel('Produto'), { label: product.name });
    await choose(page.getByLabel('Protocolo'), 'ad-hoc');
    await page.getByRole('button', { name: 'Salvar item' }).click();
    await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
    const saved = await stockOf(request, token);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.productName).toBe(product.name);
    expect(saved[0]!.totalMg).toBe(10);
    expect(saved[0]!.needsReconstitution).toBe(true);
    expect(saved[0]!.state).toBe('sealed');
  } finally {
    await new Promise((resolve) => { server.close(resolve); });
  }
});

// XNU-200 (001/FR-027): a real phone photo is past the 700 KB passthrough, so the client
// re-encodes it (canvas, longest side 1600 px, JPEG 0.85) before the proposal route — the
// stub proves the API received a small JPEG, not the multi-MB original, and the downscaled
// photo carries no poor-image warning.
test('XNU-200 a phone-size photo is downscaled on the client before the proposal', async ({ page, request }) => {
  test.setTimeout(180_000);
  const server = await startStub();
  stubCalls.length = 0;
  try {
    await publishProduct(request, { sealedShelfDays: 10, reconstitutedShelfDays: null });
    await signUpCustomer(page, request);

    const photo = noisyPng(1800, 1200);
    expect(photo.length).toBeGreaterThan(700 * 1024);

    await page.getByRole('link', { name: 'Estoque' }).first().click();
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    await page.getByTestId('label-photo').setInputFiles({
      name: 'rotulo-grande.png', mimeType: 'image/png', buffer: photo,
    });

    const proposal = page.getByTestId('item-proposal');
    await expect(proposal).toBeVisible();
    await expect(proposal).toContainText('Frasco 10 mg');
    await expect(proposal).not.toContainText('baixa qualidade');

    expect(stubCalls).toHaveLength(1);
    const call = stubCalls[0] as { contentType: string; dataBase64: string };
    // The re-encode ran: a JPEG, far below the 6.3 MB original, inside the 8 MiB upload
    // envelope of the route (white noise is the worst case for JPEG; real labels are lower).
    expect(call.contentType).toBe('image/jpeg');
    const sentBytes = Math.floor(call.dataBase64.length * (3 / 4));
    expect(sentBytes).toBeLessThan(photo.length / 3);
    expect(sentBytes).toBeLessThan(6 * 1024 * 1024);
  } finally {
    await new Promise((resolve) => { server.close(resolve); });
  }
});
