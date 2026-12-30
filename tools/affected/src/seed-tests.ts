const UNIT = [
  /^tools\/seed\/.+\.test\.tsx?$/u,
  /^packages\/adapters\/src\/(?:food-catalog-corrections|peptide-guide-seed|sourced-nutrient-fill-migration)\.test\.ts$/u,
];
const BROWSER = {
  main: [
    'e2e/catalog-guide-order.spec.ts', 'e2e/catalog-guide-pages.spec.ts',
    'e2e/catalog-seed.spec.ts', 'e2e/session-023-sourced-facts.spec.ts', 'e2e/stacks.spec.ts',
  ],
  'guide-seed': ['e2e/guide-seed/guide-import.spec.ts', 'e2e/guide-seed/guide-insights.spec.ts'],
  'catalog-ac': ['e2e/catalog-ac/catalog-exclusive-domains.spec.ts'],
} as const;

/**
 * 026/FR-014. The tests of the committed seeds. The verification of a commit leaves them out, and
 * `bun run test:seed` and `bun run e2e:seed` run them. Every other test stays in the verification.
 */
export default class SeedTests {
  static readonly suites = BROWSER;

  static unit(file: string): boolean {
    return UNIT.some((pattern) => pattern.test(file));
  }

  static browser(file: string): boolean {
    return Object.values(BROWSER).some((files) => (files as readonly string[]).includes(file));
  }

  /** What a Playwright configuration leaves out, unless the seed command started it. */
  static ignored(env: Record<string, string | undefined> = process.env): string[] {
    if (env.XNU_SEED_TESTS === '1') return [];
    return Object.values(BROWSER).flat().map((file) => `**/${file}`);
  }
}
