import { describe, expect, it } from 'vitest';
import { secretFindings, scanTrackedFiles } from './secret-scan';

describe('secret scan', () => {
  it('flags a private key', () => {
    const text = `-----BEGIN ${'PRIVATE KEY'}-----\nYWJj\n-----END ${'PRIVATE KEY'}-----`;

    expect(secretFindings(text)).toContain('private-key');
  });

  it('is clean on the tracked repository', () => {
    expect(scanTrackedFiles(new URL('../../../', import.meta.url))).toEqual([]);
  });
});
