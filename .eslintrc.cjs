module.exports = {
  root: true,
  extends: ['airbnb-base', 'airbnb-typescript/base'],
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
  ignorePatterns: [
    'dist/',
    'coverage/',
    'node_modules/',
    '*.cjs',
    // Shared React UI is linted by its own config once React lint rules land (M1).
    'packages/ui/src/components/',
    'packages/ui/src/index.tsx',
    'packages/ui/src/guide.tsx',
    // Deliberate layer violations that prove the architecture test fails (XNU-37).
    'tools/architecture/fixtures/',
  ],
  rules: {
    'import/no-extraneous-dependencies': ['error', {
      devDependencies: [
        'vitest.config.ts',
        'playwright.config.ts',
        'playwright.public-review.config.ts',
        'playwright.empty-catalog.config.ts',
        'playwright.guide-seed.config.ts',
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
      // Node runs these tools with --experimental-strip-types, which needs explicit extensions.
      files: ['tools/*/src/**/*.ts'],
      rules: {
        'import/extensions': ['error', 'ignorePackages', { ts: 'always' }],
      },
    },
  ],
};
