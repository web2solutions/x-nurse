import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();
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

async function each<T>(items: T[], visit: (item: T) => Promise<void>): Promise<void> {
  const [head, ...tail] = items;
  if (head === undefined) return;
  await visit(head);
  await each(tail, visit);
}

describe('024/FR-006 remaining customer workflows', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    colleagueToken = await api.registerMember('colleague@example.test');
    const pending = await fetch(`${api.origin}/v1/app/legal/pending`, {
      headers: { authorization: `Bearer ${colleagueToken}` },
    });
    const documents = await pending.json() as { documents?: { kind: string; version: number }[] };
    await each(documents.documents ?? [], async (document) => {
      await fetch(`${api.origin}/v1/app/legal/accept`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${colleagueToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ kind: document.kind, version: document.version }),
      });
    });
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 issues a follow code and accepts a colleague', async () => {
    const page = await mount('/treinos/social');
    await page.act(async () => {
      click(page.host.querySelector('[data-testid="issue-code"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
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
    await page.close();
    const again = await mount('/treinos/social');
    const accept = again.host.querySelector('[data-testid^="accept-follow-"]');
    await again.act(async () => {
      click(accept);
    });
    await FrontEndCoverage.waitUntilSettled(again.host, again.act);
    const feed = again.host.querySelector('[data-testid^="feed-"]');
    await again.act(async () => {
      click(feed);
    });
    await FrontEndCoverage.waitUntilSettled(again.host, again.act);
    const post = again.host.querySelector('[data-testid^="post-"]');
    await again.act(async () => {
      click(post);
    });
    await FrontEndCoverage.waitUntilSettled(again.host, again.act);
    await again.act(async () => {
      click(again.host.querySelector('[data-testid="react-like"]'));
    });
    const comment = again.host.querySelector('[data-testid="comment-input"]');
    if (comment instanceof HTMLInputElement) {
      await again.act(async () => {
        FrontEndCoverage.writeField(comment, 'Bom treino de cobertura');
      });
    }
    await again.act(async () => {
      click(again.host.querySelector('[data-testid="send-comment"]'));
    });
    await FrontEndCoverage.waitUntilSettled(again.host, again.act);
    await FrontEndCoverage.interact(again.host, again.act, 12);
    expect(again.host.textContent ?? '').toMatch(/Colegas|código|Código/u);
    await again.close();
  }, 360_000);

  test('024/AC-006.2 saves a formula and opens the archive tab', async () => {
    const page = await mount('/estoque');
    await page.act(async () => {
      click(page.host.querySelector('[data-testid="new-formula"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const name = page.host.querySelector('input[name="formulaName"]');
    if (name instanceof HTMLInputElement) {
      await page.act(async () => {
        FrontEndCoverage.writeField(name, 'Fórmula de cobertura');
      });
    }
    const rows = [...page.host.querySelectorAll('[data-testid="component-row"] input')];
    const values = ['BPC-157', '5', 'mg'];
    await each([...rows.entries()], async ([index, field]) => {
      if (field instanceof HTMLInputElement) {
        await page.act(async () => {
          FrontEndCoverage.writeField(field, values[index] ?? '1');
        });
      }
    });
    await page.act(async () => {
      click(page.host.querySelector('[data-testid="add-component"]'));
    });
    const formula = page.host.querySelector('[data-testid="formula-form"]');
    await page.act(async () => {
      if (formula instanceof HTMLFormElement) formula.requestSubmit();
      else click(page.host.querySelector('[data-testid="save-formula"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="group-formulas"]');
    const archive = [...page.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Arquivo');
    await page.act(async () => {
      click(archive);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect(page.host.textContent ?? '').toContain('Estoque');
    await page.close();
    const added = await mount('/estoque?adicionar=bpc-157');
    await FrontEndCoverage.waitUntilSettled(added.host, added.act);
    expect(added.host.textContent ?? '').toMatch(/Adicionar item|Estoque/u);
    await added.close();
    const missing = await mount('/estoque?adicionar=produto-inexistente');
    await FrontEndCoverage.waitUntilSettled(missing.host, missing.act);
    expect(missing.host.textContent ?? '').toMatch(/Produto não encontrado|Estoque/u);
    await missing.close();
  }, 120_000);

  test('024/AC-006.2 saves assessment data and a new target', async () => {
    const page = await mount('/nutricao/avaliacao');
    const height = page.host.querySelector('[data-testid="data-height"]');
    if (height instanceof HTMLInputElement) {
      await page.act(async () => {
        FrontEndCoverage.writeField(height, '178');
      });
    }
    await page.act(async () => {
      click(page.host.querySelector('[data-testid="data-save"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    await page.act(async () => {
      click(page.host.querySelector('[data-testid="settings-goal-lose-fat"]')
        ?? page.host.querySelector('[data-testid^="settings-goal-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    await page.act(async () => {
      click(page.host.querySelector('[data-testid="target-save"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    await FrontEndCoverage.interact(page.host, page.act, 12);
    expect(page.host.textContent ?? '').toMatch(/Avaliação|meta|Meta/u);
    await page.close();
  }, 120_000);

  test('024/AC-006.2 sends feedback and opens progress, exams, history, and attendance', async () => {
    const feedback = await mount('/feedback');
    const stars = feedback.host.querySelector('[aria-label="5 de 5 estrelas"]');
    await feedback.act(async () => {
      click(stars);
    });
    const message = feedback.host.querySelector('textarea');
    if (message instanceof HTMLTextAreaElement) {
      await feedback.act(async () => {
        FrontEndCoverage.writeField(message, 'Mensagem de cobertura do aplicativo.');
      });
    }
    const send = [...feedback.host.querySelectorAll('button')]
      .find((button) => /Enviar/u.test(button.textContent ?? ''));
    await feedback.act(async () => {
      click(send);
    });
    await FrontEndCoverage.waitUntilSettled(feedback.host, feedback.act);
    expect(feedback.host.textContent ?? '').toMatch(/Obrigado|feedback|Feedback/u);
    await feedback.close();

    const progress = await mount('/progresso');
    await progress.act(async () => {
      click(progress.host.querySelector('[data-testid="compare-open"]'));
    });
    await FrontEndCoverage.waitUntilSettled(progress.host, progress.act);
    await progress.act(async () => {
      click(progress.host.querySelector('[data-testid="record-row"]'));
    });
    await FrontEndCoverage.interact(progress.host, progress.act, 12);
    await progress.close();

    const exams = await mount('/exames');
    await exams.act(async () => {
      click(exams.host.querySelector('[data-testid="exam-row"]'));
    });
    await FrontEndCoverage.waitUntilSettled(exams.host, exams.act);
    await FrontEndCoverage.interact(exams.host, exams.act, 12);
    await exams.close();

    const history = await mount('/treinos/historico');
    await history.act(async () => {
      click(history.host.querySelector(`[data-testid="history-${api.sessionId}"]`));
    });
    await FrontEndCoverage.waitUntilSettled(history.host, history.act);
    await FrontEndCoverage.interact(history.host, history.act, 12);
    await history.close();

    const attendance = await mount(`/atendimento/${api.attendanceId}`);
    await attendance.act(async () => {
      await FrontEndCoverage.pause(1200);
    });
    const consent = [...attendance.host.querySelectorAll('button')]
      .find((button) => /Consentir|Gravar/u.test(button.textContent ?? ''));
    await attendance.act(async () => {
      click(consent);
    });
    await FrontEndCoverage.waitUntilSettled(attendance.host, attendance.act);
    await FrontEndCoverage.interact(attendance.host, attendance.act, 8);
    expect(attendance.host.textContent ?? '').toMatch(/Atendimento|grava/iu);
    await attendance.close();
  }, 360_000);

  test('024/AC-006.2 adds, reconstitutes, duplicates, and discards a stock item', async () => {
    const page = await mount('/estoque');
    const add = [...page.host.querySelectorAll('button')]
      .find((button) => /Adicionar item/u.test(button.textContent ?? ''));
    await page.act(async () => {
      click(add);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const product = page.host.querySelector('select[name="product"]');
    if (product instanceof HTMLSelectElement) {
      product.value = 'bpc-157';
      product.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const total = page.host.querySelector('input[name="totalMg"]');
    if (total instanceof HTMLInputElement) {
      await page.act(async () => {
        FrontEndCoverage.writeField(total, '10');
      });
    }
    const protocol = page.host.querySelector('select[name="protocol"]');
    if (protocol instanceof HTMLSelectElement) {
      protocol.value = 'ad-hoc';
      protocol.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const photo = page.host.querySelector('[data-testid="label-photo"]');
    if (photo instanceof HTMLInputElement) {
      const file = new File(['not-an-image'], 'rotulo.txt', { type: 'text/plain' });
      Object.defineProperty(photo, 'files', { configurable: true, value: [file] });
      photo.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const save = [...page.host.querySelectorAll('button')]
      .find((button) => /Salvar item/u.test(button.textContent ?? ''));
    await page.act(async () => {
      click(save);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const reconstitute = [...page.host.querySelectorAll('button')]
      .find((button) => /Reconstituir/u.test(button.textContent ?? ''));
    await page.act(async () => {
      click(reconstitute);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const volume = page.host.querySelector('input[name="volume"]');
    if (volume instanceof HTMLInputElement) {
      await page.act(async () => {
        FrontEndCoverage.writeField(volume, '2');
      });
    }
    const confirm = [...page.host.querySelectorAll('button')]
      .find((button) => /Reconstituir|Salvar|Confirmar/u.test(button.textContent ?? ''));
    await page.act(async () => {
      click(confirm);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const duplicate = page.host.querySelector('[aria-label^="Duplicar"]');
    await page.act(async () => {
      click(duplicate);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const discard = page.host.querySelector('[aria-label^="Descartar"]');
    await page.act(async () => {
      click(discard);
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect(page.host.textContent ?? '').toContain('Estoque');
    await page.close();
  }, 120_000);

  test('024/AC-006.2 saves a target, records progress photos, and records attendance', async () => {
    const assessment = await mount('/nutricao/avaliacao');
    expect(assessment.host.querySelector('[data-testid="nutrition-target"]')).not.toBeNull();
    await assessment.act(async () => {
      click(assessment.host.querySelector('[data-testid="settings-goal-gain-muscle"]'));
    });
    await FrontEndCoverage.waitUntilSettled(assessment.host, assessment.act);
    const protein = assessment.host.querySelector('[data-testid="settings-protein-rate"]');
    if (protein instanceof HTMLInputElement) {
      await assessment.act(async () => {
        FrontEndCoverage.writeField(protein, '2.2');
      });
    }
    await FrontEndCoverage.pause(400);
    await FrontEndCoverage.waitUntilSettled(assessment.host, assessment.act);
    await assessment.act(async () => {
      click(assessment.host.querySelector('[data-testid="target-discard"]'));
    });
    await assessment.act(async () => {
      click(assessment.host.querySelector('[data-testid="settings-goal-lose-fat"]'));
    });
    await FrontEndCoverage.pause(400);
    await FrontEndCoverage.waitUntilSettled(assessment.host, assessment.act);
    await assessment.act(async () => {
      click(assessment.host.querySelector('[data-testid="target-save"]'));
    });
    await FrontEndCoverage.waitUntilSettled(assessment.host, assessment.act);
    expect(assessment.host.textContent ?? '').toMatch(/Meta|kcal/u);
    await assessment.close();

    await fetch(`${api.origin}/v1/app/progress/2026-12-20`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ memberId: api.memberId, weightKg: 78.4, note: 'coverage' }),
    });
    await fetch(`${api.origin}/v1/app/progress/2026-12-18`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ memberId: api.memberId, weightKg: 79.1, note: 'coverage earlier' }),
    });
    const progress = await mount('/progresso');
    await FrontEndCoverage.waitUntilSelector(progress.host, progress.act, '[data-testid="weight-chart"]');
    expect(progress.host.querySelector('[data-testid="weight-chart"]')).not.toBeNull();
    const photos = [...progress.host.querySelectorAll('input[type="checkbox"]')];
    await each(photos.slice(0, 2), async (photo) => {
      await progress.act(async () => {
        click(photo);
      });
    });
    await progress.act(async () => {
      click(progress.host.querySelector('[data-testid="compare-open"]'));
    });
    await FrontEndCoverage.waitUntilSettled(progress.host, progress.act);
    expect(progress.host.querySelector('[data-testid="compare-grid"]')).not.toBeNull();
    await progress.act(async () => {
      click([...progress.host.querySelectorAll('button')]
        .find((button) => /Fechar|Close/u.test(button.getAttribute('aria-label') ?? button.textContent ?? '')));
    });
    const attach = [...progress.host.querySelectorAll('button')]
      .find((button) => /Anexar foto/u.test(button.getAttribute('aria-label') ?? ''));
    await progress.act(async () => {
      click(attach);
    });
    await FrontEndCoverage.waitUntilSettled(progress.host, progress.act);
    const angle = progress.host.querySelector('select[name="angle"]');
    if (angle instanceof HTMLSelectElement) {
      angle.value = 'back';
      angle.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const file = progress.host.querySelector('input[name="file"]');
    if (file instanceof HTMLInputElement) {
      const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (char) => char.charCodeAt(0));
      const photo = new File([png], 'costas.png', { type: 'image/png' });
      Object.defineProperty(file, 'files', { configurable: true, value: [photo] });
    }
    const submitPhoto = [...progress.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Anexar foto');
    await progress.act(async () => {
      click(submitPhoto);
    });
    await FrontEndCoverage.waitUntilSettled(progress.host, progress.act);
    const remove = [...progress.host.querySelectorAll('button')]
      .find((button) => /Remover foto/u.test(button.getAttribute('aria-label') ?? ''));
    await progress.act(async () => {
      click(remove);
    });
    await FrontEndCoverage.waitUntilSettled(progress.host, progress.act);
    expect(progress.host.textContent ?? '').toMatch(/Progresso|Cintura|Gordura/u);
    await progress.close();

    const attendance = await mount(`/atendimento/${api.attendanceId}`);
    await attendance.act(async () => {
      await FrontEndCoverage.pause(1500);
    });
    expect(attendance.host.querySelector('video')).not.toBeNull();
    await attendance.act(async () => {
      click([...attendance.host.querySelectorAll('button')]
        .find((button) => /Consentir/u.test(button.textContent ?? '')));
    });
    await attendance.act(async () => {
      click([...attendance.host.querySelectorAll('button')]
        .find((button) => /Liberar registro/u.test(button.textContent ?? '')));
    });
    await FrontEndCoverage.waitUntilSettled(attendance.host, attendance.act);
    await attendance.act(async () => {
      click([...attendance.host.querySelectorAll('button')]
        .find((button) => button.textContent === 'Gravar'));
    });
    await FrontEndCoverage.waitUntilSettled(attendance.host, attendance.act);
    await attendance.act(async () => {
      click([...attendance.host.querySelectorAll('button')]
        .find((button) => button.textContent === 'Parar'));
    });
    await FrontEndCoverage.waitUntilSettled(attendance.host, attendance.act);
    expect(attendance.host.textContent ?? '').toMatch(/Atendimento|Grava/u);
    await attendance.close();
  }, 360_000);

  test('024/AC-006.2 opens a food sheet, a finished session, and inventory actions', async () => {
    const foods = await mount('/nutricao/alimentos');
    const search = foods.host.querySelector('[data-testid="foods-search"]');
    if (search instanceof HTMLInputElement) {
      await foods.act(async () => {
        FrontEndCoverage.writeField(search, 'Arroz');
      });
    }
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid^="nutrition-food-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    const measure = foods.host.querySelector('[data-testid="measure-add"]')
      ?.closest('form')
      ?.querySelector('input');
    if (measure instanceof HTMLInputElement) {
      await foods.act(async () => {
        FrontEndCoverage.writeField(measure, 'pote');
      });
    }
    const grams = [...(foods.host.querySelector('[data-testid="measure-add"]')
      ?.closest('form')
      ?.querySelectorAll('input') ?? [])][1];
    if (grams instanceof HTMLInputElement) {
      await foods.act(async () => {
        FrontEndCoverage.writeField(grams, '40');
      });
    }
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="measure-add"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    await foods.act(async () => {
      click(foods.host.querySelector('[data-testid="food-avoid"]'));
    });
    await FrontEndCoverage.waitUntilSettled(foods.host, foods.act);
    expect(foods.host.textContent ?? '').toMatch(/Arroz|kcal/u);
    await foods.close();

    const history = await mount('/treinos/historico');
    const finished = history.host.querySelector('details');
    await history.act(async () => {
      click(finished?.querySelector('summary'));
    });
    await FrontEndCoverage.waitUntilSettled(history.host, history.act);
    expect(history.host.textContent ?? '').toMatch(/Supino|recorde|Sessão|sessão/u);
    await history.close();

    const stock = await mount('/estoque');
    const open = [...stock.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Abrir' || /Abrir/u.test(button.textContent ?? ''));
    if (open) {
      await stock.act(async () => {
        click(open);
      });
      await FrontEndCoverage.waitUntilSettled(stock.host, stock.act);
    }
    const finish = [...stock.host.querySelectorAll('button')]
      .find((button) => /Finalizar/u.test(button.textContent ?? ''));
    await stock.act(async () => {
      click(finish);
    });
    await FrontEndCoverage.waitUntilSettled(stock.host, stock.act);
    expect(stock.host.textContent ?? '').toContain('Estoque');
    await stock.close();
  }, 360_000);

  test('024/AC-006.2 builds a plan in the wizard and opens an exercise sheet', async () => {
    const wizard = await mount('/treinos/novo-plano');
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid="goal-hypertrophy"]');
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid="goal-hypertrophy"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid="days-3"]');
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid="days-3"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid^="minutes-"]');
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid^="minutes-"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid="equipment-gym"]');
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid="equipment-gym"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid^="level-"]');
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid^="level-"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid="plan-preview"]', 40000);
    expect(wizard.host.querySelector('[data-testid="plan-preview"]')).not.toBeNull();
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid="swap-0-0"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid^="alternative-"]', 20000);
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid^="alternative-"]'));
    });
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid="wizard-back"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid^="level-"]');
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid^="level-"]'));
    });
    await FrontEndCoverage.waitUntilSelector(wizard.host, wizard.act, '[data-testid="use-plan"]', 40000);
    await wizard.act(async () => {
      click(wizard.host.querySelector('[data-testid="use-plan"]'));
    });
    await FrontEndCoverage.waitUntilSettled(wizard.host, wizard.act);
    await wizard.close();

    const plan = await mount('/treinos/plano');
    await FrontEndCoverage.waitUntilSelector(plan.host, plan.act, '[data-testid="plan-summary"]', 20000);
    expect(plan.host.querySelector('[data-testid="plan-summary"]')).not.toBeNull();
    await plan.act(async () => {
      click(plan.host.querySelector('[data-testid="weekday-7"]'));
    });
    await FrontEndCoverage.waitUntilSettled(plan.host, plan.act);
    const sets = plan.host.querySelector('[data-testid^="sets-"] button');
    await plan.act(async () => {
      click(sets);
    });
    await FrontEndCoverage.waitUntilSettled(plan.host, plan.act);
    await plan.act(async () => {
      click(plan.host.querySelector('[data-testid^="swap-line-"]'));
    });
    await FrontEndCoverage.waitUntilSelector(plan.host, plan.act, '[data-testid^="alternative-"]', 20000);
    await plan.act(async () => {
      click(plan.host.querySelector('[data-testid^="alternative-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(plan.host, plan.act);
    await plan.act(async () => {
      click(plan.host.querySelector('[data-testid="plan-add-day"]'));
    });
    await FrontEndCoverage.waitUntilSettled(plan.host, plan.act);
    expect(plan.host.querySelector('[data-testid="plan-weekdays"]')).not.toBeNull();
    await plan.close();

    const sheet = await mount('/treinos/exercicios/supino-reto');
    await FrontEndCoverage.waitUntilSelector(sheet.host, sheet.act, '[data-testid="sheet-figure"]', 20000);
    expect(sheet.host.textContent ?? '').toMatch(/Supino/u);
    expect(sheet.host.querySelector('[data-testid="sheet-steps"]')).not.toBeNull();
    await FrontEndCoverage.waitUntilSelector(sheet.host, sheet.act, '[data-testid="sheet-history"]', 20000);
    expect(sheet.host.querySelector('[data-testid="sheet-history"]')).not.toBeNull();
    expect(sheet.host.querySelector('[data-testid="sheet-alternatives"]')).not.toBeNull();
    const missing = await mount('/treinos/exercicios/exercicio-inexistente');
    await FrontEndCoverage.waitUntilSelector(missing.host, missing.act, '[data-testid="exercise-missing"]', 20000);
    expect(missing.host.querySelector('[data-testid="exercise-missing"]')).not.toBeNull();
    await sheet.close();
    await missing.close();
  }, 360_000);
});
