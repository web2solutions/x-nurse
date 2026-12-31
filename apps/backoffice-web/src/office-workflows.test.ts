import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import {
  createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import acceptWrite from '../../../tools/test-coverage/office-write';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { AccountsPage } from './pages/accounts';
import { AffiliatesPage } from './pages/affiliates';
import { EditorialPage } from './pages/editorial';
import { NutritionAdminPage } from './pages/nutrition';
import { OperatorsPage } from './pages/operators';
import { ProductEditorPage } from './pages/product-editor';
import { TrainingExercisesPage, TrainingProgramsPage } from './pages/training';

const api = new LiveCoverageApi();
const productId = '00000000-0000-4000-8000-000000000802';

function SignedIn({ children }: { children: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    start({
      status: 'signed_in',
      token: api.operatorToken,
      email: 'root@example.test',
      roles: ['super admin'],
    });
  }, [start]);
  if (!session) return null;
  return children;
}

async function mount(path: string, route: string, view: ReactElement): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([{ path: route, element: view }], { initialEntries: [path] });
  await act(async () => {
    root.render(createElement(
      LanguageProvider,
      null,
      createElement(
        OfficeSessionProvider,
        null,
        createElement(SignedIn, null, createElement(RouterProvider, { router })),
      ),
    ));
  });
  await act(async () => {
    await FrontEndCoverage.pause(200);
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  return {
    host,
    act,
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      router.dispose();
      host.remove();
    },
  };
}

function click(node: Element | null | undefined): void {
  if (node instanceof HTMLElement) node.click();
}

function fill(node: Element | null, value: string): void {
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
    FrontEndCoverage.writeField(node, value);
  }
}

function choose(node: Element | null, value?: string): void {
  if (!(node instanceof HTMLSelectElement)) return;
  const option = value
    ? [...node.options].find((entry) => entry.value === value)
    : [...node.options].find((entry) => entry.value !== '');
  if (!option) return;
  const control = node;
  control.value = option.value;
  const EventCtor = node.ownerDocument.defaultView?.Event ?? Event;
  node.dispatchEvent(new EventCtor('change', { bubbles: true }));
}

/**
 * A saved food replaces its row, which closes the panel. A slow save leaves the old panel on
 * screen first, so look again until the field shows the saved value.
 */
async function openSavedRow(
  { host, act }: Pick<Awaited<ReturnType<typeof mount>>, 'host' | 'act'>,
  field: string,
  saved: RegExp,
  toggle?: Element | null,
  started = Date.now(),
): Promise<void> {
  await FrontEndCoverage.waitUntilSettled(host, act);
  const fact = host.querySelector(`[data-testid="food-fact-${field}"]`);
  if (fact instanceof HTMLElement) await act(async () => { fact.click(); });
  await FrontEndCoverage.waitUntilSettled(host, act);
  const row = host.querySelector(`[data-testid="prov-field-${field}"]`);
  if (saved.test(row?.textContent ?? '')) return;
  if (Date.now() - started >= 20_000) throw new Error(`Missing the saved ${field}.`);
  // The button also closes the panel, so leave an open one alone while it loads.
  const open = host.querySelector('[data-testid^="provenance-panel-"]') !== null
    || /Carregando proveniência|Loading provenance/u.test(host.textContent ?? '');
  if (!open) {
    const id = toggle?.getAttribute('data-testid');
    let button = host.querySelector(id ? `[data-testid="${id}"]` : 'button[data-testid^="provenance-"]');
    if (!button) {
      await act(async () => { click(host.querySelector('button[aria-label="Abrir linha"]')); });
      button = host.querySelector(id ? `[data-testid="${id}"]` : 'button[data-testid^="provenance-"]');
    }
    await act(async () => { click(button); });
  }
  await openSavedRow({ host, act }, field, saved, toggle, started);
}

