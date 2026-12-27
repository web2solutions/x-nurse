import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import {
  createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiClient } from '@x-nurse/contracts';
import acceptWrite from '../../../tools/test-coverage/office-write';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { ProfessionalsPage } from './pages/professionals';
import { AuditPage } from './pages/audit';
import { LegalPage } from './pages/legal';
import { RatesPage } from './pages/operations';
import { AccountsPage } from './pages/accounts';
import { CategoriesPage } from './pages/categories';
import { DeletionsPage } from './pages/deletions';
import { FeedbackPage } from './pages/feedback';
import { OperatorsPage } from './pages/operators';
import { TrainingExercisesPage } from './pages/training';
import { OperatorAttendancePage } from './pages/attendance';
import { DomainDashboardPage } from './pages/domain-dashboard';

const api = new LiveCoverageApi();
let client: ApiClient;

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

// The success message appears before the follow-up list request releases the controls.
// Both conditions must hold within the same budget before the next click.
async function waitForDeskAction(
  host: HTMLElement,
  act: typeof import('react').act,
  notice: RegExp,
  selector: string,
): Promise<void> {
  const started = Date.now();
  await FrontEndCoverage.waitUntilText(host, act, notice, 20_000, started);
  await FrontEndCoverage.waitUntilSelector(host, act, selector, 20_000, started);
}

