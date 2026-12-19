import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import writeBarcodeVideo from './barcode-video';
import {
  db, member, openLogger, openNutrition, resetAttempts, signInMemberUi,
} from './nutrition-support';

// Spec 021, delivery 1, the camera. Chromium plays a recorded barcode as its camera; the screen,
// the decoder, the API, and Postgres are the real ones.

const code = '7891000315507';
const video = join(mkdtempSync(join(tmpdir(), 'x-nurse-barcode-')), 'code.y4m');
writeBarcodeVideo(video, code);

// The headless shell of Playwright has no video file as a camera; the full Chromium has.
test.use({
  channel: 'chromium',
  permissions: ['camera'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`,
    ],
  },
});

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-002.2 and AC-004.1 the camera reads a code on the device and nothing leaves it', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'barcode-camera');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await expect(page.getByTestId('barcode-open')).toBeVisible();
  const own = new URL(page.url()).hostname;
  const calls: { host: string; method: string }[] = [];
  page.on('request', (one) => {
    const url = new URL(one.url());
    if (url.protocol.startsWith('http')) {
      calls.push({ host: url.hostname, method: one.method() });
    }
  });
  await page.getByTestId('barcode-open').click();
  await expect(page.getByTestId('own-food-barcode')).toHaveValue(code, { timeout: 30_000 });
  await expect(page.getByLabel('Nome')).toHaveValue('');
  expect(calls.filter(({ host }) => host !== own)).toEqual([]);
  expect(calls.filter(({ method }) => method !== 'GET')).toEqual([]);
  // The camera is released as soon as the code is read.
  await expect(page.locator('video')).toHaveCount(0);
});
