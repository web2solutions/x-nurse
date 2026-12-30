const [, ...airbnbSyntax] = require('eslint-config-airbnb-base/rules/style').rules['no-restricted-syntax'];

const colorLiteral = '/#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\\b|\\b(rgba?|hsla?|oklch|oklab)\\(/i';
const paletteColor = '/\\b(bg|text|border|ring|fill|stroke|from|via|to)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}\\b/';
const sharedTokens = 'Use a shared color token: the nutrition area follows the theme (029/NFR-005).';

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
    'packages/ui/src/dish.tsx',
    'packages/ui/src/plate.tsx',
    'packages/ui/src/bench.tsx',
    'packages/ui/src/ui-locale.tsx',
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
        '**/*.test.tsx',
        'infra/server/test/**',
        'tools/**',
      ],
    }],
  },
  overrides: [
    {
      // 029/NFR-004 and NFR-005. The food drawings, with their own colors, live in packages/ui.
      files: ['apps/web/src/pages/nutrition/**/*.{ts,tsx}', 'apps/web/src/pages/nutrition-hooks.tsx'],
      excludedFiles: ['**/*.test.ts'],
      rules: {
        'no-restricted-syntax': [
          'error',
          ...airbnbSyntax,
          ...[colorLiteral, paletteColor].flatMap((pattern) => [
            { selector: `Literal[value=${pattern}]`, message: sharedTokens },
            { selector: `TemplateElement[value.raw=${pattern}]`, message: sharedTokens },
          ]),
        ],
        'no-restricted-imports': ['error', {
          patterns: [{
            group: ['@x-nurse/fixtures', '@x-nurse/fixtures/*', '**/docs/layouts/**', '**/fixtures/**'],
            message: 'The nutrition area shows stored data only, never an example (029/NFR-004).',
          }],
        }],
      },
    },
    {
      // Tool entry points use explicit extensions without a bundler's module resolution.
      files: ['tools/*/src/**/*.ts', 'infra/**/*.ts', 'infra/**/*.tsx'],
      rules: {
        'import/extensions': ['error', 'ignorePackages', { ts: 'always', tsx: 'always', mjs: 'always' }],
      },
    },
    {
      // The page of the panel has a lockfile of its own, and shares the types of its server (decision 0069).
      files: ['infra/server/panel/client/**', 'tools/tooling/src/server-panel*.test.ts'],
      rules: { 'import/no-relative-packages': 'off' },
    },
    {
      // Sentences of the screen inside JSX.
      files: ['infra/server/panel/client/**/*.tsx'],
      rules: { 'max-len': ['error', 120, { ignoreStrings: true, ignoreTemplateLiterals: true, ignoreRegExpLiterals: true, ignorePattern: '="' }] },
    },
    {
      files: [
        'tools/test-coverage/front-end-coverage.ts',
        'tools/test-coverage/live-coverage-api.ts',
        'tools/test-coverage/src/front-end-coverage.test.ts',
        'tools/test-coverage/src/live-coverage-api.test.ts',
      ],
      parserOptions: {
        project: './tsconfig.coverage-harness.json',
      },
      rules: {
        'import/extensions': ['error', 'ignorePackages', { ts: 'always', mjs: 'always' }],
        // tools/test-coverage is not a workspace package; relative imports reach adapters and the API.
        'import/no-relative-packages': 'off',
      },
    },
    {
      files: [
        'apps/{web,site,backoffice-web}/src/*.test.ts',
        'packages/ui/src/*.test.tsx',
        'packages/adapters/src/smtp-mailer.test.ts',
        'tools/e2e/src/isolated-services.test.ts',
      ],
      rules: {
        // Test modules share the real in-process API and DOM harness across workspaces.
        'import/no-relative-packages': 'off',
      },
    },
    {
      files: ['apps/model/src/appearance.tsx'],
      parserOptions: { project: './tsconfig.browser-tests.json' },
    },
    {
      files: ['packages/ui/src/*.test.tsx'],
      parserOptions: { project: './tsconfig.browser-tests.json' },
      settings: { 'import/resolver': { node: { extensions: ['.ts', '.tsx', '.js'] } } },
      rules: {
        'import/no-extraneous-dependencies': ['error', {
          packageDir: [__dirname, `${__dirname}/packages/ui`],
          devDependencies: true,
        }],
      },
    },
  ],
};
