import { createElement } from 'react';
import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LegalGate } from './legal-gate';

const api = new LiveCoverageApi();

describe('024/FR-006 legal gate', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    const published = await fetch(`${api.origin}/v1/admin/legal/terms`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${api.operatorToken}`,
      },
      body: JSON.stringify({
        bodyPt: 'Termos completos em português.',
        bodyEn: 'Full terms in English.',
      }),
    });
    if (published.status !== 201) {
      throw new Error(`Legal publish failed: ${published.status}`);
    }
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 holds the signed-in app until the current terms are accepted', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(LegalGate, {
        token: api.memberToken,
        onSignOut: () => undefined,
        children: createElement('p', null, 'área interna'),
      }));
    });
    await FrontEndCoverage.waitUntilText(host, act, /Atualizamos nossos termos/u);
    expect(host.textContent).not.toContain('área interna');
    expect(host.querySelector('[data-testid="legal-text-terms"]')?.textContent)
      .toBe('Termos completos em português.');
    const checkbox = host.querySelector('input[type="checkbox"]');
    const accept = [...host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Aceitar e continuar');
    if (!(checkbox instanceof HTMLInputElement) || !accept) throw new Error('Missing terms controls.');
    expect(accept.disabled).toBe(true);
    await act(async () => {
      checkbox.click();
    });
    expect(accept.disabled).toBe(false);
    await act(async () => {
      accept.click();
    });
    await FrontEndCoverage.waitUntilText(host, act, /área interna/u);
    expect(host.querySelector('[data-testid="legal-text-terms"]')).toBeNull();
    const pending = await fetch(`${api.origin}/v1/app/legal/pending`, {
      headers: { authorization: `Bearer ${api.memberToken}` },
    });
    expect(pending.status).toBe(200);
    expect(await pending.json()).toMatchObject({ documents: [] });
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }, 120_000);
});
