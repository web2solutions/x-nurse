import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import {
  act, createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { ApiClient } from '@x-nurse/contracts';
import acceptWrite from '../../../tools/test-coverage/office-write';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider, LanguageSwitch, storedLanguage } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { OfficeSignIn } from './pages/sign-in';
import { AcceptInvitePage } from './pages/accept-invite';
import { OperatorAttendancePage } from './pages/attendance';
import { AuditPage } from './pages/audit';
import { RatesPage } from './pages/operations';
import { OperatorsPage } from './pages/operators';
import { TrainingExercisesPage } from './pages/training';
import { DashboardPage } from './pages/dashboard';
import { FeedbackPage } from './pages/feedback';
import { AccountsPage } from './pages/accounts';
import { CategoriesPage } from './pages/categories';
import { DeletionsPage } from './pages/deletions';
import { EditorialPage } from './pages/editorial';
import { LegalPage } from './pages/legal';
import { ProductEditorPage } from './pages/product-editor';

const api = new LiveCoverageApi();
const client = new ApiClient('', (input, init) => fetch(input, init));
const productPath = '/catalogo/00000000-0000-4000-8000-000000000802';

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector, 15000)
);
const waitText = (host: HTMLElement, text: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, text, 15000)
);

function Session({ children, token }: { children?: ReactNode; token: string | null }) {
  const { start } = useOfficeSession();
  useEffect(() => {
    if (!token) return;
    start({
      status: 'signed_in', email: 'root@example.test', roles: ['super admin'], token,
    });
  }, [start, token]);
  return children;
}

async function visit(
  page: ReactElement,
  exercise: (host: HTMLElement) => Promise<void>,
  token: string | null = api.operatorToken,
  path = productPath,
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([{ path: '/catalogo/:id', element: page }], {
    initialEntries: [path],
  });
  try {
    await act(async () => {
      const outlet = createElement(Session, { token }, createElement(RouterProvider, { router }));
      root.render(createElement(
        LanguageProvider,
        null,
        createElement(OfficeSessionProvider, null, outlet),
      ));
    });
    if (token === null && host.querySelector('input[name=email], input[name=password]') === null
      && /Abrindo a sessão|Opening the session/u.test(host.textContent ?? '')) {
      await waitFor(host, 'input[name=email], input[name=password]');
    }
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
  }
}

function find(host: HTMLElement, selector: string) {
  const target = host.querySelector(selector);
  if (!(target instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  return target;
}

async function click(host: HTMLElement, selector: string) {
  const target = find(host, selector);
  expect(target.hasAttribute('disabled')).toBe(false);
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  if (!button) throw new Error(`Missing button ${label}`);
  expect(button.disabled).toBe(false);
  await act(async () => button.click());
}

async function fill(host: HTMLElement, selector: string, value: string) {
  const field = find(host, selector);
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
    throw new Error(`Missing field ${selector}`);
  }
  await act(async () => FrontEndCoverage.writeField(field, value));
  return field;
}

// Send an expired token for the next interaction without replacing the response.
async function revoked(exercise: () => Promise<void>) {
  const send = globalThis.fetch;
  const expired = async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set('authorization', 'Bearer expired');
    return send(input, { ...init, headers });
  };
  try {
    globalThis.fetch = Object.assign(expired, { preconnect: send.preconnect });
    await exercise();
  } finally {
    globalThis.fetch = send;
  }
}

