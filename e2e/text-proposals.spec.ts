import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import { origins } from './origins';

// 001/FR-026, AC-026.1, NFR-004 (XNU-192): free text becomes a proposal and nothing is saved
// until the person confirms; the confirmation applies the chosen dose, unit, frequency, days,
// time, and reason to the item's open protocol (the assisted adjustment of the spec). Real
// screens, real API, real Postgres.

const password = 'uma frase longa e segura';

/** The customer's bearer, taken from the real sign-in API with the e2e credentials. */
async function customerToken(request: APIRequestContext, email: string): Promise<string> {
  const answer = await request.post(`${origins.api}/v1/app/auth/sign-in`, {
    data: { email, password },
  });
  expect(answer.status(), await answer.text()).toBe(200);
  return (await answer.json() as { accessToken: string }).accessToken;
}

const protocolsOf = async (request: APIRequestContext, token: string) => {
  const answer = await request.get(`${origins.api}/v1/app/protocols`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(answer.status(), await answer.text()).toBe(200);
  return (await answer.json() as { protocols: Array<{
    id: string;
    itemId: string;
    doseMg: number | null;
    frequency: string;
    times: string[];
    state: string;
  }> }).protocols;
};

const addLiquid = async (page: Page, productName: string, batch: string) => {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: productName });
  await page.getByLabel('Forma').selectOption('liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill(batch);
  await page.getByLabel('Protocolo').selectOption('ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
};

const stockInUse = async (page: Page, productName: string) => {
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, productName, 'L-1');
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: productName });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();
};

test('AC-026.1 NFR-004 a confirmed proposal applies dose, unit, frequency, time, and reason', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const email = await signUpCustomer(page, request);
  await stockInUse(page, product.name);

  const token = await customerToken(request, email);
  const before = await protocolsOf(request, token);
  expect(before).toHaveLength(1);
  expect(before[0]!.state).toBe('active');

  await page.getByRole('link', { name: 'Assistente' }).first().click();
  await expect(page).toHaveURL(/\/proposta$/u);
  await page.getByLabel('Descreva o protocolo').fill('500 mcg daily at 8am');
  await page.getByRole('button', { name: 'Propor' }).click();

  // The proposal arrives parsed and unsaved (NFR-004): the group's protocol is untouched.
  await expect(page.getByLabel('Dose')).toHaveValue('500');
  await expect(page.getByLabel('Unidade')).toHaveValue('mcg');
  await expect(page.getByLabel('Frequência')).toHaveValue('daily');
  await expect(page.getByLabel('Horário')).toHaveValue('08:00');
  const untouched = await protocolsOf(request, token);
  expect(untouched.map((row) => row.id)).toEqual(before.map((row) => row.id));
  expect(untouched[0]!.doseMg).toBeNull();

  await page.getByLabel('Item em uso').selectOption({ label: `${product.name} · Lote L-1` });
  await page.getByLabel('Motivo da confirmação').selectOption('titration_up');
  await page.getByRole('button', { name: 'Confirmar proposta' }).click();

  // The confirmation saves the chosen fields: 500 mcg converts to the 0.5 mg the stock counts.
  await expect(page).toHaveURL(/\/protocolos$/u);
  const saved = await protocolsOf(request, token);
  expect(saved).toHaveLength(1);
  expect(saved[0]!.doseMg).toBe(0.5);
  expect(saved[0]!.frequency).toBe('daily');
  expect(saved[0]!.times).toEqual(['08:00']);
  const adjustments = await request.get(`${origins.api}/v1/app/protocols/${saved[0]!.id}/adjustments`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(adjustments.status(), await adjustments.text()).toBe(200);
  const { adjustments: rows } = await adjustments.json() as { adjustments: Array<{
    reason: string;
    newDoseMg: number | null;
    note: string | null;
  }> };
  expect(rows[0]!.reason).toBe('titration_up');
  expect(rows[0]!.newDoseMg).toBe(0.5);
});

test('AC-026.1 ambiguous free text lists the ambiguity and saves only after the person fixes it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const email = await signUpCustomer(page, request);
  await stockInUse(page, product.name);
  const token = await customerToken(request, email);

  await page.getByRole('link', { name: 'Assistente' }).first().click();
  await page.getByLabel('Descreva o protocolo').fill('500 mcg mornings and 1 mg at night');
  await page.getByRole('button', { name: 'Propor' }).click();

  // Two amounts: the dose is an ambiguity, not a guess (001/FR-026).
  await expect(page.getByRole('alert')).toContainText('Ambiguidades');
  await expect(page.getByRole('alert')).toContainText('dose');
  await expect(page.getByLabel('Dose')).toHaveValue('');
  const before = await protocolsOf(request, token);
  expect(before[0]!.doseMg).toBeNull();

  // The person resolves the ambiguity and confirms; the write happens now, with the reason.
  await page.getByLabel('Dose').fill('0,5');
  await page.getByLabel('Horário').fill('08:00');
  await page.getByLabel('Item em uso').selectOption({ label: `${product.name} · Lote L-1` });
  await page.getByLabel('Motivo da confirmação').selectOption('manual');
  await page.getByRole('button', { name: 'Confirmar proposta' }).click();
  await expect(page).toHaveURL(/\/protocolos$/u);
  const saved = await protocolsOf(request, token);
  expect(saved[0]!.doseMg).toBe(0.5);
});