describe('024/FR-006 office desk workflows', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    client = new ApiClient(api.origin, fetch);
    const submitted = await fetch(`${api.origin}/v1/app/feedback`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        stars: 4,
        category: 'bug',
        message: 'Mensagem de cobertura para a mesa.',
        allowContact: true,
      }),
    });
    expect(submitted.ok).toBe(true);
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 reads a feedback message, notes it, and marks it read', async () => {
    const page = await mount('/feedback', '/feedback', createElement(FeedbackPage));
    await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid^="feedback-row-"]');
    await page.act(async () => {
      click(page.host.querySelector('[data-testid^="feedback-row-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    const note = document.querySelector('#feedback-note');
    expect(note).toBeInstanceOf(HTMLTextAreaElement);
    if (note instanceof HTMLTextAreaElement) {
      await page.act(async () => {
        FrontEndCoverage.writeField(note, 'Nota interna de cobertura');
      });
    }
    const add = [...document.querySelectorAll('button')]
      .find((button) => /Adicionar nota|Add note/u.test(button.textContent ?? ''));
    await page.act(async () => {
      click(add);
    });
    await acceptWrite();
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    await FrontEndCoverage.waitUntilSelector(document.body, page.act, '[data-testid="feedback-notes"]');
    expect(document.querySelector('[data-testid="feedback-notes"]')?.textContent)
      .toContain('Nota interna de cobertura');
    const read = [...document.querySelectorAll('button')]
      .find((button) => /Marcar como lida|Mark as read/u.test(button.getAttribute('aria-label') ?? button.textContent ?? ''));
    await page.act(async () => {
      click(read);
    });
    await acceptWrite();
    await FrontEndCoverage.waitUntilSettled(page.host, page.act);
    expect(document.querySelector('[data-testid="feedback-state"]')?.textContent)
      .toMatch(/Lida|Read/u);
    await page.close();
  }, 120_000);

  test('024/AC-006.2 suspends and reinstates a verified professional', async () => {
    const page = await mount('/profissionais', '/profissionais', createElement(ProfessionalsPage));
    const filter = page.host.querySelector<HTMLSelectElement>('select:has(option[value="approved"])');
    if (!filter) throw new Error('Missing registration status filter');
    await page.act(async () => {
      filter.value = 'approved';
      filter.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const row = '[data-testid^="professional-row-"]';
    await FrontEndCoverage.waitUntilSelector(page.host, page.act, row);
    await page.act(async () => { click(page.host.querySelector(row)); });
    const state = () => document.querySelector('[data-testid="professional-state"]')?.textContent;
    expect(state()).toMatch(/Aprovado|Approved/u);
    const reason = document.querySelector('[data-testid="professional-detail"] textarea');
    if (!(reason instanceof HTMLTextAreaElement)) throw new Error('Missing reason field');
    const action = (pattern: RegExp) => [...document.querySelectorAll('button')]
      .find((node) => pattern.test(node.textContent ?? ''));
    expect(action(/^(Suspender|Suspend)$/u)?.disabled).toBe(true);
    await page.act(async () => {
      FrontEndCoverage.writeField(reason, 'Registro em revisão pelo conselho.');
    });
    await page.act(async () => { click(action(/^(Suspender|Suspend)$/u)); });
    await acceptWrite(true);
    await waitForDeskAction(
      document.body,
      page.act,
      /Conta suspensa|Account suspended/u,
      '[data-testid="professional-detail"] button:not([aria-label]):not([disabled])',
    );
    expect(state()).toMatch(/Suspenso|Suspended/u);
    const reinstate = action(/^(Reativar|Reinstate)$/u);
    expect(reinstate?.disabled).toBe(false);
    await page.act(async () => { click(reinstate); });
    await acceptWrite();
    await FrontEndCoverage.waitUntilText(document.body, page.act, /Registro aprovado|Registration approved/u);
    expect(state()).toMatch(/Aprovado|Approved/u);
    await page.close();
  }, 60_000);

  test('024/AC-006.2 opens category pairs and the account health panel', async () => {
    const categories = await mount('/categorias', '/categorias', createElement(CategoriesPage));
    const pairs = [...categories.host.querySelectorAll('button')]
      .find((button) => /Pares/u.test(button.textContent ?? ''));
    await categories.act(async () => {
      click(pairs);
    });
    await FrontEndCoverage.waitUntilSettled(categories.host, categories.act);
    const selects = [...categories.host.querySelectorAll('select')];
    await categories.act(async () => {
      if (selects[0] instanceof HTMLSelectElement && selects[0].options.length > 1) {
        selects[0].value = selects[0].options[1]?.value ?? '';
        selects[0].dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (selects[1] instanceof HTMLSelectElement && selects[1].options.length > 2) {
        selects[1].value = selects[1].options[2]?.value ?? selects[1].options[1]?.value ?? '';
        selects[1].dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    const add = [...categories.host.querySelectorAll('button')]
      .find((button) => /Adicionar|Add/u.test(button.textContent ?? ''));
    // A category with fewer than two published products has no pair to submit.
    if (add && !add.disabled) {
      await categories.act(async () => { click(add); });
      await acceptWrite();
    } else {
      expect(add?.disabled).toBe(true);
    }
    await FrontEndCoverage.waitUntilSettled(categories.host, categories.act);
    await FrontEndCoverage.interact(categories.host, categories.act, 8);
    await categories.close();

    const accounts = await mount('/contas', '/contas', createElement(AccountsPage));
    await accounts.act(async () => {
      click(accounts.host.querySelector('tr.cursor-pointer, [data-testid^="account-row-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(accounts.host, accounts.act);
    const reveal = [...accounts.host.querySelectorAll('button')]
      .find((button) => /Ver |View /u.test(button.getAttribute('aria-label') ?? ''));
    await accounts.act(async () => {
      click(reveal);
    });
    await FrontEndCoverage.waitUntilSettled(accounts.host, accounts.act);
    await FrontEndCoverage.interact(accounts.host, accounts.act, 10);
    expect(accounts.host.textContent ?? '').toMatch(/Conta|Account|saúde|health/iu);
    await accounts.close();
  }, 120_000);

  test('024/AC-006.2 exercises operators, deletions, training admin, and attendance', async () => {
    const operators = await mount('/operadores', '/operadores', createElement(OperatorsPage));
    await FrontEndCoverage.interact(operators.host, operators.act, 16);
    await operators.close();

    const deletions = await mount('/exclusoes', '/exclusoes', createElement(DeletionsPage));
    await FrontEndCoverage.interact(deletions.host, deletions.act, 12);
    await deletions.close();

    const training = await mount('/medicina-esportiva/exercicios', '/medicina-esportiva/exercicios', createElement(TrainingExercisesPage));
    await training.act(async () => {
      click(training.host.querySelector('[data-testid^="admin-exercise-"]'));
    });
    await FrontEndCoverage.waitUntilSettled(training.host, training.act);
    await FrontEndCoverage.interact(training.host, training.act, 12);
    await training.close();

    const attendance = await mount('/atendimento', '/atendimento', createElement(OperatorAttendancePage));
    await FrontEndCoverage.interact(attendance.host, attendance.act, 12);
    expect(attendance.host.textContent ?? '').toMatch(/Atendimento|Attendance/u);
    await attendance.close();
  }, 360_000);

  test('024/T-007 requires mutual consent before storing the operator recording', async () => {
    const id = api.attendanceId;
    const page = await mount(`/atendimento/${id}`, '/atendimento/:id', createElement(OperatorAttendancePage));
    const press = async (label: RegExp) => {
      const button = [...page.host.querySelectorAll('button')]
        .find((node) => label.test(node.textContent?.trim() ?? ''));
      if (!button) throw new Error(`Missing operator action ${label}`);
      await page.act(async () => { button.click(); });
    };
    const waitFor = async (ready: () => Promise<boolean>, remaining = 60): Promise<void> => {
      if (await ready()) return;
      if (!remaining) throw new Error('The attendance state did not change.');
      await page.act(async () => { await FrontEndCoverage.pause(150); });
      await waitFor(ready, remaining - 1);
    };
    try {
      await press(/^(Gravar|Record)$/u);
      expect(page.host.textContent).toMatch(/sim das duas partes|both parties to agree/u);
      expect((await client.readAttendance(api.memberToken, id)).recordingStored).toBe(false);
      await waitFor(async () => (await client.attendanceSignals(api.memberToken, id))
        .some((signal) => signal.kind === 'offer'));
      await client.sendAttendanceSignal(api.memberToken, id, 'ice', JSON.stringify({ candidate: 'candidate:patient' }));
      await client.sendAttendanceSignal(api.memberToken, id, 'answer', JSON.stringify({ type: 'answer', sdp: 'v=0' }));
      await client.sendAttendanceSignal(api.memberToken, id, 'ice', JSON.stringify({ candidate: 'candidate:second' }));
      await press(/Consentir gravação|Consent to recording/u);
      await acceptWrite();
      await waitFor(async () => {
        const consent = await client.readAttendance(api.memberToken, id);
        return consent.professionalConsent;
      });
      await page.act(async () => { await FrontEndCoverage.pause(1100); });
      await press(/^(Gravar|Record)$/u);
      await acceptWrite();
      expect(page.host.textContent).toMatch(/Gravando\.|Recording\./u);
      await press(/^(Parar|Stop)$/u);
      await FrontEndCoverage.waitUntilText(page.host, page.act, /Gravação guardada|Recording stored/u);
      expect((await client.readAttendance(api.memberToken, id)).recordingStored).toBe(true);
    } finally {
      await page.close();
    }
  }, 30_000);

  test('024/AC-006.2 cancellation keeps a pending deletion from closing the account', async () => {
    const accounts = await mount('/contas', '/contas', createElement(AccountsPage));
    const target = 'member@example.test';
    const reason = 'Titular solicitou revisão no chamado 9001';
    let requestId: string;
    const findButton = (text: RegExp) => [...document.querySelectorAll('button')]
      .filter((button) => text.test(button.textContent?.trim() ?? '')).at(-1);
    try {
      const account = [...accounts.host.querySelectorAll('tr')]
        .find((row) => row.textContent?.includes(target));
      expect(account).toBeDefined();
      await accounts.act(async () => { click(account); });
      await accounts.act(async () => {
        click(findButton(/Pedir exclusão da conta|Request account deletion/u));
      });
      const field = [...document.querySelectorAll('textarea')].at(-1);
      if (!field) throw new Error('Missing deletion reason field');
      const record = findButton(/Registrar pedido|Record request/u);
      expect(record?.disabled).toBe(true);
      await accounts.act(async () => { FrontEndCoverage.writeField(field, reason); });
      expect(record?.disabled).toBe(false);
      await accounts.act(async () => { click(record); });
      await FrontEndCoverage.waitUntilSelector(
        accounts.host,
        accounts.act,
        '[data-testid="account-support-notice"]',
      );
      const rows = await client.adminDeletions(api.operatorToken);
      expect(rows[0]).toMatchObject({ accountEmail: target, state: 'pending_confirmation' });
      requestId = rows[0]!.id;
    } finally {
      await accounts.close();
    }
    const page = await mount('/exclusoes', '/exclusoes', createElement(DeletionsPage));
    try {
      const row = '[data-testid^="deletion-row-"]';
      await FrontEndCoverage.waitUntilSelector(page.host, page.act, row);
      await page.act(async () => { click(page.host.querySelector(row)); });
      expect(page.host.querySelector('[data-testid="deletion-detail"]')?.textContent)
        .toContain(reason);
      expect(findButton(/Concluir exclusão|Complete deletion/u)?.disabled).toBe(true);
      const cancel = /Cancelar pedido|Cancel request/u;
      const first = findButton(cancel);
      await page.act(async () => { click(first); });
      const confirm = findButton(cancel);
      expect(confirm).not.toBe(first);
      await page.act(async () => { click(confirm); });
      await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="deletions-notice"]');
      const rows = await client.adminDeletions(api.operatorToken);
      expect(rows[0]).toMatchObject({ id: requestId, accountEmail: null, state: 'cancelled' });
      expect(page.host.querySelector('[data-testid="deletions-notice"]')?.textContent)
        .toMatch(/Nada foi excluído|Nothing was deleted/u);
    } finally {
      await page.close();
    }
  }, 60_000);

  test('024/AC-006.2 audit filters, downloads and opens a persisted event', async () => {
    const page = await mount('/auditoria', '/auditoria', createElement(AuditPage));
    const button = (name: RegExp) => [...page.host.querySelectorAll('button')]
      .find((node) => name.test(node.textContent?.trim() ?? ''));
    const anchor = HTMLAnchorElement.prototype.click;
    let download = '';
    HTMLAnchorElement.prototype.click = function capture(this: HTMLAnchorElement) {
      download = this.download;
    };
    try {
      const operator = page.host.querySelector('form input:not([type="date"]):not([type="checkbox"])');
      if (!(operator instanceof HTMLInputElement)) throw new Error('Missing operator filter');
      await page.act(async () => {
        FrontEndCoverage.writeField(operator, 'absent@example.test');
        click(page.host.querySelector('input[type="checkbox"]'));
      });
      await page.act(async () => { click(button(/Aplicar|Apply/u)); });
      await FrontEndCoverage.waitUntilText(page.host, page.act, /Nenhum registro|No record/u);
      expect(button(/Detalhes|Details/u)).toBeUndefined();
      await page.act(async () => { click(button(/Limpar|Clear/u)); });
      await FrontEndCoverage.waitUntilText(page.host, page.act, /Detalhes|Details/u);
      expect(operator.value).toBe('');
      await page.act(async () => { click(button(/Exportar|Export/u)); });
      await FrontEndCoverage.waitUntilSettled(page.host, page.act);
      expect(download).toMatch(/^auditoria-\d{4}-\d{2}-\d{2}\.csv$/u);
      await page.act(async () => { click(button(/Detalhes|Details/u)); });
      const id = page.host.querySelector('[data-testid="audit-correlation"]')?.textContent;
      expect(id).toMatch(/\S/u);
      const history = await client.adminAudit(api.operatorToken, {
        changesOnly: true, page: 1, pageSize: 25,
      });
      expect(JSON.stringify(history)).toContain(id!);
    } finally {
      HTMLAnchorElement.prototype.click = anchor;
      await page.close();
    }
  }, 45_000);

  test('003/FR-004 changes roles and requires typed confirmation to disable an operator', async () => {
    const email = 'desk-operator@example.test';
    await client.adminInviteOperator(api.operatorToken, { email, roles: ['catalog editor'] });
    await client.acceptOperatorInvite(api.inviteToken(), 'long operator password');
    const page = await mount('/operadores', '/operadores', createElement(OperatorsPage));
    const status = async () => (await client.adminOperators(api.operatorToken))
      .find((row) => row.email === email);
    const available = `[data-testid="operator-detail"] button[aria-label$="${email}"]:not([disabled])`;
    const press = async (pattern: RegExp) => {
      const action = [...document.querySelectorAll('button')]
        .filter((node) => pattern.test(node.textContent?.trim() ?? '')).at(-1);
      if (!action) throw new Error(`Missing operator control ${pattern}`);
      expect(action.disabled).toBe(false);
      await page.act(async () => { action.click(); });
    };
    try {
      const row = page.host.querySelector(`[data-testid="operator-row-${email}"]`);
      expect(row).not.toBeNull();
      await page.act(async () => { click(row); });
      const roles = [...page.host.querySelectorAll<HTMLInputElement>(
        '[data-testid="operator-detail"] input[type="checkbox"]',
      )];
      const support = roles
        .find((input) => /Suporte|Support/u.test(input.parentElement?.textContent ?? ''));
      expect(support?.checked).toBe(false);
      await page.act(async () => { click(support); });
      await press(/^(Salvar papéis|Save roles)$/u);
      expect((await status())?.roles).toEqual(['catalog editor']);
      await press(/^(Salvar papéis|Save roles)$/u);
      await waitForDeskAction(page.host, page.act, /Papéis salvos|Roles saved/u, available);
      expect((await status())?.roles).toContain('support');
      await press(/^(Desativar|Deactivate)$/u);
      const target = [...document.querySelectorAll('input')]
        .filter((field) => field.type === 'text').at(-1);
      if (!target) throw new Error('Missing typed confirmation');
      await page.act(async () => { FrontEndCoverage.writeField(target, 'incorrect'); });
      expect((await status())?.status).toBe('active');
      await page.act(async () => { FrontEndCoverage.writeField(target, email); });
      await press(/^(Desativar|Deactivate)$/u);
      await waitForDeskAction(
        page.host,
        page.act,
        /Operador desativado|Operator deactivated/u,
        available,
      );
      expect((await status())?.status).toBe('disabled');
      await press(/^(Reativar|Reactivate)$/u);
      await press(/^(Reativar|Reactivate)$/u);
      await waitForDeskAction(
        page.host,
        page.act,
        /Operador reativado|Operator reactivated/u,
        available,
      );
      expect((await status())?.status).toBe('active');
    } finally {
      await page.close();
    }
  }, 60_000);

  test('003/FR-011 sends each support link to the selected account after confirmation', async () => {
    const pending = 'pending-desk@example.test';
    const created = await fetch(`${api.origin}/v1/app/auth/sign-up`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: pending, password: 'long pending password', timeZone: 'UTC' }),
    });
    expect(created.status).toBe(202);
    const send = async (email: string, action: RegExp, expected: RegExp) => {
      const page = await mount('/contas', '/contas', createElement(AccountsPage));
      try {
        const row = [...page.host.querySelectorAll('tr')]
          .find((node) => node.textContent?.includes(email));
        expect(row).toBeDefined();
        await page.act(async () => { click(row); });
        const find = () => [...document.querySelectorAll('button')]
          .filter((node) => action.test(node.textContent?.trim() ?? '')).at(-1);
        await page.act(async () => { click(find()); });
        expect(document.body.textContent).toContain(email);
        expect(page.host.querySelector('[data-testid="account-support-notice"]')).toBeNull();
        await page.act(async () => { click(find()); });
        await FrontEndCoverage.waitUntilText(page.host, page.act, expected);
        const notice = page.host.querySelector('[data-testid="account-support-notice"]');
        expect(notice?.textContent).toContain(email);
      } finally {
        await page.close();
      }
    };
    await send(
      pending,
      /Reenviar confirmação|Resend confirmation/u,
      /Link de confirmação enviado|Confirmation link sent/u,
    );
    await send(
      'member@example.test',
      /Enviar recuperação de senha|Send password recovery/u,
      /Link de recuperação enviado|Recovery link sent/u,
    );
  }, 60_000);

  test('003/FR-011 support can target a dependent without closing the group owner', async () => {
    const child = await client.addMember(api.memberToken, { name: 'Davi', role: 'dependent' });
    const page = await mount('/contas', '/contas', createElement(AccountsPage));
    try {
      const row = [...page.host.querySelectorAll('tr')]
        .find((node) => node.textContent?.includes('member@example.test'));
      await page.act(async () => { click(row); });
      await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="group-members"]');
      const line = [...page.host.querySelectorAll('[data-testid="group-members"] li')]
        .find((item) => item.textContent?.includes(child.name));
      expect(line).toBeDefined();
      await page.act(async () => { click(line?.querySelector('button')); });
      expect(document.body.textContent).toMatch(/exclusão de Davi|deletion of Davi/u);
      const reason = [...document.querySelectorAll('textarea')].at(-1);
      if (!reason) throw new Error('Missing member deletion reason.');
      await page.act(async () => {
        FrontEndCoverage.writeField(reason, 'Pedido específico para remover o dependente');
      });
      const submit = [...document.querySelectorAll('button')]
        .find((item) => /Registrar pedido|Record request/u.test(item.textContent ?? ''));
      await page.act(async () => { click(submit); });
      await FrontEndCoverage.waitUntilSelector(
        page.host,
        page.act,
        '[data-testid="account-support-notice"]',
      );
      const rows = await client.adminDeletions(api.operatorToken);
      expect(rows.find((request) => request.memberId === child.id)).toMatchObject({
        accountEmail: 'member@example.test',
        state: 'pending_confirmation',
      });
      expect(rows.some((request) => request.memberId === null
        && request.state === 'pending_confirmation')).toBe(false);
    } finally {
      await page.close();
    }
  }, 45_000);

  test('024/AC-006.2 records a manual exchange rate only after confirmation', async () => {
    const page = await mount('/cambio', '/cambio', createElement(RatesPage));
    try {
      const rate = page.host.querySelector('form input');
      const reason = page.host.querySelector('form textarea');
      const submit = page.host.querySelector<HTMLButtonElement>('form button[type="submit"]');
      if (!(rate instanceof HTMLInputElement) || !(reason instanceof HTMLTextAreaElement)
        || !submit) throw new Error('Missing manual exchange form');
      expect(submit.disabled).toBe(true);
      await page.act(async () => {
        FrontEndCoverage.writeField(rate, '5,25');
        FrontEndCoverage.writeField(reason, 'Conferência do fechamento do dia');
      });
      expect(submit.disabled).toBe(false);
      await page.act(async () => { submit.click(); });
      const confirm = [...document.querySelectorAll('button')]
        .find((node) => /^(Registrar|Record)$/u.test(node.textContent?.trim() ?? ''));
      expect(confirm).toBeDefined();
      await page.act(async () => { click(confirm); });
      await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="rates-message"]');
      expect(page.host.querySelector('[data-testid="rate-current"]')?.textContent)
        .toContain('Conferência do fechamento do dia');
      const saved = await client.adminRates(api.operatorToken);
      expect(saved.current).toMatchObject({ rate: 5.25, source: 'manual' });
    } finally {
      await page.close();
    }
  }, 40_000);

  test('024/AC-006.2 preserves published terms and adds a bilingual revision', async () => {
    const page = await mount('/termos', '/termos', createElement(LegalPage));
    try {
      const versions = async () => (await client.adminLegal(api.operatorToken))
        .filter((entry) => entry.kind === 'terms');
      const before = await versions();
      const pt = page.host.querySelector('textarea[lang="pt"]');
      const en = page.host.querySelector('textarea[lang="en"]');
      const note = page.host.querySelector('form input');
      if (!(pt instanceof HTMLTextAreaElement) || !(en instanceof HTMLTextAreaElement)
        || !(note instanceof HTMLInputElement)) throw new Error('Missing legal editor');
      const bodyPt = 'O titular pode baixar os próprios registros.';
      const bodyEn = 'The account owner can download their records.';
      await page.act(async () => {
        FrontEndCoverage.writeField(pt, bodyPt);
        FrontEndCoverage.writeField(en, bodyEn);
        FrontEndCoverage.writeField(note, 'Exportação de dados');
      });
      await page.act(async () => { page.host.querySelector('form')?.requestSubmit(); });
      expect(await versions()).toEqual(before);
      const confirm = [...document.querySelectorAll('button')]
        .find((node) => /^(Publicar|Publish)$/u.test(node.textContent?.trim() ?? ''));
      expect(confirm).toBeDefined();
      await page.act(async () => { click(confirm); });
      await FrontEndCoverage.waitUntilSelector(
        page.host,
        page.act,
        '[data-testid="legal-notice"], [data-testid="site-refresh-pending"]',
      );
      const after = await versions();
      expect(after[0]).toMatchObject({ bodyPt, bodyEn, version: (before[0]?.version ?? 0) + 1 });
      expect(after.slice(1)).toEqual(before);
      expect(page.host.querySelector('[data-testid="legal-history-list"]')?.textContent)
        .toContain('Exportação de dados');
    } finally {
      await page.close();
    }
  }, 40_000);

  test('009/AC-020.15 lists the peptide outside stock and the name opens the sheet', async () => {
    const page = await mount(
      '/farmacologia?aba=fora',
      '/farmacologia',
      createElement(DomainDashboardPage),
    );
    try {
      await FrontEndCoverage.waitUntilText(page.host, page.act, /TB-500/u);
      expect(page.host.textContent).toContain('Catálogo fora do estoque');
      expect(page.host.textContent).not.toContain('BPC-157');
      const link = [...page.host.querySelectorAll('a')]
        .find((node) => node.textContent?.trim() === 'TB-500');
      expect(link?.getAttribute('href')).toBe('/catalogo/00000000-0000-4000-8000-000000000806');
    } finally {
      await page.close();
    }
  }, 40_000);

  test('009/AC-020.17 splits stock by use and names the peptide dose counts', async () => {
    const stocked = async (productSlug: string) => {
      const added = await fetch(`${api.origin}/v1/app/inventory`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${api.memberToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          productSlug,
          quantityMode: 'mass',
          totalMg: 10,
          needsReconstitution: false,
        }),
      });
      expect(added.status).toBe(201);
    };
    await stocked('cobertura-esteroide');
    await stocked('cobertura-suplemento');
    const page = await mount('/farmacologia', '/farmacologia', createElement(DomainDashboardPage));
    try {
      await FrontEndCoverage.waitUntilText(page.host, page.act, /BPC-157/u);
      await FrontEndCoverage.waitUntilText(page.host, page.act, /Esteroide de cobertura/u);
      const peptide = page.host.querySelector('[data-testid="stock-peptide"]');
      const steroid = page.host.querySelector('[data-testid="stock-steroid"]');
      const supplement = page.host.querySelector('[data-testid="stock-supplement"]');
      expect(peptide?.textContent).toContain('BPC-157');
      expect(peptide?.textContent).toContain('Reconstituição');
      expect(peptide?.textContent).toContain('Frasco');
      expect(steroid?.textContent).toContain('Esteroide de cobertura');
      expect(steroid?.textContent).toContain('Ciclo');
      expect(steroid?.textContent).not.toContain('Reconstituição');
      expect(supplement?.textContent).toContain('Suplemento de cobertura');
      expect(supplement?.textContent).not.toContain('Reconstituição');
      expect(page.host.textContent).toContain('tomadas');
      expect(page.host.textContent).toContain('pendentes');
      expect(page.host.textContent).toContain('recusadas');
      expect(page.host.textContent).not.toMatch(/\d+ \/ \d+ \/ \d+/u);
    } finally {
      await page.close();
    }
  }, 40_000);

  test('009/AC-020.16 lists the peptide without reconstitution and the name opens the sheet', async () => {
    const page = await mount(
      '/farmacologia?aba=lacunas&lacuna=reconstituicao',
      '/farmacologia',
      createElement(DomainDashboardPage),
    );
    try {
      await FrontEndCoverage.waitUntilText(page.host, page.act, /Sem passos de reconstituição|No reconstitution steps/u);
      expect(page.host.textContent).toContain('O que falta para o uso');
      expect(page.host.textContent).not.toContain('Monografia de farmacopeia');
      const link = [...page.host.querySelectorAll('a')]
        .find((node) => (node.getAttribute('href') ?? '').startsWith('/catalogo/'));
      expect(link?.textContent?.trim()).toMatch(/\S/u);
      expect(link?.getAttribute('href')).toMatch(/^\/catalogo\/[\w-]+$/u);
    } finally {
      await page.close();
    }
  }, 40_000);
});
