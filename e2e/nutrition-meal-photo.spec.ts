import { createServer, type Server } from 'node:http';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import {
  accountId, api, bearer, db, member, openLogger, openNutrition, readDay, resetAttempts, seedFoods,
  signInMemberUi,
} from './nutrition-support';
import { origins, ports } from './origins';

// Spec 021, delivery 2. Real screens, real API, real Postgres. Only the outside reader is a stub,
// on the port MEAL_READER_URL names, so no suite ever sends a photo to a model.

test.describe.configure({ mode: 'serial' });

type Seen = { name: string; grams?: number; confidence?: boolean; calories?: number };

let seen: Seen[] = [];
/** What each reader got: Claude first, and the free one when Claude cannot answer. */
let received: { reader: 'claude' | 'free'; image: Buffer; parts: string[] }[] = [];
/** True while the Claude account of the product has no credit. */
let noCredit = false;
let server: Server;
/** Holds the answer of the reader, so a test can act while the photo is being read. */
let hold: Promise<void> = Promise.resolve();

test.beforeAll(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      const free = request.url === '/free';
      const { content } = JSON.parse(body).messages[0];
      received.push({
        reader: free ? 'free' : 'claude',
        image: Buffer.from(
          free ? content[0].image_url.url.split(',')[1] : content[0].source.data,
          'base64',
        ),
        parts: content.map((part: { type: string }) => part.type),
      });
      const text = JSON.stringify({ foods: seen });
      hold.then(() => {
        const refused = noCredit && !free;
        response.writeHead(refused ? 400 : 200, { 'content-type': 'application/json' });
        if (refused) {
          response.end(JSON.stringify({
            type: 'error',
            error: { type: 'invalid_request_error', message: 'Your credit balance is too low.' },
          }));
          return;
        }
        response.end(JSON.stringify(free
          ? { choices: [{ message: { content: text } }] }
          : { stop_reason: 'end_turn', content: [{ type: 'text', text }] }));
      }).catch(() => undefined);
    });
  });
  await new Promise<void>((resolve) => { server.listen(ports.mealReaderStub, '127.0.0.1', resolve); });
});

test.afterAll(async () => {
  await new Promise((resolve) => { server.close(resolve); });
});

test.beforeEach(async () => {
  received = [];
  noCredit = false;
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

/** A JPEG the browser draws, with a place written in it as a camera would. */
async function photo(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1200;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'tomato';
    context.fillRect(200, 200, 900, 700);
    return canvas.toDataURL('image/jpeg');
  });
  const jpeg = Buffer.from(url.split(',')[1]!, 'base64');
  const place = Buffer.from('Exif\0\0GPS -23.5505 -46.6333');
  const head = Buffer.from([0xff, 0xe1, 0, place.length + 2]);
  return Buffer.concat([jpeg.subarray(0, 2), head, place, jpeg.subarray(2)]);
}

async function openPhoto(page: Page): Promise<void> {
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await page.getByTestId('photo-open').click();
}

async function sendPhoto(page: Page): Promise<void> {
  await page.getByTestId('photo-file').setInputFiles({
    name: 'prato.jpg', mimeType: 'image/jpeg', buffer: await photo(page),
  });
}

const accept = async (request: APIRequestContext, token: string, accepted = true) => {
  const answer = await request.put(`${api}/v1/app/nutrition/meal-photo`, {
    headers: bearer(token), data: { accepted },
  });
  expect(answer.status()).toBe(200);
};

