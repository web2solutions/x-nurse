import { expect, test, type Page } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// T-106 (XNU-56, 001/FR-004, AC-004.1, decision 0011): the owner adds a dependent, gives a cycle
// to that member, and sends a single-use invitation. Another account accepts it, joins the group,
// and sees and confirms only the doses of its own cycle. Real screens, real API, real Postgres.

/** An in-use liquid item whose cycle (opened on save, AC-014.1) takes one dose at 08:00. */
const dailyDose = async (page: Page, productName: string) => {
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: productName });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  const item = page.getByTestId('inventory-row').filter({ hasText: productName });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: productName });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
};

test('AC-004.1 an invited member joins with their own account and sees only their own doses', async ({ page, browser, request }) => {
  test.setTimeout(240_000);
  const shelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const own = await publishProduct(request, shelf);
  const theirs = await publishProduct(request, shelf);
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Theo');
  await choose(page.getByLabel('Papel'), 'dependent');
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  await expect(page.getByRole('status')).toHaveText('Membro adicionado.');
  const theo = page.getByTestId('member-row').filter({ hasText: 'Theo' });
  await expect(theo).toContainText('Sem conta');

  await dailyDose(page, own.name);
  await dailyDose(page, theirs.name);
  await choose(page.getByLabel(`Membro de ${theirs.name}`), { label: 'Theo' });
  await expect(page.getByRole('status')).toHaveText('Membro do protocolo atualizado.');
  await expect(page.getByTestId('protocol-row').filter({ hasText: theirs.name })).toContainText('Theo');

  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await theo.getByRole('button', { name: 'Convidar Theo' }).click();
  const link = await page.getByLabel('Link do convite').inputValue();
  expect(link).toMatch(/\/convite\/[\w-]+$/u);

  // Another person signs up with their own account and accepts the link.
  const context = await browser.newContext();
  const member = await context.newPage();
  const memberEmail = await signUpCustomer(member, request);
  await member.goto(new URL(link).pathname);
  await member.getByRole('button', { name: 'Aceitar convite' }).click();
  await expect(member).toHaveURL(/\/hoje$/u);
  const memberDoses = member.getByTestId('dose-row');
  await expect(memberDoses).toHaveCount(1);
  await expect(memberDoses).toContainText(theirs.name);
  await memberDoses.getByRole('button', { name: /^Confirmar/u }).click();
  await member.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(memberDoses.getByText('Feita')).toBeVisible();

  // Group administration stays with the owner, and the link works only once.
  await member.goto('/configuracoes');
  await expect(member.getByRole('alert')).toHaveText('Somente o dono do grupo muda as configurações.');
  await member.goto(new URL(link).pathname);
  await member.getByRole('button', { name: 'Aceitar convite' }).click();
  await expect(member.getByRole('alert')).toHaveText('Este convite não vale mais. Peça um novo link a quem convidou.');

  // T-115 (001/FR-004, AC-023): a linked member reaches only their own progress (decision
  // 0011). The owner records the day's weight for their own member and for Theo; Theo's
  // account then opens the Progresso screen and sees only Theo's record.
  await page.getByRole('link', { name: 'Progresso' }).first().click();
  await expect(page.getByLabel('Membro')).not.toHaveValue('');
  const today = new Date().toLocaleDateString('en-CA');
  await page.getByLabel('Dia').fill(today);
  await page.getByLabel('Peso (kg)').fill('70.5');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.getByRole('status')).toHaveText('Peso salvo.');
  await choose(page.getByLabel('Membro'), { label: 'Theo' });
  await expect(page.getByTestId('record-row')).toHaveCount(0);
  await page.getByLabel('Peso (kg)').fill('34.2');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.getByRole('status')).toHaveText('Peso salvo.');
  await expect(page.getByTestId('record-row')).toHaveCount(1);

  await member.getByRole('link', { name: 'Progresso' }).first().click();
  const theoRecords = member.getByTestId('record-row');
  await expect(theoRecords).toHaveCount(1);
  await expect(theoRecords).toContainText('34,2');
  await expect(theoRecords.filter({ hasText: '70,5' })).toHaveCount(0);
  await context.close();

  // The owner sees both doses, the member's already taken, and the member linked to the account.
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await expect(page.getByTestId('dose-row')).toHaveCount(2);
  await expect(page.getByTestId('dose-row').filter({ hasText: theirs.name }).getByText('Feita')).toBeVisible();
  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await expect(theo).toContainText(memberEmail);
  await expect(theo.getByRole('button', { name: 'Convidar Theo' })).toHaveCount(0);
});
