export const locales = ['en', 'pt'] as const;

export type Locale = (typeof locales)[number];

const validationMessages: Record<Locale, string> = {
  en: 'Check the highlighted fields.',
  pt: 'Confira os campos destacados.',
};

export function validationErrorMessage(locale: Locale): string {
  return validationMessages[locale];
}
