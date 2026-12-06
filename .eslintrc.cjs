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
    // Layout POC apps and shared React UI: linted by their own config once React lint rules land (M1).
    'apps/site/',
    'apps/web/',
    'apps/backoffice-web/',
    'packages/ui/src/components/',
    'packages/ui/src/index.tsx',
  ],
  rules: {
    'import/no-extraneous-dependencies': ['error', {
      devDependencies: [
        'vitest.config.ts',
        'apps/client/vite.config.ts',
        'apps/backoffice/vite.config.ts',
        'apps/model/vite.config.ts',
        '**/*.test.ts',
      ],
    }],
  },
};
