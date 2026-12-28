import { createElement } from 'react';
import {
  afterEach, beforeEach, describe, expect, spyOn, test,
} from 'bun:test';
import { ApiFailure } from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { useSiteSession } from './components/use-session';
import { browserApi } from './lib/browser-api';

describe('005/FR-033 the session of a customer on the site', () => {
  const spies: { mockRestore(): void }[] = [];
  const failures: unknown[] = [];
  let host: HTMLElement;
  let leave: () => Promise<void>;
  let click: () => Promise<void>;
  let signOuts: (Error | null)[];
  let signedIn: boolean;

  function Probe() {
    const { session, signOut } = useSiteSession();
    return createElement('button', {
      type: 'button',
      onClick: () => { signOut().catch((failure: unknown) => { failures.push(failure); }); },
    }, session.status === 'signed_in' ? session.email : session.status);
  }

  beforeEach(async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    failures.length = 0;
    signedIn = true;
    spies.push(spyOn(browserApi, 'session').mockImplementation((async () => {
      if (!signedIn) throw new ApiFailure(401, 'session_ended', []);
      return { email: 'ana@example.test' };
    }) as never));
    spies.push(spyOn(browserApi, 'signOut').mockImplementation((async () => {
      const failure = signOuts.shift();
      if (failure) throw failure;
      signedIn = false;
    }) as never));
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(Probe)); });
    click = async () => { await act(async () => { host.querySelector('button')!.click(); }); };
    leave = async () => {
      await act(async () => { root.unmount(); });
      host.remove();
    };
  });

  afterEach(async () => {
    await leave();
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  test('a stale marker is read again once, and the session ends', async () => {
    expect(host.textContent).toBe('ana@example.test');
    signOuts = [new ApiFailure(403, 'csrf_mismatch', []), null];
    await click();
    expect(host.textContent).toBe('anonymous');
    expect(failures).toEqual([]);
  });

  test('a sign-out that fails keeps the person signed in', async () => {
    signOuts = [new Error('network')];
    await click();
    expect(host.textContent).toBe('ana@example.test');
    expect(failures).toHaveLength(1);
  });
});
