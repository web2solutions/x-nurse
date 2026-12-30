import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ptSite } from './origins';
import confirmOfficeWrite from './office-write';
import {
  createOperator, db, resetAttempts, seedExercise, seedProgram, signInSuperAdminUi, site,
  withLaunchState,
} from './training-support';

// 007/T-115: the public pages and the launch switch — noindex while off, labeled conflicts,
// confirmed-only fields while on, and the audited super-admin change. Real screens, real API,
// real Postgres. Every test here depends on the switch, so each body runs inside
// withLaunchState: CI runs parallel workers and an unlocked flip from another spec can land
// in the middle of this file's page load.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

/** A visitor page without any account, as a stranger's browser would load the site. */
async function visitor(page: Page, path: string) {
  const guest = await page.context().browser()!.newPage();
  const response = await guest.goto(ptSite(site, path));
  return { guest, response };
}

test('AC-009.1 launch off: the conflict page is noindex, out of the sitemap, and shows both values labeled', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const name = `Supino conf litígio ${randomUUID().slice(0, 8)}`;
    const client = await db();
    let normalized = '';
    try {
      await client.query(
        `INSERT INTO library_exercises (id, name, normalized_name, primary_muscle, conflicting_muscle)
         VALUES ($1, $2, $3, 'peito', 'ombro')`,
        [randomUUID(), name, name.toLowerCase()],
      );
      normalized = name.toLowerCase();
    } finally {
      await client.end();
    }

    const { guest } = await visitor(page, `/exercicios/${encodeURIComponent(normalized)}`);
    // The labeled values live in the value list; the wave-3 sheet stage repeats the muscle.
    const values = guest.getByTestId('value-list');
    await expect(values.getByText('peito')).toBeVisible();
    await expect(values.getByText('ombro')).toBeVisible();
    await expect(guest.getByText('conteúdo editorial').first()).toBeVisible();
    await expect(guest.getByText('em conflito')).toBeVisible();
    expect(await guest.content()).toContain('noindex');
    await guest.close();

    const sitemap = await page.request.get(`${site}/sitemap.xml`);
    expect(await sitemap.text()).not.toContain(`/exercicios/${normalized}`);
  });
});

test('AC-009.2 the public page body has no source key, no raw page, and no media', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const client = await db();
    let programId = '';
    try {
      programId = await seedProgram(client, {
        title: 'Página limpa',
        sourceKey: 'e2e-source-key-secreto',
        days: [{
          label: 'Dia A',
          lines: [{
            exerciseName: 'Supino', setCount: 3, repLow: 6, repHigh: 8,
          }],
        }],
      });
    } finally {
      await client.end();
    }

    const { guest } = await visitor(page, `/programas/${programId}`);
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Página limpa');
    const body = await guest.content();
    expect(body).not.toContain('e2e-source-key-secreto');
    expect(body).not.toContain('sourceKey');
    expect(body).not.toContain('source_key');
    expect(await guest.locator('img, video, audio').count()).toBe(0);
    await guest.close();
  });
});

test('AC-009.3 launch on: only the confirmed field is present', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    const client = await db();
    let programId = '';
    try {
      programId = await seedProgram(client, {
        title: 'Título confirmado',
        days: [{
          label: 'Dia oculto',
          lines: [{
            exerciseName: 'Supino', setCount: 3, repLow: 6, repHigh: 8,
          }],
        }],
      });
      await client.query('UPDATE programs SET confirmed_fields = $2 WHERE id = $1', [programId, ['title']]);
    } finally {
      await client.end();
    }

    const { guest } = await visitor(page, `/programas/${programId}`);
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Título confirmado');
    expect(await guest.content()).not.toContain('Dia oculto');
    expect(await guest.content()).not.toContain('noindex');
    await guest.close();
  });
});

test('AC-009.4 the public page body is the title, the days, the exercises, the counts, the ranges, and the rest', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const client = await db();
    let programId = '';
    try {
      programId = await seedProgram(client, {
        title: 'Estrutura completa',
        days: [
          {
            label: 'Dia puxar',
            lines: [{
              exerciseName: 'Puxada alta', setCount: 4, repLow: 8, repHigh: 10, restSeconds: 90,
            }],
          },
          {
            label: 'Dia empurrar',
            lines: [{
              exerciseName: 'Supino reto', setCount: 3, repLow: 6, repHigh: 8,
            }],
          },
        ],
      });
    } finally {
      await client.end();
    }

    const { guest } = await visitor(page, `/programas/${programId}`);
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Estrutura completa');
    await expect(guest.getByRole('heading', { name: 'Dia puxar' })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Dia empurrar' })).toBeVisible();
    // The wave-3 bar stage repeats the exercise name; the body list is the paragraph.
    await expect(guest.getByRole('paragraph').filter({ hasText: 'Puxada alta' })).toBeVisible();
    await expect(guest.getByText('4 séries de 8–10 repetições · descanso 90s')).toBeVisible();
    await expect(guest.getByText('3 séries de 6–8 repetições')).toBeVisible();
    await guest.close();
  });
});

