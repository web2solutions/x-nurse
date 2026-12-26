import { expect, test } from '@playwright/test';
import {
  api, bearer, logInto, member, newEmail, readyProfessional, seedFoods, signInProfessionalUi,
} from './nutrition-support';

const media = '/Users/eduardo/Library/Application Support/Cursor/AgentStores/cursor_agent_stores/bc-1896fe53-33ff-45d4-96b2-6965dd3dca34/files/media';

test('capture clinic proof PNGs', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'clinic-proof');
  const proEmail = newEmail('clinic-proof-pro');
  const proToken = await readyProfessional(request, proEmail, 'Proof Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Arroz proof',
    category: 'Leguminosas',
    nutrients: { calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3 },
  }]);
  const { today } = await (await request.get(`${api}/v1/app/nutrition/day`, {
    headers: bearer(owner.token),
  })).json() as { today: string };
  expect(await logInto(request, owner.token, today, 'lunch', [{ foodId: foodId!, grams: 100 }])).toBe(201);
  const grantsPath = `${api}/v1/app/nutrition/professionals`;
  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['diary', 'plan', 'body'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  })).status()).toBe(204);
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });

  const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto('/profissional');
  await expect(page.getByTestId('dashboard-illustration')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${media}/clinic-dashboard.png`, fullPage: true });

  await page.goto(`/pacientes/${invited.grant.id}`);
  await expect(page.getByTestId('granted-diary')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('nutrition-plate')).toBeVisible();
  await page.screenshot({ path: `${media}/clinic-patient-chart.png`, fullPage: true });

  const attendance = await request.post(`${api}/v1/professional/attendances`, {
    headers: bearer(proToken),
    data: { grantId: invited.grant.id },
  });
  expect(attendance.status(), await attendance.text()).toBe(201);
  const { id: attendanceId } = await attendance.json() as { id: string };
  await page.goto(`/pacientes/atendimento/${attendanceId}`);
  await expect(page.getByText(new RegExp(attendanceId))).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${media}/clinic-attendance.png`, fullPage: true });
});