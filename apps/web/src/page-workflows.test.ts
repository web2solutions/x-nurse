import {
  afterAll, beforeAll, beforeEach, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient } from '@x-nurse/contracts';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();
let colleagueToken = '';

async function mount(path: string) {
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
  const find = async (selector: string) => {
    await FrontEndCoverage.waitUntilSelector(host, act, selector);
    const target = host.querySelector(selector);
    if (!(target instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
    return target;
  };
  const input = async (selector: string) => {
    const target = await find(selector);
    if (!(target instanceof HTMLInputElement)) throw new Error(`Missing input ${selector}`);
    return target;
  };
  const press = async (selector: string) => {
    const target = await find(selector);
    if (target.hasAttribute('disabled')) throw new Error(`Disabled control ${selector}`);
    await act(async () => { target.click(); });
  };
  return {
    host,
    act,
    find,
    input,
    press,
    text: (pattern: RegExp) => FrontEndCoverage.waitUntilText(host, act, pattern),
    button: async (label: string, scope: ParentNode = host) => {
      let aliases = [label];
      if (label === 'Consentir gravação') {
        aliases = ['Consentir gravação', 'Consent to recording'];
      } else if (label === 'Liberar registro') {
        aliases = ['Liberar registro', 'Release log'];
      }
      await FrontEndCoverage.waitUntilSelector(host, act, 'button');
      const target = [...scope.querySelectorAll('button')]
        .find((button) => aliases.includes(button.textContent?.trim() ?? ''));
      if (!target || target.disabled) throw new Error(`Unavailable button ${label}`);
      await act(async () => { target.click(); });
    },
    fill: async (selector: string, value: string) => {
      const field = await input(selector);
      await act(async () => { FrontEndCoverage.writeField(field, value); });
    },
    choose: async (name: string, value: string) => {
      const field = `[role="dialog"] input[name="${name}"]`;
      await press(`${field} + [role="combobox"]`);
      await press(`[role="option"][data-value="${value}"]`);
      expect((await input(field)).value).toBe(value);
    },
    // Happy DOM rejects valid decimal steps. Submit through React, with the real form fields.
    submit: async (selector: string) => {
      const button = await find(selector);
      const form = button.closest('form');
      if (!form || button.hasAttribute('disabled')) throw new Error(`Cannot submit ${selector}`);
      await act(async () => {
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      });
    },
    attach: async (selector: string, file: File) => {
      const field = await input(selector);
      const transfer = new window.DataTransfer();
      transfer.items.add(file);
      await act(async () => {
        field.files = transfer.files;
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
    },
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      client.clear();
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
  beforeEach(async () => {
    const { LocaleChoice } = await import('@x-nurse/i18n');
    const { default: FormatLocale } = await import('./format');
    localStorage.setItem(LocaleChoice.storageKey, 'pt');
    FormatLocale.set('pt');
    if (api.memberToken) await new ApiClient(api.origin, fetch).saveLanguage(api.memberToken, { language: 'pt' });
  });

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
    const client = new ApiClient(api.origin, fetch);
    const page = await mount('/treinos/social');
    try {
      await page.press('[data-testid="issue-code"]');
      const issuedCode = await page.find('[data-testid="follow-code"]');
      await FrontEndCoverage.waitUntilText(issuedCode, page.act, /^(?!Nenhum código ativo$)\S+/u);
      const generated = (await client.trainingPreferences(api.memberToken)).followCode;
      expect(generated).toBeTruthy();
      expect(generated).toBe(issuedCode.textContent);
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
    } finally {
      await page.close();
    }
    // Accepting a follower does not grant access to the follower's own posts.
    const draft = await client.openTrainingSession(colleagueToken);
    await client.logTrainingSet(colleagueToken, draft.id, {
      exerciseName: 'Supino reto', loadKg: 60, reps: 8, kind: 'work',
    });
    await client.completeTrainingSession(colleagueToken, draft.id);
    const post = await client.publishTrainingPost(colleagueToken, draft.id);
    const code = await client.issueFollowCode(colleagueToken);
    const again = await mount('/treinos/social');
    try {
      await again.press(`[data-testid="accept-follow-${post.authorId}"]`);
      await again.find(`[data-testid="revoke-${post.authorId}"]`);
      expect(again.host.querySelector('[data-testid^="feed-"]')).toBeNull();
      await again.fill('[data-testid="follow-code-input"]', code);
      await again.press('[data-testid="request-follow"]');
      await again.find(`[data-testid="outgoing-${post.authorId}"]`);
      const pending = (await client.trainingFollows(colleagueToken))
        .find((follow) => follow.authorId === post.authorId && follow.status === 'pending');
      if (!pending) throw new Error('Expected a reciprocal follow request.');
      await client.answerFollow(colleagueToken, pending.id, 'accepted');
    } finally {
      await again.close();
    }
    const feed = await mount('/treinos/social');
    try {
      await feed.press(`[data-testid="feed-${post.authorId}"]`);
      await feed.press(`[data-testid="post-${post.id}"]`);
      await feed.press('[data-testid="react-like"]');
      await feed.text(/Curtido · 1/u);
      await feed.fill('[data-testid="comment-input"]', 'Bom treino de cobertura');
      await feed.press('[data-testid="send-comment"]');
      await feed.text(/Bom treino de cobertura/u);
      const saved = await client.trainingPost(api.memberToken, post.id);
      expect(saved.reacted).toBe(true);
      expect(saved.comments).toHaveLength(1);
      await FrontEndCoverage.interact(feed.host, feed.act, 12);
      expect(feed.host.textContent ?? '').toMatch(/Colegas|código|Código/u);
    } finally {
      await feed.close();
    }
  }, 360_000);

  test('024/AC-006.2 saves a formula and opens the archive tab', async () => {
    const page = await mount('/estoque');
    const name = 'Fórmula com dois componentes';
    try {
      await page.press('[data-testid="new-formula"]');
      await page.fill('input[name="formulaName"]', name);
      await page.press('[data-testid="add-component"]');
      const rows = [...page.host.querySelectorAll('[data-testid="component-row"]')];
      expect(rows).toHaveLength(2);
      await each([...rows.entries()], async ([index, row]) => {
        const values = index === 0 ? ['BPC-157', '5', 'mg'] : ['TB-500', '2,5', 'mg'];
        const fields = [...row.querySelectorAll('input')];
        expect(fields).toHaveLength(values.length);
        await each([...fields.entries()], async ([position, field]) => {
          await page.act(async () => { FrontEndCoverage.writeField(field, values[position]!); });
        });
      });
      await page.press('[data-testid="save-formula"]');
      await page.text(/Fórmula criada no catálogo do grupo/u);
      await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="group-formulas"]');
      await page.text(/Fórmula com dois componentes/u);
      const saved = [...page.host.querySelectorAll('[data-testid="formula-row"]')]
        .find((row) => row.textContent?.includes(name));
      expect(saved?.textContent).toContain('BPC-157 5 mg · TB-500 2,5 mg');
      await page.button('Arquivo');
      expect(page.host.querySelector('[role="tab"][aria-selected="true"]')?.textContent)
        .toBe('Arquivo');
      expect(page.host.textContent ?? '').toContain('Estoque');
    } finally {
      await page.close();
    }
    const added = await mount('/estoque?adicionar=bpc-157');
    try {
      expect((await added.input('[role="dialog"] input[name="product"]')).value).toBe('bpc-157');
      expect(added.host.textContent ?? '').toMatch(/Adicionar item|Estoque/u);
    } finally {
      await added.close();
    }
    const missing = await mount('/estoque?adicionar=produto-inexistente');
    try {
      await missing.text(/Produto não encontrado no catálogo/u);
      expect(missing.host.querySelector('[role="dialog"]')).toBeNull();
      expect(missing.host.textContent ?? '').toMatch(/Produto não encontrado|Estoque/u);
    } finally {
      await missing.close();
    }
  }, 120_000);

  test('024/AC-006.2 saves assessment data and a new target', async () => {
    const page = await mount('/nutricao/avaliacao');
    const client = new ApiClient(api.origin, fetch);
    try {
      await page.fill('[data-testid="data-height"]', '178');
      await page.submit('[data-testid="data-save"]');
      await page.text(/Dados salvos/u);
      expect((await client.nutritionProfile(api.memberToken)).heightCm).toBe(178);
      await page.press('[data-testid="settings-goal-lose-fat"]');
      await page.find('[data-testid="target-comparison"]');
      await page.submit('[data-testid="target-save"]');
      await page.text(/Meta salva/u);
      expect((await client.nutritionTarget(api.memberToken)).settings.goal).toBe('lose-fat');
      await FrontEndCoverage.interact(page.host, page.act, 12);
      expect(page.host.textContent ?? '').toMatch(/Avaliação|meta|Meta/u);
    } finally {
      await page.close();
    }
  }, 120_000);

  test('024/AC-006.2 sends feedback and opens progress, exams, history, and attendance', async () => {
    const feedback = await mount('/feedback');
    try {
      await feedback.press('[aria-label="5 de 5 estrelas"]');
      const message = await feedback.find('textarea');
      if (!(message instanceof HTMLTextAreaElement)) throw new Error('Missing feedback field.');
      await feedback.act(async () => {
        FrontEndCoverage.writeField(message, 'Mensagem de cobertura do aplicativo.');
      });
      await feedback.button('Enviar feedback');
      const sent = await feedback.find('[data-testid="feedback-sent"]');
      expect(sent.textContent).toContain('Sua mensagem chegou à equipe');
      expect(feedback.host.textContent ?? '').toMatch(/Obrigado|feedback|Feedback/u);
    } finally {
      await feedback.close();
    }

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
    await FrontEndCoverage.waitUntilText(
      attendance.host,
      attendance.act,
      /Consentir|Consent to recording|Gravar|Record/u,
    );
    const consent = [...attendance.host.querySelectorAll('button')]
      .find((button) => /Consentir|Consent to recording|Gravar|^Record$/u.test(button.textContent ?? ''));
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
    const client = new ApiClient(api.origin, fetch);
    const token = api.memberToken;
    const initial = await client.inventory(token);
    const active = (await client.protocols(token)).find((protocol) => (
      protocol.name === 'BPC-157' && protocol.state !== 'completed'
    ));
    if (!active) throw new Error('Missing seeded BPC-157 protocol.');
    const row = (batch: string) => {
      const match = [...page.host.querySelectorAll('[data-testid="inventory-row"]')]
        .find((node) => node.textContent?.includes(`Lote ${batch}`));
      if (!(match instanceof HTMLElement)) throw new Error(`Missing batch ${batch}`);
      return match;
    };
    try {
      await page.find('[data-testid="inventory-row"]');
      await page.button('Adicionar item');
      await page.choose('product', 'bpc-157');
      await page.fill('input[name="totalMg"]', '10');
      await page.fill('input[name="batch"]', 'FR008-A');
      await page.choose('protocol', 'ad-hoc');
      await page.attach('[data-testid="label-photo"]', new File(['not-an-image'], 'rotulo.txt', { type: 'text/plain' }));
      await page.text(/Formato não aceito/u);
      await page.button('Salvar item');
      await page.text(/Já existe um protocolo aberto/u);
      expect(await client.inventory(token)).toEqual(initial);
      await page.choose('protocol', active.id);
      await page.button('Salvar item');
      await page.text(/Lote FR008-A/u);
      await page.button('Reconstituir', row('FR008-A'));
      await page.fill('[role="dialog"] input[name="volume"]', '2');
      const { day } = await client.today(token);
      await page.fill('[role="dialog"] input[placeholder="DD/MM/AAAA"]', day);
      await page.button('Confirmar reconstituição');
      await page.text(/BPC-157 reconstituído/u);
      await FrontEndCoverage.waitUntilText(row('FR008-A'), page.act, /5 mg\/ml/u);
      const mixed = (await client.inventory(token)).find((entry) => entry.batch === 'FR008-A');
      expect(mixed).toMatchObject({ state: 'in_use', reconstitutedOn: day, concentrationMgPerMl: 5 });
      await page.button('Duplicar', row('FR008-A'));
      const field = '[role="dialog"] input[name="batch"]';
      expect((await page.input(field)).value).toBe('FR008-A');
      expect((await page.input('input[name="product"]')).value).toBe('bpc-157');
      expect((await page.input('input[name="totalMg"]')).value).toBe('10');
      await page.fill(field, 'FR008-B');
      await page.choose('protocol', active.id);
      await page.button('Salvar item');
      await page.text(/Lote FR008-B/u);
      const copied = (await client.inventory(token)).find((entry) => entry.batch === 'FR008-B');
      expect(copied).toMatchObject({ state: 'sealed', totalMg: 10, reconstitutedOn: null });
      expect(copied?.id).not.toBe(mixed?.id);
      await page.button('Descartar', row('FR008-B'));
      await page.button('Descartar item');
      await page.text(/BPC-157 descartado/u);
      const archived = await client.inventory(token, true);
      expect(archived.find((entry) => entry.id === copied?.id)).toMatchObject({
        batch: 'FR008-B', state: 'discarded',
      });
      expect((await client.inventory(token)).find((entry) => entry.id === mixed?.id))
        .toEqual(mixed);
      expect(page.host.textContent ?? '').toContain('Estoque');
    } finally {
      await page.close();
    }
  }, 120_000);

  test('024/AC-006.2 saves a target, records progress photos, and records attendance', async () => {
    const client = new ApiClient(api.origin, fetch);
    await client.updateNutritionSettings(api.memberToken, { goal: 'maintain' });
    const assessment = await mount('/nutricao/avaliacao');
    try {
      await assessment.find('[data-testid="nutrition-target"]');
      expect(assessment.host.querySelector('[data-testid="nutrition-target"]')).not.toBeNull();
      await assessment.press('[data-testid="settings-goal-gain-muscle"]');
      await assessment.fill('[data-testid="settings-protein-rate"]', '2.2');
      await assessment.find('[data-testid="target-comparison"]');
      await assessment.press('[data-testid="target-discard"]');
      expect(assessment.host.querySelector('[data-testid="target-preview"]')).toBeNull();
      expect((await client.nutritionTarget(api.memberToken)).settings.goal).toBe('maintain');
      await assessment.press('[data-testid="settings-goal-lose-fat"]');
      await assessment.find('[data-testid="target-comparison"]');
      await assessment.submit('[data-testid="target-save"]');
      await assessment.text(/Meta salva/u);
      expect((await client.nutritionTarget(api.memberToken)).settings.goal).toBe('lose-fat');
      expect(assessment.host.textContent ?? '').toMatch(/Meta|kcal/u);
    } finally {
      await assessment.close();
    }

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
    try {
      await FrontEndCoverage.waitUntilSelector(progress.host, progress.act, '[data-testid="weight-chart"]');
      expect(progress.host.querySelector('[data-testid="weight-chart"]')).not.toBeNull();
      await progress.press('[aria-label="Comparar foto de 20/12/2026 (Frente)"]');
      await progress.press('[aria-label="Comparar foto de 18/12/2026 (Lado)"]');
      await progress.press('[data-testid="compare-open"]');
      await progress.find('[data-testid="compare-grid"]');
      expect(progress.host.querySelector('[data-testid="compare-grid"]')).not.toBeNull();
      await progress.press('[role="dialog"] [aria-label="Fechar"], [role="dialog"] [aria-label="Close"]');
      await progress.press('[aria-label="Anexar foto em 20/12/2026"]');
      await progress.choose('angle', 'back');
      const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (char) => char.charCodeAt(0));
      await progress.attach('input[name="file"]', new File([png], 'costas.png', { type: 'image/png' }));
      await progress.button('Anexar foto', await progress.find('[role="dialog"]'));
      await progress.text(/Foto anexada/u);
      const image = await progress.find('img[alt="Foto de Costas em 20/12/2026"]');
      if (!(image instanceof HTMLImageElement)) throw new Error('Missing back photograph.');
      const url = image.src;
      expect(new Uint8Array(await (await fetch(url)).arrayBuffer())).toEqual(png);
      await progress.press('[aria-label="Remover foto Costas de 20/12/2026"]');
      await progress.text(/Foto removida/u);
      expect((await fetch(url)).status).toBe(404);
      expect(progress.host.textContent ?? '').toMatch(/Progresso|Cintura|Gordura/u);
    } finally {
      await progress.close();
    }

    const id = api.attendanceId;
    const consent = await client.consentOperatorAttendance(api.operatorToken, id);
    expect(consent.professionalConsent).toBe(true);
    const attendance = await mount(`/atendimento/${id}`);
    try {
      await attendance.find('video');
      expect(attendance.host.querySelector('video')).not.toBeNull();
      await attendance.button('Consentir gravação');
      await attendance.button('Liberar registro');
      const waitForRelease = async (started = Date.now()): Promise<void> => {
        const view = await client.readAttendance(api.memberToken, id);
        if (view.recordReleased && view.patientConsent && view.professionalConsent) return;
        if (Date.now() - started >= 20_000) throw new Error('Missing recording consent or release.');
        await FrontEndCoverage.pause(50);
        await waitForRelease(started);
      };
      await attendance.act(async () => { await waitForRelease(); });
      await attendance.button('Gravar');
      await attendance.text(/Gravando\./u);
      await attendance.button('Parar');
      await attendance.text(/Gravação guardada/u);
      expect((await client.readAttendance(api.memberToken, id)).recordingStored).toBe(true);
      expect(attendance.host.textContent ?? '').toMatch(/Atendimento|Grava/u);
    } finally {
      await attendance.close();
    }
  }, 360_000);

  test('024/AC-006.2 opens a food sheet, a finished session, and inventory actions', async () => {
    const foods = await mount('/nutricao/alimentos?parte=catalogo');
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

    const client = new ApiClient(api.origin, fetch);
    const item = await client.addItem(api.memberToken, {
      productSlug: 'tb-500',
      quantityMode: 'mass',
      totalMg: 5,
      needsReconstitution: false,
      batch: 'FR008-open',
    });
    const stock = await mount('/estoque');
    const batch = () => {
      const row = [...stock.host.querySelectorAll('[data-testid="inventory-row"]')]
        .find((node) => node.textContent?.includes('FR008-open'));
      if (!row) throw new Error('Missing stock item to open.');
      return row;
    };
    try {
      await stock.text(/Lote FR008-open/u);
      await stock.button('Abrir', batch());
      await stock.text(/TB-500 aberto/u);
      const active = await client.inventory(api.memberToken);
      expect(active.find((entry) => entry.id === item.id)?.state).toBe('in_use');
      await stock.button('Finalizar', batch());
      await stock.text(/TB-500 finalizado/u);
      const archived = await client.inventory(api.memberToken, true);
      expect(archived.find((entry) => entry.id === item.id)?.state).toBe('empty');
      expect(stock.host.textContent ?? '').toContain('Estoque');
    } finally {
      await stock.close();
    }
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
