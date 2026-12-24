module.exports = {
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
  ignorePatterns: ['.next/', 'next-env.d.ts'],
  rules: {
    // Next's Bundler resolution and tsc validate the extensionless route imports.
    'import/extensions': 'off',
    // Reusable React components and metadata are named exports by convention.
    'import/prefer-default-export': 'off',
    // Keep code bounded without forcing Tailwind strings onto multiple lines.
    'max-len': ['error', 100, 2, {
      ignoreUrls: true,
      ignoreStrings: true,
      ignoreTemplateLiterals: true,
      ignoreRegExpLiterals: true,
    }],
  },
};
