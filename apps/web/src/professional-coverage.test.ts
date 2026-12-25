import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

describe('024/FR-006 professional area against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 signs in the professional and opens the granted person', async () => {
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
        { initialEntries: ['/profissional/entrar'] },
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
    const email = host.querySelector('input[name="email"]');
    const password = host.querySelector('input[name="password"]');
    expect(email).toBeInstanceOf(HTMLInputElement);
    expect(password).toBeInstanceOf(HTMLInputElement);
    await act(async () => {
      if (email instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(email, api.professionalEmail);
      }
      if (password instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(password, 'correct horse battery');
      }
      [...host.querySelectorAll('button')].find((node) => node.textContent === 'Continue')?.click();
    });
    await act(async () => FrontEndCoverage.pause(400));
    await FrontEndCoverage.waitUntilSelector(host, act, 'input[name="code"]');
    const code = host.querySelector('input[name="code"]');
    expect(code).toBeInstanceOf(HTMLInputElement);
    await act(async () => {
      if (code instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(code, await api.professionalCode());
      }
      [...host.querySelectorAll('button')].find((node) => node.textContent === 'Verify')?.click();
    });
    await act(async () => FrontEndCoverage.pause(400));
    await FrontEndCoverage.waitUntilText(host, act, /People who gave you access/u, 20000);
    expect(host.textContent ?? '').toContain('People who gave you access');
    const link = 'a[href^="/profissional/pessoas/"]';
    await FrontEndCoverage.waitUntilSelector(host, act, link, 20000);
    const click = async (name: string) => {
      const button = [...document.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === name);
      if (!button) throw new Error(`Missing professional action ${name}`);
      await act(async () => { button.click(); });
    };
    await click('Refresh list');
    await FrontEndCoverage.waitUntilSettled(host, act);
    await click('Delete professional account');
    const confirm = document.querySelector<HTMLInputElement>(
      'input[autocomplete="current-password"]',
    );
    if (!confirm) throw new Error('Missing deletion password');
    await act(async () => { FrontEndCoverage.writeField(confirm, 'incorrect password'); });
    await click('Delete account');
    await FrontEndCoverage.waitUntilText(document.body, act, /Wrong password/u);
    expect(host.querySelector(link)).not.toBeNull();
    await click('Cancel');
    expect(document.body.textContent).not.toContain('Your password');
    const person = host.querySelector<HTMLAnchorElement>(link);
    if (!person) throw new Error('The granted person is missing.');
    await act(async () => {
      person.click();
    });
    await FrontEndCoverage.waitUntilSettled(host, act);
    await FrontEndCoverage.waitUntilText(host, act, /Start attendance/u, 20000);
    expect(host.querySelector('[data-testid="confidential"]')?.textContent).toContain(
      'Confidential records',
    );
    const section = host.querySelector('[data-testid="professional-suggest"]');
    const [substance, field] = [...section?.querySelectorAll('input') ?? []];
    const send = section?.querySelector('button');
    if (!substance || !field || !send) throw new Error('Missing professional suggestion controls.');
    await act(async () => { FrontEndCoverage.writeField(field, 'Review at next appointment'); });
    await act(async () => { send.click(); });
    expect(section?.textContent).toContain('Name the substance and the dose.');
    await act(async () => { FrontEndCoverage.writeField(substance, 'Creatina'); });
    await act(async () => { send.click(); });
    await FrontEndCoverage.waitUntilText(host, act, /Suggestion sent/u);
    expect(section?.textContent).toContain('It has not been accepted.');
    const start = [...host.querySelectorAll('button')]
      .find((button) => /Start attendance/u.test(button.textContent ?? ''));
    if (!start) throw new Error('Missing attendance button.');
    await act(async () => {
      start.click();
    });
    await FrontEndCoverage.waitUntilText(host, act, /Consent to recording/u, 20000);
    expect(host.querySelectorAll('video')).toHaveLength(2);
    expect(host.querySelector('h1')?.textContent).toBe('Attendance');
    expect(api.grantId).not.toBe('');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }, 360_000);
});
