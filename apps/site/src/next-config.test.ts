import { expect, test } from 'bun:test';
import nextConfig from '../next.config.mjs';

test('035/FR-016: the site keeps its cached reads in memory, because a release is read-only', () => {
  expect(nextConfig.experimental?.isrFlushToDisk).toBe(false);
});
