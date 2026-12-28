const texts = {
  en: {
    close: 'Close',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    menu: 'Menu',
    mainNavigation: 'Main',
    comingSoon: 'soon',
    comingSoonHint: 'This area is not available yet',
    collapseMenu: 'Collapse menu',
    expandMenu: 'Expand menu',
    previous: 'Previous',
    next: 'Next',
    cancel: 'Cancel',
    sortBy: 'Sort by',
    rowsShown: 'rows shown of',
    page: 'Page',
    of: 'of',
    typeToConfirm: 'Type to confirm',
    notices: 'Notices',
    dismissNotice: 'Dismiss notice',
    hiddenValue: 'Hidden content',
    deniedTitle: 'This area is not part of your role',
    deniedBody: 'Ask a super admin for the role that opens it. The attempt was not recorded as a change.',
  },
  pt: {
    close: 'Fechar',
    openMenu: 'Abrir menu',
    closeMenu: 'Fechar menu',
    menu: 'Menu',
    mainNavigation: 'Principal',
    comingSoon: 'em breve',
    comingSoonHint: 'Esta área ainda não está disponível',
    collapseMenu: 'Recolher menu',
    expandMenu: 'Expandir menu',
    previous: 'Anterior',
    next: 'Próxima',
    cancel: 'Cancelar',
    sortBy: 'Ordenar por',
    rowsShown: 'linhas exibidas de',
    page: 'Página',
    of: 'de',
    typeToConfirm: 'Digite para confirmar',
    notices: 'Avisos',
    dismissNotice: 'Dispensar aviso',
    hiddenValue: 'Conteúdo oculto',
    deniedTitle: 'Esta área não faz parte do seu papel',
    deniedBody: 'Peça a um super admin o papel que a abre. A tentativa não alterou nada.',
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

  /** Document language of the current screen. Tests without a document stay Portuguese. */
  static document(): InterfaceLocale {
    const page = (globalThis as {
      document?: { documentElement?: { lang?: string } };
    }).document;
    if (page === undefined) return 'pt';
    return InterfaceCopy.locale(page.documentElement?.lang ?? '');
  }
}
