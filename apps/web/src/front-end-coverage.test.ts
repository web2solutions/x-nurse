import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { act } from 'react';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

describe('024/FR-006 customer front-end coverage', () => {
  beforeAll(async () => {
    process.env.BASE_URL = '/';
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/T-007 024/AC-006.2 restores the seeded session through the API', async () => {
    const { api: member } = await import('./api');
    const probe = await member.session();
    expect(probe.email).toBe('member@example.test');
    const renewed = await member.renew();
    expect(renewed.email).toBe(probe.email);
    expect(renewed.csrfToken === probe.csrfToken).toBe(false);
  });

  test('024/T-007 024/AC-006.1 opens the signed-in member day from the application entry point', async () => {
    const host = document.getElementById('root');
    if (!host) throw new Error('Missing application root.');
    await act(async () => {
      await import('./main');
    });
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="dose-row"]');
    expect(window.location.pathname).toBe('/hoje');
    expect(host.querySelector('[data-testid="not-found"]')).toBeNull();
    expect(host.querySelector('main')?.textContent).toContain('Hoje');
    expect(host.querySelector('[data-testid="dose-row"]')?.textContent).toContain('BPC-157');
  });
});
