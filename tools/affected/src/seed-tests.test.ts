import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';
import RunSeedTests from './run-seed-tests.ts';
import SeedTests from './seed-tests.ts';
import Selection from './selection.ts';
import SmarterDiscover from './smarter-discover.ts';

const root = process.cwd();
const browser = Object.values(SeedTests.suites).flat();

test('026/AC-014.1 the verification leaves out the seed tests and nothing else', () => {
  const selection = new Selection(root);
  const all = selection.inventory();
  const left = all.filter((file) => !selection.verified().includes(file));
  expect(left).toEqual(all.filter((file) => SeedTests.unit(file)));
  expect(left).toContain('tools/seed/src/seed-cli.test.ts');
  expect(left.filter((file) => !file.startsWith('tools/seed/')).sort()).toEqual([
    'packages/adapters/src/food-catalog-corrections.test.ts',
    'packages/adapters/src/peptide-guide-seed.test.ts',
    'packages/adapters/src/sourced-nutrient-fill-migration.test.ts',
  ]);
  const globs = SeedTests.bunArguments().map((item) => new Bun.Glob(item.replace('--path-ignore-patterns=', '')));
  expect(all.filter((file) => globs.some((glob) => glob.match(file)))).toEqual(left);
  // The rules of the product about a catalog stay.
  expect(selection.verified()).toContain('packages/adapters/src/catalog-flow.test.ts');
  expect(selection.verified()).toContain('packages/adapters/src/diet-catalog-import.test.ts');
});

test('026/AC-014.1 no browser suite of the verification has a seed test, and each suite keeps others', () => {
  const discover = new SmarterDiscover(root);
  const listed = ['e2e-main', 'e2e-guide-seed', 'e2e-catalog-ac'].map((suite) => discover.list(suite));
  listed.forEach((files) => expect(files.length).toBeGreaterThan(0));
  browser.forEach((file) => {
    expect(existsSync(file)).toBe(true);
    expect(listed.flat()).not.toContain(file);
  });
  expect(listed[1]).toEqual(['e2e/guide-seed/harm-collaterals.spec.ts', 'e2e/guide-seed/two-starts.spec.ts']);
});

test('026/AC-014.1 a Playwright configuration ignores the seed tests until the seed command runs', () => {
  expect(SeedTests.ignored({})).toEqual(browser.map((file) => `**/${file}`));
  expect(SeedTests.ignored({ XNU_SEED_TESTS: 'yes' })).toHaveLength(browser.length);
  expect(SeedTests.ignored({ XNU_SEED_TESTS: '1' })).toEqual([]);
  ['playwright.config.ts', 'playwright.guide-seed.config.ts', 'playwright.catalog-ac.config.ts']
    .forEach((file) => expect(readFileSync(file, 'utf8')).toContain('SeedTests.ignored()'));
});

test('026/AC-014.2 the seed commands run every seed test, and only those', () => {
  const steps: { args: string[]; seeds: string | undefined }[] = [];
  const runner = new RunSeedTests(root, {
    step: (args, environment) => { steps.push({ args, seeds: environment?.XNU_SEED_TESTS }); },
  }, {});
  runner.execute('unit');
  expect(steps[0]!.args.filter((item) => item.startsWith('./')))
    .toEqual(new Selection(root).inventory().filter((file) => SeedTests.unit(file)).map((file) => `./${file}`));
  runner.execute('browser');
  expect(steps.slice(1).map(({ args }) => args[1])).toEqual(['e2e', 'e2e:guide-seed', 'e2e:catalog-ac']);
  expect(steps.slice(1).flatMap(({ args }) => args.filter((item) => item.endsWith('.spec.ts')))).toEqual(browser);
  expect(steps.slice(1).every(({ seeds }) => seeds === '1')).toBe(true);
  expect(() => runner.execute('all')).toThrow('Expected unit or browser.');
});

test('026/AC-014.2 an empty selection of seed tests fails', () => {
  expect(() => new RunSeedTests('/', { step: () => undefined }, {}).execute('unit')).toThrow();
});
