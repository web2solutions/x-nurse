import { describe, expect, it } from 'bun:test';
import LocaleChoice from './locale';
import CopyBook from './say';

describe('LocaleChoice (032)', () => {
  it('defaults unknown values to Portuguese and maps document language', () => {
    expect(LocaleChoice.parse('en')).toBe('en');
    expect(LocaleChoice.parse('pt')).toBe('pt');
    expect(LocaleChoice.parse('es')).toBe('pt');
    expect(LocaleChoice.documentLang('en')).toBe('en');
    expect(LocaleChoice.documentLang('pt')).toBe('pt-BR');
  });

  it('opens the site in Portuguese for a Portuguese browser and English otherwise (AC-005.1)', () => {
    expect(LocaleChoice.fromBrowser('pt-BR,pt;q=0.9')).toBe('pt');
    expect(LocaleChoice.fromBrowser('en-US,en;q=0.9')).toBe('en');
    expect(LocaleChoice.fromBrowser('fr-FR')).toBe('en');
    expect(LocaleChoice.fromBrowser(null)).toBe('en');
  });
});

describe('CopyBook (032/FR-007)', () => {
  it('falls back to the other language when one side is missing', () => {
    expect(CopyBook.say('en', 'Hoje')).toBe('Today');
    expect(CopyBook.say('pt', 'Today')).toBe('Hoje');
    expect(CopyBook.say('en', 'texto digitado pelo membro')).toBe('texto digitado pelo membro');
    expect(CopyBook.say('pt', 'Convite')).toBe('Convite');
    expect(CopyBook.say('pt', 'Hoje')).toBe('Hoje');
    expect(CopyBook.say('en', 'Atualizamos nossos termos')).toBe('We updated our terms');
    expect(CopyBook.say('pt', 'Delete professional account')).toBe('Excluir conta profissional');
    expect(CopyBook.say('en', 'Abdômen esquerdo')).toBe('Left abdomen');
    expect(CopyBook.say('en', 'Language of this area')).toBe('Idioma desta área');
    expect(CopyBook.say('pt', 'Language of this area')).toBe('Idioma desta área');
  });

  it('keeps the spaces that join a label to the value beside it (032/FR-003)', () => {
    expect(CopyBook.say('pt', 'Lote ')).toBe('Lote ');
    expect(CopyBook.say('en', 'Lote ')).toBe('Batch ');
    expect(CopyBook.say('pt', ' de 5 estrelas')).toBe(' de 5 estrelas');
    expect(CopyBook.say('en', ' de 5 estrelas')).toBe(' of 5 stars');
    expect(CopyBook.say('pt', 'Nome da janela ')).toBe('Nome da janela ');
    expect(CopyBook.say('en', 'Nome da janela ')).toBe('Window name ');
  });
});
