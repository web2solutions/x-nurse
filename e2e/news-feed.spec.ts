import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext,
} from '@playwright/test';
import { origins } from './origins';
import { createOperator, operatorPassword, signUpCustomer } from './support';

// 001/FR-036 + AC-036.1 (T-023, T-123): a published news item has a title, date, source,
// summary, and destination, and only those fields. The public feed exists and the same feed
// opens inside the account. Real screens, real API, real Postgres; the editor work happens
// through the admin API like the other editorial suites, the visitor and the customer use
// real screens.

const { api, site } = origins;

type EditorAuth = { headers: { authorization: string } };

async function editorToken(request: APIRequestContext): Promise<EditorAuth> {
  const email = createOperator('catalog editor');
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email, password: operatorPassword },
  });
  const { token } = await signIn.json() as { token: string };
  return { headers: { authorization: `Bearer ${token}` } };
}

async function saveAndPublish(
  request: APIRequestContext,
  headers: { authorization: string },
  draft: { slug: string; fields: Record<string, unknown> },
): Promise<string> {
  const created = await request.post(`${api}/v1/admin/editorial/news`, { headers, data: draft });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json() as { id: string };
  const published = await request.post(`${api}/v1/admin/editorial/news/${id}/publish`, { headers, data: {} });
  expect(published.status(), await published.text()).toBe(200);
  return id;
}

async function withdraw(
  request: APIRequestContext,
  headers: { authorization: string },
  id: string,
) {
  const answer = await request.post(`${api}/v1/admin/editorial/news/${id}/withdraw`, { headers, data: {} });
  expect(answer.status(), await answer.text()).toBe(200);
}

async function visibleSlugs(request: APIRequestContext): Promise<string[]> {
  const answer = await request.get(`${api}/v1/public/editorial/news`);
  expect(answer.status()).toBe(200);
  const { entries } = await answer.json() as { entries: { slug: string }[] };
  return entries.map((entry) => entry.slug);
}

function newsFields(suffix: string, scheduledAt: string | null) {
  return {
    titlePt: `Referência retirada ${suffix}`,
    titleEn: `Reference withdrawn ${suffix}`,
    summaryPt: 'Resumo oficial da notícia.',
    summaryEn: 'Official news summary.',
    source: 'Agência OF1',
    destination: `https://example.com/fonte-${suffix}`,
    newsDate: '2026-12-10',
    scheduledAt,
  };
}

test('AC-036.1 a visitor sees title, date, source, and summary on the public news feed', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  const { headers } = await editorToken(request);
  const id = await saveAndPublish(request, headers, {
    slug: `ac036-public-${suffix}`,
    fields: newsFields(suffix, null),
  });
  try {
    // The public API carries the item, and the site renders the four visitor fields.
    await page.goto(`${site}/noticias`);
    const item = page.locator('main li', { hasText: `Referência retirada ${suffix}` });
    await expect(item).toBeVisible();
    await expect(item).toContainText('10/12/2026');
    await expect(item).toContainText('Agência OF1');
    await expect(item).toContainText('Resumo oficial da notícia.');
    await expect(item.getByRole('link', { name: 'Ler na fonte' }))
      .toHaveAttribute('href', `https://example.com/fonte-${suffix}`);
  } finally {
    await withdraw(request, headers, id);
  }
  expect(await visibleSlugs(request)).not.toContain(`ac036-public-${suffix}`);
});

test('FR-036 the same published feed opens inside the account', async ({ page, request }) => {
  test.setTimeout(240_000);
  const suffix = randomUUID().slice(0, 6);
  const { headers } = await editorToken(request);
  const publishedId = await saveAndPublish(request, headers, {
    slug: `ac036-conta-${suffix}`,
    fields: newsFields(suffix, null),
  });
  const scheduledId = await saveAndPublish(request, headers, {
    slug: `ac036-agendada-${suffix}`,
    fields: newsFields(suffix, '2099-01-01T09:00:00.000Z'),
  });
  try {
    await signUpCustomer(page, request);
    await page.getByRole('link', { name: 'Notícias' }).click();
    await expect(page).toHaveURL(/\/noticias$/u);

    const item = page.getByTestId('news-item').filter({ hasText: `Referência retirada ${suffix}` });
    await expect(item).toBeVisible();
    await expect(item).toContainText('10/12/2026');
    await expect(item).toContainText('Agência OF1');
    await expect(item).toContainText('Resumo oficial da notícia.');
    await expect(item.getByRole('link', { name: 'Ler na fonte' }))
      .toHaveAttribute('href', `https://example.com/fonte-${suffix}`);

    // The same public feed backs the screen: the scheduled item is not in it until its time.
    expect(await visibleSlugs(request)).toContain(`ac036-conta-${suffix}`);
    expect(await visibleSlugs(request)).not.toContain(`ac036-agendada-${suffix}`);
    await expect(page.getByTestId('news-item').filter({ hasText: 'Reference withdrawn' }))
      .toHaveCount(0);

    // Withdrawing removes the item from the account feed as well.
    await withdraw(request, headers, publishedId);
    await page.getByRole('button', { name: 'Atualizar' }).click();
    await expect(page.getByTestId('news-item').filter({ hasText: `Referência retirada ${suffix}` }))
      .toHaveCount(0);
  } finally {
    await withdraw(request, headers, scheduledId);
  }
});
