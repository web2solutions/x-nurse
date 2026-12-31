import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import {
  api, bearer, db, member, newEmail, readyProfessional, signInMemberUi, signInProfessionalUi,
} from './nutrition-support';

// 009/FR-008, AC-008.1 (XNU-440): the real screen announces a refused attendance
// action, never claims its success, and the retry drives the real API against
// real Postgres. The refusal is injected once per endpoint with page.route;
// everything else is the product path.

const glance = { width: 1280, height: 800 };

async function approvedProfessional(page: Page, request: APIRequestContext) {
  const email = newEmail('pro');
  const token = await readyProfessional(request, email, 'Clara Refusal');
  await signInProfessionalUi(page, email);
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/pacientes');
  await expect(page.getByTestId('professional-status')).toHaveText('Approved');
  return { token, email };
}

async function sealedRecording(attendanceId: string): Promise<string | null> {
  const client = await db();
  try {
    const found = await client.query(
      'SELECT recording_sealed FROM attendances WHERE id = $1',
      [attendanceId],
    );
    const row = found.rows[0] as { recording_sealed: string | null } | undefined;
    return row?.recording_sealed ?? null;
  } finally {
    await client.end();
  }
}

test('009/FR-008 a late failure after another action and an unreadable take announce themselves (XNU-568)', async ({
  browser, page, request,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize(glance);
  const camera = () => {
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(
      document.createElement('canvas').captureStream(),
    );
  };
  await page.addInitScript(camera);
  const professionalContext = await browser.newContext({ viewport: glance });
  await professionalContext.addInitScript(camera);
  const professionalPage = await professionalContext.newPage();
  const patient = await member(request, 'pac');
  try {
    const { token } = await test.step('Professional enrollment and sign-in', () => (
      approvedProfessional(professionalPage, request)
    ));
    const grantId = await test.step('Accept and confirm diary access', async () => {
      const invitation = await request.post(`${api}/v1/app/nutrition/professionals`, {
        headers: bearer(patient.token),
        data: { sections: ['diary'], periodDays: 90 },
      });
      expect(invitation.ok()).toBe(true);
      const made = await invitation.json() as { token: string; grant: { id: string } };
      expect((await request.post(`${api}/v1/professional/invitations`, {
        headers: bearer(token), data: { token: made.token },
      })).status()).toBe(204);
      expect((await request.put(
        `${api}/v1/app/nutrition/professionals/${made.grant.id}/confirmation`,
        { headers: bearer(patient.token), data: {} },
      )).ok()).toBe(true);
      return made.grant.id;
    });
    const attendanceId = await test.step('Start attendance from the confirmed grant', async () => {
      await professionalPage.getByRole('button', { name: 'Refresh list' }).click();
      await professionalPage.getByTestId(`person-${grantId}`).click();
      await professionalPage.getByRole('button', { name: 'Start attendance' }).click();
      await expect(professionalPage.getByRole('heading', { name: 'Attendance' })).toBeVisible();
      const id = professionalPage.url().split('/').pop() ?? '';
      expect(id).toMatch(/^[0-9a-f-]{36}$/u);
      return id;
    });
    await test.step('Patient opens the attendance', async () => {
      await signInMemberUi(page, patient.email);
      await page.goto('/atendimento');
      await page.getByRole('link', { name: 'Abrir atendimento' }).click();
      await expect(page).toHaveURL(`/atendimento/${attendanceId}`);
    });

    const patientView = async () => {
      const view = await request.get(`${api}/v1/app/attendances/${attendanceId}`, {
        headers: bearer(patient.token),
      });
      expect(view.ok()).toBe(true);
      return view.json() as Promise<{
        professionalConsent: boolean;
        patientConsent: boolean;
        recordReleased: boolean;
        recordingStored: boolean;
      }>;
    };

    await test.step('A consent failure that lands after a successful release still announces itself', async () => {
      // Hold the first consent request until the release has been stored, so the
      // consent failure lands strictly after another action succeeded.
      let resolveConsent: ((options: {
        status: number; contentType: string; body: string;
      }) => void) | undefined;
      await page.route(new RegExp(`${api}/v1/app/attendances/${attendanceId}/consent$`), async (route) => {
        if (route.request().method() !== 'POST' || resolveConsent) {
          await route.continue();
          return;
        }
        await new Promise<void>((resolve) => {
          resolveConsent = (options) => {
            route.fulfill(options).then(() => resolve(), () => resolve());
          };
        });
      });
      await page.getByRole('button', { name: 'Consentir gravação' }).click();
      await page.getByRole('button', { name: 'Liberar registro' }).click();
      await expect.poll(async () => (await patientView()).recordReleased, { timeout: 15_000 })
        .toBe(true);
      expect(resolveConsent).toBeDefined();
      resolveConsent?.({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'unavailable', fields: [] }),
      });
      await expect(page.getByTestId('attendance-action-error'))
        .toHaveText(/O consentimento não foi registrado/u);
      expect((await patientView()).patientConsent).toBe(false);
      await page.getByRole('button', { name: 'Consentir gravação' }).click();
      await expect.poll(async () => (await patientView()).patientConsent, { timeout: 15_000 })
        .toBe(true);
      await expect(page.getByTestId('attendance-action-error')).toHaveCount(0);
    });

    await test.step('A take the browser cannot read releases Record and stores nothing', async () => {
      expect((await request.post(`${api}/v1/professional/attendances/${attendanceId}/consent`, {
        headers: bearer(token), data: {},
      })).ok()).toBe(true);
      await expect.poll(async () => {
        const view = await patientView();
        return view.professionalConsent && view.patientConsent;
      }, { timeout: 15_000 }).toBe(true);
      // The page learns both consents on its own one-second poll.
      await page.waitForTimeout(2_000);
      await page.evaluate(() => {
        FileReader.prototype.readAsDataURL = function readAsDataURL() {
          this.dispatchEvent(new Event('error'));
        };
      });
      await page.getByRole('button', { name: 'Gravar', exact: true }).click();
      await expect(page.getByText('Gravando.')).toBeVisible();
      await page.getByRole('button', { name: 'Parar' }).click();
      await expect(page.getByTestId('attendance-action-error'))
        .toHaveText(/não pôde ser lida/u);
      expect(await sealedRecording(attendanceId)).toBeNull();
      expect((await patientView()).recordingStored).toBe(false);
      // Record is usable again for a new take.
      await expect(page.getByRole('button', { name: 'Gravar', exact: true })).toBeEnabled();
    });
  } finally {
    await professionalContext.close();
  }
});