test('AC-009.5 the launch switch needs the current password and the change is audited', async ({ page }) => {
  test.setTimeout(180_000);
  await withLaunchState(false, async () => {
    const operator = createOperator('super admin');
    await signInSuperAdminUi(page, operator);
    await page.getByRole('tab', { name: 'Lançamento', exact: true }).click();
    await expect(page.getByTestId('launch-state')).toHaveText('fora do ar');

    await page.getByTestId('launch-password').fill('senha errada mas longa');
    await page.getByTestId('launch-toggle').click();
    await confirmOfficeWrite(page);
    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('Não foi possível confirmar a alteração do lançamento. Verifique sua senha e tente novamente.');
    await expect(alert).not.toContainText('Seu papel não permite esta ação.');
    await expect(page.getByTestId('launch-state')).toHaveText('fora do ar');

    await page.getByTestId('launch-password').fill('operator long password');
    await page.getByTestId('launch-toggle').click();
    await confirmOfficeWrite(page);
    await expect(page.getByTestId('launch-state')).toHaveText('no ar');

    const client = await db();
    try {
      const { rows } = await client.query<{ action: string; email: string; occurred_at: Date }>(
        `SELECT a.action, o.email, a.occurred_at FROM audit_events a
         JOIN operators o ON o.id::text = a.operator_id::text
         WHERE o.email = $1 AND a.action = 'launch:write'
         ORDER BY a.occurred_at DESC LIMIT 1`,
        [operator],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.email).toBe(operator);
      expect(Date.now() - rows[0]!.occurred_at.getTime()).toBeLessThan(120_000);
    } finally {
      await client.end();
    }
  });
});

test('XNU-125 the launch switch explains it governs training and food pages and the effects of each state', async ({ page }) => {
  test.setTimeout(180_000);
  await withLaunchState(false, async () => {
    const operator = createOperator('super admin');
    await signInSuperAdminUi(page, operator);
    await page.getByRole('tab', { name: 'Lançamento', exact: true }).click();
    await expect(page.getByTestId('launch-state')).toHaveText('fora do ar');

    await expect(page.getByTestId('launch-scope')).toContainText('exercícios e programas de treino');
    await expect(page.getByTestId('launch-scope')).toContainText('fichas de alimentos');
    await expect(page.getByTestId('launch-effects')).toContainText('noindex');
    await expect(page.getByTestId('launch-effects')).toContainText('treino e de alimentos');
    await expect(page.getByTestId('launch-confirm-hint')).toContainText('somente os campos confirmados');

    await page.getByTestId('launch-password').fill('operator long password');
    await page.getByTestId('launch-toggle').click();
    await confirmOfficeWrite(page);
    await expect(page.getByTestId('launch-state')).toHaveText('no ar');

    await expect(page.getByTestId('launch-effects')).toContainText('apenas os campos confirmados');
    await expect(page.getByTestId('launch-effects')).toContainText('não é encontrado nem listado');
    await expect(page.getByTestId('launch-confirm-hint')).toContainText('noindex');

    await page.getByTestId('launch-password').fill('operator long password');
    await page.getByTestId('launch-toggle').click();
    await confirmOfficeWrite(page);
    await expect(page.getByTestId('launch-state')).toHaveText('fora do ar');
  });
});

test('AC-009.6 launch off: a visitor without an account sees both conflict values labeled, noindex', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const name = `Exercício conflito ${randomUUID().slice(0, 8)}`;
    const client = await db();
    try {
      await seedExercise(client, { name });
      await client.query(
        'UPDATE library_exercises SET primary_muscle = $2, conflicting_muscle = $3 WHERE name = $1',
        [name, 'costas', 'peito'],
      );
    } finally {
      await client.end();
    }

    const { guest, response } = await visitor(page, `/exercicios/${encodeURIComponent(name.toLowerCase())}`);
    expect(response?.status()).toBe(200);
    // The labeled values live in the value list; the wave-3 sheet stage repeats the muscle.
    const values = guest.getByTestId('value-list');
    await expect(values.getByText('costas')).toBeVisible();
    await expect(values.getByText('peito')).toBeVisible();
    await expect(guest.getByText('em conflito')).toBeVisible();
    await expect(guest.getByText('conteúdo editorial').first()).toBeVisible();
    expect(await guest.content()).toContain('noindex');
    await guest.close();
  });
});
