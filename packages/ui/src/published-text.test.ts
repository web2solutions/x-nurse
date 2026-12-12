import { describe, expect, it } from 'bun:test';
import PublishedText from './published-text';

describe('005/NFR-007: public scientific previews', () => {
  it('keeps readable scientific text, chemical notation, accents and link labels', () => {
    expect(PublishedText.plain('<p>Molécula <strong>descrita</strong>: H<sub>2</sub>O &amp; sono.</p>\n\n[Estudo](https://doi.org/10.0000/test)'))
      .toBe('Molécula descrita: H2O & sono. Estudo');
  });
  it('parses markup without executing it or displaying script/style payloads', () => {
    expect(PublishedText.plain('<script>globalThis.example = true</script><style>body{display:none}</style><p>Texto publicado.</p><img src="https://invalid.invalid/pixel" onerror="run()">'))
      .toBe('Texto publicado.');
  });
  it('retains zero and structured editorial values without raw JSON', () => {
    expect(PublishedText.plain(JSON.stringify([{ label: 'Quantidade', value: 0 }, null, true])))
      .toBe('Quantidade 0 true');
    expect(PublishedText.plain('null')).toBe('');
  });
  it('handles quoted text, malformed JSON and literal comparison signs', () => {
    expect(PublishedText.plain(JSON.stringify('**Água** e observação.'))).toBe('Água e observação.');
    expect(PublishedText.plain('{"texto":')).toBe('{"texto":');
    expect(PublishedText.plain('Valor < 2 e > 0.')).toBe('Valor < 2 e > 0.');
  });
  it('estimates reading time from the decoded words', () => {
    expect(PublishedText.minutes('<p></p>')).toBe(0);
    expect(PublishedText.minutes('Uma frase curta.')).toBe(1);
    expect(PublishedText.minutes('palavra '.repeat(700))).toBe(4);
  });
  it('shortens after decoding markup and keeps an unbroken name useful', () => {
    expect(PublishedText.short('<p>Primeira frase.</p> Segunda frase.')).toBe('Primeira frase.');
    expect(PublishedText.short('a'.repeat(250))).toBe(`${'a'.repeat(240)}…`);
    expect(PublishedText.short('Água e observação')).toBe('Água e observação');
    expect(PublishedText.short('Palavra '.repeat(50))).toBe(`${'Palavra '.repeat(30).trim()}…`);
  });
  it('deduplicates formatting while retaining distinct absolute, relative and fragment links', () => {
    expect(PublishedText.identity('<p><br></p>')).toBe('');
    expect(PublishedText.identity('&nbsp;')).toBe('');
    expect(PublishedText.identity('null')).toBe('');
    expect(PublishedText.identity('0')).not.toBe('');
    expect(PublishedText.identity('**Contexto**')).toBe(PublishedText.identity('Contexto'));
    expect(PublishedText.identity('[Estudo](https://doi.org/a)'))
      .toBe(PublishedText.identity('<a href="https://doi.org/a">Estudo</a>'));
    expect(PublishedText.identity('[Estudo](https://doi.org/a)'))
      .not.toBe(PublishedText.identity('[Estudo](https://doi.org/b)'));
    expect(PublishedText.identity('[Detalhes](#pesquisa)'))
      .not.toBe(PublishedText.identity('[Detalhes](#armazenamento)'));
    expect(PublishedText.identity('[Detalhes](/guia/a)'))
      .not.toBe(PublishedText.identity('[Detalhes](/guia/b)'));
    expect(PublishedText.identity(JSON.stringify({ data: [0, null, '[Detalhes](#pesquisa)'] })))
      .not.toBe(PublishedText.identity(JSON.stringify({ data: [0, null, '[Detalhes](#armazenamento)'] })));
  });
});
