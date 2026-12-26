import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import acceptWrite from '../../../tools/test-coverage/office-write';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider } from './session';
import { api as client } from './api';
import { AcceptInvitePage } from './pages/accept-invite';
import { OfficeSignIn } from './pages/sign-in';
import { actionName } from './pages/audit-names';
import { OptionalFactor } from './optional-factor';

const api = new LiveCoverageApi();

async function mount(initial = '/entrar'): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([
    { path: '/convite', element: createElement(AcceptInvitePage) },
    { path: '/entrar', element: createElement(OfficeSignIn) },
    { path: '/painel', element: createElement('p', null, 'Painel aberto') },
  ], { initialEntries: [initial] });
  await act(async () => {
    root.render(createElement(
      LanguageProvider,
      null,
      createElement(
        OfficeSessionProvider,
        null,
        createElement(RouterProvider, { router }),
      ),
    ));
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

function fill(host: HTMLElement, name: string, value: string): void {
  const field = host.querySelector(`input[name="${name}"]`);
  if (field instanceof HTMLInputElement) FrontEndCoverage.writeField(field, value);
}

describe('024/FR-006 office sign-in against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('catalog');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('XNU-235 confirms an optional factor removal against the live API', async () => {
    const email = 'optional-factor@example.test';
    const password = 'long operator password';
    const invited = await client.adminInviteOperator(api.operatorToken, { email, roles: ['support'] });
    await client.acceptOperatorInvite(api.inviteToken(), password);
    const setup = await client.adminSignIn({ email, password });
    if (setup.status !== 'enroll') throw new Error('Expected enrollment');
    const used = LiveCoverageApi.totp(setup.secret);
    const enrolled = await client.adminEnroll(setup.ticket, used);
    await client.adminSetOperatorRoles(api.operatorToken, invited.operator.id, ['catalog editor']);
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const press = async (label: RegExp) => {
      const button = [...document.querySelectorAll('button')]
        .find((item) => label.test(item.textContent ?? item.title) || label.test(item.title));
      if (!button || button.disabled) throw new Error('Missing action');
      await act(async () => { button.click(); });
    };
    const submit = async (code: string) => {
      await act(async () => {
        const fields = document.querySelectorAll('input');
        FrontEndCoverage.writeField(fields[0]!, password);
        FrontEndCoverage.writeField(fields[1]!, code);
        FrontEndCoverage.writeField(fields[2]!, email);
      });
      await press(/Confirmar remoção/u);
    };
    try {
      await act(async () => {
        root.render(createElement(OptionalFactor, { token: enrolled.token, email }));
      });
      await press(/Remover segundo fator/u);
      await press(/Cancelar/u);
      await press(/Remover segundo fator/u);
      await submit(used);
      await FrontEndCoverage.waitUntilText(document.body, act, /Confira/u, 20_000);
      await submit(LiveCoverageApi.totp(setup.secret, new Date(Date.now() + 30_000)));
      await FrontEndCoverage.waitUntilText(host, act, /Segundo fator removido/u, 20_000);
      expect(api.latestMailText()).toContain('foi removido');
      expect(actionName('operator_second_factor_removed', 'pt')).toBe('Removeu o segundo fator');
      expect(actionName('operator_second_factor_removed', 'en')).toBe('Removed the second factor');
    } finally {
      await act(async () => { root.unmount(); });
      host.remove();
    }
    const page = await mount();
    try {
      await page.act(async () => {
        fill(page.host, 'email', email);
        fill(page.host, 'password', password);
        const optIn = page.host.querySelector<HTMLInputElement>('input[name="enrollFactor"]');
        expect(optIn?.checked).toBe(false);
        optIn?.click();
        page.host.querySelector('form')?.requestSubmit();
      });
      await FrontEndCoverage.waitUntilSelector(page.host, page.act, '[data-testid="totp-qr"]', 20_000);
      const secret = page.host.querySelector('[data-testid="totp-secret"]')?.textContent;
      if (!secret) throw new Error('Expected a new setup key');
      expect(secret).not.toBe(setup.secret);
      await page.act(async () => {
        fill(page.host, 'code', LiveCoverageApi.totp(secret));
        page.host.querySelector('form')?.requestSubmit();
      });
      await FrontEndCoverage.waitUntilText(page.host, page.act, /Painel aberto/u, 20_000);
    } finally {
      await page.close();
    }
    expect(await client.adminSignIn({ email, password })).toEqual({ status: 'code_required' });
  }, 60_000);

  test('003/FR-004, 024/T-007 activates the invitation and enrolls a support operator', async () => {
    const email = 'invited@example.test';
    const password = 'long operator password';
    const invited = await client.adminInviteOperator(api.operatorToken, {
      email,
      roles: ['support'],
    });
    expect(invited.mailSent).toBe(true);
    const { hash } = window.location;
    window.location.hash = api.inviteToken();
    const invite = await mount('/convite');
    try {
      const confirm = async (repeat: string) => {
        await invite.act(async () => {
          fill(invite.host, 'password', password);
          fill(invite.host, 'repeat', repeat);
          invite.host.querySelector('form')?.requestSubmit();
        });
      };
      await confirm('a different password');
      expect(invite.host.textContent).toContain('As duas senhas não são iguais.');
      await confirm(password);
      await acceptWrite();
      await FrontEndCoverage.waitUntilSelector(invite.host, invite.act, '[data-testid="invite-accepted"]');
    } finally {
      window.location.hash = hash;
      await invite.close();
    }

    const page = await mount();
    try {
      const { host, act } = page;
      const submit = async (code?: string) => {
        await act(async () => {
          if (code) fill(host, 'code', code);
          else {
            fill(host, 'email', email);
            fill(host, 'password', password);
          }
          host.querySelector('form')?.requestSubmit();
        });
      };
      const press = async (pattern: RegExp) => {
        const button = [...host.querySelectorAll('button')]
          .find((node) => pattern.test(node.textContent ?? ''));
        if (!button) throw new Error('Missing enrollment action.');
        await act(async () => { button.click(); });
      };
      await submit();
      await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="totp-qr"]', 20000);
      await press(/Voltar|Back/u);
      expect(host.querySelector('[data-testid="totp-secret"]')).toBeNull();
      await submit();
      await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="totp-qr"]', 20000);
      const secret = host.querySelector('[data-testid="totp-secret"]')?.textContent;
      if (!secret) throw new Error('Missing enrollment key.');
      expect(host.querySelector('a[href^="otpauth:"]')).not.toBeNull();
      await press(/Copiar chave|Copy key/u);
      await FrontEndCoverage.waitUntilText(host, act, /Copiada|Copied/u);
      const code = LiveCoverageApi.totp(secret);
      await submit(code === '000000' ? '000001' : '000000');
      await FrontEndCoverage.waitUntilText(host, act, /janela de ativação|setup window/u);
      await submit(LiveCoverageApi.totp(secret));
      await FrontEndCoverage.waitUntilText(host, act, /Painel aberto/u);
      expect(host.querySelector('[data-testid="totp-secret"]')).toBeNull();
    } finally {
      await page.close();
    }
  }, 60_000);

  test('024/AC-006.2 refuses a wrong password and opens the operator desk', async () => {
    const refused = await mount();
    await refused.act(async () => {
      fill(refused.host, 'email', 'root@example.test');
      fill(refused.host, 'password', 'wrong password!!');
      refused.host.querySelector('form')?.requestSubmit();
    });
    await FrontEndCoverage.waitUntilText(
      refused.host,
      refused.act,
      /incorretos|Wrong e-mail/u,
      20000,
    );
    expect(refused.host.textContent ?? '').toMatch(/incorretos|Wrong e-mail/u);
    await refused.close();

    const page = await mount();
    await page.act(async () => {
      fill(page.host, 'email', 'root@example.test');
      fill(page.host, 'password', 'operator long password');
      page.host.querySelector('form')?.requestSubmit();
    });
    await FrontEndCoverage.waitUntilSelector(page.host, page.act, 'input[name="code"]', 20000);
    await page.act(async () => {
      fill(page.host, 'code', '000000');
      page.host.querySelector('form')?.requestSubmit();
    });
    await FrontEndCoverage.waitUntilText(
      page.host,
      page.act,
      /Invalid or used code|inválido|Código/u,
      20000,
    );
    expect(page.host.textContent ?? '').toMatch(/Invalid or used code|inválido|Código/u);
    await page.act(async () => {
      fill(page.host, 'code', await api.operatorCode());
      page.host.querySelector('form')?.requestSubmit();
    });
    await FrontEndCoverage.waitUntilText(page.host, page.act, /Painel aberto/u, 20000);
    expect(page.host.textContent ?? '').toMatch(/Painel aberto|painel/iu);
    await page.close();
  }, 180_000);
});
