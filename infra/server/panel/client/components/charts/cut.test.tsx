import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import Cut from './cut.tsx';

describe('a name in a drawing (040/NFR-002)', () => {
  const said = (markup: string) => markup.replace(/<tspan aria-hidden="true">.*?<\/tspan>/u, '').replace(/<[^>]+>/gu, '');
  it('draws a short name, and keeps the whole one for who hears it', () => {
    const markup = renderToStaticMarkup(<Cut name="Sem permissão" most={11} more=" 9" />);
    expect(markup).toStartWith('Sem permis<tspan aria-hidden="true">…</tspan>');
    expect(said(markup)).toBe('Sem permissão 9');
  });
  it('leaves a name that fits as it is', () => {
    expect(renderToStaticMarkup(<Cut name="Certo" most={11} />)).toBe('Certo');
  });
});
