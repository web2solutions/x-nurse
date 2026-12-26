import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// S3 schedule remainder (001/T-110, T-112): protocol edit, the second time of day, the ad-hoc
// cycle for the member, dose edit, and a retroactive batch. Real screens, real API, real Postgres.
// The dose note is also the proof of 002/T-114 (XNU-95): sealed at rest, opened for the reader.

const addLiquid = async (
  page: Page,
  productName: string,
  batch: string,
  protocolName?: string,
) => {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: productName });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill(batch);
  if (protocolName) {
    await choose(page.getByLabel('Protocolo'), { label: protocolName });
  } else {
    await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  }
  await page.getByRole('button', { name: 'Salvar item' }).click();
};

test('AC-011.2 AC-018.1 AC-019.1 AC-019.2 AC-020.2 a protocol drives the day and a batch confirms it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name, 'L-1');
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await expect(protocol.getByText('Avulso')).toBeVisible();
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await editor.getByLabel('Segundo horário').fill('20:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
  await expect(protocol).toContainText('20:00');

  // Deleting the second time leaves one (AC-011.2).
  await protocol.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog').getByLabel('Segundo horário').fill('');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(protocol).not.toContainText('20:00');
  await expect(protocol).toContainText('08:00');

  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  await choose(page.getByRole('dialog').getByLabel('Item em uso'), { label: `${product.name} · Lote L-1` });
  await page.getByLabel('Dose (mg)').fill('1');
  await page.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar protocolo' }).click();
  await expect(page.getByRole('alert')).toHaveText('Já existe um protocolo aberto para este produto.');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const dose = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(dose.getByText('Pendente')).toBeVisible();
  await page.reload();
  await expect(dose).toHaveCount(1);
  await expect(dose.getByText('Pendente')).toBeVisible();
  await dose.getByRole('button', { name: /^Confirmar/u }).click();
  // A suggested site opens the choice dialog; submitting it confirms with the suggestion
  // (001/FR-022, XNU-175).
  await page.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(dose.getByText('Feita')).toBeVisible();

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await dose.getByRole('button', { name: /^Desfazer/u }).click();
  await expect(dose.getByText('Pendente')).toBeVisible();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await dose.getByRole('button', { name: /^Rejeitar/u }).click();
  await expect(dose.getByText('Rejeitada')).toBeVisible();
  await page.reload();
  await expect(dose.getByText('Rejeitada')).toBeVisible();
  await dose.getByRole('button', { name: /^Desfazer/u }).click();
  await expect(dose.getByText('Pendente')).toBeVisible();

  await dose.getByRole('button', { name: /^Editar/u }).click();
  await page.getByRole('dialog').getByLabel('Dose (mg)').fill('1');
  await page.getByLabel('Nota').fill('ajustada');
  await page.getByRole('button', { name: 'Salvar dose' }).click();
  await expect(dose).toContainText('ajustada');

  // 002/T-114 (XNU-95): the column holds the envelope, never the plaintext note; the authorized
  // reader still sees the plaintext after a reload.
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const found = await owner.query(
      `SELECT d.note FROM scheduled_doses d
       JOIN protocols p ON p.id = d.protocol_id
       WHERE p.name = $1 LIMIT 1`,
      [product.name],
    );
    const stored = (found.rows[0] as { note: string | null } | undefined)?.note ?? null;
    expect(stored).toMatch(/^v1\./u);
    expect(stored).not.toContain('ajustada');
  } finally {
    await owner.end();
  }
  await page.reload();
  await expect(page.getByTestId('dose-row').filter({ hasText: product.name }))
    .toContainText('ajustada');
  await dose.getByRole('button', { name: /^Confirmar/u }).click();
  await page.getByRole('button', { name: 'Confirmar dose' }).click();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('9 mg de 10 mg');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await dose.getByRole('button', { name: /^Desfazer/u }).click();
  await dose.getByRole('button', { name: /^Editar/u }).click();
  await page.getByRole('dialog').getByLabel('Dose (mg)').fill('0,5');
  await page.getByRole('button', { name: 'Salvar dose' }).click();
  await expect(page.getByRole('status')).toHaveText('Dose atualizada.');
  await page.getByRole('button', { name: 'Confirmar lote' }).click();
  await choose(page.getByLabel('Item em uso'), { label: product.name });
  await page.getByLabel('Primeira quantidade (mg)').fill('0,2');
  await page.getByLabel('Segunda quantidade (mg)').fill('0,3');
  await page.getByRole('button', { name: 'Registrar lote' }).click();
  await expect(page.getByRole('status')).toHaveText('Lote registrado e a dose de hoje confirmada.');
  await expect(dose.getByText('Feita')).toBeVisible();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await protocol.getByRole('button', { name: 'Pausar' }).click();
  await expect(protocol.getByText('Pausado')).toBeVisible();
  await protocol.getByRole('button', { name: 'Retomar' }).click();
  await expect(protocol.getByText('Ativo')).toBeVisible();
  await protocol.getByRole('button', { name: 'Concluir' }).click();
  // 016/FR-026: completing asks first.
  await page.getByRole('dialog', { name: /^Concluir / }).getByRole('button', { name: 'Concluir' }).click();
  await expect(protocol.getByText('Concluído')).toBeVisible();
});