test('AC-010.1, AC-011.1 to AC-011.4, AC-012.1 and AC-016.1 a photo becomes a reviewed meal', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const names = [`Arroz foto ${tag}`, `Feijão foto ${tag}`, `Ovo foto ${tag}`];
  const [rice, beans, egg] = await seedFoods(names.map((namePt) => (
    { namePt, nutrients: { calories: 100, protein: 10 } }
  )));
  const a = await member(request, 'photo');
  const avoided = await request.put(`${api}/v1/app/nutrition/avoided`, {
    headers: bearer(a.token), data: { foodId: beans, ownFoodId: null, avoided: true },
  });
  expect(avoided.status()).toBe(204);
  seen = [
    {
      name: names[0]!, grams: 120, confidence: true, calories: 999,
    },
    { name: names[1]!, grams: 80, confidence: false },
    { name: names[2]!, confidence: true },
    { name: `Jiló raro ${tag}`, grams: 30, confidence: true },
  ];
  await signInMemberUi(page, a.email);
  await openPhoto(page);
  // AC-013.1 on the screen: the notice comes before any photo.
  await expect(page.getByTestId('photo-notice')).toContainText('serviço externo');
  await expect(page.getByTestId('photo-file')).toHaveCount(0);
  await page.getByTestId('photo-accept').click();
  await sendPhoto(page);

  const row = (id: string) => page.getByTestId(`nutrition-item-${id}`);
  await expect(row(rice!).getByTestId('nutrition-estimate')).toBeVisible();
  await expect(row(rice!).getByTestId('nutrition-doubtful')).toHaveCount(0);
  await expect(row(rice!).getByTestId('nutrition-quantity')).toHaveValue('120');
  await expect(row(beans!).getByTestId('nutrition-doubtful')).toBeVisible();
  await expect(row(beans!)).toContainText('Evitar');
  await expect(row(egg!)).toContainText(`Informe a quantidade de ${names[2]}.`);
  await expect(page.getByTestId('nutrition-log')).toBeDisabled();
  const review = page.getByTestId('photo-review');
  await expect(review).toContainText('não mostra todos os ingredientes');
  await expect(review).toContainText('não informa alergênicos');
  await page.getByTestId('photo-unmatched').click();
  await expect(page.getByTestId('nutrition-food-search')).toHaveValue(`Jiló raro ${tag}`);

  // Leaving without saving writes nothing.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await readDay(request, a.token)).entries).toHaveLength(0);

  await openLogger(page, 'lunch');
  await page.getByTestId('photo-open').click();
  await sendPhoto(page);
  await row(egg!).getByRole('button', { name: `Tirar ${names[2]}` }).click();
  await row(beans!).getByTestId('nutrition-quantity').fill('50');
  await expect(row(beans!).getByTestId('nutrition-estimate')).toHaveCount(0);
  await expect(row(rice!).getByTestId('nutrition-estimate')).toBeVisible();
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const { entries } = await readDay(request, a.token);
  expect(entries.map(({ foodId, grams, nutrients }) => [foodId, grams, nutrients.calories])
    .sort((one, other) => Number(other[1]) - Number(one[1]))).toEqual([
    [rice, 120, 120], [beans, 50, 50],
  ]);
});

test('AC-011.1 a photo closed while it is read puts nothing in the meal', async ({ page, request }) => {
  const name = `Batata foto ${Date.now()}`;
  const [potato] = await seedFoods([{ namePt: name, nutrients: { calories: 100 } }]);
  const a = await member(request, 'photo-closed');
  await accept(request, a.token);
  seen = [{ name, grams: 90, confidence: true }];
  let release = () => undefined as void;
  hold = new Promise((resolve) => { release = resolve; });
  await signInMemberUi(page, a.email);
  await openPhoto(page);
  const answered = page.waitForResponse((answer) => answer.url().endsWith('/meal-photo/proposals'));
  await sendPhoto(page);
  await expect.poll(() => received.length).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('nutrition-food-search')).toBeVisible();
  release();
  await (await answered).finished();
  await page.getByTestId('nutrition-food-search').fill(name);
  await expect(page.getByText(name).first()).toBeVisible();
  await expect(page.getByTestId(`nutrition-item-${potato}`)).toHaveCount(0);
  await expect(page.getByTestId('photo-review')).toHaveCount(0);
});

