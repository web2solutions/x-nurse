import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import CountryPresentation from '../../../infra/server/panel/country-presentation.ts';
import countryCodes from '../../../infra/server/panel/country-codes.ts';

describe('local country presentation (040/FR-020, AC-020.1)', () => {
  it('uses a local flag and a textual country name', () => {
    expect(CountryPresentation.of('BR')).toEqual({
      code: 'br', name: 'Brasil', flag: '/flags/br.svg',
    });
  });

  it('does not request an image for unknown or malformed countries', () => {
    [null, '', 'ZZ', '../../br', 'https://tracker.example.test'].forEach((code) => {
      expect(CountryPresentation.of(code)).toEqual({
        code: null, name: 'País desconhecido', flag: null,
      });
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
