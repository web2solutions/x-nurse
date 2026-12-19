import { describe, expect, it } from 'bun:test';
import ReturnPath from './return-path';

describe('ReturnPath', () => {
  it('keeps a relative path and query, and refuses an absolute or protocol-relative return', () => {
    expect(ReturnPath.safe('/estoque?adicionar=bpc-157')).toBe('/estoque?adicionar=bpc-157');
    expect(ReturnPath.safe('https://evil.example/')).toBe('/hoje');
    expect(ReturnPath.safe('//evil.example')).toBe('/hoje');
    expect(ReturnPath.safe(null)).toBe('/hoje');
  });
});