test('AC-013.1 and AC-014.1 the photo goes alone, and only while the notice is accepted', async ({ page, request }) => {
  test.setTimeout(120_000);
  seen = [];
  const a = await member(request, 'photo-notice');
  await signInMemberUi(page, a.email);
  const bytes = await photo(page);
  expect(bytes.includes('GPS')).toBe(true);
  const send = () => request.post(`${api}/v1/app/nutrition/meal-photo/proposals`, {
    headers: bearer(a.token), data: { dataBase64: bytes.toString('base64') },
  });
  expect((await send()).status()).toBe(409);
  await accept(request, a.token);
  expect((await send()).status()).toBe(200);
  await openPhoto(page);
  await sendPhoto(page);
  await expect(page.getByRole('alert')).toContainText('Nenhum alimento reconhecido');
  expect(received).toHaveLength(2);
  received.forEach(({ reader, image, parts }) => {
    expect([reader, ...parts]).toEqual(['claude', 'image', 'text']);
    expect(image.includes('GPS')).toBe(false);
    expect(image.includes('Exif')).toBe(false);
    expect([...image.subarray(0, 2), ...image.subarray(-2)]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });
  await page.getByTestId('photo-withdraw').click();
  await expect(page.getByTestId('photo-notice')).toBeVisible();
  expect((await send()).status()).toBe(409);
  expect(received).toHaveLength(2);

  const client = await db();
  try {
    const { rows } = await client.query('SELECT * FROM meal_photo_access WHERE account_id = $1', [
      await accountId(client, a.email),
    ]);
    expect(Object.keys(rows[0]).sort()).toEqual(['accepted_at', 'account_id', 'used', 'used_day']);
  } finally {
    await client.end();
  }
});

test('AC-017.1 with no credit at Claude the free reader proposes the foods', async ({ page, request }) => {
  test.setTimeout(120_000);
  noCredit = true;
  const tag = Date.now();
  seen = [{ name: `Jiló grátis ${tag}`, grams: 30, confidence: true }];
  const a = await member(request, 'photo-free');
  await accept(request, a.token);
  await signInMemberUi(page, a.email);
  await openPhoto(page);
  await sendPhoto(page);
  await expect(page.getByTestId('photo-unmatched')).toContainText(`Jiló grátis ${tag}`);
  expect(received.map(({ reader }) => reader)).toEqual(['claude', 'free']);
  expect(received[1]!.image.equals(received[0]!.image)).toBe(true);
  expect(received[1]!.image.includes('GPS')).toBe(false);
  expect(received[1]!.parts).toEqual(['image_url', 'text']);
});

test('AC-015.1 the limit and a reader that is down offer the search, on a phone', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const a = await member(request, 'photo-limit');
  await accept(request, a.token);
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao');
  await openLogger(page, 'lunch');
  await page.getByTestId('photo-open').click();
  await expect(page.getByText('Restam 10 fotos hoje.')).toBeVisible();
  // The reader drops the connection.
  server.closeAllConnections();
  await new Promise((resolve) => { server.close(resolve); });
  await sendPhoto(page);
  await expect(page.getByRole('alert')).toContainText('não está disponível agora');
  await new Promise<void>((resolve) => { server.listen(ports.mealReaderStub, '127.0.0.1', resolve); });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByTestId('photo-search').click();
  await expect(page.getByTestId('nutrition-food-search')).toBeVisible();

  const client = await db();
  try {
    await client.query('UPDATE meal_photo_access SET used = 10 WHERE account_id = $1', [
      await accountId(client, a.email),
    ]);
  } finally {
    await client.end();
  }
  const answer = await request.post(`${api}/v1/app/nutrition/meal-photo/proposals`, {
    headers: bearer(a.token), data: { dataBase64: (await photo(page)).toString('base64') },
  });
  expect(answer.status()).toBe(429);
  expect(received).toHaveLength(0);
  await page.reload();
  await openLogger(page, 'lunch');
  await page.getByTestId('photo-open').click();
  await expect(page.getByTestId('photo-unavailable')).toContainText('10 fotos de hoje');
});

test('AC-015.2 with no configured reader the screen says so and shows no food', async ({ page, request }) => {
  const a = await member(request, 'photo-no-reader');
  await accept(request, a.token);
  await signInMemberUi(page, a.email);
  // The photo calls of the screen go to the API that has no reader; everything else is the same.
  await page.route('**/v1/app/nutrition/meal-photo**', async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({
      response: await route.fetch({ url: `${origins.apiWithoutMealReader}${pathname}` }),
    });
  });
  await openPhoto(page);
  await expect(page.getByTestId('photo-unavailable')).toContainText('não está disponível agora');
  await expect(page.getByTestId('photo-file')).toHaveCount(0);
  await page.getByTestId('photo-search').click();
  await expect(page.getByTestId('nutrition-food-search')).toBeVisible();
  await expect(page.getByTestId('photo-review')).toHaveCount(0);
  await expect(page.locator('[data-testid^="nutrition-item-"]')).toHaveCount(0);

  const answer = await request.post(
    `${origins.apiWithoutMealReader}/v1/app/nutrition/meal-photo/proposals`,
    { headers: bearer(a.token), data: { dataBase64: (await photo(page)).toString('base64') } },
  );
  expect(answer.status()).toBe(503);
  expect(await answer.json()).not.toHaveProperty('foods');
  expect(received).toHaveLength(0);
});
