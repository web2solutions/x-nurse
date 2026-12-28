import { describe, expect, test } from 'bun:test';
import { errorOf } from './copy';

describe('039/FR-033 job failure language', () => {
  test('039/AC-033.2 a source list write failure is named in Portuguese', () => {
    expect(errorOf('rename /tmp/lake/sources.jsonl.tmp /tmp/lake/sources.jsonl: no such file or directory'))
      .toBe('A lista de fontes não pôde ser gravada.');
    expect(errorOf('web search not configured')).toBe('A busca na web não está configurada neste console.');
  });
});
