import type { Locale } from '@x-nurse/i18n';

const copy = {
  en: { signIn: 'Sign in', home: 'Home' },
  pt: { signIn: 'Entrar', home: 'Início' },
} as const;

export type DeskScreen = keyof (typeof copy)['en'];

export const deskLocales = ['en', 'pt'] as const;

export function renderDesk(locale: Locale, screen: DeskScreen, typed: string): string {
  return `${copy[locale][screen]} ${typed}`.trim();
}
