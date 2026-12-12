import { setDefaultTimeout } from 'bun:test';

// Preserve the previous Vitest test/hook deadline, including direct `bun test` runs.
setDefaultTimeout(120_000);
