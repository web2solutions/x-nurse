import { expect, test } from 'bun:test';
import Selection from './selection.ts';
import SmarterDiscover from './smarter-discover.ts';

const root = process.cwd();
const discover = new SmarterDiscover(root);

test('027/AC-001.1 bun-coverage discover matches the repository unit inventory', () => {
  expect(discover.list('bun-coverage')).toEqual(new Selection(root).inventory().sort());
});

test('027/AC-004.1 e2e-main discover excludes legal acceptance', () => {
  const files = discover.list('e2e-main');
  expect(files.length).toBeGreaterThan(0);
  expect(files).not.toContain('e2e/legal-acceptance.spec.ts');
  expect(files).not.toContain('e2e/clinic-proof-capture.spec.ts');
  files.forEach((file) => expect(file).toMatch(/^e2e\/[\w.-]+\.spec\.ts$/u));
});

test('027/AC-006.1 isolated discover lists only that suite', () => {
  expect(discover.list('e2e-site-cache')).toEqual([
    'e2e/site-cache/static-pages.spec.ts', 'e2e/site-cache/tagged-cache.spec.ts',
  ]);
  expect(discover.list('e2e-legal')).toEqual(['e2e/legal-acceptance.spec.ts']);
});