test('AC-014.1 AC-014.2 saving an item opens one cycle for the member, and a linked item does not open another', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const email = await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name, 'L-1');
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row');
  await expect(protocol).toHaveCount(1);
  await expect(protocol).toContainText(email);
  await expect(protocol).toContainText('Avulso');
  await expect(protocol).toContainText('Lote L-1');

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name, 'L-2');
  await expect(page.getByRole('alert')).toHaveText('Já existe um protocolo aberto para este produto. Escolha-o para ligar o item.');
  await choose(page.getByLabel('Protocolo'), { label: product.name });
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await expect(protocol).toHaveCount(1);
  await expect(protocol).toContainText('Lote L-2');
  await expect(protocol).toContainText(email);
});

// 001/T-110 AC-010.1, AC-013.1: completing a cycle records the group's local day as its end and
// later item edits keep it completed; a new protocol for the item is created once, and a second
// open cycle of the product is refused. AC-011.1 (no weekday) is refused by the API and PGlite
// tests: the form always sends a weekday for a weekly protocol.
test('AC-010.1 AC-013.1 a completed cycle keeps its end day, and a product gets one open cycle', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name, 'L-1');
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const adHoc = page.getByTestId('protocol-row').filter({ hasText: 'Avulso' });
  await adHoc.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('dialog', { name: /^Concluir / }).getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo concluído.');
  await expect(adHoc.getByText('Concluído')).toBeVisible();
  const today = await page.evaluate(() => new Date().toLocaleDateString('pt-BR'));
  await expect(adHoc.getByTestId('ended-on')).toHaveText(`Encerrado em ${today}`);

  // Editing the linked item later leaves the cycle completed (AC-010.1).
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await item.getByRole('button', { name: `Editar ${product.name}` }).click();
  await page.getByRole('dialog').getByLabel('Apelido').fill('Frasco A');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Item atualizado.');
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await expect(adHoc.getByText('Concluído')).toBeVisible();
  await expect(adHoc.getByTestId('ended-on')).toHaveText(`Encerrado em ${today}`);

  // A new weekly protocol for the item is created once; a second open cycle is refused (AC-013.1).
  const create = async () => {
    await page.getByRole('button', { name: 'Novo protocolo' }).click();
    const dialog = page.getByRole('dialog');
    await choose(dialog.getByLabel('Item em uso'), { label: `${product.name} · Lote L-1` });
    await dialog.getByLabel('Dose (mg)').fill('0,5');
    await dialog.getByLabel('Horário', { exact: true }).fill('08:00');
    await choose(dialog.getByLabel('Frequência'), 'weekly');
    await dialog.getByRole('checkbox', { name: 'Quarta' }).check();
    await page.getByRole('button', { name: 'Salvar protocolo' }).click();
  };
  await create();
  await expect(page.getByRole('status')).toHaveText('Protocolo criado.');
  const weekly = page.getByTestId('protocol-row').filter({ hasText: 'Semanal' });
  await expect(weekly).toHaveCount(1);
  await expect(weekly.getByText('Ativo')).toBeVisible();
  await create();
  await expect(page.getByRole('alert')).toHaveText('Já existe um protocolo aberto para este produto.');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByTestId('protocol-row')).toHaveCount(2);
});
