const texts = {
  en: {
    close: 'Close',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    menu: 'Menu',
    comingSoon: 'soon',
    comingSoonHint: 'This area is not available yet',
  },
  pt: {
    close: 'Fechar',
    openMenu: 'Abrir menu',
    closeMenu: 'Fechar menu',
    menu: 'Menu',
    comingSoon: 'em breve',
    comingSoonHint: 'Esta área ainda não está disponível',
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
