import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { ProductInput } from '@x-nurse/contracts';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';

// Shared steps of the end-to-end tests. They drive the real API and read real mail; nothing
// here writes the database directly.

export const { api } = origins;
const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
export const operatorPassword = 'operator long password';

/** Opens one product-sheet tab. The sheet shows one section at a time (009/FR-022). */
export async function openSheetTab(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).click();
}

/**
 * The newest link to `path` (confirmar, recuperar-senha, convite) in the real e-mail Mailpit
 * received for `email`.
 */
export async function lastLink(
  request: APIRequestContext,
  email: string,
  path: string,
): Promise<string> {
  const pattern = new RegExp(`https?://\\S+/${path}#[\\w-]+`, 'u');
  let link = '';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    if (messages.length === 0) {
      return '';
    }
    const message = await request.get(`${mailpit}/api/v1/message/${messages[0]!.ID}`);
    const { Text } = await message.json() as { Text: string };
    link = pattern.exec(Text)?.[0] ?? '';
    return link;
  }, { timeout: 15_000 }).not.toBe('');
  return link;
}

/** The confirmation link from the real e-mail Mailpit received. */
export async function confirmationLink(request: APIRequestContext, email: string): Promise<string> {
  return lastLink(request, email, 'confirmar');
}

/** The operator invite link from the real e-mail Mailpit received (003/FR-004). */
export async function operatorInviteLink(
  request: APIRequestContext,
  email: string,
): Promise<string> {
  return lastLink(request, email, 'convite');
}

/**
 * Signs up through the customer screens, confirms by e-mail, and signs in. `startPath` opens a
 * different sign-up entry, such as an affiliate link (`/criar-conta?ref=<code>`, 001/FR-037).
 */
export async function signUpCustomer(
  page: Page,
  request: APIRequestContext,
  startPath = '/criar-conta',
): Promise<string> {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';
  await page.goto(startPath);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  return email;
}

/** Creates an operator with the owner tool and returns its e-mail. */
export function createOperator(roles: string): string {
  const email = `e2e-operator-${randomUUID()}@example.test`;
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('packages/adapters/src/operator-cli.ts'), {
    env: {
      ...process.env,
      OPERATOR_EMAIL: email,
      OPERATOR_PASSWORD: operatorPassword,
      OPERATOR_ROLES: roles,
    },
    stdio: 'pipe',
  });
  return email;
}

/**
 * XNU-181: one operator session per roles per worker. A fresh sign-in per helper call pushed
 * the growing suite past the 003/FR-021 `operator_sign_in` address budget (50 attempts per 15
 * minutes, a production value the suite keeps on purpose so it still proves the limiter); the
 * helpers then read `token` out of a 429 answer and every admin call failed with
 * `session_ended`. Workers are separate processes, so this module-level cache stays per worker.
 */
const operatorSessions = new Map<string, string>();

/** Signs in once per roles per worker and answers the cached bearer headers. */
export async function operatorSession(
  request: APIRequestContext,
  roles: string,
): Promise<{ authorization: string }> {
  let token = operatorSessions.get(roles);
  if (!token) {
    const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator(roles), password: operatorPassword },
    });
    expect(signIn.status(), await signIn.text()).toBe(200);
    token = (await signIn.json() as { token: string }).token;
    operatorSessions.set(roles, token);
  }
  return { authorization: `Bearer ${token}` };
}

/**
 * Publishes a product (a peptide unless told otherwise) through the admin API as a catalog
 * editor. The catalog screens have their own end-to-end test; other tests only need a published
 * product. `archive` takes it off the public catalog again through the same API.
 */
export async function publishProduct(
  request: APIRequestContext,
  facts: Pick<ProductInput['facts'], 'sealedShelfDays' | 'reconstitutedShelfDays'>
  & Partial<ProductInput['facts']>,
  type: 'peptide' | 'supplement' | 'steroid' | 'SARM' | 'supply' = 'peptide',
): Promise<{ slug: string; name: string; archive: () => Promise<void> }> {
  const suffix = randomUUID().slice(0, 8);
  const json = { 'content-type': 'application/json' };
  const headers = { ...json, ...await operatorSession(request, 'catalog editor') };
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers,
    data: {
      slug: `cat-${suffix}`, namePt: `Categoria ${suffix}`, nameEn: `Category ${suffix}`, color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const slug = `e2e-${suffix}`;
  const name = `E2E Vial ${suffix}`;
  const created = await request.post(`${api}/v1/admin/catalog/products`, {
    headers,
    data: {
      slug,
      name,
      type,
      categoryId,
      facts: {
        evidenceGrade: null,
        safetyGrade: null,
        regulatoryStatus: null,
        halfLife: null,
        vialSize: null,
        commonDose: null,
        primaryRoute: null,
        storageTemperature: null,
        needsRefrigeration: true,
        ...facts,
      },
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json() as { id: string };
  const published = await request.post(`${api}/v1/admin/catalog/products/${id}/publish`, { headers, data: {} });
  expect(published.status()).toBe(200);
  const archive = async () => {
    const archived = await request.post(`${api}/v1/admin/catalog/products/${id}/archive`, { headers, data: {} });
    expect(archived.status(), await archived.text()).toBe(200);
  };
  return { slug, name, archive };
}

/** 032 UI prefs and 0005 appearance bootstrap; not session or health data (0013). */
const allowedClientStorageKeys = new Set([
  'xn_language',
  'x-coach.appearance.palette',
  'x-coach.appearance.mode',
]);

/** Serialized local and session storage with only {@link allowedClientStorageKeys} removed. */
export async function serializedSensitiveClientStorage(page: Page): Promise<string> {
  return page.evaluate((allowed) => {
    const sensitive = (storage: Storage): Record<string, string> => (
      Object.fromEntries(
        Object.keys(storage)
          .filter((key) => !allowed.includes(key))
          .map((key) => [key, storage.getItem(key) ?? '']),
      )
    );
    return JSON.stringify({
      ...sensitive(localStorage),
      ...sensitive(sessionStorage),
    });
  }, [...allowedClientStorageKeys]);
}

/** 002/FR-001, 0013: no tokens or health payloads in browser storage. */
export async function expectNoSensitiveClientStorage(page: Page): Promise<void> {
  expect(await serializedSensitiveClientStorage(page)).toBe('{}');
}

/** 002/T-141. Match only this request, even when parallel workers raise the same alert. */
export async function expectSecurityAlert(
  request: APIRequestContext,
  correlation: string,
  subject: string,
): Promise<void> {
  const reference = createHash('sha256').update(correlation).digest('hex');
  await expect.poll(async () => {
    const response = await request.get(`${mailpit}/api/v1/search`, {
      params: { query: `to:security@x-nurse.local ${reference}` },
    });
    const result = await response.json() as { messages: { Subject: string }[] };
    return result.messages.map((message) => message.Subject);
  }).toEqual([subject]);
}

/** The Google person of one page, apart from the shared identity of the stub (decision 0038). */
export async function googlePerson(page: Page, email: string): Promise<void> {
  const identity = Buffer.from(JSON.stringify({ email, subject: `google-${email}` })).toString('base64url');
  await page.addInitScript((credential) => {
    Object.assign(window, { __e2eGoogleCredential: credential });
  }, `e2e-google-id-token.${identity}`);
}
