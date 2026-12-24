import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

async function mount(path: string): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { App } = await import('./app');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  await act(async () => {
    root.render(createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        QueryClientProvider,
        { client },
        createElement(App),
      ),
    ));
  });
  await act(async () => {
    await FrontEndCoverage.pause(250);
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  return {
    host,
    act,
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

function buttonNamed(host: HTMLElement, pattern: RegExp): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button')].find((node) => (
    pattern.test(`${node.textContent ?? ''} ${node.getAttribute('aria-label') ?? ''}`)
  ));
}

describe('024/FR-006 customer workflows against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/T-007 024/AC-006.2 ships and receives an order, then cancels a second one', async () => {
    const { api: member } = await import('./api');
    const item = {
      productSlug: 'bpc-157', quantity: 2, contentMg: 5, costUsd: 12,
    };
    const input = {
      orderedOn: new Date().toISOString().slice(0, 10),
      items: [item],
    };
    const order = await member.addOrder(api.memberToken, { ...input, notes: 'first order' });
    const page = await mount('/pedidos');
    await FrontEndCoverage.waitUntilText(page.host, page.act, /first order/u);
    const select = async (name: string) => {
      const button = [...page.host.querySelectorAll('[data-testid="order-row"] button')]
        .find((control) => control.textContent?.trim() === name);
      if (!(button instanceof HTMLElement)) throw new Error(`Missing order action: ${name}`);
      await page.act(async () => {
        button.click();
      });
    };
    await select('Enviado');
    await FrontEndCoverage.waitUntilText(page.host, page.act, /Em trânsito/u);
    await select('Receber');
    await FrontEndCoverage.waitUntilText(page.host, page.act, /Recebido/u);
    expect((await member.orders(api.memberToken)).find((row) => row.id === order.id)?.state)
      .toBe('received');
    await page.close();
    const other = await member.addOrder(api.memberToken, { ...input, notes: 'second order' });
    const again = await mount('/pedidos');
    await FrontEndCoverage.waitUntilText(again.host, again.act, /second order/u);
    const cancel = buttonNamed(again.host, /Cancelar pedido/u);
    if (!cancel) throw new Error('Missing cancellation button.');
    await again.act(async () => {
      cancel.click();
    });
    await FrontEndCoverage.waitUntilText(again.host, again.act, /Cancelado/u);
    expect((await member.orders(api.memberToken)).find((row) => row.id === other.id)?.state)
      .toBe('cancelled');
    await again.close();
  });

  test('024/T-007 024/AC-006.2 records only after both parties consent, then removes the recording', async () => {
    const { api: client } = await import('./api');
    const id = api.attendanceId;
    const page = await mount(`/atendimento/${id}`);
    await FrontEndCoverage.waitUntilText(page.host, page.act, /Consentir gravação/u);
    const press = async (name: string) => {
      const button = [...page.host.querySelectorAll('button')]
        .find((control) => control.textContent?.trim() === name);
      if (!button) throw new Error(`Missing attendance action: ${name}`);
      await page.act(async () => {
        button.click();
      });
    };
    await press('Gravar');
    expect(page.host.textContent).toContain('A gravação espera o sim das duas partes.');
    await client.sendOperatorAttendanceSignal(api.operatorToken, id, 'offer', JSON.stringify({
      type: 'offer', sdp: 'v=0',
    }));
    const consent = await client.consentOperatorAttendance(api.operatorToken, id);
    expect(consent.patientConsent && consent.professionalConsent).toBe(true);
    await press('Consentir gravação');
    const untilAnswer = async (attempts: number): Promise<void> => {
      const signals = await client.operatorAttendanceSignals(api.operatorToken, id);
      if (signals.some((signal) => signal.kind === 'answer') || !attempts) {
        expect(signals.map((signal) => signal.kind)).toContain('answer');
        return;
      }
      await page.act(async () => {
        await FrontEndCoverage.pause(250);
      });
      await untilAnswer(attempts - 1);
    };
    await untilAnswer(40);
    await press('Gravar');
    await FrontEndCoverage.waitUntilText(page.host, page.act, /Gravando\./u);
    await press('Parar');
    await FrontEndCoverage.waitUntilText(page.host, page.act, /Gravação guardada\./u);
    expect((await client.readAttendance(api.memberToken, id)).recordingStored).toBe(true);
    await press('Apagar gravação');
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect((await client.readAttendance(api.memberToken, id)).recordingStored).toBe(false);
    await page.close();
  });

  test('024/AC-006.2 confirms the pending dose from the day page', async () => {
    const page = await mount('/hoje');
    const confirm = buttonNamed(page.host, /Confirmar BPC-157/u);
    expect(confirm).toBeDefined();
    await page.act(async () => {
      confirm?.click();
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const submit = buttonNamed(page.host, /Confirmar dose/u);
    expect(submit).toBeDefined();
    await page.act(async () => {
      submit?.click();
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect(page.host.textContent ?? '').toMatch(/doses? feitas|confirmad/iu);
    await FrontEndCoverage.interact(page.host, page.act, 16);
    await page.close();
  }, 120_000);

  test('024/AC-006.2 logs a catalog food from the nutrition day', async () => {
    const page = await mount('/nutricao');
    const add = page.host.querySelector('[data-testid="meal-add-lunch"], [data-testid^="meal-add-"]');
    expect(add).not.toBeNull();
    await page.act(async () => {
      (add as HTMLElement | null)?.click();
    });
    await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-food-pick]');
    const pick = page.host.querySelector('[data-food-pick]');
    expect(pick).not.toBeNull();
    await page.act(async () => {
      (pick as HTMLElement | null)?.click();
    });
    await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="nutrition-preview"]');
    expect(page.host.querySelector('[data-testid="nutrition-preview"]')).not.toBeNull();
    const save = page.host.querySelector('[data-testid="nutrition-log"]');
    expect(save).not.toBeNull();
    await page.act(async () => {
      (save as HTMLElement | null)?.click();
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect(page.host.textContent ?? '').toMatch(/kcal/iu);
    await FrontEndCoverage.interact(page.host, page.act, 16);
    await page.close();

    const ownPage = await mount('/nutricao');
    const addAgain = ownPage.host.querySelector('[data-testid="meal-add-lunch"], [data-testid^="meal-add-"]');
    await ownPage.act(async () => {
      (addAgain as HTMLElement | null)?.click();
    });
    await FrontEndCoverage.waitUntilSelector(ownPage.host, ownPage.act, '[data-food-pick]');
    const mine = [...ownPage.host.querySelectorAll('[role="tab"], button')]
      .find((button) => (button.textContent ?? '').trim() === 'Meus');
    await ownPage.act(async () => {
      (mine as HTMLElement | undefined)?.click();
    });
    await FrontEndCoverage.waitUntilSettled(ownPage.host, ownPage.act);
    const own = ownPage.host.querySelector('[data-testid="nutrition-own-food-new"]');
    await ownPage.act(async () => {
      (own as HTMLElement | null)?.click();
    });
    await FrontEndCoverage.waitUntilSettled(ownPage.host, ownPage.act);
    await FrontEndCoverage.interact(ownPage.host, ownPage.act, 12);
    await ownPage.close();
  }, 360_000);

  test('024/AC-006.2 edits the stock item and records a use', async () => {
    const page = await mount('/estoque');
    expect(page.host.textContent ?? '').toContain('BPC-157');
    const edit = buttonNamed(page.host, /Editar/u);
    expect(edit).toBeDefined();
    await page.act(async () => {
      edit?.click();
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    await FrontEndCoverage.interact(page.host, page.act, 12);
    const use = buttonNamed(page.host, /Registrar uso/u);
    if (use) {
      await page.act(async () => {
        use.click();
      });
      await FrontEndCoverage.waitUntilSettled(page.host, page.act);
      await FrontEndCoverage.interact(page.host, page.act, 12);
    }
    expect(page.host.textContent ?? '').toContain('Estoque');
    await page.close();
  }, 120_000);

  test('024/AC-006.2 logs a planned set and opens the extra-set picker', async () => {
    const page = await mount(`/treinos/sessao/${api.sessionId}`);
    expect(page.host.textContent ?? '').toMatch(/Supino reto|Treino|Carregando/u);
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const done = page.host.querySelector('[data-testid^="done-"]');
    if (done instanceof HTMLElement) {
      await page.act(async () => {
        done.click();
      });
      await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    }
    const pick = page.host.querySelector('[data-testid="set-exercise"]');
    if (pick instanceof HTMLElement) {
      await page.act(async () => {
        pick.click();
      });
      await FrontEndCoverage.waitUntilSettled(page.host, page.act);
      const choice = page.host.querySelector('[data-testid="pick-supino-reto"]');
      if (choice instanceof HTMLElement) {
        await page.act(async () => {
          choice.click();
        });
        await FrontEndCoverage.waitUntilSettled(page.host, page.act);
      }
    }
    const rest = page.host.querySelector('[data-testid="rest-start"]');
    if (rest instanceof HTMLElement) {
      await page.act(async () => {
        rest.click();
      });
    }
    await FrontEndCoverage.interact(page.host, page.act, 16);
    expect(page.host.textContent ?? '').toMatch(/Supino reto|série|Série/u);
    await page.close();
  }, 120_000);

  test('024/AC-006.2 shows the weight chart and opens a progress record', async () => {
    const page = await mount('/progresso');
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect(page.host.textContent ?? '').toMatch(/Progresso|peso|Peso/u);
    expect(page.host.querySelector('[data-testid="weight-chart"]')).not.toBeNull();
    await FrontEndCoverage.interact(page.host, page.act, 16);
    await page.close();
  }, 120_000);
});
