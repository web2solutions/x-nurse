import countryCodes from './country-codes.ts';

export type CountryView = { code: string | null; name: string; flag: string | null };

/** 040/FR-020: country labels only reference the local allowlisted flag set. */
export default class CountryPresentation {
  static readonly #names = new Intl.DisplayNames(['pt-BR'], { type: 'region' });

  static of(value: string | null): CountryView {
    const code = value?.toLowerCase() ?? '';
    if (!countryCodes.some((known) => known === code)) {
      return { code: null, name: 'País desconhecido', flag: null };
    }
    return {
      code,
      name: CountryPresentation.#names.of(code.toUpperCase()) ?? code.toUpperCase(),
      flag: `/flags/${code}.svg`,
    };
  }
}
