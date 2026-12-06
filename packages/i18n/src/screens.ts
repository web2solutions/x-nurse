import type { Locale } from './index';

export const flowKeys = [
  'signIn',
  'confirmEmail',
  'home',
  'organizationNotice',
  'nutritionCalculationLabel',
  'nutritionCalculationNotice',
] as const;

export type FlowKey = (typeof flowKeys)[number];

const copy: Record<Locale, Record<FlowKey, string>> = {
  en: {
    signIn: 'Sign in',
    confirmEmail: 'Confirm your email',
    home: 'Home',
    organizationNotice: 'This is organization, not a recommendation.',
    nutritionCalculationLabel: 'Calculated from your measurements and settings',
    nutritionCalculationNotice: 'An informational calculation from your own data. It is not medical advice.',
  },
  pt: {
    signIn: 'Entrar',
    confirmEmail: 'Confirme seu e-mail',
    home: 'Início',
    organizationNotice: 'Isto é organização, não uma recomendação.',
    nutritionCalculationLabel: 'Calculado a partir das suas medidas e configurações',
    nutritionCalculationNotice: 'Um cálculo informativo a partir dos seus dados. Não é orientação médica.',
  },
};

export function flowText(locale: Locale, key: FlowKey): string {
  return copy[locale][key];
}
