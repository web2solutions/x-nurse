import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { AddressSelection, openPage, useAddress } from './lib/address';

const held = { item: 'native-item', inicio: '11', palco: 'evidencia' };
function NestedSelection() {
  const params = useAddress();
  return createElement('output', { 'data-selection': JSON.stringify(params) });
}

test('039/AC-005.2 every nested address consumer shares the native server snapshot', () => {
  const html = renderToStaticMarkup(createElement(AddressSelection, {
    selection: held,
    children: createElement('section', null, createElement(NestedSelection)),
  }));
  expect(html).toContain('native-item');
  expect(html).toContain('evidencia');
  expect(html).toContain('11');
  const ordinary = renderToStaticMarkup(createElement(AddressSelection, {
    selection: {}, children: createElement(NestedSelection),
  }));
  expect(ordinary).toContain('data-selection="{}"');
});

test('039/FR-005 the hydrated browser address replaces the native initial snapshot', async () => {
  FrontEndCoverage.ensureDom();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.location.href = 'http://site.test/pt/peptides?item=browser-item';
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(createElement(AddressSelection, {
      selection: held, children: createElement(NestedSelection),
    })));
    const selection = () => JSON.parse(host.querySelector('output')!.dataset.selection!);
    expect(selection()).toEqual({ item: 'browser-item' });
    await act(async () => openPage('/pt/peptides?item=next-item&palco=uso'));
    expect(selection()).toEqual({ item: 'next-item', palco: 'uso' });
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
