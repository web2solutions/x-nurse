import type { Locale } from './locales';

export const flowKeys = [
  'signIn',
  'confirmEmail',
  'home',
  'organizationNotice',
  'nutritionCalculationLabel',
  'nutritionCalculationNotice',
  'trainingHistoryLabel',
  'trainingEstimatedLabel',
  'trainingSuggestionLabel',
  'trainingRecordNotice',
  'trainingSuggestionNotice',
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
    // 007/FR-014: the member's own record or a suggestion that has not been accepted.
    trainingHistoryLabel: 'History',
    trainingEstimatedLabel: 'Estimated',
    trainingSuggestionLabel: 'Suggestion',
    trainingRecordNotice: 'This is your own record.',
    trainingSuggestionNotice: 'This is a prescription suggestion. It has not been accepted.',
  },
  pt: {
    signIn: 'Entrar',
    confirmEmail: 'Confirme seu e-mail',
    home: 'Início',
    organizationNotice: 'Isto é organização, não uma recomendação.',
    nutritionCalculationLabel: 'Calculado a partir das suas medidas e configurações',
    nutritionCalculationNotice: 'Um cálculo informativo a partir dos seus dados. Não é orientação médica.',
    trainingHistoryLabel: 'Histórico',
    trainingEstimatedLabel: 'Estimado',
    trainingSuggestionLabel: 'Sugestão',
    trainingRecordNotice: 'Isto é o seu próprio registro.',
    trainingSuggestionNotice: 'Isto é uma sugestão de prescrição. Ainda não foi aceita.',
  },
};

export function flowText(locale: Locale, key: FlowKey): string {
  return copy[locale][key];
}
