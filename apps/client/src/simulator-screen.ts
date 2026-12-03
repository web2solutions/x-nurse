import { flowText, type Locale } from '@x-nurse/i18n';

export const simulatorScreen = 'simulator' as const;

export function showSimulator(locale: Locale): { notice: string; recommendation: null } {
  return { notice: flowText(locale, 'organizationNotice'), recommendation: null };
}
