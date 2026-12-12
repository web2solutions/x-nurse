import { describe, expect, it } from 'bun:test';
import { cardLead } from './card-copy';

describe('card lead', () => {
  it('drops the shared notice and the generated fact sentences', () => {
    const summary = [
      'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.',
      'Ostarine é uma ficha de referência (SARM).',
      'Classe descrita: Oral SARM.',
      'Meia-vida descrita: ~24HR.',
      'Via descrita: oral.',
      'Frequência descrita: uma vez ao dia.',
    ].join(' ');
    expect(cardLead(summary)).toBe('');
  });

  it('keeps a sentence that belongs to this record', () => {
    const own = [
      'Proteína de fusão solúvel.',
      'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.',
    ].join(' ');
    expect(cardLead(own)).toBe('Proteína de fusão solúvel.');
    expect(cardLead(
      'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.',
    )).toBe('');
  });
});
