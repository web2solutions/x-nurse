module.exports = {
  root: true,
  extends: ['airbnb-base', 'airbnb-typescript/base'],
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
  ignorePatterns: [
    'dist/',
    'dev-dist/',
    'coverage/',
    'node_modules/',
    '*.cjs',
    // Static web assets served as-is (the push service worker), not application code.
    'apps/web/public/',
    // Shared React UI is linted by its own config once React lint rules land (M1).
    'packages/ui/src/components/',
    'packages/ui/src/index.tsx',
    'packages/ui/src/guide.tsx',
    'packages/ui/src/scenes.tsx',
    // Deliberate layer violations that prove the architecture test fails (XNU-37).
    'tools/architecture/fixtures/',
  ],
  rules: {
    'import/extensions': ['error', 'ignorePackages', { mjs: 'always', js: 'never', jsx: 'never', ts: 'never', tsx: 'never' }],
    'import/no-extraneous-dependencies': ['error', {
      devDependencies: [
        'playwright.config.ts',
        'playwright.public-review.config.ts',
        'playwright.empty-catalog.config.ts',
        'playwright.guide-seed.config.ts',
        'playwright.site-cache.config.ts',
        'playwright.catalog-ac.config.ts',
        'playwright.development.config.ts',
        'e2e/**',
        'apps/client/vite.config.ts',
        'apps/backoffice/vite.config.ts',
        'apps/model/vite.config.ts',
        'apps/web/vite.config.ts',
        'apps/backoffice-web/vite.config.ts',
        '**/*.test.ts',
        'tools/**',
      ],
    }],
  },
  overrides: [
    {
      // Tool entry points use explicit extensions without a bundler's module resolution.
      files: ['tools/*/src/**/*.ts'],
      rules: {
        'import/extensions': ['error', 'ignorePackages', { ts: 'always', mjs: 'always' }],
      },
    },
  ],
};
