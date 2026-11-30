import type { Locale } from './index';

export const flowKeys = [
  'signIn',
  'confirmEmail',
  'home',
  'organizationNotice',
] as const;

export type FlowKey = (typeof flowKeys)[number];

const copy: Record<Locale, Record<FlowKey, string>> = {
  en: {
    signIn: 'Sign in',
    confirmEmail: 'Confirm your email',
    home: 'Home',
    organizationNotice: 'This is organization, not a recommendation.',
  },
  pt: {
    signIn: 'Entrar',
    confirmEmail: 'Confirme seu e-mail',
    home: 'Início',
    organizationNotice: 'Isto é organização, não uma recomendação.',
  },
};

export function flowText(locale: Locale, key: FlowKey): string {
  return copy[locale][key];
}
