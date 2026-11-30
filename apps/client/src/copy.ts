import { flowText, type FlowKey, type Locale } from '@x-nurse/i18n';

export type ClientScreen = 'sign-in' | 'confirm-email' | 'home';

const screenKey: Record<ClientScreen, FlowKey> = {
  'sign-in': 'signIn',
  'confirm-email': 'confirmEmail',
  home: 'home',
};

export function renderFlow(locale: Locale, screen: ClientScreen, typedName: string): string {
  return `${flowText(locale, screenKey[screen])}\n${typedName}`;
}