test('009/FR-008, AC-008.1 a refused attendance action shows its failure and stays retryable (XNU-440)', async ({
  browser, page, request,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize(glance);
  // A canvas stands in for the camera on both peers, as in the 023/FR-014 e2e
  // journeys. The signaling, the API and the database stay real.
  const camera = () => {
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(
      document.createElement('canvas').captureStream(),
    );
  };
  await page.addInitScript(camera);
  const professionalContext = await browser.newContext({ viewport: glance });
  await professionalContext.addInitScript(camera);
  const professionalPage = await professionalContext.newPage();
  const patient = await member(request, 'pac');
  try {
    const { token } = await test.step('Professional enrollment and sign-in', () => (
      approvedProfessional(professionalPage, request)
    ));
    const grantId = await test.step('Accept and confirm diary access', async () => {
      const invitation = await request.post(`${api}/v1/app/nutrition/professionals`, {
        headers: bearer(patient.token),
        data: { sections: ['diary'], periodDays: 90 },
      });
      expect(invitation.ok()).toBe(true);
      const made = await invitation.json() as { token: string; grant: { id: string } };
      expect((await request.post(`${api}/v1/professional/invitations`, {
        headers: bearer(token), data: { token: made.token },
      })).status()).toBe(204);
      expect((await request.put(
        `${api}/v1/app/nutrition/professionals/${made.grant.id}/confirmation`,
        { headers: bearer(patient.token), data: {} },
      )).ok()).toBe(true);
      return made.grant.id;
    });
    const attendanceId = await test.step('Start attendance from the confirmed grant', async () => {
      await professionalPage.getByRole('button', { name: 'Refresh list' }).click();
      await professionalPage.getByTestId(`person-${grantId}`).click();
      await professionalPage.getByRole('button', { name: 'Start attendance' }).click();
      await expect(professionalPage.getByRole('heading', { name: 'Attendance' })).toBeVisible();
      const id = professionalPage.url().split('/').pop() ?? '';
      expect(id).toMatch(/^[0-9a-f-]{36}$/u);
      return id;
    });
    await test.step('Patient opens the attendance and the real call connects', async () => {
      await signInMemberUi(page, patient.email);
      await page.goto('/atendimento');
      await page.getByRole('link', { name: 'Abrir atendimento' }).click();
      await expect(page).toHaveURL(`/atendimento/${attendanceId}`);
      await expect(professionalPage.getByText(`Patient address: /atendimento/${attendanceId}`))
        .toBeVisible();
      // The remote video receives the professional tracks once the real
      // offer/answer/ice exchange over the API connects the two peers.
      await expect.poll(async () => page.evaluate(() => {
        const remote = document.querySelectorAll('video')[1];
        return remote ? remote.srcObject !== null : false;
      }), { timeout: 60_000 }).toBe(true);
    });

    const patientView = async () => {
      const view = await request.get(`${api}/v1/app/attendances/${attendanceId}`, {
        headers: bearer(patient.token),
      });
      expect(view.ok()).toBe(true);
      return view.json() as Promise<{
        professionalConsent: boolean;
        patientConsent: boolean;
        recordReleased: boolean;
        recordingStored: boolean;
      }>;
    };
    const refuseOnce = async (method: string, path: string) => {
      let refused = false;
      await page.route(new RegExp(`${api}/v1/app/attendances/${attendanceId}${path}$`), async (route) => {
        if (route.request().method() === method && !refused) {
          refused = true;
          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'unavailable', fields: [] }),
          });
          return;
        }
        await route.continue();
      });
    };

    await test.step('Consent refusal announces itself and a retry records it', async () => {
      await refuseOnce('POST', '/consent');
      await page.getByRole('button', { name: 'Consentir gravação' }).click();
      await expect(page.getByTestId('attendance-action-error'))
        .toHaveText(/O consentimento não foi registrado/u);
      expect((await patientView()).patientConsent).toBe(false);
      await page.getByRole('button', { name: 'Consentir gravação' }).click();
      await expect.poll(async () => (await patientView()).patientConsent, { timeout: 15_000 })
        .toBe(true);
      await expect(page.getByTestId('attendance-action-error')).toHaveCount(0);
    });

    await test.step('Release refusal announces itself and a retry records it', async () => {
      await refuseOnce('POST', '/release');
      await page.getByRole('button', { name: 'Liberar registro' }).click();
      await expect(page.getByTestId('attendance-action-error'))
        .toHaveText(/A liberação não foi registrada/u);
      expect((await patientView()).recordReleased).toBe(false);
      await page.getByRole('button', { name: 'Liberar registro' }).click();
      await expect.poll(async () => (await patientView()).recordReleased, { timeout: 15_000 })
        .toBe(true);
      await expect(page.getByTestId('attendance-action-error')).toHaveCount(0);
    });

    await test.step('A refused store keeps the take and a retry persists it on Postgres', async () => {
      expect((await request.post(`${api}/v1/professional/attendances/${attendanceId}/consent`, {
        headers: bearer(token), data: {},
      })).ok()).toBe(true);
      await expect.poll(async () => {
        const view = await patientView();
        return view.professionalConsent && view.patientConsent;
      }, { timeout: 15_000 }).toBe(true);
      // The page learns both consents on its own one-second poll.
      await page.waitForTimeout(2_000);
      await refuseOnce('POST', '/recording');
      await page.getByRole('button', { name: 'Gravar', exact: true }).click();
      await expect(page.getByText('Gravando.')).toBeVisible();
      await page.getByRole('button', { name: 'Parar' }).click();
      await expect(page.getByTestId('attendance-action-error'))
        .toHaveText(/A gravação não foi guardada/u);
      expect(await sealedRecording(attendanceId)).toBeNull();
      expect((await patientView()).recordingStored).toBe(false);
      await page.getByRole('button', { name: 'Guardar de novo' }).click();
      await expect(page.getByText('Gravação guardada.')).toBeVisible();
      expect(await sealedRecording(attendanceId)).toBeTruthy();
      expect((await patientView()).recordingStored).toBe(true);
    });

    await test.step('A refused deletion keeps the recording and a retry deletes it', async () => {
      await refuseOnce('DELETE', '/recording');
      await page.getByRole('button', { name: 'Apagar gravação' }).click();
      await expect(page.getByTestId('attendance-action-error'))
        .toHaveText(/A gravação não foi apagada/u);
      expect(await sealedRecording(attendanceId)).toBeTruthy();
      await page.getByRole('button', { name: 'Apagar gravação' }).click();
      await expect(page.getByRole('button', { name: 'Apagar gravação' })).toHaveCount(0);
      expect(await sealedRecording(attendanceId)).toBeNull();
      expect((await patientView()).recordingStored).toBe(false);
    });
  } finally {
    await professionalContext.close();
  }
});