describe('003/T-121 operator state changes against the isolated API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    await api.seedProductEvidence();
    api.connectBrowser();
  }, 300_000);
  afterAll(async () => api.stop());

  test('FR-023 language selection still works with storage blocked', async () => {
    expect(storedLanguage({ getItem: () => { throw new Error('blocked'); } })).toBe('pt');
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    try {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: undefined });
      await visit(createElement(LanguageSwitch), async (host) => {
        await press(host, 'English');
        expect(document.documentElement.lang).toBe('en');
        await press(host, 'Português');
        expect(document.documentElement.lang).toBe('pt-BR');
      }, null);
    } finally {
      if (before) Object.defineProperty(globalThis, 'localStorage', before);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  test.each(['development', 'preview'])('006/FR-023 the %s sign-in explains local credentials', async (mode) => {
    const { DEV, VITE_PREVIEW_LOGIN } = process.env;
    try {
      if (mode === 'development') process.env.DEV = '1';
      else delete process.env.DEV;
      process.env.VITE_PREVIEW_LOGIN = '1';
      await visit(createElement(OfficeSignIn), async (host) => {
        expect(host.textContent).toContain('A conta de operador já está preenchida.');
        expect(host.textContent?.includes('O primeiro acesso pede o segundo fator.'))
          .toBe(mode === 'development');
        expect(host.querySelector<HTMLInputElement>('input[name=email]')?.value)
          .toBe('admin@x-nurse.test');
      }, null);
    } finally {
      if (DEV === undefined) delete process.env.DEV;
      else process.env.DEV = DEV;
      if (VITE_PREVIEW_LOGIN === undefined) delete process.env.VITE_PREVIEW_LOGIN;
      else process.env.VITE_PREVIEW_LOGIN = VITE_PREVIEW_LOGIN;
    }
  });

  test('FR-004 an invalid invitation cannot set an operator password', async () => {
    const { hash } = window.location;
    try {
      window.location.hash = 'expired-invitation-01234567890123456789';
      await visit(createElement(AcceptInvitePage), async (host) => {
        await fill(host, 'input[name=password]', 'unaccepted password');
        await fill(host, 'input[name=repeat]', 'unaccepted password');
        await click(host, 'button[type=submit]');
        await acceptWrite();
        await waitText(host, /Este convite expirou/u);
        expect(host.querySelector('[data-testid=invite-accepted]')).toBeNull();
      }, null);
    } finally {
      window.location.hash = hash;
    }
  });

  test('FR-002 repeated rejected attempts display the server cooldown', async () => {
    const credentials = { email: 'locked@example.test', password: 'unaccepted password' };
    await Array.from({ length: 5 }).reduce<Promise<void>>(async (prior) => {
      await prior;
      await expect(client.adminSignIn(credentials)).rejects.toMatchObject({ status: 401 });
    }, Promise.resolve());
    await visit(createElement(OfficeSignIn), async (host) => {
      await fill(host, 'input[name=email]', credentials.email);
      await fill(host, 'input[name=password]', credentials.password);
      await click(host, 'button[type=submit]');
      await waitText(host, /Muitas tentativas. Aguarde 15 minutos/u);
      expect(host.querySelector('input[name=code]')).toBeNull();
    }, null);
  });

  test('FR-002 dashboard refuses a stale token without displaying activity', async () => {
    await visit(createElement(DashboardPage), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelectorAll('[data-testid=recent-activity] tbody tr[data-testid]')).toHaveLength(0);
    }, 'expired');
  });

  test('FR-011 an unavailable group does not offer a dependent deletion', async () => {
    await visit(createElement(AccountsPage), async (host) => {
      await waitText(host, /member@example.test/u);
      const row = [...host.querySelectorAll('tr')].find((r) => r.textContent?.includes('member@example.test'));
      if (!row) throw new Error('Missing account');
      await revoked(async () => {
        await act(async () => row.click());
        await FrontEndCoverage.waitUntilSettled(host, act);
      });
      expect(host.textContent).not.toContain('Pedir exclusão de ');
      expect(host.querySelector('[data-testid=account-detail]')).not.toBeNull();
    });
  });

  test('FR-013 a refused deletion remains reversible until the confirmed retry', async () => {
    const email = 'member@example.test';
    const member = await client.addMember(api.memberToken, { name: 'Theo', role: 'dependent' });
    const [account] = (await client.adminAccounts(api.operatorToken, email)).accounts;
    if (!account) throw new Error('Missing group owner');
    const { request } = await client.adminRequestDeletion(api.operatorToken, account.id, 'Retirada autorizada do dependente', member.id);
    const token = api.latestMailText().match(/confirmar-exclusao#([\w-]+)/u)?.[1];
    if (!token) throw new Error('Missing confirmation link');
    await client.confirmDeletion(token);
    await visit(createElement(DeletionsPage), async (host) => {
      const row = `[data-testid="deletion-row-${request.accountId}"]`;
      await waitFor(host, row);
      await click(host, row);
      const detail = find(host, '[data-testid=deletion-detail]');
      expect(detail.textContent).toContain(member.name);
      const confirm = async () => {
        await press(detail, 'Concluir exclusão');
        const box = [...host.querySelectorAll<HTMLElement>('[role=dialog]')].at(-1);
        if (!box) throw new Error('Missing confirmation');
        await fill(box, 'input', member.name);
        await press(box, 'Excluir membro');
      };
      await revoked(async () => {
        await confirm();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect((await client.adminGroupMembers(api.operatorToken, account.id)).some(
        (rowMember) => rowMember.memberId === member.id,
      )).toBe(true);
      await confirm();
      await waitText(host, /a conta continua/u);
      await waitText(detail, /Concluído/u);
      expect((await client.adminGroupMembers(api.operatorToken, account.id)).some(
        (rowMember) => rowMember.memberId === member.id,
      )).toBe(false);
    });
  });

  test('FR-015 feedback preserves the draft and read state across authorization failures', async () => {
    const submitted = await fetch('/v1/app/feedback', {
      method: 'POST',
      headers: { authorization: `Bearer ${api.memberToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        category: 'bug', stars: 4, message: 'Falha na agenda', allowContact: true,
      }),
    });
    expect(submitted.ok).toBe(true);
    await visit(createElement(FeedbackPage), async (host) => {
      const row = '[data-testid^=feedback-row-]';
      await waitFor(host, row);
      await click(host, row);
      const note = find(host, '#feedback-note');
      const form = note.closest('form');
      if (!form) throw new Error('Missing note form');
      await act(async () => { form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); });
      expect(host.querySelectorAll('[data-testid=feedback-notes] li')).toHaveLength(0);
      const field = await fill(host, '#feedback-note', 'Nota interna');
      await revoked(async () => {
        await press(host, 'Adicionar nota');
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
        expect(field.value).toBe('Nota interna');
      });
      await press(host, 'Adicionar nota');
      await acceptWrite();
      await waitText(host, /Nota salva/u);
      await revoked(async () => {
        await click(host, '[aria-label^="Marcar como lida"]');
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(find(host, '[data-testid=feedback-state]').textContent).not.toBe('Lida');
    });
  });

  test('FR-027 FR-028 deleting a category and reading pairs require fresh permission', async () => {
    const token = api.operatorToken;
    const namePt = 'Reservada';
    const saved = await client.adminSaveContentCategory(token, 'product', null, {
      namePt, nameEn: 'Reserved', slug: 'reservada', color: '#3355dd',
    });
    await visit(createElement(CategoriesPage), async (host) => {
      await waitText(host, /Reservada/u);
      await click(host, '[aria-label="Excluir Reservada"]');
      const box = find(host, '[role=dialog]');
      await fill(box, 'input', namePt);
      await revoked(async () => {
        await press(box, 'Excluir categoria');
        await waitText(host, /Sua sessão terminou/u);
      });
      const rows = await client.adminContentCategories(token, 'product');
      expect(rows.some((entry) => entry.id === saved.id)).toBe(true);
      await revoked(async () => {
        await click(host, '[aria-label="Pares de Reservada"]');
        await waitFor(host, '[data-testid=pairs-message]');
        expect(find(host, '[data-testid=pairs-message]').textContent).toContain('Sua sessão terminou');
      });
    });
  });

  test.each(['expired', 'active', 'initial'])('FR-006 a delayed %s read keeps unsaved edits local', async (state) => {
    const send = globalThis.fetch;
    let release: () => void = () => { throw new Error('Missing response gate'); };
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const delayed: Promise<Response>[] = [];
    let hold = false;
    const otherPath = productPath.replace(/802$/u, '806');
    const deliver = (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const mainRead = path.endsWith(productPath.replace('/catalogo/', '/v1/admin/catalog/products/'));
      if (!hold || !path.includes('00000000-0000-4000-8000-000000000802')
        || (state === 'active' && mainRead)) return send(input, init);
      const headers = new Headers(init?.headers);
      if (state === 'expired') headers.set('authorization', 'Bearer expired');
      const answer = send(input, { ...init, headers }).then(async (response) => {
        await gate;
        return response;
      });
      delayed.push(answer);
      return answer;
    };
    const previous = localStorage.getItem('x-nurse.backoffice.language');
    try {
      globalThis.fetch = Object.assign(deliver, { preconnect: send.preconnect });
      const page = createElement(
        'section',
        null,
        createElement(Link, { to: productPath }, 'Abrir produto'),
        createElement(Link, { to: otherPath }, 'Abrir outro produto'),
        createElement(LanguageSwitch),
        createElement(ProductEditorPage),
      );
      await visit(page, async (host) => {
        await waitFor(host, '[data-testid=product-status]');
        hold = true;
        await click(host, `a[href="${productPath}"]`);
        expect(delayed.length).toBeGreaterThanOrEqual(state === 'active' ? 3 : 4);
        if (state === 'initial') {
          // A different record cannot expose the previous record's editable fields while loading.
          expect(host.querySelector('input[name=name]')).toBeNull();
          hold = false;
          await act(async () => { release(); await Promise.all(delayed); });
          await waitFor(host, '[data-testid=product-status]');
          await waitText(host, /BPC-157/u);
        } else if (state === 'expired') {
          // An expired old-record response must not replace the next record or its local edits.
          hold = false;
          await click(host, `a[href="${otherPath}"]`);
          await waitFor(host, '[data-testid=product-status]');
        } else await waitFor(host, '[data-testid=product-status]');
        const field = await fill(host, '[role=tabpanel] textarea', 'Texto local');
        await press(host, 'English');
        hold = false;
        await act(async () => { release(); await Promise.all(delayed); });
        await FrontEndCoverage.waitUntilSettled(host, act);
        expect(field.value).toBe('Texto local');
        const visible = host.querySelector<HTMLTextAreaElement>('[role=tabpanel] textarea');
        expect(visible?.value).toBe('Texto local');
        expect(host.querySelectorAll('[role=alert]')).toHaveLength(0);
        const saved = await client.adminProduct(api.operatorToken, (state === 'expired' ? otherPath : productPath).slice('/catalogo/'.length));
        expect(saved.texts.mechanism?.pt).not.toBe('Texto local');
      }, api.operatorToken, otherPath);
    } finally {
      globalThis.fetch = send;
      release();
      if (previous === null) localStorage.removeItem('x-nurse.backoffice.language');
      else localStorage.setItem('x-nurse.backoffice.language', previous);
      document.documentElement.lang = 'pt-BR';
    }
  });

  test('023/AC-014.5 mutual recording consent alone cannot record a disconnected member', async () => {
    const id = api.attendanceId;
    const original = navigator.mediaDevices.getUserMedia;
    // Consent is already stored, but the browser is still asking for camera permission.
    let grant: () => void = () => { throw new Error('No camera request'); };
    const permission = new Promise<void>((resolve) => { grant = resolve; });
    navigator.mediaDevices.getUserMedia = async (options) => {
      await permission;
      return original.call(navigator.mediaDevices, options);
    };
    try {
      await visit(createElement(OperatorAttendancePage), async (host) => {
        await press(host, 'Consentir gravação');
        await acceptWrite();
        await FrontEndCoverage.waitUntilSettled(host, act);
        await press(host, 'Gravar');
        await waitText(host, /A gravação espera a conexão das duas partes/u);
        expect((await client.readAttendance(api.memberToken, id)).recordingStored).toBe(false);
        grant();
        await FrontEndCoverage.waitUntilSettled(host, act);
      }, api.operatorToken, `/catalogo/${id}`);
    } finally {
      grant();
      navigator.mediaDevices.getUserMedia = original;
    }
  });

  test('FR-004 refusal of a privilege change keeps the original role and enrollment', async () => {
    const email = 'limited@example.test';
    const password = 'distinct operator password';
    await client.adminInviteOperator(api.operatorToken, { email, roles: ['support'] });
    await client.acceptOperatorInvite(api.inviteToken(), password);
    await visit(createElement(OperatorsPage), async (host) => {
      const row = `[data-testid="operator-row-${email}"]`;
      await waitFor(host, row);
      await click(host, row);
      const detail = find(host, '[data-testid=operator-detail]');
      await click(detail, 'input[type=checkbox]:not(:checked)');
      await press(detail, 'Salvar papéis');
      await revoked(async () => {
        await press(find(host, 'div[role=dialog]'), 'Salvar papéis');
        await waitText(host, /Sua sessão terminou/u);
      });
      const entries = await client.adminOperators(api.operatorToken);
      expect(entries.find((user) => user.email === email)?.roles).toEqual(['support']);
    });
    await visit(createElement(OfficeSignIn), async (host) => {
      await fill(host, 'input[name=email]', email);
      await fill(host, 'input[name=password]', password);
      await click(host, 'button[type=submit]');
      await waitFor(host, '[data-testid=totp-secret]');
      const original = navigator.clipboard.writeText;
      try {
        navigator.clipboard.writeText = async () => { throw new Error('Access denied'); };
        await press(host, 'Copiar chave');
        expect(host.textContent).not.toContain('Copiada');
        expect(host.textContent).toContain('Copiar chave');
        expect(find(host, '[data-testid=totp-secret]').textContent?.length).toBeGreaterThan(0);
      } finally {
        navigator.clipboard.writeText = original;
      }
    }, null);
  });

  test('FR-011 FR-018 FR-020 capped search, change details and automatic rate history', async () => {
    await api.seedOfficeHistory();
    await visit(createElement(AccountsPage), async (host) => {
      await waitFor(host, '[data-testid=accounts-capped]');
      await fill(host, 'input[type=search]', 'history-');
      await press(host, 'Buscar');
      await waitText(host, /25 contas mais recentes de 26/u);
      await fill(host, 'input[type=search]', 'history-26@example.test');
      await press(host, 'Buscar');
      await waitText(host, /1 conta\b/u);
      expect(host.querySelectorAll('[data-testid=accounts-capped]')).toHaveLength(0);
      expect(host.textContent).toContain('history-26@example.test');
    });
    await visit(createElement(AuditPage), async (host) => {
      await waitText(host, /catalog-history/u);
      const row = [...host.querySelectorAll('tr')].find((n) => n.textContent?.includes('catalog-history'));
      if (!row) throw new Error('Missing historical entry');
      await click(row, 'button');
      expect(host.textContent).toContain('state: draft');
      expect(host.textContent).toContain('state: published');
    });
    await visit(createElement(RatesPage), async (host) => {
      await waitText(host, /Automática/u);
      expect(find(host, '[data-testid=rates-history]').textContent).toContain('Automática');
    });
    await visit(createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, /Flexão fechada/u);
      const row = [...host.querySelectorAll('tr')].find((n) => n.textContent?.includes('Flexão fechada'));
      expect(row?.textContent).toContain('Conflito');
      expect(row?.textContent).not.toContain('ativo');
      expect(row?.textContent).not.toContain('flexao fechada');
    });
  });

  test('FR-024 the legal editor keeps a version pending until the public site confirms', async () => {
    await visit(createElement(LegalPage), async (host) => {
      await waitFor(host, '[data-testid=legal-current]');
      await fill(host, 'textarea[lang=pt]', 'O titular pode exportar todos os seus dados.');
      await fill(host, 'textarea[lang=en]', 'The owner may export all their data.');
      await press(host, 'Publicar nova versão');
      await press(find(host, '[role=dialog]'), 'Publicar');
      await waitFor(host, '[data-testid=site-refresh-pending]');
      expect((await client.adminSiteRefresh(api.operatorToken)).scopes).toContain('legal:terms');
      await api.withSiteRefresh(async (tags) => {
        await api.retrySiteRefresh();
        await waitText(host, /Site atualizado. A nova versão está no ar/u);
        expect(tags.has('legal:terms')).toBe(true);
        await fill(host, 'textarea[lang=pt]', 'O titular pode exportar os dados da sua conta.');
        await press(host, 'Publicar nova versão');
        await press(find(host, '[role=dialog]'), 'Publicar');
        await waitText(host, /Clientes aceitam no próximo acesso/u);
        expect((await client.adminSiteRefresh(api.operatorToken)).scopes).not.toContain('legal:terms');
      });
    });
  });

  test('FR-010 FR-029 news distinguishes a retry from immediate republication', async () => {
    await visit(createElement(EditorialPage, { kind: 'news' }), async (host) => {
      const row = '[data-testid=editorial-row-noticia-cobertura]';
      await waitFor(host, row);
      await click(host, row);
      const drawer = find(host, '[data-testid=editorial-editor]');
      const change = async (label: string) => {
        await press(drawer, label);
        await press(find(host, 'div[role=dialog]'), label);
      };
      await change('Retirar do ar');
      await waitFor(drawer, '[data-testid=site-refresh-pending]');
      await api.withSiteRefresh(async (tags) => {
        await api.retrySiteRefresh();
        await waitText(drawer, /Site atualizado. A alteração está no ar/u);
        expect(tags.has('editorial:news')).toBe(true);
        await change('Publicar');
        await waitText(drawer, /Publicado como versão/u);
        await change('Retirar do ar');
        await waitText(drawer, /O histórico continua guardado/u);
        expect(find(host, row).textContent).toContain('Retirado do ar');
      });
    });
  });

  test('FR-006 FR-029 product publication waits for a signed site acknowledgement', async () => {
    await api.withSiteRefresh(async (tags) => {
      const path = '/catalogo/00000000-0000-4000-8000-000000000818';
      await visit(createElement(ProductEditorPage), async (host) => {
        await waitFor(host, '[data-testid=product-status]');
        await press(host, 'Publicar');
        await press(find(host, '[role=dialog]'), 'Publicar no site');
        await waitText(host, /O site já mostra esta versão/u);
        expect(tags.has('catalog')).toBe(true);
        expect(host.querySelectorAll('[data-testid=site-refresh-pending]')).toHaveLength(0);
      }, api.operatorToken, path);
    });
  });
});
