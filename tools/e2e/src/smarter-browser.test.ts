import { expect, test } from 'bun:test';
import SmarterBrowser from './smarter-browser.ts';

const browser = new SmarterBrowser(process.cwd());

test('026/AC-004.1 refuses an empty browser slice', () => {
  expect(() => browser.execute('e2e-main', 'browser-junit/1', [])).toThrow('Empty browser slice for e2e-main.');
});

test('026/AC-004.1 refuses a browser atom outside the suite directory', () => {
  expect(() => browser.execute(
    'e2e-main',
    'browser-junit/1',
    ['e2e/legal-acceptance.spec.ts', '../secret.spec.ts'],
  )).toThrow('Browser atom is outside e2e');
});
