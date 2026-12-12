import { describe, expect, it } from 'bun:test';
import InterfaceCopy from './interface-copy';

describe('InterfaceCopy', () => {
  it('keeps the Portuguese and English labels for the same control', () => {
    expect(InterfaceCopy.text('pt', 'close')).toBe('Fechar');
    expect(InterfaceCopy.text('en', 'close')).toBe('Close');
    expect(InterfaceCopy.text('pt', 'openMenu')).toBe('Abrir menu');
    expect(InterfaceCopy.text('en', 'openMenu')).toBe('Open menu');
    expect(InterfaceCopy.text('pt', 'closeMenu')).toBe('Fechar menu');
    expect(InterfaceCopy.text('en', 'closeMenu')).toBe('Close menu');
    expect(InterfaceCopy.text('pt', 'menu')).toBe('Menu');
    expect(InterfaceCopy.text('en', 'menu')).toBe('Menu');
  });

  it('treats an English language tag as English and everything else as Portuguese', () => {
    expect(InterfaceCopy.locale('en-US')).toBe('en');
    expect(InterfaceCopy.locale('EN')).toBe('en');
    expect(InterfaceCopy.locale('pt-BR')).toBe('pt');
    expect(InterfaceCopy.locale('')).toBe('pt');
  });
});
