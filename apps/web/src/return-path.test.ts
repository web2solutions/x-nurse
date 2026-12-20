import { describe, expect, it } from 'bun:test';
import ReturnPath from './return-path';

describe('ReturnPath', () => {
  it('keeps a relative path and query, and refuses an absolute or protocol-relative return', () => {
    expect(ReturnPath.safe('/estoque?adicionar=bpc-157')).toBe('/estoque?adicionar=bpc-157');
    expect(ReturnPath.safe('https://evil.example/')).toBe('/hoje');
    expect(ReturnPath.safe('//evil.example')).toBe('/hoje');
    expect(ReturnPath.safe('/estoque\\adicionar')).toBe('/hoje');
    expect(ReturnPath.safe('')).toBe('/hoje');
    expect(ReturnPath.safe(undefined)).toBe('/hoje');
    expect(ReturnPath.safe(null)).toBe('/hoje');
  });

  it('reads retorno from the query and omits it when the destination is home', () => {
    expect(ReturnPath.fromSearch('?retorno=%2Festoque%3Fadicionar%3Dbpc-157'))
      .toBe('/estoque?adicionar=bpc-157');
    expect(ReturnPath.fromSearch('')).toBeNull();
    expect(ReturnPath.entrar('/estoque?adicionar=bpc-157'))
      .toBe('/entrar?retorno=%2Festoque%3Fadicionar%3Dbpc-157');
    expect(ReturnPath.entrar('/hoje')).toBe('/entrar');
    expect(ReturnPath.entrar('https://evil.example/')).toBe('/entrar');
  });
});
