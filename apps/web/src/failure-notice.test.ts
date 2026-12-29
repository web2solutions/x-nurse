import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { createElement } from 'react';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import FailureCodes from './failure-codes';

const code = 'a'.repeat(32);

describe('the notice of a failure (038/AC-015.1)', () => {
  let clipboard: PropertyDescriptor | undefined;

  beforeAll(() => {
    FrontEndCoverage.ensureDom();
    clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  });

  afterAll(() => {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('shows the code, copies it, and goes away when it is closed', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { FailureNotice } = await import('./failure-notice');
    const copied: string[] = [];
    let refuses = true;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (refuses) { throw new Error('refused'); }
          copied.push(text);
        },
      },
    });
    const codes = new FailureCodes();
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(FailureNotice, { codes })); });
    expect(host.textContent).toBe('');
    const ask = codes.watch(async () => new Response('{}', { status: 500, headers: { 'x-request-code': code } }));
    await act(async () => { await ask('/x'); });
    expect(host.querySelector('code')!.textContent).toBe(code);
    const [copy, close] = [...host.querySelectorAll('button')];
    const before = copy!.getAttribute('aria-label');
    await act(async () => { copy!.click(); });
    // The browser refused: the notice does not say that the code was copied.
    expect([copied, copy!.getAttribute('aria-label')]).toEqual([[], before]);
    refuses = false;
    await act(async () => { copy!.click(); });
    expect(copied).toEqual([code]);
    expect(copy!.getAttribute('aria-label')).not.toBe(before);
    await act(async () => { close!.click(); });
    expect(host.textContent).toBe('');
    await act(async () => { root.unmount(); });
    host.remove();
  });
});
