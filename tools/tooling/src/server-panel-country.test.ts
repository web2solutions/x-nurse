import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// The isolated panel client is built independently, not installed as a workspace package.
// eslint-disable-next-line import/no-relative-packages
import Country from '../../../infra/server/panel/client/components/UI/country.tsx';
import countryCodes from '../../../infra/server/panel/country-codes.ts';

describe('local country presentation (040/FR-020, AC-020.1)', () => {
  it('uses a local flag and a textual country name', () => {
    const html = renderToStaticMarkup(createElement(Country, { code: 'BR' }));
    expect(html).toContain('src="/flags/br.svg"');
    expect(html).toContain('Brasil');
    expect(html).toContain('alt=""');
    expect(html).not.toContain('https://');
  });

  it('does not request an image for unknown or malformed countries', () => {
    [null, '', 'ZZ', '../../br', 'https://tracker.example.test'].forEach((code) => {
      const html = renderToStaticMarkup(createElement(Country, { code }));
      expect(html).toContain('País desconhecido');
      expect(html).not.toContain('<img');
    });
  });

  it('has a local licensed SVG for every allowed code with no executable or external content', () => {
    countryCodes.forEach((code) => {
      const svg = readFileSync(`infra/server/panel/flags/${code}.svg`, 'utf8');
      expect(svg).toContain('<svg');
      expect(svg).not.toMatch(/<script|<foreignObject|\bon\w+\s*=/iu);
      expect(svg).not.toMatch(/(?:xlink:)?href\s*=\s*["'](?!#|data:image\/)/iu);
    });
    expect(readFileSync('infra/server/panel/flags/LICENSE', 'utf8')).toContain('MIT License');
  });
});
