import { describe, expect, test } from 'bun:test';
import { act } from 'react';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';

describe('024/FR-006 office front-end coverage', () => {
  test('024/T-007 024/AC-006.1 redirects an unauthenticated operator to the sign-in form', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.getElementById('root');
    if (!host) throw new Error('Missing application root.');
    await act(async () => {
      await import('./main');
    });
    await FrontEndCoverage.waitUntilSelector(host, act, 'input[type="password"]');
    expect(window.location.pathname).toBe('/entrar');
    expect(host.querySelector('input[type="email"]')).not.toBeNull();
    expect(host.querySelector('button[type="submit"]')).not.toBeNull();
  });
});
