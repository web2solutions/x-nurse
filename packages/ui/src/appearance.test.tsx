import { expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import Appearance from './components/UI/appearance';

test('030/T-001 AC-001.1–2 invalid and blocked preferences remain usable', () => {
  FrontEndCoverage.ensureDom();
  const node = document.createElement('div');
  const control = new Appearance(document, {
    getItem() { return 'invalid'; },
    setItem() { throw new Error('blocked'); },
  });
  control.mount(node);
  const palette = node.querySelector('select');
  if (!palette) throw new Error('Missing palette');
  expect(palette.value).toBe('blue');
  palette.value = 'mint';
  palette.dispatchEvent(new Event('change'));
  expect(document.documentElement.dataset.palette).toBe('mint');
  const blocked = new Appearance(document, {
    getItem() { throw new Error('blocked'); },
    setItem() {},
  });
  blocked.mount(node);
  expect(document.documentElement.dataset.palette).toBe('blue');
  expect(node.querySelectorAll('select')).toHaveLength(2);
});

test('030/T-002 AC-001.1 the same origin restores the saved palette and mode', () => {
  FrontEndCoverage.ensureDom();
  const host = document.createElement('div');
  const storage = new Map<string, string>();
  const control = new Appearance(document, {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { storage.set(key, value); },
  });
  control.mount(host);
  const [palette, mode] = host.querySelectorAll('select');
  if (!palette || !mode) throw new Error('Missing controls');
  palette.value = 'violet';
  mode.value = 'light';
  palette.dispatchEvent(new Event('change'));
  mode.dispatchEvent(new Event('change'));
  control.mount(host);
  expect(Array.from(host.querySelectorAll('select'), (item) => item.value)).toEqual(['violet', 'light']);
});
