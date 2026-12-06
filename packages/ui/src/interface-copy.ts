const texts = {
  en: {
    close: 'Close',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    menu: 'Menu',
  },
  pt: {
    close: 'Fechar',
    openMenu: 'Abrir menu',
    closeMenu: 'Fechar menu',
    menu: 'Menu',
  },
} as const;

export type InterfaceLocale = keyof typeof texts;
export type InterfaceTextKey = keyof typeof texts.en;

/** Fixed shared-control labels. User-entered text is never passed through here. */
export default class InterfaceCopy {
  static text(locale: InterfaceLocale, key: InterfaceTextKey): string {
    return texts[locale][key];
  }

  static locale(language: string): InterfaceLocale {
    return language.toLowerCase().startsWith('en') ? 'en' : 'pt';
  }
}
