import { describe, expect, it } from 'bun:test';
import TextArray from './text-array';

describe('006/FR-022 a stored text[] reads back as it was written', () => {
  it('keeps commas, quotes, and slashes of an element', () => {
    expect(TextArray.read('{Alpha-1,"1-androstene-3β-ol,17-one","a \\"b\\" \\\\ c",""}'))
      .toEqual(['Alpha-1', '1-androstene-3β-ol,17-one', 'a "b" \\ c', '']);
  });

  it('reads an array of the driver, an empty literal, and nothing', () => {
    expect(TextArray.read(['a', 'b'])).toEqual(['a', 'b']);
    expect(TextArray.read('{}')).toEqual([]);
    expect(TextArray.read(null)).toEqual([]);
  });
});
