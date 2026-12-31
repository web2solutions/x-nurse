import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { openPage, useAddress } from './lib/address';

function NestedSelection() {
  const params = useAddress();
  return createElement('output', { 'data-selection': JSON.stringify(params) });
}

test('039/FR-005 the hydrated browser address is read by every nested consumer', async () => {
  FrontEndCoverage.ensureDom();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.location.href = 'http://site.test/pt/peptides?item=browser-item';
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(createElement(NestedSelection)));
    const selection = () => JSON.parse(host.querySelector('output')!.dataset.selection!);
    expect(selection()).toEqual({ item: 'browser-item' });
    await act(async () => openPage('/pt/peptides?item=next-item&palco=uso'));
    expect(selection()).toEqual({ item: 'next-item', palco: 'uso' });
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
