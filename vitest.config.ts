import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    // A test or hook that boots PGlite and replays every migration takes over 30 s when the
    // machine is shared with other checkouts' suites; the pre-push run failed on that alone.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Each database test boots PGlite and replays every migration; on a shared machine more
    // workers than this starve each other past the timeout.
    maxWorkers: 4,
    include: [
      'apps/**/*.test.ts',
      'packages/**/*.test.ts',
      'tools/**/*.test.ts',
    ],
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'packages/*/src/**/*.ts',
        'apps/api/src/**/*.ts',
        'apps/client/src/**/*.ts',
        'apps/backoffice/src/**/*.ts',
        'apps/model/src/**/*.ts',
        'tools/*/src/**/*.ts',
      ],
      exclude: [
        '**/*.test.ts',
        'packages/adapters/src/dry-run-database.ts',
        // Entry script, proven by cli.test.ts in a child process that coverage cannot see.
        'tools/name-guard/src/cli.ts',
        // API entry script; the composition root it starts is covered by container.test.ts.
        'apps/api/src/serve.ts',
      ],
      thresholds: {
        lines: 99,
      },
    },
  },
});