describe('024/FR-006 office workflows against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 opens food provenance and the catalog editor', async () => {
    const foods = await mount('/nutricao/alimentos', '/nutricao/alimentos', createElement(NutritionAdminPage));
    expect(foods.host.textContent ?? '').toMatch(/Arroz|Foods|Alimentos/u);
    const create = [...foods.host.querySelectorAll('button')].find((node) => (
      /Novo alimento|New food/u.test(node.textContent ?? '')
    ));
    await foods.act(async () => {
      click(create);
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      fill(foods.host.querySelector('[data-testid="create-name-pt"]'), 'Feijão de cobertura');
      fill(foods.host.querySelector('[data-testid="create-name-en"]'), 'Coverage beans');
      choose(foods.host.querySelector('[data-testid="create-category"]'));
      choose(foods.host.querySelector('[data-testid="create-serving-unit"]'));
      fill(foods.host.querySelector('[data-testid="create-serving-size"]'), '100');
      fill(foods.host.querySelector('[data-testid="create-nutrient-calories"]'), '170');
      fill(foods.host.querySelector('[data-testid="create-nutrient-protein"]'), '10');
      fill(foods.host.querySelector('[data-testid="create-nutrient-carbohydrate"]'), '10');
      fill(foods.host.querySelector('[data-testid="create-nutrient-fat"]'), '10');
    });
    const createForm = foods.host.querySelector('[data-testid="create-food"] form');
    await foods.act(async () => {
      if (createForm instanceof HTMLFormElement) createForm.requestSubmit();
      else click(foods.host.querySelector('[data-testid="create-submit"]'));
    });
    await acceptWrite();
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    expect(foods.host.querySelector('[data-testid="nutrition-admin-error"]')?.textContent ?? '')
      .toBe('');
    const search = foods.host.querySelector('input[type="search"]');
    await foods.act(async () => {
      fill(search, 'Feijão de cobertura');
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('button[aria-label="Abrir linha"]'));
    });
    await foods.act(async () => {
      click([...foods.host.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === 'Edição') ?? null);
    });
    const createdName = foods.host.querySelector('[data-testid^="food-name-pt-"]');
    expect(createdName instanceof HTMLInputElement ? createdName.value : '').toBe('Feijão de cobertura');
    expect(foods.host.textContent).toContain('Porção');
    expect(foods.host.textContent).toContain('Calorias');
    const provenance = foods.host.querySelector('[data-testid^="provenance-"]');
    expect(provenance).not.toBeNull();
    await foods.act(async () => {
      click(provenance);
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    expect(foods.host.querySelector('[data-testid^="provenance-panel-"]')).not.toBeNull();
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="food-fact-protein"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid^="confirm-working-"]'));
    });
    await acceptWrite();
    const waitFor = async (selector: string) => {
      await FrontEndCoverage.waitUntilSelector(foods.host, foods.act, selector, 20_000);
    };
    await openSavedRow(foods, 'protein', /Confirmado por/u);
    expect(foods.host.querySelector('[data-testid="prov-confirmer-protein"]')).not.toBeNull();
    const estimate = async (key: string, value: string) => {
      await foods.act(async () => {
        click(foods.host.querySelector(`[data-testid="food-fact-${key}"]`));
      });
      await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
      await foods.act(async () => {
        fill(foods.host.querySelector('[data-testid^="estimate-value-"]'), value);
        fill(foods.host.querySelector('[data-testid^="estimate-min-"]'), '100');
        fill(foods.host.querySelector('[data-testid^="estimate-max-"]'), '300');
      });
      const submit = foods.host.querySelector<HTMLButtonElement>('[data-testid^="estimate-submit-"]');
      expect(submit?.disabled).toBe(false);
      await foods.act(async () => { click(submit); });
      await acceptWrite();
    };
    await estimate('vitaminB9', '400');
    await waitFor('[data-testid^="estimate-error-"]');
    expect(foods.host.querySelector('[data-testid="estimate-vitaminB9"]')).toBeNull();
    await estimate('vitaminB9', '200');
    await waitFor('[data-testid="estimate-accept-vitaminB9"]');
    expect(foods.host.querySelector('[data-testid="estimate-vitaminB9"]')?.textContent)
      .toMatch(/pendente|pending/iu);
    const accept = foods.host.querySelector('[data-testid="estimate-accept-vitaminB9"]');
    await foods.act(async () => { click(accept); });
    await acceptWrite();
    await openSavedRow(foods, 'vitaminB9', /200/u);
    expect(foods.host.querySelector('[data-testid="prov-field-vitaminB9"]')?.textContent).toContain('200');
    expect(foods.host.querySelector('[data-testid^="estimate-error-"]')).toBeNull();
    await foods.close();

    const editor = await mount(`/catalogo/${productId}`, '/catalogo/:id', createElement(ProductEditorPage));
    expect(editor.host.textContent ?? '').not.toBe('');
    await FrontEndCoverage.interact(editor.host, editor.act, 24);
    await editor.close();
  }, 360_000);

  test('024/AC-006.2 exercises accounts, affiliates, and editorial desks', async () => {
    const accounts = await mount('/contas', '/contas', createElement(AccountsPage));
    expect(accounts.host.textContent ?? '').not.toBe('');
    await accounts.act(async () => {
      click(accounts.host.querySelector('tr.cursor-pointer'));
    });
    await FrontEndCoverage.waitUntilSettled(accounts.host, accounts.act);
    expect(accounts.host.querySelector('[data-testid="account-detail"]')).not.toBeNull();
    await FrontEndCoverage.interact(accounts.host, accounts.act, 24);
    await accounts.close();

    const affiliates = await mount('/afiliados', '/afiliados', createElement(AffiliatesPage));
    expect(affiliates.host.textContent ?? '').toMatch(/coverage-aff|Afiliados|Affiliates/u);
    await affiliates.act(async () => {
      click(affiliates.host.querySelector('[data-testid="affiliate-row-coverage-aff"]'));
    });
    await FrontEndCoverage.waitUntilSettled(affiliates.host, affiliates.act);
    expect(affiliates.host.querySelector('[data-testid="affiliate-detail"]')).not.toBeNull();
    await FrontEndCoverage.interact(affiliates.host, affiliates.act, 24);
    await affiliates.close();

    const editorial = await mount('/artigos', '/artigos', createElement(EditorialPage, { kind: 'article' }));
    expect(editorial.host.textContent ?? '').not.toBe('');
    await editorial.act(async () => {
      click(editorial.host.querySelector('tr.cursor-pointer'));
    });
    await FrontEndCoverage.waitUntilSettled(editorial.host, editorial.act);
    await FrontEndCoverage.interact(editorial.host, editorial.act, 24);
    await editorial.close();
  }, 360_000);

  test('024/AC-006.2 confirms a training exercise and reveals sealed health data', async () => {
    const training = await mount('/medicina-esportiva/exercicios', '/medicina-esportiva/exercicios', createElement(TrainingExercisesPage));
    await FrontEndCoverage.waitUntilSelector(training.host, training.act, '[role="tab"]');
    const launchTab = [...training.host.querySelectorAll('[role="tab"]')]
      .find((node) => node.textContent?.trim() === 'Lançamento');
    if (!(launchTab instanceof HTMLElement)) throw new Error('Missing launch tab');
    await training.act(async () => { launchTab.click(); });
    await FrontEndCoverage.waitUntilSelector(training.host, training.act, '[data-testid="launch-password"]');
    await FrontEndCoverage.waitUntilSelector(
      training.host,
      training.act,
      '[data-testid="launch-toggle"]:not([disabled])',
    );
    const submitLaunch = () => {
      const form = training.host.querySelector('[data-testid="launch-panel"] form');
      if (!form) throw new Error('Missing launch form');
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    };
    const launchPassword = training.host.querySelector('[data-testid="launch-password"]');
    if (launchPassword instanceof HTMLInputElement) {
      await training.act(async () => {
        fill(launchPassword, 'wrong password');
      });
    }
    await training.act(async () => {
      submitLaunch();
    });
    await acceptWrite();
    await FrontEndCoverage.waitUntilSettled(training.host, training.act);
    const { host, act } = training;
    await FrontEndCoverage.waitUntilSelector(host, act, '[role="alert"]', 5000);
    // 007/AC-009.5, XNU-298: an authorized admin's wrong password is a
    // confirmation failure, not a role denial; the successful toggles still run.
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/confirmar|confirmed/iu);
    expect(host.querySelector('[role="alert"]')?.textContent).not.toMatch(/papel|role/iu);
    const state = () => host.querySelector('[data-testid="launch-state"]')?.textContent;
    const original = state();
    const toggle = async (expected: RegExp) => {
      await act(async () => { fill(launchPassword, 'operator long password'); });
      await act(async () => { submitLaunch(); });
      await acceptWrite();
      const badge = host.querySelector<HTMLElement>('[data-testid="launch-state"]')!;
      await FrontEndCoverage.waitUntilText(badge, act, expected);
      expect(host.querySelector('[role="alert"]')).toBeNull();
    };
    const live = /^(no ar|live)$/iu;
    const offline = /^(fora do ar|not live)$/iu;
    await toggle(live.test(original ?? '') ? offline : live);
    expect(state()).not.toBe(original);
    await toggle(live.test(original ?? '') ? live : offline);
    expect(state()).toBe(original);
    const libraryTab = [...host.querySelectorAll('[role="tab"]')]
      .find((node) => node.textContent?.trim() === 'Biblioteca');
    if (!(libraryTab instanceof HTMLElement)) throw new Error('Missing library tab');
    await act(async () => { libraryTab.click(); });
    await FrontEndCoverage.waitUntilSelector(host, act, 'button[aria-label="Abrir linha"]');
    await act(async () => {
      click(host.querySelector('button[aria-label="Abrir linha"]'));
    });
    await act(async () => {
      click([...host.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === 'Edição'));
    });
    await act(async () => {
      fill(host.querySelector('[data-testid^="equipment-"]'), 'Barra');
    });
    const muscle = training.host.querySelector('[data-testid^="muscle-"]');
    if (muscle instanceof HTMLInputElement) {
      await training.act(async () => {
        fill(muscle, 'peito');
      });
    }
    await training.act(async () => {
      click(training.host.querySelector('[data-testid^="save-exercise-"]'));
    });
    await acceptWrite();
    await FrontEndCoverage.waitUntilSettled(training.host, training.act);
    expect(training.host.textContent ?? '').toMatch(/Exercício|Exercise|exerc/iu);
    const retireExercise = host.querySelector<HTMLElement>('[data-testid^="retire-exercise-"]');
    if (!retireExercise) throw new Error('Missing retirement button for exercise');
    const exerciseRow = `[data-testid="${host.querySelector('[data-testid^="admin-exercise-"]')?.getAttribute('data-testid')}"]`;
    await act(async () => { retireExercise.click(); });
    await acceptWrite(true);
    const exerciseDeadline = Date.now() + 5000;
    const untilExerciseRemoved = async (): Promise<void> => {
      if (!retireExercise.isConnected || Date.now() >= exerciseDeadline) return;
      await act(async () => { await FrontEndCoverage.pause(50); });
      await untilExerciseRemoved();
    };
    await untilExerciseRemoved();
    expect(host.querySelector('[role="alert"]')?.textContent).toBeUndefined();
    expect(retireExercise.isConnected).toBe(false);
    expect(host.querySelector(exerciseRow)).toBeNull();
    await training.close();

    const programs = await mount('/medicina-esportiva/programas', '/medicina-esportiva/programas', createElement(TrainingProgramsPage));
    const programHost = programs.host;
    const programAct = programs.act;
    await programAct(async () => {
      click(programHost.querySelector('button[aria-label="Abrir linha"]'));
    });
    await programAct(async () => {
      click([...programHost.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === 'Edição'));
    });
    const titleToggle = () => programHost.querySelector<HTMLInputElement>('[data-testid^="confirm-title-"]');
    const checked = titleToggle()?.checked;
    const toggleTitle = async () => {
      await programAct(async () => { click(titleToggle()); });
      await acceptWrite();
      await FrontEndCoverage.waitUntilSettled(programHost, programAct);
    };
    await toggleTitle();
    expect(titleToggle()?.checked).toBe(!checked);
    await toggleTitle();
    expect(titleToggle()?.checked).toBe(checked);
    const save = '[data-testid^="save-program-"]';
    await programAct(async () => {
      fill(programHost.querySelector('[data-testid^="program-title-"]'), 'Rotina revisada');
    });
    expect(programHost.querySelector<HTMLButtonElement>(save)?.disabled).toBe(false);
    await programAct(async () => { click(programHost.querySelector(save)); });
    await acceptWrite();
    const saved = `${save}[aria-label$="Rotina revisada"]:disabled`;
    await FrontEndCoverage.waitUntilSelector(programHost, programAct, saved, 5000);
    expect(programHost.querySelector(save)?.getAttribute('aria-label')).toContain('Rotina revisada');
    const retireProgram = programHost.querySelector<HTMLElement>('[data-testid^="retire-program-"]');
    if (!retireProgram) throw new Error('Missing retirement button for program');
    const programRow = `[data-testid="${programHost.querySelector('[data-testid^="admin-program-"]')?.getAttribute('data-testid')}"]`;
    await programAct(async () => { retireProgram.click(); });
    await acceptWrite(true);
    const programDeadline = Date.now() + 5000;
    const untilProgramRemoved = async (): Promise<void> => {
      if (!retireProgram.isConnected || Date.now() >= programDeadline) return;
      await programAct(async () => { await FrontEndCoverage.pause(50); });
      await untilProgramRemoved();
    };
    await untilProgramRemoved();
    expect(programHost.querySelector('[role="alert"]')?.textContent).toBeUndefined();
    expect(retireProgram.isConnected).toBe(false);
    expect(programHost.querySelector(programRow)?.textContent).toMatch(/aposentado|retired/iu);
    await programs.close();

    const accounts = await mount('/contas', '/contas', createElement(AccountsPage));
    await FrontEndCoverage.waitUntilText(accounts.host, accounts.act, /member@example\.test/u);
    const memberRow = [...accounts.host.querySelectorAll('tr.cursor-pointer')]
      .find((row) => row.textContent?.includes('member@example.test'));
    if (!memberRow) throw new Error('Missing member account row.');
    await accounts.act(async () => {
      click(memberRow);
    });
    await FrontEndCoverage.waitUntilSettled(accounts.host, accounts.act);
    const panel = '[data-testid="health-reveal"]';
    const waitFor = (selector: string) => FrontEndCoverage.waitUntilSelector(
      accounts.host,
      accounts.act,
      `${panel} ${selector}`,
    );
    await waitFor('[data-testid^="reveal-item-"]');
    const duration = accounts.host.querySelector(`${panel} select`);
    await accounts.act(async () => { choose(duration, '10'); });
    const button = (target: string, name: RegExp) => [
      ...document.querySelectorAll<HTMLButtonElement>(`${target} button`),
    ].find((node) => name.test(node.textContent?.trim() ?? ''));
    await accounts.act(async () => {
      click(button(panel, /Salvar duração|Save duration/u));
    });
    await acceptWrite();
    await waitFor('[data-testid="reveal-notice"]');
    expect(accounts.host.querySelector('[data-testid="reveal-notice"]')?.textContent)
      .toMatch(/10 min/u);
    const revealed = '[data-testid="revealed-content"]';
    expect(accounts.host.querySelector(revealed)).toBeNull();
    await accounts.act(async () => { click(button(panel, /^(Revelar|Reveal)$/u)); });
    const reason = document.querySelector('textarea[aria-describedby]');
    if (!(reason instanceof HTMLTextAreaElement)) throw new Error('Missing reason field');
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('button')]
      .filter((node) => /^(Revelar|Reveal)$/u.test(node.textContent?.trim() ?? ''))
      .at(-1);
    expect(confirm?.disabled).toBe(true);
    await accounts.act(async () => { fill(reason, 'Conferência de registro solicitada'); });
    expect(confirm?.disabled).toBe(false);
    await accounts.act(async () => { click(confirm); });
    await waitFor(revealed);
    expect(accounts.host.querySelector(`${revealed} dd`)?.textContent).toMatch(/\S/u);
    await accounts.close();
  }, 360_000);

  test('008/FR-012, 024/T-007 keeps the imported calories after accepting a correction', async () => {
    const id = await api.seedCalorieMismatch();
    const foods = await mount('/nutricao/alimentos', '/nutricao/alimentos', createElement(NutritionAdminPage));
    const search = foods.host.querySelector('input[type="search"]');
    await foods.act(async () => {
      if (search instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(search, 'Alimento importado');
      }
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    const control = (name: string) => foods.host.querySelector(`[data-testid="${name}-${id}"]`);
    const open = async () => {
      if (!control('provenance')) {
        await foods.act(async () => {
          click(foods.host.querySelector('button[aria-label="Abrir linha"]'));
        });
      }
      await foods.act(async () => { click(control('provenance')); });
      await FrontEndCoverage.waitUntilSelector(
        foods.host,
        foods.act,
        `[data-testid="provenance-origin-imported-${id}"]`,
        20_000,
      );
    };
    try {
      await open();
      await foods.act(async () => {
        click(foods.host.querySelector('[data-testid="food-fact-calories"]'));
      });
      await FrontEndCoverage.waitUntilSelector(
        foods.host,
        foods.act,
        `[data-testid="calorie-correction-value-${id}"]`,
        20_000,
      );
      await foods.act(async () => { fill(control('calorie-correction-value'), '80'); });
      await foods.act(async () => { click(control('calorie-correction-save')); });
      await acceptWrite();
      await openSavedRow(foods, 'calories', /80/u, control('provenance'));
      const data = foods.host.querySelector('[data-testid="prov-field-calories"]');
      expect(data?.textContent).toContain('80');
      expect(data?.textContent).toContain('10');
      expect(data?.textContent).toMatch(/em conflito|in conflict/iu);
      expect(control('calorie-correction')).toBeNull();
      expect(control('provenance-flags')?.textContent).toContain('Calorias divergentes');
    } finally {
      await foods.close();
    }
  }, 120_000);

  test('024/AC-006.2 invites an operator and reads nutrition refusals in English', async () => {
    const operators = await mount('/operadores', '/operadores', createElement(OperatorsPage));
    await operators.act(async () => {
      click([...operators.host.querySelectorAll('button')]
        .find((button) => /Convidar operador|Invite operator/u.test(button.textContent ?? '')));
    });
    await FrontEndCoverage.waitUntilSelector(operators.host, operators.act, '[data-testid="invite-drawer"]');
    const email = operators.host.querySelector('[data-testid="invite-drawer"] input[name="email"]');
    if (email instanceof HTMLInputElement) {
      await operators.act(async () => {
        FrontEndCoverage.writeField(email, 'convidado@example.test');
      });
    }
    await operators.act(async () => {
      const form = operators.host.querySelector('[data-testid="invite-drawer"] form');
      if (!(form instanceof HTMLFormElement)) throw new Error('Missing invitation form');
      form.requestSubmit();
    });
    await acceptWrite();
    const row = '[data-testid="operator-row-convidado@example.test"]';
    await FrontEndCoverage.waitUntilSelector(operators.host, operators.act, row);
    expect(operators.host.querySelector(row)?.textContent).toContain('convidado@example.test');
    await operators.act(async () => { click(operators.host.querySelector(row)); });
    const detail = '[data-testid="operator-detail"]';
    await FrontEndCoverage.waitUntilSelector(operators.host, operators.act, detail);
    const button = (label: RegExp) => [...operators.host.querySelectorAll(`${detail} button`)]
      .find((control) => label.test(control.textContent ?? ''));
    await operators.act(async () => { click(button(/Reenviar convite|Resend invite/u)); });
    await acceptWrite();
    await FrontEndCoverage.waitUntilText(
      operators.host,
      operators.act,
      /Novo convite enviado|New invite sent/u,
    );
    expect(operators.host.querySelector('[data-testid="operators-notice"]')?.textContent)
      .toMatch(/anterior deixou de valer|previous link no longer works/u);
    await operators.close();

    localStorage.setItem('x-nurse.backoffice.language', 'en');
    const foods = await mount('/nutricao/alimentos', '/nutricao/alimentos', createElement(NutritionAdminPage));
    const search = foods.host.querySelector('input[type="search"]');
    await foods.act(async () => {
      fill(search, 'Arroz');
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('button[aria-label="Abrir linha"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid^="provenance-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="food-fact-collagen"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      fill(foods.host.querySelector('[data-testid^="estimate-value-"]'), '-1');
      fill(foods.host.querySelector('[data-testid^="estimate-min-"]'), '0');
      fill(foods.host.querySelector('[data-testid^="estimate-max-"]'), '4');
    });
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid^="estimate-submit-"]'));
    });
    await acceptWrite();
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await FrontEndCoverage.interact(foods.host, foods.act, 16);
    expect(foods.host.textContent ?? '').toMatch(/Foods|Alimentos|Arroz/u);
    await foods.close();
    localStorage.setItem('x-nurse.backoffice.language', 'pt');
  }, 360_000);
});
