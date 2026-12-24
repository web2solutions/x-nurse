import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider } from './session';
import { OfficeSignIn } from './pages/sign-in';

const api = new LiveCoverageApi();

async function mount(): Promise<{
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
    { path: '/entrar', element: createElement(OfficeSignIn) },
    { path: '/painel', element: createElement('p', null, 'Painel aberto') },
  ], { initialEntries: ['/entrar'] });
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
