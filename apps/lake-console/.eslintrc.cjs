module.exports = {
  rules: {
    // Vite + tsc (moduleResolution: Bundler) already validate module paths;
    // the import plugin has no TS resolver configured, so this rule has no value here.
    'import/extensions': 'off',
    // Event handlers deliberately discard the returned promise (`() => void save()`);
    // TypeScript still checks the call, and unhandled rejections are logged centrally.
    'no-void': 'off',
    // Route modules export their page component by name, matching the repo convention.
    'import/prefer-default-export': 'off',
    // Long Tailwind class lists live in string literals; real code lines stay at 100.
    'max-len': ['error', 100, 2, {
      ignoreUrls: true,
      ignoreStrings: true,
      ignoreTemplateLiterals: true,
      ignoreRegExpLiterals: true,
    }],
  },
  overrides: [
    {
      // App sources are linted with the app tsconfig project so TSX files are
      // type-aware without joining the root Node-oriented project (XNU-100).
      files: ['src/**/*.ts', 'src/**/*.tsx'],
      excludedFiles: ['src/**/*.test.ts'],
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
      },
    },
  ],
};
