import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();
const barcode = '5901234123457';
const programId = '00000000-0000-4000-8000-000000000809';
const foodId = '00000000-0000-4000-8000-000000000803';
let colleagueToken = '';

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

function click(node: Element | null | undefined): void {
  if (node instanceof HTMLElement) node.click();
}

function fillOwnFood(host: HTMLElement, name: string): void {
  const form = host.querySelector('[data-testid="nutrition-own-food-form"]');
  if (!(form instanceof HTMLFormElement)) return;
  const named = form.querySelector('input[data-autofocus]');
  if (named instanceof HTMLInputElement) FrontEndCoverage.writeField(named, name);
  const portion = form.querySelector('input[type="number"]');
  if (portion instanceof HTMLInputElement) FrontEndCoverage.writeField(portion, '100');
  const required = [...form.querySelectorAll('input[required][type="number"]')];
  const values = ['100', '120', '8', '20', '1'];
  required.forEach((field, index) => {
    if (field instanceof HTMLInputElement) FrontEndCoverage.writeField(field, values[index] ?? '1');
  });
}

describe('024/FR-006 remaining public, program, barcode, and recipe paths', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    colleagueToken = await api.registerMember('gaps-colleague@example.test');
    const pending = await fetch(`${api.origin}/v1/app/legal/pending`, {
      headers: { authorization: `Bearer ${colleagueToken}` },
    });
    const documents = await pending.json() as { documents?: { kind: string; version: number }[] };
    await Promise.all((documents.documents ?? []).map((document) => fetch(
      `${api.origin}/v1/app/legal/accept`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${colleagueToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ kind: document.kind, version: document.version }),
      },
    )));
    const today = new Date().toISOString().slice(0, 10);
    await fetch(`${api.origin}/v1/app/nutrition/plan/meals`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        localDay: today,
        mealSlot: 'lunch',
        items: [{ foodId, ownFoodId: null, grams: 120 }],
      }),
    });
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 opens a shared protocol, a shared calendar, and a team program', async () => {
    const missingProtocol = await mount('/p/protocolo/token');
    await FrontEndCoverage.waitUntilSelector(
      missingProtocol.host,
      missingProtocol.act,
      '[data-testid="public-protocol-missing"]',
      20000,
    );
    expect(missingProtocol.host.querySelector('[data-testid="public-protocol-missing"]')).not.toBeNull();
    await missingProtocol.close();

    const missingCalendar = await mount('/p/agenda/token');
    await FrontEndCoverage.waitUntilSelector(
      missingCalendar.host,
      missingCalendar.act,
      '[data-testid="public-calendar-missing"]',
      20000,
    );
    expect(missingCalendar.host.querySelector('[data-testid="public-calendar-missing"]')).not.toBeNull();
    await missingCalendar.close();

    const listed = await fetch(`${api.origin}/v1/app/protocols`, {
      headers: { authorization: `Bearer ${api.memberToken}` },
    });
    expect(listed.status).toBe(200);
    const protocols = await listed.json() as { protocols?: { id?: string }[] };
    const protocolId = protocols.protocols?.[0]?.id ?? '';
    expect(protocolId).not.toBe('');
    const shared = await fetch(`${api.origin}/v1/app/protocols/${protocolId}/share`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(shared.status).toBe(200);
    const link = await shared.json() as { link?: { token?: string } };
    const protocolToken = link.link?.token ?? '';
    expect(protocolToken).not.toBe('');
    const protocol = await mount(`/p/protocolo/${protocolToken}`);
    await FrontEndCoverage.waitUntilSelector(
      protocol.host,
      protocol.act,
      '[data-testid="public-protocol"]',
      20000,
    );
    expect(protocol.host.textContent ?? '').toMatch(/BPC-157|Substância/u);
    await protocol.close();

    const calendar = await fetch(`${api.origin}/v1/app/sharing/calendar`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(calendar.status).toBe(200);
    const calendarBody = await calendar.json() as { calendar?: { token?: string } };
    const calendarToken = calendarBody.calendar?.token ?? '';
    expect(calendarToken).not.toBe('');
    const agenda = await mount(`/p/agenda/${calendarToken}`);
    await FrontEndCoverage.waitUntilSelector(
      agenda.host,
      agenda.act,
      '[data-testid="public-calendar"]',
      20000,
    );
    expect(agenda.host.textContent ?? '').toMatch(/Próximos 7 dias|Sem dose/u);
    await agenda.close();

    const missingProgram = await mount('/treinos/programas/programa-inexistente');
    await FrontEndCoverage.waitUntilSelector(
      missingProgram.host,
      missingProgram.act,
      '[data-testid="program-missing"]',
      20000,
    );
    expect(missingProgram.host.querySelector('[data-testid="program-missing"]')).not.toBeNull();
    await missingProgram.close();

    const program = await mount(`/treinos/programas/${programId}`);
    await FrontEndCoverage.waitUntilSelector(
      program.host,
      program.act,
      '[data-testid="program-summary"]',
      20000,
    );
    expect(program.host.textContent ?? '').toMatch(/Força de cobertura|Supino reto/u);
    await program.act(async () => {
      click(program.host.querySelector('[data-testid="use-program"]'));
    });
    await FrontEndCoverage.waitUntilSelector(
      program.host,
      program.act,
      '[data-testid="confirm-switch"]',
      20000,
    );
    await program.act(async () => {
      click(program.host.querySelector('[data-testid="confirm-switch"]'));
    });
    await FrontEndCoverage.waitUntilSettled(program.host, program.act);
    expect(program.host.textContent ?? '').toMatch(/plano|Plano|Força/u);
    await program.close();

    const again = await mount(`/treinos/programas/${programId}`);
    await FrontEndCoverage.waitUntilSelector(
      again.host,
      again.act,
      '[data-testid="program-summary"]',
      20000,
    );
    expect(again.host.textContent ?? '').toMatch(/Seu plano ativo|já usou este programa/u);
    await again.close();
  }, 360_000);

  test('024/AC-006.2 reads a barcode, saves the food, and writes a recipe', async () => {
    const foods = await mount('/nutricao/alimentos?parte=catalogo');
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="barcode-open"]'));
    });
    await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, '[data-testid="barcode-text"]');
    const typed = foods.host.querySelector('[data-testid="barcode-text"]');
    if (typed instanceof HTMLInputElement) {
      await foods.act(async () => {
        FrontEndCoverage.writeField(typed, '12');
      });
    }
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="barcode-find"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    expect(foods.host.textContent ?? '').toMatch(/barcode|código|Code|dígito/iu);
    if (typed instanceof HTMLInputElement) {
      await foods.act(async () => {
        FrontEndCoverage.writeField(typed, barcode);
      });
    }
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="barcode-find"]'));
    });
    await FrontEndCoverage.waitUntilSelector(
      foods.host,
      foods.act,
      '[data-testid="nutrition-own-food-form"]',
      20000,
    );
    await foods.act(async () => {
      fillOwnFood(foods.host, 'Iogurte de cobertura');
    });
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="nutrition-own-food-save"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.close();

    const found = await mount('/nutricao/alimentos?parte=catalogo');
    await found.act(async () => {
      click(found.host.querySelector('[data-testid="barcode-open"]'));
    });
    await FrontEndCoverage.waitUntilSelector(found.host, found.act, '[data-testid="barcode-text"]');
    const again = found.host.querySelector('[data-testid="barcode-text"]');
    if (again instanceof HTMLInputElement) {
      await found.act(async () => {
        FrontEndCoverage.writeField(again, barcode);
      });
    }
    await found.act(async () => {
      click(found.host.querySelector('[data-testid="barcode-find"]'));
    });
    await FrontEndCoverage.waitUntilSelector(
      found.host,
      found.act,
      '[data-testid="barcode-found"]',
      20000,
    );
    expect(found.host.textContent ?? '').toContain('Iogurte de cobertura');
    await found.act(async () => {
      click([...found.host.querySelectorAll('button')]
        .find((button) => /o rótulo mudou/iu.test(button.textContent ?? '')));
    });
    await FrontEndCoverage.waitUntilSelector(
      found.host,
      found.act,
      '[data-testid="nutrition-own-food-form"]',
      20000,
    );
    await found.close();

    const recipes = await mount('/nutricao/alimentos?parte=catalogo');
    await recipes.act(async () => {
      click(recipes.host.querySelector('[data-testid="recipe-new"]'));
    });
    await FrontEndCoverage.waitUntilSelector(recipes.host, recipes.act, '[data-testid="recipe-form"]');
    const recipeName = recipes.host.querySelector('[data-testid="recipe-form"] input[data-autofocus]');
    if (recipeName instanceof HTMLInputElement) {
      await recipes.act(async () => {
        FrontEndCoverage.writeField(recipeName, 'Panela de cobertura');
      });
    }
    const search = recipes.host.querySelector('[data-testid="nutrition-food-search"]');
    if (search instanceof HTMLInputElement) {
      await recipes.act(async () => {
        FrontEndCoverage.writeField(search, 'Arroz');
      });
    }
    await FrontEndCoverage.waitUntilSelector(
      recipes.host,
      recipes.act,
      'button[data-testid^="nutrition-food-"]',
      20000,
    );
    await recipes.act(async () => {
      click(recipes.host.querySelector('button[data-testid^="nutrition-food-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(recipes.host, recipes.act);
    const saveRecipe = recipes.host.querySelector('[data-testid="recipe-save"]');
    expect(saveRecipe).toBeInstanceOf(HTMLButtonElement);
    expect(saveRecipe instanceof HTMLButtonElement ? saveRecipe.disabled : true).toBe(false);
    await recipes.act(async () => {
      click(saveRecipe);
    });
    await FrontEndCoverage.waitUntilSettled(recipes.host, recipes.act);
    const recipesTab = [...recipes.host.querySelectorAll('[role="tab"], button')]
      .find((node) => (node.textContent ?? '').trim() === 'Receitas');
    await recipes.act(async () => {
      click(recipesTab);
    });
    await FrontEndCoverage.waitUntilSettled(recipes.host, recipes.act);
    expect(recipes.host.textContent ?? '').toContain('Panela de cobertura');
    await recipes.act(async () => {
      click(recipes.host.querySelector('[aria-label="Editar Panela de cobertura"]'));
    });
    await FrontEndCoverage.waitUntilSelector(recipes.host, recipes.act, '[data-testid="recipe-form"]');
    await recipes.act(async () => {
      click([...recipes.host.querySelectorAll('button')]
        .find((button) => /Voltar|Fechar|Cancelar/u.test(button.textContent ?? '')));
    });
    await FrontEndCoverage.waitUntilSettled(recipes.host, recipes.act);
    const remove = recipes.host.querySelector('[aria-label="Excluir Panela de cobertura"]');
    await recipes.act(async () => {
      click(remove);
    });
    await FrontEndCoverage.waitUntilSettled(recipes.host, recipes.act);
    await recipes.act(async () => {
      click(recipes.host.querySelector('[aria-label="Confirmar exclusão de Panela de cobertura"]'));
    });
    await FrontEndCoverage.waitUntilSettled(recipes.host, recipes.act);
    await recipes.close();
  }, 360_000);

  test('024/AC-006.2 opens meal photo, copies a plan day, and leaves a follow', async () => {
    const nutrition = await mount('/nutricao');
    await nutrition.act(async () => {
      click(nutrition.host.querySelector('[data-testid^="meal-add-"]'));
    });
    await FrontEndCoverage.waitUntilSelector(nutrition.host, nutrition.act, '[data-testid="photo-open"]');
    await nutrition.act(async () => {
      click(nutrition.host.querySelector('[data-testid="photo-open"]'));
    });
    await FrontEndCoverage.waitUntilSettled(nutrition.host, nutrition.act);
    const accept = nutrition.host.querySelector('[data-testid="photo-accept"]');
    if (accept instanceof HTMLElement) {
      await nutrition.act(async () => {
        click(accept);
      });
      await FrontEndCoverage.waitUntilSettled(nutrition.host, nutrition.act);
    }
    const photo = nutrition.host.querySelector('[data-testid="photo-file"]');
    if (photo instanceof HTMLInputElement) {
      const png = Uint8Array.from(
        atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
        (char) => char.charCodeAt(0),
      );
      const file = new File([png], 'prato.png', { type: 'image/png' });
      Object.defineProperty(photo, 'files', { configurable: true, value: [file] });
      await nutrition.act(async () => {
        photo.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await FrontEndCoverage.waitUntilSettled(nutrition.host, nutrition.act);
    }
    expect(nutrition.host.textContent ?? '').toMatch(/photo|foto|Search foods|Log from/iu);
    await nutrition.close();

    const plan = await mount('/nutricao/plano');
    await FrontEndCoverage.waitUntilSettled(plan.host, plan.act);
    const copy = plan.host.querySelector('[data-testid="plan-copy"]');
    if (copy instanceof HTMLElement) {
      await plan.act(async () => {
        click(copy);
      });
      await FrontEndCoverage.waitUntilSelector(plan.host, plan.act, '[data-testid^="plan-copy-to-"]', 20000);
      await plan.act(async () => {
        click(plan.host.querySelector('[data-testid^="plan-copy-to-"]'));
      });
      await plan.act(async () => {
        click(plan.host.querySelector('[data-testid="plan-copy-confirm"]'));
      });
      await FrontEndCoverage.waitUntilSettled(plan.host, plan.act);
    }
    expect(plan.host.textContent ?? '').toMatch(/Plano|semana/u);
    await plan.close();

    const issued = await fetch(`${api.origin}/v1/app/training/follows/code`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(issued.status).toBe(201);
    const codeBody = await issued.json() as { code?: string };
    const requested = await fetch(`${api.origin}/v1/app/training/follows/requests`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${colleagueToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ code: codeBody.code ?? '' }),
    });
    expect(requested.status).toBe(201);
    const social = await mount('/treinos/social');
    await FrontEndCoverage.waitUntilSelector(
      social.host,
      social.act,
      '[data-testid^="reject-follow-"]',
      20000,
    );
    await social.act(async () => {
      click(social.host.querySelector('[data-testid^="reject-follow-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(social.host, social.act);
    await FrontEndCoverage.waitUntilSelector(
      social.host,
      social.act,
      '[data-testid^="lift-block-"]',
      20000,
    );
    await social.act(async () => {
      click(social.host.querySelector('[data-testid^="lift-block-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(social.host, social.act);
    const again = await fetch(`${api.origin}/v1/app/training/follows/requests`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${colleagueToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ code: codeBody.code ?? '' }),
    });
    expect(again.status).toBe(201);
    await social.close();
    const accepted = await mount('/treinos/social');
    const acceptFollow = accepted.host.querySelector('[data-testid^="accept-follow-"]');
    if (acceptFollow instanceof HTMLElement) {
      await accepted.act(async () => {
        click(acceptFollow);
      });
      await FrontEndCoverage.waitUntilSettled(accepted.host, accepted.act);
    }
    const revoke = accepted.host.querySelector('[data-testid^="revoke-"]');
    if (revoke instanceof HTMLElement) {
      await accepted.act(async () => {
        click(revoke);
      });
      await FrontEndCoverage.waitUntilSettled(accepted.host, accepted.act);
    }
    const lift = accepted.host.querySelector('[data-testid^="lift-block-"]');
    if (lift instanceof HTMLElement) {
      await accepted.act(async () => {
        click(lift);
      });
      await FrontEndCoverage.waitUntilSettled(accepted.host, accepted.act);
    }
    expect(accepted.host.textContent ?? '').toMatch(/Colegas|seguir/u);
    await accepted.close();
  }, 360_000);
});
