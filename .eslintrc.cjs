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
